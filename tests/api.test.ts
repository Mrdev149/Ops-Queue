import { beforeEach, describe, expect, it, vi } from "vitest";
import seed from "../seed.json";
import type { Agent, Request as QueueRequest, Skill } from "../lib/types";

const {
  ensureDatabaseMock,
  poolQueryMock,
  poolConnectMock,
  clientQueryMock,
  clientReleaseMock,
} = vi.hoisted(() => ({
  ensureDatabaseMock: vi.fn(),
  poolQueryMock: vi.fn(),
  poolConnectMock: vi.fn(),
  clientQueryMock: vi.fn(),
  clientReleaseMock: vi.fn(),
}));

vi.mock("../lib/db", () => ({
  ensureDatabase: ensureDatabaseMock,
  pool: {
    query: poolQueryMock,
    connect: poolConnectMock,
  },
}));

import { GET as getAgents } from "../app/api/agents/route";
import { POST as runAssignment } from "../app/api/assign/route";
import {
  GET as getRequests,
  POST as createRequest,
} from "../app/api/requests/route";

function makePostRequest(body: string): Request {
  return new Request("http://localhost/api/requests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  ensureDatabaseMock.mockResolvedValue(undefined);
  poolQueryMock.mockResolvedValue({ rows: [] });
  clientQueryMock.mockResolvedValue({ rows: [] });
  poolConnectMock.mockResolvedValue({
    query: clientQueryMock,
    release: clientReleaseMock,
  });
});

describe("API routes", () => {
  it("lists agents with their remaining capacity", async () => {
    const agents = [
      {
        id: "A1",
        name: "Anika",
        skills: ["api"],
        capacity: 4,
        remainingCapacity: 2,
      },
    ];
    poolQueryMock.mockResolvedValueOnce({ rows: agents });

    const response = await getAgents();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(agents);
  });

  it("lists requests with assignment fields", async () => {
    const requests = [
      {
        id: "R101",
        title: "API issue",
        priority: 1,
        createdAt: "2026-12-22T09:00:00.000Z",
        skill: "api",
        effortPoints: 2,
        agentId: null,
        unassignedReason: null,
      },
    ];
    poolQueryMock.mockResolvedValueOnce({ rows: requests });

    const response = await getRequests();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(requests);
  });

  it("returns 400 for malformed JSON", async () => {
    const response = await createRequest(makePostRequest("{"));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Request body must be valid JSON.",
    });
    expect(ensureDatabaseMock).not.toHaveBeenCalled();
  });

  it("validates new request fields and creates valid requests", async () => {
    const invalidResponse = await createRequest(
      makePostRequest(JSON.stringify({ title: "x" })),
    );

    expect(invalidResponse.status).toBe(400);
    expect(await invalidResponse.json()).toMatchObject({
      error: expect.stringContaining("Title must be between 3 and 120 characters"),
    });
    expect(ensureDatabaseMock).not.toHaveBeenCalled();

    const savedRequest = {
      id: "R110",
      title: "API issue",
      priority: 1,
      createdAt: "2026-12-22T09:00:00.000Z",
      skill: "api",
      effortPoints: 2,
      agentId: null,
      unassignedReason: null,
    };
    poolQueryMock.mockResolvedValueOnce({ rows: [savedRequest] });

    const response = await createRequest(
      makePostRequest(
        JSON.stringify({
          title: "API issue",
          priority: 1,
          skill: "api",
          effortPoints: 2,
        }),
      ),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(savedRequest);
    expect(poolQueryMock).toHaveBeenCalledWith(
      expect.stringContaining("nextval('request_id_seq')"),
      ["API issue", 1, "api", 2],
    );
  });

  it("assigns requests while holding a transaction advisory lock", async () => {
    clientQueryMock.mockImplementation((query: string) => {
      if (query.includes("FROM agents")) {
        return Promise.resolve({
          rows: [
            {
              id: "A1",
              name: "Anika",
              skills: ["api"],
              capacity: 2,
            },
          ],
        });
      }

      if (query.includes("FROM requests")) {
        return Promise.resolve({
          rows: [
            {
              id: "R101",
              title: "API issue",
              priority: 1,
              createdAt: "2026-12-22T09:00:00.000Z",
              skill: "api",
              effortPoints: 2,
              agentId: null,
              unassignedReason: null,
            },
            {
              id: "R102",
              title: "Security issue",
              priority: 1,
              createdAt: "2026-12-22T09:01:00.000Z",
              skill: "security",
              effortPoints: 1,
              agentId: null,
              unassignedReason: null,
            },
          ],
        });
      }

      return Promise.resolve({ rows: [] });
    });

    const response = await runAssignment();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      assignedCount: 1,
      unassigned: [{ id: "R102", reason: "no_matching_skill" }],
    });
    expect(clientQueryMock).toHaveBeenCalledWith("BEGIN");
    expect(clientQueryMock).toHaveBeenCalledWith(
      "SELECT pg_advisory_xact_lock($1, $2)",
      [2384, 1],
    );
    expect(clientQueryMock).toHaveBeenCalledWith("COMMIT");
    expect(clientReleaseMock).toHaveBeenCalledOnce();
  });

  it("assigns six seed requests on the first run and none on the second", async () => {
    const agents: Agent[] = seed.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      skills: agent.skills as Skill[],
      capacity: agent.capacityPoints,
    }));
    const requests: QueueRequest[] = seed.requests.map((request) => ({
      ...request,
      priority: request.priority as QueueRequest["priority"],
      skill: request.skill as Skill,
      agentId: null,
      unassignedReason: null,
    }));

    clientQueryMock.mockImplementation(
      (query: string, values?: (string | null)[]) => {
        if (query.includes("FROM agents")) {
          return Promise.resolve({ rows: agents });
        }

        if (query.includes("FROM requests")) {
          return Promise.resolve({
            rows: requests.map((request) => ({ ...request })),
          });
        }

        if (query.includes("UPDATE requests")) {
          const [id, agentId, unassignedReason] = values ?? ["", null, null];
          const request = requests.find((item) => item.id === id);
          if (request !== undefined) {
            request.agentId = agentId;
            request.unassignedReason = unassignedReason as QueueRequest["unassignedReason"];
          }
        }

        return Promise.resolve({ rows: [] });
      },
    );

    const firstResponse = await runAssignment();
    const secondResponse = await runAssignment();

    expect(await firstResponse.json()).toEqual({
      assignedCount: 6,
      unassigned: [
        { id: "R105", reason: "no_matching_skill" },
        { id: "R106", reason: "no_capacity" },
        { id: "R108", reason: "no_capacity" },
      ],
    });
    expect(await secondResponse.json()).toEqual({
      assignedCount: 0,
      unassigned: [
        { id: "R105", reason: "no_matching_skill" },
        { id: "R106", reason: "no_capacity" },
        { id: "R108", reason: "no_capacity" },
      ],
    });
  });
});
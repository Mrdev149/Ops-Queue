import { describe, expect, it } from "vitest";
import seed from "../seed.json";
import { assign } from "../lib/assign";
import type { Agent, Request } from "../lib/types";

// Makes a test agent who knows "api".
function createAgent(id: string, capacity: number): Agent {
  return { id: id, name: "Test agent", skills: ["api"], capacity: capacity };
}

// Makes a request that nobody has taken yet.
function createRequest(id: string, effortPoints: number): Request {
  return {
    id: id,
    title: "Test request",
    priority: 1,
    createdAt: "2026-12-22T09:00:00Z",
    skill: "api",
    effortPoints: effortPoints,
    agentId: null,
    unassignedReason: null,
  };
}

// Turns a result into short text, like "R101 A2" or "R105 no_capacity".
function describeResult(request: Request): string {
  if (request.agentId !== null) {
    return request.id + " " + request.agentId;
  }
  return request.id + " " + request.unassignedReason;
}

describe("assign", () => {
  it("says when no agent has the skill", () => {
    const agent = createAgent("A1", 5);
    const request = createRequest("R1", 1);
    request.skill = "security";

    const results = assign([agent], [request]);

    expect(results[0].agentId).toBe(null);
    expect(results[0].unassignedReason).toBe("no_matching_skill");
  });

  it("counts work that is already assigned", () => {
    const agent = createAgent("A1", 4);
    const oldRequest = createRequest("R1", 3);
    oldRequest.agentId = "A1";
    const newRequest = createRequest("R2", 2);

    const results = assign([agent], [oldRequest, newRequest]);

    expect(results[1].unassignedReason).toBe("no_capacity");
  });

  it("picks the agent with the most capacity", () => {
    const agent1 = createAgent("A1", 3);
    const agent2 = createAgent("A2", 5);

    const results = assign([agent1, agent2], [createRequest("R1", 1)]);

    expect(results[0].agentId).toBe("A2");
  });

  it("picks the lowest agent ID on a tie", () => {
    const agent2 = createAgent("A2", 4);
    const agent1 = createAgent("A1", 4);

    const results = assign([agent2, agent1], [createRequest("R1", 1)]);

    expect(results[0].agentId).toBe("A1");
  });

  it("handles higher priority first", () => {
    const agent = createAgent("A1", 1);
    const mediumRequest = createRequest("R1", 1);
    mediumRequest.priority = 2;
    const highRequest = createRequest("R2", 1);

    const results = assign([agent], [mediumRequest, highRequest]);

    expect(results[0].agentId).toBe(null);
    expect(results[1].agentId).toBe("A1");
  });

  it("gives the expected result for the seed data", () => {
    const agents: Agent[] = seed.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      skills: agent.skills as Agent["skills"],
      capacity: agent.capacityPoints,
    }));
    const requests: Request[] = [];
    for (const item of seed.requests) {
      const request = item as Request;
      request.agentId = null;
      request.unassignedReason = null;
      requests.push(request);
    }

    const results = assign(agents, requests);

    const answers: string[] = [];
    for (const result of results) {
      answers.push(describeResult(result));
    }

    expect(answers).toEqual([
      "R101 A2",
      "R102 A1",
      "R103 A3",
      "R104 A2",
      "R105 no_matching_skill",
      "R106 no_capacity",
      "R107 A1",
      "R108 no_capacity",
      "R109 A2",
    ]);
  });
});
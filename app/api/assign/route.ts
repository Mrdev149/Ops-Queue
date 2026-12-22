import type { QueryResultRow } from "pg";
import { assign } from "../../../lib/assign";
import { ensureDatabase, pool } from "../../../lib/db";
import type {
  Agent,
  Priority,
  Request as QueueRequest,
  Skill,
} from "../../../lib/types";

const ASSIGN_LOCK_CLASS = 2384;
const ASSIGN_LOCK_ID = 1;

interface RequestRow extends QueryResultRow {
  id: string;
  title: string;
  priority: Priority;
  createdAt: Date | string;
  skill: Skill;
  effortPoints: number;
  agentId: string | null;
  unassignedReason: QueueRequest["unassignedReason"];
}

export async function POST() {
  try {
    await ensureDatabase();
  } catch {
    return Response.json(
      { error: "Unable to initialize the database. Please try again later." },
      { status: 500 },
    );
  }

  let client;

  try {
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [
      ASSIGN_LOCK_CLASS,
      ASSIGN_LOCK_ID,
    ]);

    const agentsResult = await client.query<Agent & QueryResultRow>(`
      SELECT
        id,
        name,
        skills,
        capacity_points AS capacity
      FROM agents
      ORDER BY id
    `);
    const requestsResult = await client.query<RequestRow>(`
      SELECT
        id,
        title,
        priority,
        created_at AS "createdAt",
        skill,
        effort_points AS "effortPoints",
        agent_id AS "agentId",
        unassigned_reason AS "unassignedReason"
      FROM requests
      ORDER BY created_at, id
    `);

    const requests: QueueRequest[] = requestsResult.rows.map((request) => ({
      ...request,
      createdAt: new Date(request.createdAt).toISOString(),
    }));
    const updatedRequests = assign(agentsResult.rows, requests);
    let assignedCount = 0;

    for (let index = 0; index < updatedRequests.length; index += 1) {
      const originalRequest = requests[index];
      const updatedRequest = updatedRequests[index];

      if (originalRequest.agentId !== null) continue;

      if (updatedRequest.agentId !== null) assignedCount += 1;

      await client.query(
        `UPDATE requests
         SET agent_id = $2, unassigned_reason = $3
         WHERE id = $1 AND agent_id IS NULL`,
        [
          updatedRequest.id,
          updatedRequest.agentId,
          updatedRequest.unassignedReason,
        ],
      );
    }

    const unassigned = updatedRequests
      .filter((request) => request.agentId === null)
      .map((request) => ({
        id: request.id,
        reason: request.unassignedReason ?? "no_capacity",
      }));

    await client.query("COMMIT");
    return Response.json({ assignedCount, unassigned });
  } catch {
    if (client !== undefined) {
      await client.query("ROLLBACK");
    }
    return Response.json(
      { error: "Failed to process request assignments. Please try again later." },
      { status: 500 },
    );
  } finally {
    client?.release();
  }
}
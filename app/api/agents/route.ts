import type { QueryResultRow } from "pg";
import { ensureDatabase, pool } from "../../../lib/db";

export const dynamic = "force-dynamic";

interface AgentCapacityRow extends QueryResultRow {
  id: string;
  name: string;
  skills: string[];
  capacity: number;
  remainingCapacity: number;
}

export async function GET() {
  try {
    await ensureDatabase();

    const result = await pool.query<AgentCapacityRow>(`
      SELECT
        agents.id,
        agents.name,
        agents.skills,
        agents.capacity_points AS capacity,
        agents.capacity_points - COALESCE(SUM(requests.effort_points), 0)::INTEGER
          AS "remainingCapacity"
      FROM agents
      LEFT JOIN requests ON requests.agent_id = agents.id
      GROUP BY agents.id
      ORDER BY agents.id
    `);

    return Response.json(result.rows);
  } catch {
    return Response.json(
      { error: "Failed to retrieve agent capacity. Please try again later" },
      { status: 500 },
    );
  }
}
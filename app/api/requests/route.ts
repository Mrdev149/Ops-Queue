import type { QueryResultRow } from "pg";
import { ensureDatabase, pool } from "../../../lib/db";
import { validateRequestBody } from "../../../lib/validate";

interface RequestRow extends QueryResultRow {
  id: string;
  title: string;
  priority: number;
  createdAt: Date;
  skill: string;
  effortPoints: number;
  agentId: string | null;
  unassignedReason: string | null;
}

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureDatabase();

    const result = await pool.query<RequestRow>(`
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

    return Response.json(result.rows);
  } catch {
    return Response.json(
      { error: "Failed to retrieve requests. Please try again later." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const validation = validateRequestBody(body);
  if (!validation.valid) {
    const message = Object.entries(validation.errors)
      .map(([field, error]) => `${field}: ${error}`)
      .join(" ");
    return Response.json({ error: message }, { status: 400 });
  }

  try {
    await ensureDatabase();

    const result = await pool.query<RequestRow>(
      `INSERT INTO requests (id, title, priority, skill, effort_points)
       VALUES (
         'R' || nextval('request_id_seq')::TEXT,
         $1,
         $2,
         $3,
         $4
       )
       RETURNING
         id,
         title,
         priority,
         created_at AS "createdAt",
         skill,
         effort_points AS "effortPoints",
         agent_id AS "agentId",
         unassigned_reason AS "unassignedReason"`,
      [
        validation.value.title,
        validation.value.priority,
        validation.value.skill,
        validation.value.effortPoints,
      ],
    );

    return Response.json(result.rows[0], { status: 201 });
  } catch {
    return Response.json(
      { error: "Failed to create request. Please try again later." },
      { status: 500 },
    );
  }
}
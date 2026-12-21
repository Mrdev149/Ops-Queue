import { Pool } from "pg";
import type { QueryResultRow } from "pg";
import seed from "../seed.json";

const SETUP_LOCK_CLASS = 2384;
const SETUP_LOCK_ID = 0;

type SharedDatabase = typeof globalThis & {
  opsQueuePool?: Pool;
  opsQueueSetup?: Promise<void>;
};

const sharedDatabase = globalThis as SharedDatabase;

export const pool =
  sharedDatabase.opsQueuePool ??
  new Pool({ connectionString: process.env.DATABASE_URL });

sharedDatabase.opsQueuePool = pool;

async function createTablesAndLoadSeed(): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [
      SETUP_LOCK_CLASS,
      SETUP_LOCK_ID,
    ]);

    await client.query(`
      CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        skills TEXT[] NOT NULL,
        capacity_points INTEGER NOT NULL
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        priority INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        skill TEXT NOT NULL,
        effort_points INTEGER NOT NULL,
        agent_id TEXT REFERENCES agents(id),
        unassigned_reason TEXT
      )
    `);

    await client.query(`
      CREATE SEQUENCE IF NOT EXISTS request_id_seq START WITH 110
    `);

    const agentCount = await client.query<{ count: string } & QueryResultRow>(
      "SELECT COUNT(*) AS count FROM agents",
    );

    if (Number(agentCount.rows[0]?.count ?? 0) === 0) {
      for (const agent of seed.agents) {
        await client.query(
          `INSERT INTO agents (id, name, skills, capacity_points)
           VALUES ($1, $2, $3, $4)`,
          [agent.id, agent.name, agent.skills, agent.capacityPoints],
        );
      }

      for (const request of seed.requests) {
        await client.query(
          `INSERT INTO requests
             (id, title, priority, created_at, skill, effort_points)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            request.id,
            request.title,
            request.priority,
            request.createdAt,
            request.skill,
            request.effortPoints,
          ],
        );
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function ensureDatabase(): Promise<void> {
  if (sharedDatabase.opsQueueSetup === undefined) {
    sharedDatabase.opsQueueSetup = createTablesAndLoadSeed().catch((error) => {
      sharedDatabase.opsQueueSetup = undefined;
      throw error;
    });
  }

  return sharedDatabase.opsQueueSetup;
}
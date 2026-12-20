import { Pool } from "pg";
import { plan } from "../client/src/policy.js";

let pool: Pool | undefined;
function database() {
  if (!process.env.DATABASE_URL) throw new Error("Missing database URL");
  return (pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 4,
    connectionTimeoutMillis: 5000,
    statement_timeout: 7000,
  }));
}
export const schemaQuery = `SELECT table_name, column_name, data_type
 FROM information_schema.columns JOIN information_schema.tables
 USING (table_catalog,table_schema,table_name)
 WHERE table_schema='public' AND table_type='BASE TABLE'
 ORDER BY table_name,ordinal_position`;
export async function columns() {
  return (await database().query(schemaQuery)).rows;
}
export async function apply(raw: string) {
  if (process.env.SAFESCHEMA_ENABLE_WRITES !== "true")
    throw Error("Writes disabled");
  const change = plan(raw);
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '2s'");
    await client.query("SET LOCAL search_path = pg_catalog");
    await client.query(change.sql);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

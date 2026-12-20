import { Pool } from "pg";

let pool: Pool | undefined;
function database() {
  if (!process.env.DATABASE_URL) throw new Error("Missing database URL");
  return (pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    options: "-c default_transaction_read_only=on",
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

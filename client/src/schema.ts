import type { Snapshot, Column } from "./policy.ts";
export const schemaQuery = `SELECT a.table_name, a.column_name, a.data_type, a.is_nullable='YES' AS nullable,
 EXISTS (SELECT FROM pg_index i WHERE i.indrelid=c.oid AND i.indkey[0]=p.attnum AND i.indnkeyatts=1 AND i.indisprimary) AS primary,
 EXISTS (SELECT FROM pg_index i WHERE i.indrelid=c.oid AND i.indkey[0]=p.attnum AND i.indnkeyatts=1 AND i.indisunique AND i.indisvalid AND i.indpred IS NULL AND i.indimmediate) AS unique_key,
 EXISTS (SELECT FROM pg_index i WHERE i.indrelid=c.oid AND i.indkey[0]=p.attnum AND i.indnkeyatts=1 AND i.indisvalid AND i.indpred IS NULL) AS indexed,
 (SELECT r.relname||'.'||k.attname FROM pg_constraint f JOIN pg_class r ON f.confrelid=r.oid JOIN pg_attribute k ON k.attrelid=r.oid AND k.attnum=f.confkey[1] WHERE f.contype='f' AND f.conrelid=c.oid AND f.conkey[1]=p.attnum AND array_length(f.conkey,1)=1 AND r.relnamespace=c.relnamespace LIMIT 1) AS reference
 FROM information_schema.columns a JOIN pg_namespace n ON n.nspname=a.table_schema
 JOIN pg_class c ON n.oid=c.relnamespace AND c.relname=a.table_name AND c.relkind IN ('r','p')
 JOIN pg_attribute p ON p.attrelid=c.oid AND p.attname=a.column_name
 WHERE a.table_schema='public' ORDER BY a.table_name,a.ordinal_position LIMIT 1001`;
export const nameQuery = `SELECT relname AS name FROM pg_class WHERE relnamespace='public'::regnamespace UNION SELECT conname FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY name LIMIT 3001`;
export async function inspect(
  run: (sql: string) => Promise<unknown[]>,
): Promise<Snapshot> {
  const columns = (await run(schemaQuery)) as Column[];
  const names = (await run(nameQuery)) as { name: string }[];
  if (columns.length > 1000 || names.length > 3000)
    throw Error("Schema exceeds the current workspace limit.");
  return { columns, names: names.map((s) => s.name) };
}

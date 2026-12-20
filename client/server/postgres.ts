import { Client } from "pg";
import { inspect } from "../src/schema.js";
import { plan, verify, checkQuery } from "../src/policy.js";
import { Notice } from "./storage.js";

export function connection(raw: string) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Notice("Enter a PostgreSQL connection URL for a read-only role.");
  }
  const host = u.hostname.toLowerCase();
  if (
    raw.length > 1500 ||
    !["postgresql:", "postgres:"].includes(u.protocol) ||
    !u.username ||
    !u.password ||
    !/^\/[a-z0-9_-]+$/i.test(u.pathname) ||
    !["", "5432"].includes(u.port) ||
    !/^([a-z0-9-]+\.)+(supabase\.co|supabase\.com|neon\.tech)$/.test(host) ||
    !(
      host.endsWith(".neon.tech") ||
      /^db\.[a-z0-9]+\.supabase\.co$/.test(host) ||
      host.endsWith(".pooler.supabase.com")
    )
  )
    throw new Notice(
      "Use a Neon or Supabase PostgreSQL host on port 5432 with a dedicated read-only login.",
    );
  // Never pass query options or the source URL to the driver.
  return {
    host,
    database: u.pathname.slice(1),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    port: 5432,
    ssl: { rejectUnauthorized: true, servername: host },
    connectionTimeoutMillis: 4500,
    query_timeout: 6000,
    statement_timeout: 4000,
    application_name: "safeschema-review",
  };
}
type Runner = (query: string) => Promise<unknown[]>;
export async function readSchema(run: Runner, raw?: string, confirm = false) {
  const schema = await inspect(run);
  if (!raw) return { schema };
  const c = plan(raw);
  verify(c, schema);
  const query = checkQuery(c);
  let conflicts: number | undefined;
  if (confirm && query) {
    const rows = (await run(query)) as { conflicts: string }[];
    conflicts = Number(rows[0]?.conflicts);
    if (!Number.isSafeInteger(conflicts))
      throw new Notice("Could not verify the count.");
  }
  return { schema, query, conflicts };
}
export async function inspectTransaction(
  run: Runner,
  raw?: string,
  confirm = false,
) {
  await run("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  await run("SET LOCAL search_path = pg_catalog");
  await run("SET LOCAL statement_timeout = '4s'");
  await run("SET LOCAL lock_timeout = '1s'");
  await run("SET LOCAL row_security = off");
  const permissions =
    await run(`SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls)) OR has_schema_privilege('public','CREATE') OR EXISTS (
 SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','f') AND
 (pg_has_role(c.relowner,'USAGE') OR has_table_privilege(c.oid,'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(c.oid,'INSERT,UPDATE'))) AS writable`);
  if ((permissions[0] as { writable: boolean }).writable)
    throw new Notice(
      "Use a dedicated reader without ownership or write privileges on public tables.",
    );
  const result = await readSchema(run, raw, confirm);
  if (!result.schema.columns.length)
    throw new Notice(
      "No readable public tables found. Check SELECT permissions.",
    );
  return result;
}
export async function postgres(url: string, raw?: string, confirm = false) {
  const db = new Client(connection(url));
  db.on("error", () => {});
  try {
    await db.connect();
    return await inspectTransaction(
      async (sql) => (await db.query(sql)).rows,
      raw,
      confirm,
    );
  } catch (e) {
    if (e instanceof Notice) throw e;
    throw new Notice(
      confirm
        ? "Data check unavailable. Review the verification query and try again."
        : "Could not verify the connection or schema. Check TLS, access and the current table definitions.",
      422,
    );
  } finally {
    await db.end().catch(() => {});
  }
}

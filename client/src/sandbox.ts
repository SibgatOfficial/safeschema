import { PGlite } from "@electric-sql/pglite";
import { plan, verify, quote, checkQuery } from "./policy.ts";
import { inspect } from "./schema.ts";
import { columnDiff } from "./diff.ts";
export type { Column } from "./policy.ts";
export async function createDemo() {
  const db = new PGlite();
  const seed = () =>
    db.exec(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
 CREATE TABLE teams(id integer PRIMARY KEY,name text,created_at timestamptz);
 CREATE TABLE users(id integer PRIMARY KEY,name text,email text,team_id integer);
 CREATE TABLE orders(id integer PRIMARY KEY, user_id integer REFERENCES users(id), amount numeric, status text);
 INSERT INTO users VALUES (1,'Mira','mira@example.org',1),(2,'Dev','dev@example.org',1),(3,'Kai','kai@example.org',2);
 INSERT INTO teams VALUES (1,'Design',now()),(2,'Robotics',now());
 INSERT INTO orders VALUES (1,1,30,'open'),(2,2,45,'open'),(3,1,35,'closed');`);
  await seed();
  let pending: string | undefined;
  const snapshot = () => inspect(async (sql) => (await db.query(sql)).rows);
  return {
    snapshot,
    columns: async () => (await snapshot()).columns,
    reset: async () => {
      pending = undefined;
      await seed();
    },
    async preview(raw: string) {
      pending = undefined;
      const change = plan(raw);
      const before = await snapshot();
      verify(change, before);
      const query = checkQuery(change);
      if (query) {
        const count = Number(
          (await db.query<{ conflicts: string }>(query)).rows[0].conflicts,
        );
        if (count) return { ...change, conflicts: count };
      }
      const preview = await db.transaction(async (tx) => {
        await tx.query(change.sql);
        const inside = await inspect(async (statement) => (await tx.query(statement)).rows);
        const diff = columnDiff(before, inside, change.table);
        const count = await tx.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM public." + quote(change.table),
        );
        await tx.rollback();
        return { rows: count.rows[0].count, diff };
      });
      if (JSON.stringify(await snapshot()) !== JSON.stringify(before))
        throw Error("The sandbox schema changed unexpectedly. Reset before reviewing.");
      pending = raw;
      return { ...change, ...preview, conflicts: 0 };
    },
    async decide(raw: string, apply: boolean) {
      const reviewed = pending;
      pending = undefined;
      if (!reviewed || reviewed !== raw)
        throw Error("SQL changed. Preview again before applying.");
      if (apply) await db.query(plan(raw).sql);
    },
    close: () => db.close(),
  };
}

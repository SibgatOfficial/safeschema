import { PGlite } from "@electric-sql/pglite";
import { plan } from "./policy.ts";
export type Column = {
  table_name: string;
  column_name: string;
  data_type: string;
};
const schema =
  "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position";
export async function createDemo() {
  const db = new PGlite();
  const reset = () =>
    db.exec(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
 CREATE TABLE users(id int PRIMARY KEY, name text, email text);
 CREATE TABLE teams(id int PRIMARY KEY, name text);
 INSERT INTO users VALUES (1,'Mira','mira@example.org'),(2,'Dev','dev@example.org'),(3,'Kai','kai@example.org');
 INSERT INTO teams VALUES (1,'Design'),(2,'Robotics');`);
  await reset();
  let pending: string | undefined;
  return {
    reset: async () => {
      pending = undefined;
      await reset();
    },
    columns: async () => (await db.query<Column>(schema)).rows,
    async preview(raw: string) {
      pending = undefined;
      const change = plan(raw);
      const rows = await db.transaction(async (tx) => {
        await tx.query(change.sql);
        const result = await tx.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM public."${change.table}"`,
        );
        await tx.rollback();
        return result.rows[0].count;
      });
      pending = raw;
      return { ...change, rows };
    },
    async decide(raw: string, apply: boolean) {
      const reviewed = pending;
      pending = undefined;
      if (!reviewed || reviewed !== raw)
        throw new Error("SQL changed. Preview again before applying.");
      if (apply) await db.query(plan(reviewed).sql);
    },
    close: () => db.close(),
  };
}

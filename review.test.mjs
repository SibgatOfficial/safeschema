import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApi } from "./src/api.ts";
import { PGlite } from "@electric-sql/pglite";
import { schemaQuery } from "./src/db.ts";
import { plan } from "./client/src/policy.ts";

test("only current proposals can be exported and the legacy API never writes", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec("CREATE TABLE users(id integer)");
  await db.exec("CREATE VIEW summary AS SELECT id FROM users");
  const token = randomUUID();
  let time = 0;
  const sql = "ALTER TABLE users ADD COLUMN city TEXT";
  const service = {
    columns: async () => (await db.query(schemaQuery)).rows,
    draft: async () => sql,
  };
  for (const exportsEnabled of [false, true]) {
    const server = createApi(service, token, exportsEnabled, () => time).listen(
      0,
      "127.0.0.1",
    );
    await once(server, "listening");
    t.after(() => server.close());
    const send = async (path, body, expected = 200, authorized = true) => {
      const response = await fetch(
        "http://127.0.0.1:" + server.address().port + "/" + path,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + (authorized ? token : ""),
          },
          body: JSON.stringify(body),
        },
      );
      const data = await response.json();
      assert.equal(response.status, expected, JSON.stringify(data));
      return data;
    };
    await send("start", { sql }, 401, false);
    await send("start", { sql: "DROP TABLE users" }, 422);
    await send(
      "start",
      { sql: "ALTER TABLE summary ADD COLUMN city TEXT" },
      422,
    );
    const review = await send("start", { prompt: "Add city" });
    assert.equal(review.interrupt.proposed_sql, sql);
    const yes = { thread_id: review.thread_id, approved: true };
    await send("resume", { ...yes, editedSql: sql }, 400);
    if (!exportsEnabled) await send("resume", yes, 403);
    assert.equal(
      (await send("resume", { ...yes, approved: false })).result,
      "Rejected",
    );
    await send("resume", yes, 409);
    const expired = await send("start", { sql });
    time += 600001;
    await send("resume", { ...yes, thread_id: expired.thread_id }, 409);
    assert.equal((await service.columns()).length, 1);
    if (exportsEnabled) {
      const fresh = await send("start", { sql });
      const apply = { ...yes, thread_id: fresh.thread_id };
      assert.equal((await send("resume", apply)).result, plan(sql).sql + ";");
      await send("resume", apply, 409);
      assert.equal((await service.columns()).length, 1);
      await send("start", { sql: "ALTER TABLE users ADD COLUMN id TEXT" }, 422);
    }
  }
});

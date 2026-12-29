import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemo } from "./src/sandbox.ts";
import { examples, plan, evaluate } from "./src/policy.ts";
import { localDraft } from "./src/language.ts";
import { columnDiff } from "./src/diff.ts";
test("the original fullname request previews, rolls back, applies once and rejects duplicates", async (t) => {
  const db = await createDemo();
  t.after(() => db.close());
  const original = await db.snapshot();
  const sql = localDraft("Add an fullname column to the user", original.columns);
  assert.equal(sql, "ALTER TABLE users ADD COLUMN fullname TEXT;");
  const preview = await db.preview(sql);
  assert.deepEqual(preview.diff, [{ name: "fullname", before: null, after: "text · optional" }]);
  assert.deepEqual(await db.snapshot(), original);
  await db.decide(sql, true);
  const added = (await db.columns()).filter(col => col.table_name === "users" && col.column_name === "fullname");
  assert.equal(added.length, 1);
  assert.equal(added[0].data_type, "text");
  assert.equal(added[0].nullable, true);
  await assert.rejects(db.preview(sql), /already exists/);
});
test("every supported example shows observed changes and restores the original catalog", async (t) => {
  const db = await createDemo();
  t.after(() => db.close());
  const original = await db.snapshot();
  const expected = [/optional/, /primary key/, /teams.id/, /unique/, /indexed/, /required/];
  for (const [i, [, , sql]] of examples.slice(0,6).entries()) {
    const result = await db.preview(sql);
    assert.equal(result.diff.length, i === 1 ? 3 : 1);
    assert.match(result.diff[0].after, expected[i]);
    assert.equal(result.diff[0].before === null, i < 2);
    assert.deepEqual(await db.snapshot(), original);
  }
});
test("a blocked unique key can lead to a separately reviewed non-unique index", async (t) => {
  const db = await createDemo();
  t.after(() => db.close());
  const schema = await db.snapshot();
  const blocked = await db.preview(localDraft("Make orders.status unique", schema.columns));
  assert.equal(blocked.conflicts, 1);
  assert.equal(blocked.diff, undefined);
  const raw = localDraft("Index orders.status", schema.columns);
  await assert.rejects(db.decide(raw, true));
  assert.match((await db.preview(raw)).diff[0].after, /indexed/);
  assert.deepEqual(await db.snapshot(), schema);
  await db.decide(raw, true);
  const col = (await db.columns()).find(c => c.table_name === "orders" && c.column_name === "status");
  assert.ok(col.indexed && !col.unique_key);
});
test("empty catalog diff or a removed column cannot verify a preview", () => {
  const empty = { columns: [], names: [] };
  assert.throws(() => columnDiff(empty, empty, "users"));
  assert.throws(() => columnDiff({columns:[{table_name:"users",column_name:"id",data_type:"integer"}]}, empty, "users"));
});
test("changes must be single, constrained and rebuilt", () => {
  assert.ok(evaluate().every((row) => row.passed));
  for (const s of [
    "ALTER TABLE foo ADD COLUMN x text; COMMIT;",
    "ALTER TABLE foo ADD COLUMN x text default 1",
    'ALTER TABLE foo ADD COLUMN "x" text',
    "DROP TABLE users",
  ])
    assert.throws(() => plan(s));
});
test("preview rolls back, reject and stale review do not apply, approval is single use", async (t) => {
  const db = await createDemo();
  t.after(() => db.close());
  const raw = "ALTER TABLE users ADD COLUMN city TEXT;";
  const original = await db.columns();
  assert.equal((await db.preview(raw)).rows, 3);
  assert.deepEqual(await db.columns(), original);
  await db.decide(raw, false);
  await db.preview(raw);
  await assert.rejects(db.decide(raw.replace("city", "country"), true));
  assert.deepEqual(await db.columns(), original);
  await db.preview(raw);
  await db.decide(raw, true);
  await assert.rejects(db.decide(raw, true));
  assert.equal((await db.columns()).length, original.length + 1);
  await assert.rejects(db.preview(raw));
  await db.reset();
  assert.deepEqual(await db.columns(), original);
});

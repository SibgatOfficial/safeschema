import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemo } from "./src/sandbox.ts";
import { plan, evaluate } from "./src/policy.ts";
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

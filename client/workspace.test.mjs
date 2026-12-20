import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { service } from "./server/service.ts";
import {
  inspectTransaction,
  readSchema,
  connection,
} from "./server/postgres.ts";
import { examples, plan, verify, Blocked } from "./src/policy.ts";
import { createDemo } from "./src/sandbox.ts";
import { localDraft } from "./src/language.ts";
process.env.WORKSPACE_KEY = randomBytes(32).toString("hex");
function accounts(remote) {
  const memory = new Map();
  const db = {
    async read(k) {
      return structuredClone(memory.get(k));
    },
    async write(k, data, tag) {
      assert.equal(memory.get(k)?.tag, tag);
      memory.set(k, {
        data: structuredClone(data),
        tag: String(Number(tag || 0) + 1),
      });
    },
  };
  const execute = service(db, remote);
  return () => {
    let cookie = "";
    return (op, extra = {}) =>
      execute({ op, ...extra }, cookie, "test", (s) => {
        cookie = s;
      });
  };
}
test("SQL grammar, local language model, sample preview and rollback", async (t) => {
  const db = await createDemo();
  t.after(() => db.close());
  const snapshot = await db.snapshot();
  for (const [, prompt, expected] of examples.slice(0, -1)) {
    const raw = localDraft(prompt, snapshot.columns);
    assert.equal(plan(raw).sql, plan(expected).sql);
    await db.preview(raw);
    assert.deepEqual(await db.snapshot(), snapshot);
  }
  assert.throws(
    () => localDraft("please delete the orders table", snapshot.columns),
    Blocked,
  );
  assert.throws(() =>
    verify(
      plan("ALTER TABLE users ADD FOREIGN KEY (name) REFERENCES teams (id)"),
      snapshot,
    ),
  );
  assert.throws(() =>
    verify(
      plan("ALTER TABLE users ADD FOREIGN KEY (name) REFERENCES teams (name)"),
      snapshot,
    ),
  );
  assert.throws(() => plan("create table a (id integer, id text)"));
  assert.throws(() =>
    plan("create index ix on orders (id); drop table orders"),
  );
  assert.match(
    localDraft("Make customer email addresses unique", [
      { table_name: "customers", column_name: "email" },
    ]),
    /customers ADD UNIQUE/,
  );
  assert.match(
    localDraft("Give each user a phone number", snapshot.columns),
    /users ADD COLUMN phone_number TEXT/,
  );
  for (const ambiguous of [
    "Add a required field to users",
    "Add the users column to products",
    "Add unique email to users",
  ])
    assert.throws(() => localDraft(ambiguous, snapshot.columns));
  const duplicate = localDraft("Make orders.status unique", snapshot.columns);
  assert.equal((await db.preview(duplicate)).conflicts, 1);
  await assert.rejects(db.decide(duplicate, true));
  await db.preview(examples[5][2]);
  await db.decide(examples[5][2], true);
  assert.equal(
    (await db.columns()).find(
      (c) => c.table_name === "users" && c.column_name === "name",
    ).nullable,
    false,
  );
});
test("private account isolation, schema drift, required checks, stale review and disconnect", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec(
    "CREATE TABLE users(id int PRIMARY KEY,email text,team_id int);CREATE TABLE teams(id int PRIMARY KEY);INSERT INTO users VALUES (1,'same',101),(2,'same',null),(3,null,null);",
  );
  const run = async (sql) => (await pg.query(sql)).rows;
  let unavailable = false;
  const remote = async (url, sql, confirm) => {
    if (confirm && unavailable) throw Error("timeout");
    return readSchema(run, sql, confirm);
  };
  const users = accounts(remote),
    alice = users(),
    bob = users();
  const user = "testuser",
    password = randomBytes(20).toString("hex");
  await alice("register", { user, password });
  await bob("register", { user: "testbob", password });
  const url = "postgres://reader:example@db.example.supabase.co:5432/example";
  const connected = await alice("connect", { url });
  assert.ok(!JSON.stringify(connected).includes("reader:"));
  const target = connected.connection.id,
    sql = "ALTER TABLE users ADD UNIQUE (email);";
  await alice("save", { sql, target });
  assert.equal((await bob("session")).history.length, 0);
  await assert.rejects(bob("schema", { target }));
  await assert.rejects(alice("check", { target, sql }));
  let rev = await alice("review", { target, sql });
  assert.equal(rev.count, null);
  const arg = () => ({
    target,
    sql,
    count: rev.count,
    proof: rev.proof,
    at: rev.at,
  });
  await assert.rejects(alice("export", { ...arg(), sql: "DROP TABLE users;" }));
  await assert.rejects(
    alice("export", {
      ...arg(),
      sql: "ALTER TABLE users ADD COLUMN city TEXT;",
    }),
  );
  rev = await alice("check", { target, sql, confirm: true });
  assert.equal(rev.count, 1);
  await assert.rejects(alice("export", arg()));
  rev = await alice("review", { target, sql });
  assert.equal(rev.blocked, true);
  await assert.rejects(alice("export", arg()));
  await pg.exec("delete from users where id=2");
  rev = await alice("check", { target, sql, confirm: true });
  assert.equal(rev.count, 0);
  const result = await alice("export", arg());
  assert.match(result.file, /UNIQUE/);
  assert.equal(result.history[0].state, "Exported");
  assert.equal(
    (
      await run(
        "select count(*) as n from pg_constraint where contype='u' and conrelid='users'::regclass",
      )
    )[0].n,
    0,
  );
  await pg.exec("alter table users add column city text");
  await assert.rejects(alice("export", arg()));
  for (const request of [
    "ALTER TABLE users ADD FOREIGN KEY (team_id) REFERENCES teams(id)",
    "ALTER TABLE users ALTER COLUMN email SET NOT NULL",
  ]) {
    assert.equal(
      (await alice("check", { target, sql: request, confirm: true })).count,
      1,
    );
  }
  unavailable = true;
  await assert.rejects(alice("check", { target, sql, confirm: true }));
  await alice("disconnect");
  await assert.rejects(alice("schema", { target }));
  await alice("logout");
  await assert.rejects(alice("save", { sql, target: "demo" }));
  assert.ok((await alice("login", { user, password })).history.length);
  await assert.rejects(bob("sampleExport", { sql: "DELETE FROM users" }));
});
test("only supported managed database hosts with TLS", () => {
  assert.throws(() => connection("postgres://dev:test@localhost:5432/sample"));
  assert.throws(() =>
    connection("postgres://dev:test@db.example.supabase.co:8000/sample"),
  );
  assert.equal(
    connection(
      "postgres://dev:test@db.example.supabase.co:5432/example?sslmode=disable",
    ).ssl.rejectUnauthorized,
    true,
  );
});

test("connected reader runs read-only checks and refuses owners and writers", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec(
    "create table users(id int primary key,email text); insert into users values (1,'same'),(2,'same'); create role app_reader; revoke create on schema public from public; grant usage on schema public to app_reader; grant select on users to app_reader;",
  );
  const sql = "ALTER TABLE users ADD UNIQUE (email)";
  const run = async (q) => (await pg.query(q)).rows;
  const inspect = async () => {
    try {
      return await inspectTransaction(run, sql, true);
    } finally {
      await run("ROLLBACK");
    }
  };
  await assert.rejects(inspect(), /dedicated reader/);
  await run("set role app_reader");
  const result = await inspect();
  assert.equal(result.conflicts, 1);
  assert.ok(!JSON.stringify(result).includes("same"));
  await pg.exec(
    "reset role; grant update(email) on users to app_reader; set role app_reader;",
  );
  await assert.rejects(inspect(), /dedicated reader/);
  await pg.exec(
    "reset role; revoke update(email),select on users from app_reader; set role app_reader;",
  );
  await assert.rejects(inspect());
});
test("provider consent, outage, quota and generated SQL guard", async (t) => {
  const env = { ...process.env };
  t.after(() => {
    for (const key of [
      "GROQ_API_KEY",
      "GROQ_MODEL",
      "DAILY_AI_REQUESTS",
      "AI_DAILY_CENTS",
      "AI_MAX_CENTS_PER_CALL",
    ]) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  });
  process.env.GROQ_API_KEY = "mock";
  process.env.GROQ_MODEL = "mock";
  process.env.DAILY_AI_REQUESTS = "30";
  process.env.AI_DAILY_CENTS = "10";
  process.env.AI_MAX_CENTS_PER_CALL = "5";
  const guest = accounts()();
  const args = { prompt: "Add a city to users", metadata: "users id integer" };
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("offline", { status: 503 }),
  );
  await assert.rejects(guest("draft", args), /Review/);
  args.consent = true;
  await assert.rejects(guest("draft", args), /unavailable/);
  mock.mock.mockImplementation(async () =>
    Response.json({ choices: [{ message: { content: "DROP TABLE users;" } }] }),
  );
  await assert.rejects(guest("draft", args), /remove data/);
  await assert.rejects(guest("draft", args), /limit/);
  assert.equal(mock.mock.callCount(), 2);
});

import { randomUUID } from "node:crypto";
import {
  accountPath,
  hash,
  limit,
  login,
  session,
  Notice,
  type Account,
  type Store,
} from "./storage.js";
import { connection, postgres } from "./postgres.js";
import {
  plan,
  verify,
  checkQuery,
  supported,
  type Snapshot,
} from "../src/policy.js";
// Reserve an operator-configured upper bound even for failed provider calls.
function allowance() {
  const requests = Number(process.env.DAILY_AI_REQUESTS);
  const budget = Number(process.env.AI_DAILY_CENTS);
  const reservation = Number(process.env.AI_MAX_CENTS_PER_CALL);
  if (
    ![requests, budget, reservation].every(
      (n) => Number.isSafeInteger(n) && n > 0,
    )
  )
    return 0;
  return Math.min(300, requests, Math.floor(budget / reservation));
}
const cloud = () =>
  Boolean(process.env.GROQ_MODEL && process.env.GROQ_API_KEY && allowance());
export function clean(a?: Account) {
  return {
    user: a?.user,
    connection: a?.connection
      ? { label: a.connection.label, id: a.connection.id }
      : null,
    history: a?.history ?? [],
    cloud: cloud(),
  };
}
export async function draft(prompt: string, metadata: string) {
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      signal: AbortSignal.timeout(15000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + process.env.GROQ_API_KEY,
      },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL,
        temperature: 0,
        max_tokens: 350,
        messages: [
          {
            role: "system",
            content:
              "Draft exactly one plain PostgreSQL statement. Only CREATE TABLE (simple columns with optional PRIMARY KEY or UNIQUE), ALTER TABLE ADD COLUMN nullable, CREATE INDEX on one column, ALTER TABLE ADD UNIQUE or ADD FOREIGN KEY REFERENCES, ALTER COLUMN SET NOT NULL. Types " +
              supported.join(", ") +
              ". Use lowercase unquoted identifiers. Never emit comments, explanations or changes outside this list. Return UNSUPPORTED if uncertain.",
          },
          { role: "user", content: JSON.stringify({ prompt, metadata }) },
        ],
      }),
    },
  );
  if (!response.ok)
    throw new Notice(
      "Cloud drafting unavailable. Use the local assistant or edit your SQL.",
      503,
    );
  const sql = (
    (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    }
  ).choices?.[0]?.message?.content;
  if (typeof sql !== "string" || sql.length > 4000)
    throw new Notice("No valid SQL was returned.");
  return sql.trim();
}

type Input = Record<string, unknown>;
function field(x: unknown, max = 4000) {
  if (typeof x !== "string" || !x.trim() || x.length > max)
    throw new Notice("Check the required fields and their lengths.");
  return x;
}
function validate(sql: string, s?: Snapshot) {
  try {
    const c = plan(sql);
    if (s) verify(c, s);
    return c;
  } catch (e) {
    throw new Notice((e as Error).message, 422);
  }
}
export function service(db: Store, remote: typeof postgres = postgres) {
  return async (
    input: Input,
    cookie: string,
    ip: string,
    setCookie: (value: string) => void,
  ): Promise<Record<string, unknown>> => {
    const op = input.op;
    if (op === "register" || op === "login") {
      await limit(db, "accounts", ip, 25, 500);
      const result = await login(
        db,
        field(input.user, 30).toLowerCase(),
        field(input.password, 128),
        op === "register",
      );
      setCookie(result.cookie);
      return clean(result.data);
    }
    const auth = await session(db, cookie);
    const account = auth?.data;
    if (op === "session") return clean(account);
    if (op === "draft") {
      if (!cloud())
        throw new Notice("Cloud drafting is off. Use local drafting.", 503);
      const prompt = field(input.prompt, 600);
      const meta = field(input.metadata, 3200);
      if (
        /postgres(ql)?:\/\/|password\s*[:=]/i.test(prompt + meta) ||
        !/^[-\w .\n]+$/.test(meta) ||
        input.consent !== true
      )
        throw new Notice("Review the schema details before sharing them.");
      await limit(
        db,
        "model",
        account?.user || ip,
        account ? 30 : 5,
        allowance(),
      );
      const sql = await draft(prompt, meta);
      validate(sql);
      return { sql };
    }
    const sql = typeof input.sql === "string" ? input.sql.trim() : "";
    if (op === "sampleExport") {
      const c = validate(sql);
      return {
        file:
          "-- Sample database only. Verify against the intended database before use.\n" +
          c.sql +
          ";\n",
      };
    }
    if (!account || !auth) throw new Notice("Please sign in again.", 401);
    const save = async () => {
      await db.write(accountPath(account.user), account, auth.tag);
      return clean(account);
    };
    if (op === "logout") {
      account.session = "";
      await save();
      setCookie("");
      return clean();
    }
    if (op === "connect") {
      const url = field(input.url, 1500);
      const conf = connection(url);
      const { schema } = await remote(url);
      delete account.blocked;
      account.connection = {
        url,
        label: conf.database + " · " + conf.host,
        id: randomUUID(),
      };
      return { ...(await save()), schema };
    }
    if (op === "disconnect") {
      delete account.connection;
      delete account.blocked;
      return save();
    }
    if (op === "delete") {
      account.history = account.history.filter(
        (entry) => entry.id !== input.id,
      );
      return save();
    }
    const add = (state: "Draft" | "Reviewed" | "Exported", note: string) => {
      if (/postgres(ql)?:\/\/|password\s*[:=]/i.test(sql))
        throw new Notice("Remove credentials before saving.");
      if (account.history.length >= 100)
        throw new Notice(
          "History is full. Delete an older entry before saving.",
        );
      account.history.unshift({
        id: randomUUID(),
        time: Date.now(),
        sql: field(sql),
        state,
        database:
          input.target === "demo"
            ? "Sample database"
            : account.connection!.label,
        note,
      });
    };
    if (op === "save" && input.target === "demo") {
      add("Draft", "Sandbox draft");
      return save();
    }
    const conn = account.connection;
    if (!conn || conn.id !== input.target)
      throw new Notice("Connection changed. Refresh your workspace.", 409);
    if (op === "save") {
      add("Draft", "Saved for later");
      return save();
    }
    if (op === "schema") return { schema: (await remote(conn.url)).schema };
    if (!["review", "check", "export"].includes(String(op)))
      throw new Notice("Unknown operation.");
    const change = validate(sql);
    const query = checkQuery(change);
    if (op === "check" && (!query || input.confirm !== true))
      throw new Notice("Confirm the data check first.");
    const result = await remote(conn.url, sql, op === "check");
    validate(sql, result.schema);
    const fingerprint = hash(
      JSON.stringify([account.user, conn.id, sql, result.schema]),
    );
    const conflictId = hash(conn.id + (query ?? change.sql));
    if (op === "check" && result.conflicts !== undefined) {
      const remaining = (account.blocked ?? []).filter(
        (key) => key !== conflictId,
      );
      account.blocked =
        result.conflicts > 0 ? [...remaining, conflictId] : remaining;
    }
    const now = Date.now();
    const proof = (count: number | undefined, at: number) =>
      hash(JSON.stringify([fingerprint, count ?? null, at]));
    if (op === "export") {
      const at = Number(input.at),
        count = input.count === null ? undefined : Number(input.count);
      if (
        !Number.isFinite(at) ||
        now - at > 300000 ||
        input.proof !== proof(count, at)
      )
        throw new Notice(
          "The review expired or changed. Review the SQL again.",
          409,
        );
      if (
        account.blocked?.includes(conflictId) ||
        (count !== undefined && count !== 0)
      )
        throw new Notice("Resolve conflicts and check again before exporting.");
      const warning =
        query && count === undefined
          ? "Needs data check. Run the verification query before applying."
          : "Schema checked. Verify on your target before applying.";
      add("Exported", warning);
      return {
        ...(await save()),
        file:
          "-- " +
          warning +
          "\n" +
          (query && count === undefined ? "-- " + query + ";\n" : "") +
          change.sql +
          ";\n",
      };
    }
    const count = result.conflicts;
    if (op === "check" && typeof count !== "number")
      throw new Notice("Count unavailable.");
    const blocked = !!account.blocked?.includes(conflictId);
    const note =
      blocked && count === undefined
        ? "Conflicts need a fresh check"
        : !query
          ? "Structure checked"
          : count === undefined
            ? "Needs data check"
            : count + (count === 1 ? " conflict" : " conflicts");
    add("Reviewed", note);
    return {
      ...(await save()),
      schema: result.schema,
      proof: proof(count, now),
      at: now,
      count: count ?? null,
      blocked,
    };
  };
}

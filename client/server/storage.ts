import { get, put } from "@vercel/blob";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
  scrypt,
} from "node:crypto";
import { promisify } from "node:util";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
export class Notice extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
const random = () => randomBytes(32).toString("hex");
const cache = join(homedir(), ".safeschema-dev");
let localKey = "";
export async function configure() {
  if (process.env.VERCEL || process.env.WORKSPACE_KEY || localKey) return;
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const path = join(cache, "key");
  try {
    await writeFile(path, random(), { flag: "wx", mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  localKey = await readFile(path, "utf8");
}
function key() {
  const env = process.env.WORKSPACE_KEY?.trim() || localKey;
  if (!/^[a-f0-9]{64}$/.test(env))
    throw new Notice("Workspace storage is not configured.", 503);
  return Buffer.from(env, "hex");
}
export const hash = (value: string) =>
  createHmac("sha256", key()).update(value).digest("hex");
function seal(value: unknown, path: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(path));
  const body = Buffer.concat([
    cipher.update(JSON.stringify(value)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}
function open(text: string, path: string) {
  const bytes = Buffer.from(text, "base64"),
    decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(path));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([
      decipher.update(bytes.subarray(28)),
      decipher.final(),
    ]).toString(),
  );
}
export interface Store {
  read<T>(path: string): Promise<{ data: T; tag: string } | null>;
  write(path: string, data: unknown, tag?: string): Promise<void>;
}
const conflict = () =>
  new Notice(
    "Workspace changed or username already in use. Refresh and try again.",
    409,
  );
export const store: Store = {
  async read<T>(path: string) {
    if (!process.env.VERCEL) {
      try {
        const text = await readFile(join(cache, path), "utf8");
        return { data: open(text, path) as T, tag: hash(text) };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw e;
      }
    }
    const blob = await get(path, { access: "private", useCache: false });
    if (!blob || blob.statusCode !== 200) return null;
    return {
      data: open(await new Response(blob.stream).text(), path) as T,
      tag: blob.blob.etag,
    };
  },
  async write(path, data, tag) {
    const content = seal(data, path);
    if (!process.env.VERCEL) {
      if (tag && (await store.read(path))?.tag !== tag) throw conflict();
      try {
        await writeFile(join(cache, path), content, {
          flag: tag ? "w" : "wx",
          mode: 0o600,
        });
        return;
      } catch {
        throw conflict();
      }
    }
    try {
      await put(path, content, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: !!tag,
        ifMatch: tag,
        contentType: "application/octet-stream",
        cacheControlMaxAge: 60,
      });
    } catch (e) {
      if (
        e instanceof Error &&
        /precondition|already exists|condition failed/i.test(e.message)
      )
        throw conflict();
      throw e;
    }
  },
};
export type RecordEntry = {
  id: string;
  sql: string;
  state: "Draft" | "Reviewed" | "Exported";
  time: number;
  database: string;
  note: string;
};
export type Account = {
  user: string;
  password: string;
  salt: string;
  session: string;
  expires: number;
  connection?: { url: string; label: string; id: string };
  history: RecordEntry[];
  blocked?: string[];
};
export const accountPath = (user: string) =>
  "workspace-" + hash("user:" + user);
export async function login(
  db: Store,
  user: string,
  password: string,
  create: boolean,
) {
  if (
    !/^[a-z][a-z0-9_-]{2,29}$/.test(user) ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  )
    throw new Notice(
      "Use a 3–30 character username starting with a letter and a 12–128 character password.",
    );
  const path = accountPath(user);
  const current = await db.read<Account>(path);
  const salt = current?.data.salt ?? random();
  const pwd = (await promisify(scrypt)(password, salt, 64)) as Buffer;
  if (create && current) throw conflict();
  if (
    !create &&
    (!current ||
      !timingSafeEqual(Buffer.from(current.data.password, "hex"), pwd))
  )
    throw new Notice("Incorrect username or password.", 401);
  const session = random();
  const data: Account = {
    ...(current?.data ?? {
      user,
      password: pwd.toString("hex"),
      salt,
      history: [],
    }),
    session: hash("session:" + session),
    expires: Date.now() + 86400000,
  };
  await db.write(path, data, current?.tag);
  return { cookie: user + "." + session, data };
}
export async function session(db: Store, cookie: string) {
  if (!/^[a-z][a-z0-9_-]{2,29}\.[a-f0-9]{64}$/.test(cookie)) return null;
  const [user, token] = cookie.split(".");
  const entry = await db.read<Account>(accountPath(user));
  return entry &&
    entry.data.expires > Date.now() &&
    entry.data.session === hash("session:" + token)
    ? entry
    : null;
}
export async function limit(
  db: Store,
  scope: string,
  identity: string,
  max: number,
  total: number,
) {
  const now = Date.now(),
    day = Math.floor(now / 86400000);
  const path = "limit-" + scope;
  const state = await db.read<{
    day: number;
    total: number;
    counts: Record<string, number>;
  }>(path);
  const values =
    state?.data.day === day
      ? state.data
      : { day, total: 0, counts: {} as Record<string, number> };
  const name = hash(scope + identity);
  if (values.total >= total || (values.counts[name] || 0) >= max)
    throw new Notice("Daily limit reached. Try again tomorrow.", 429);
  values.total++;
  values.counts[name] = (values.counts[name] || 0) + 1;
  await db.write(path, values, state?.tag);
}

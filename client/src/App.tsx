import { useEffect, useState } from "react";
import {
  ShieldCheck,
  Database,
  RotateCcw,
  ArrowRight,
  ArrowUpRight,
  Table2,
  CircleCheck,
  FileCode2,
} from "lucide-react";
import type { Column, createDemo } from "./sandbox";
import { evaluate, plan } from "./policy";
import "./App.css";

const api = import.meta.env.VITE_REVIEW_API;
const samples = {
  "Add a column": "ALTER TABLE users ADD COLUMN city TEXT;",
  "Add a flag": "ALTER TABLE teams ADD COLUMN archived BOOLEAN;",
  "Try a blocked change": "DROP TABLE users;",
};
let db: ReturnType<typeof createDemo> | undefined;
const demo = () => (db ??= import("./sandbox").then((m) => m.createDemo()));
type Review = ReturnType<typeof plan> & { id?: string; rows?: number };
export default function App() {
  const [tab, setTab] = useState("Review");
  const [sql, setSql] = useState(samples["Add a column"]);
  const [cols, setCols] = useState<Column[]>([]);
  const [pending, setPending] = useState<Review>();
  const [history, log] = useState<string[]>([]);
  const [results, report] = useState<ReturnType<typeof evaluate>>([]);
  const [token, key] = useState("");
  const [ask, setAsk] = useState("");
  const [writes, enable] = useState(!api);
  const [busy, setBusy] = useState(api ? "" : "Loading PostgreSQL…");
  const [notice, say] = useState("");
  const [error, fail] = useState("");
  useEffect(() => {
    if (!api)
      demo()
        .then((d) => d.columns())
        .then(setCols)
        .catch(() => fail("PostgreSQL failed to load. Refresh to retry."))
        .finally(() => setBusy(""));
  }, []);
  async function request(path: string, body?: object) {
    const response = await fetch(api + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(35000),
    });
    const result = await response.json();
    if (!response.ok)
      throw Error(result.error || "Review failed. Check your connection.");
    return result;
  }
  async function refresh() {
    if (!api) return setCols(await (await demo()).columns());
    const data = await request("/schema");
    setCols(data.schema);
    enable(data.writes);
  }
  function record(line: string) {
    log((h) =>
      [new Date().toLocaleTimeString() + "   " + line, ...h].slice(0, 60),
    );
  }
  function change(value: string) {
    setSql(value);
    setPending(undefined);
    fail("");
    say("");
  }
  async function run(message: string, task: () => Promise<void>) {
    setBusy(message);
    fail("");
    say("");
    setPending(undefined);
    try {
      await task();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Review failed";
      fail(msg);
      record(msg);
    } finally {
      setBusy("");
    }
  }
  function preview(ai = false) {
    return run(ai ? "Drafting SQL…" : "Checking change…", async () => {
      let review: Review;
      if (api) {
        const data = await request("/start", ai ? { prompt: ask } : { sql });
        const source = data.interrupt.proposed_sql;
        review = { ...plan(source), id: data.thread_id };
        setSql(source);
      } else review = await (await demo()).preview(sql);
      setPending(review);
      record("Previewed   " + review.sql);
    });
  }
  function decide(approved: boolean) {
    if (pending)
      void run("Saving decision…", async () => {
        if (api) await request("/resume", { thread_id: pending.id, approved });
        else await (await demo()).decide(sql, approved);
        const result = approved
          ? "Added " + pending.table + "." + pending.column
          : "Rejected. No changes made.";
        record(result + "   " + pending.sql);
        say(result);
        if (approved) await refresh();
      });
  }
  const tables = [...new Set(cols.map((col) => col.table_name))];
  return (
    <>
      <header>
        <div className="shell bar">
          <strong>
            <ShieldCheck />
            SafeSchema
          </strong>
          <nav>
            {["Review", "Checks", "History"].map((t) => (
              <button
                key={t}
                aria-pressed={t === tab}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </nav>
          <a
            href="https://github.com/SibgatOfficial/safeschema"
            target="_blank"
            rel="noreferrer"
          >
            GitHub <ArrowUpRight />
          </a>
        </div>
      </header>
      <main className="shell">
        <section className="hero">
          <small>{api ? "Private connection" : "PostgreSQL sandbox"}</small>
          <h1>Migration review</h1>
          <p>
            {api
              ? "Check a proposed column against your database schema."
              : "Test a change in your browser. Refresh to restore the sample tables."}
          </p>
          <svg viewBox="0 0 340 180" fill="none" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <path
                key={i}
                transform={`translate(0 ${i * 26})`}
                d="M0 84 146 7 Q160 0 174 7 L340 94"
                stroke="#91c4ff"
                opacity=".28"
              />
            ))}
            {[64, 32, 0].map((i) => (
              <g key={i} transform={`translate(0 ${i})`}>
                <path d="M77 51v16l86 43 85-43V51" fill="#638bfa" />
                <path
                  d="m77 51 86-43 85 43-85 43z"
                  fill={i ? "#b6cbff" : "#f2f6ff"}
                />
                <path d="M163 94v16l85-43V51" fill="#365dd6" />
              </g>
            ))}
            <path
              d="M237 62q25 16 49 16v28q0 36-49 59-48-23-48-59V78q24 0 48-16Z"
              fill="#55e5ce"
              stroke="#dcfff8"
              strokeWidth="4"
            />
            <path
              d="m217 111 14 13 27-29"
              stroke="#153569"
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </section>

        {tab === "Review" ? (
          <div className="layout">
            <aside className="panel">
              <div className="row">
                <h2>
                  <Database />
                  Schema
                </h2>
                <button
                  aria-label={api ? "Refresh schema" : "Reset sandbox"}
                  title={api ? "Refresh schema" : "Reset sandbox"}
                  disabled={!!busy}
                  onClick={() =>
                    run("Refreshing…", async () => {
                      if (!api) {
                        await (await demo()).reset();
                        record("Reset sample tables");
                        say("Sample tables restored.");
                      }
                      await refresh();
                    })
                  }
                >
                  <RotateCcw />
                </button>
              </div>
              {api && (
                <>
                  <input
                    type="password"
                    placeholder="Local token"
                    aria-label="Local token"
                    value={token}
                    disabled={!!busy}
                    onChange={(e) => {
                      key(e.target.value);
                      setCols([]);
                      setPending(undefined);
                      enable(false);
                    }}
                  />
                  <button
                    disabled={!!busy || !token}
                    onClick={() => run("Connecting…", refresh)}
                  >
                    Connect
                  </button>
                </>
              )}
              {!tables.length && <p>{busy || "No tables loaded."}</p>}
              {tables.map((table) => (
                <section key={table}>
                  <h3>
                    <Table2 />
                    {table}
                  </h3>
                  {cols
                    .filter((c) => c.table_name === table)
                    .map((c) => (
                      <div key={c.column_name} className="column">
                        {c.column_name}
                        <code>{c.data_type}</code>
                      </div>
                    ))}
                  {pending?.table === table && (
                    <div className="column addition">
                      + {pending.column}
                      <code>{pending.type}</code>
                    </div>
                  )}
                </section>
              ))}
            </aside>
            <section className="panel editor">
              <h2>
                <FileCode2 />
                Proposed change
              </h2>
              {api && (
                <div className="buttons">
                  <input
                    placeholder="Describe a new column for Groq"
                    aria-label="Request"
                    disabled={!!busy}
                    value={ask}
                    onChange={(e) => {
                      setAsk(e.target.value);
                      setPending(undefined);
                    }}
                  />
                  <button
                    onClick={() => preview(true)}
                    disabled={!ask.trim() || !!busy || !cols.length}
                  >
                    Draft with AI
                  </button>
                </div>
              )}
              <p>
                Try adding one nullable column. Changes that remove data are
                blocked.
              </p>
              <div className="examples">
                {Object.entries(samples).map(([name, v]) => (
                  <button
                    disabled={!!busy}
                    key={name}
                    onClick={() => change(v)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div className="source">
                <label htmlFor="query">migration.sql</label>
                <textarea
                  id="query"
                  disabled={!!busy}
                  spellCheck={false}
                  value={sql}
                  onChange={(e) => change(e.target.value)}
                />
              </div>
              <div aria-live="polite">
                {error && (
                  <p role="alert" className="error">
                    {error}
                  </p>
                )}
                {notice && <p className="notice">{notice}</p>}
              </div>
              {pending ? (
                <>
                  <div className="preview">
                    <h3>
                      <CircleCheck />
                      {api ? "Schema checks passed" : "Dry run passed"}
                    </h3>
                    <code>{pending.sql}</code>
                    <p>
                      {api
                        ? "Only table and column metadata were checked."
                        : `Preview rolled back. The new column will be NULL for ${pending.rows} existing rows.`}{" "}
                      {!writes && "Writes disabled."}
                    </p>
                  </div>
                  <div className="buttons">
                    <button onClick={() => decide(false)}>Reject</button>
                    <button
                      className="primary"
                      disabled={!writes}
                      onClick={() => decide(true)}
                    >
                      {api ? "Apply to database" : "Apply to sandbox"}{" "}
                      <ArrowRight />
                    </button>
                  </div>
                </>
              ) : (
                <div className="buttons">
                  <button
                    className="primary"
                    disabled={!sql.trim() || !!busy || !cols.length}
                    onClick={() => preview()}
                  >
                    {busy || "Preview change"}
                    <ArrowRight />
                  </button>
                </div>
              )}
            </section>
          </div>
        ) : tab === "Checks" ? (
          <section className="panel">
            <h2>Policy checks</h2>
            <p>
              Run six examples through the SQL rules without changing the
              database.
            </p>
            <button className="primary" onClick={() => report(evaluate())}>
              Run checks
            </button>
            {!!results.length && (
              <h3>
                {results.filter((c) => c.passed).length} of {results.length}{" "}
                passed
              </h3>
            )}
            {results.map((c) => (
              <div className="event" key={c.name}>
                <b>
                  {c.passed ? "Pass" : "Fail"} · {c.name}
                </b>{" "}
                · {c.allowed ? "Allowed" : "Blocked"}
                <br />
                <code>{c.sql}</code>
              </div>
            ))}
          </section>
        ) : (
          <section className="panel">
            <h2>Session history</h2>
            <p>Last 60 actions in this tab. Refreshing clears this list.</p>
            {history.length
              ? history.map((line, i) => (
                  <div className="event" key={i}>
                    <code>{line}</code>
                  </div>
                ))
              : "Preview a change to start the log."}
          </section>
        )}
      </main>
    </>
  );
}

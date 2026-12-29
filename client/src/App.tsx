import { Fragment, useEffect, useState, useRef } from "react";
import {
  Sparkles,
  ArrowUpRight,
  GitBranch,
  Database,
  History,
  TableProperties,
  CircleHelp,
  ChevronDown,
  Moon,
  Sun,
  Search,
  RotateCcw,
  ChevronRight,
  FileCode2,
  Check,
  Copy,
  ArrowRight,
  X,
  Trash2,
  ShieldCheck,
  Save,
  Plus,
  LogOut,
  Menu,
  LockKeyhole,
  TriangleAlert,
  LoaderCircle,
  PanelLeft,
  Plug,
  CodeXml,
} from "lucide-react";
import { Brand, Landscape } from "./Artwork";
import { Schema, Modal, Result, type Review } from "./ui";
import {
  examples,
  plan,
  verify,
  evaluate,
  Blocked,
  type Snapshot,
} from "./policy";
import { localDraft } from "./language";
import type { createDemo } from "./sandbox";
import "./App.css";

type Entry = {
  id: string;
  sql: string;
  state: string;
  database: string;
  time: number;
  note: string;
};
type Profile = {
  user?: string;
  connection?: { id: string; label: string } | null;
  history: Entry[];
  cloud?: boolean;
};
type Reply = Profile & {
  schema: Snapshot;
  proof: string;
  blocked?: boolean;
  at: number;
  count: number | null;
  file: string;
  sql: string;
};
const pages = [
  ["Studio", CodeXml],
  ["Schema map", GitBranch],
  ["History", History],
  ["Connections", Plug],
  ["Policy checks", ShieldCheck],
] as const;
let ready: ReturnType<typeof createDemo> | undefined;
function database() {
  return (ready ??= import("./sandbox")
    .then((m) => m.createDemo())
    .catch((e) => {
      ready = undefined;
      throw e;
    }));
}
async function request(op: string, body: object = {}): Promise<Reply> {
  const response = await fetch("/api/workspace", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-SafeSchema": "1" },
    body: JSON.stringify({ op, ...body }),
    signal: AbortSignal.timeout(24000),
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error(
      "Workspace service unavailable. Local drafting and previews still work.",
    );
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Please retry.");
  return data;
}
function download(file: string, table: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([file], { type: "text/plain" }));
  a.download = table + "-migration.sql";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const empty: Snapshot = { columns: [], names: [] };
export default function App() {
  const [profile, setProfile] = useState<Profile>({ history: [] });
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem("safeschema.theme") === "dark";
    } catch {
      return false;
    }
  });
  const [historySearch, searchHistory] = useState("");
  const menuButton = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const gutter = useRef<HTMLSpanElement>(null);
  const [draftTable, setDraftTable] = useState("");
  const [schema, setSchema] = useState(empty);
  const [page, go] = useState("Studio"),
    [dialog, show] = useState(""),
    [menu, open] = useState(false);
  const [prompt, ask] = useState<string>(examples[0][1]),
    [sql, edit] = useState("");
  const [target, setTarget] = useState("demo"),
    demo = target === "demo";
  const [review, setReview] = useState<Review>();
  const [busy, wait] = useState(""),
    [error, fail] = useState(""),
    [notice, say] = useState("");
  const [guest, log] = useState<Entry[]>([]),
    [checks, setChecks] = useState<ReturnType<typeof evaluate>>([]);
  const [warning, block] = useState(false),
    [copied, copy] = useState(false);
  const [loading, load] = useState(true);
  const editor = useRef<HTMLTextAreaElement>(null);
  const generated = useRef(false);
  const history = profile.user
    ? [...guest, ...profile.history].sort((a, b) => b.time - a.time)
    : guest;
  const entries = history.filter((entry) =>
    [entry.note, entry.sql, entry.database, entry.state].some((value) =>
      value.toLowerCase().includes(historySearch.trim().toLowerCase()),
    ),
  );
  const mentioned = new Set(
    prompt.toLowerCase().match(/[a-z][a-z0-9_]*/g) ?? [],
  );
  const metadata =
    schema.columns
      .filter(
        (c) =>
          mentioned.has(c.table_name) ||
          (c.table_name.endsWith("s") &&
            mentioned.has(c.table_name.slice(0, -1))),
      )
      .map((c) =>
        [c.table_name, c.column_name, c.data_type, c.reference || ""].join(" "),
      )
      .join("\n") || "No matching tables";
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try {
      localStorage.setItem("safeschema.theme", dark ? "dark" : "light");
    } catch {
      // Theme changes still work in a tab with storage disabled.
    }
  }, [dark]);
  useEffect(() => {
    if (error || notice) feedback.current?.scrollIntoView({ block: "nearest" });
  }, [error, notice]);
  useEffect(() => {
    if (!menu) return;
    const desktop = window.matchMedia("(min-width: 961px)");
    function dismiss() {
      open(false);
      menuButton.current?.focus();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") dismiss();
    }
    desktop.addEventListener("change", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      desktop.removeEventListener("change", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);
  useEffect(() => {
    let current = true;
    database()
      .then((db) => db.snapshot())
      .then((s) => {
        if (current) setSchema(s);
      })
      .catch(() => {
        if (current) fail("Sandbox failed to start. Use Reset to retry.");
      })
      .finally(() => {
        if (current) load(false);
      });
    request("session")
      .then((v) => {
        if (current) setProfile(v);
      })
      .catch(() => {
        if (current) say("Offline workspace · sample data only");
      });
    return () => {
      current = false;
    };
  }, []);
  function clear() {
    say("");
    fail("");
    block(false);
    copy(false);
  }
  function invalidate() {
    clear();
    setReview(undefined);
  }
  function change(text: string) {
    generated.current = false;
    setDraftTable("");
    invalidate();
    edit(text);
  }
  function navigate(p: string) {
    clear();
    open(false);
    searchHistory("");
    go(p);
    window.scrollTo(0, 0);
  }
  function modal(d: string) {
    clear();
    open(false);
    show(d);
  }
  function record(state: string, note: string) {
    log((h) =>
      [
        {
          id: crypto.randomUUID(),
          state,
          note,
          time: Date.now(),
          sql,
          database: "Sample database",
        },
        ...h,
      ].slice(0, 60),
    );
  }
  async function work(message: string, fn: () => Promise<void>) {
    if (busy) return;
    clear();
    wait(message);
    try {
      await fn();
    } catch (e) {
      block(e instanceof Blocked);
      fail(e instanceof Error ? e.message : "Please try again.");
    } finally {
      wait("");
    }
  }
  function switchTo(id: string, s: Snapshot) {
    setTarget(id);
    setDraftTable("");
    setSchema(s);
    setReview(undefined);
    edit("");
    ask(id === "demo" ? examples[0][1] : "");
    go("Studio");
    show("");
    open(false);
  }
  async function sample(reset = false) {
    const db = await database();
    if (reset) await db.reset();
    switchTo("demo", await db.snapshot());
  }
  function choose(value: string) {
    invalidate();
    setDraftTable("");
    if (generated.current) edit("");
    generated.current = false;
    ask(value);
  }
  function example(value: string) {
    choose(value);
    edit("");
    return draft(false, value);
  }
  function draft(cloud = false, requestText = prompt) {
    return work("Drafting SQL", async () => {
      setReview(undefined);
      if (generated.current) edit("");
      generated.current = false;
      if (cloud) show("");
      const raw = cloud
        ? (await request("draft", { prompt, metadata, consent: true })).sql
        : localDraft(requestText, schema.columns);
      const c = plan(raw);
      generated.current = true;
      edit(raw);
      verify(c, schema);
    setDraftTable(c.table);
    say(
      c.kind === "column"
        ? `Drafted ${c.table}.${c.column} as optional ${c.type.toLowerCase()}. Review the SQL below.`
        : (cloud ? "Groq" : "Local assistant") + " drafted a change. Review the SQL below.",
    );
    requestAnimationFrame(() => {
      editor.current?.focus({ preventScroll: true });
      editor.current?.closest(".editor")?.scrollIntoView({ block: "nearest" });
    });
    });
  }
  function act(action: string) {
    return work(
      (
        {
          review: "Checking change",
          apply: "Applying to sandbox",
          check: "Counting conflicts",
          export: "Preparing SQL",
          save: "Saving draft",
          reject: "Rejecting",
        } as Record<string, string>
      )[action],
      async () => {
        const args = { target, sql };
        if (action === "save") {
          if (!profile.user) return modal("Sign in");
          setProfile(await request("save", args));
          say("Draft saved to history.");
          return;
        }
        if (action === "review" || action === "check") {
          if (action === "review") setReview(undefined);
          else if (review?.count != null)
            setReview({
              change: review.change,
              blocked: review.blocked || !!review.count,
            });
          const c = plan(sql);
          if (demo) {
            const result = await (await database()).preview(sql);
            if (!("rows" in result)) {
              setReview({
                change: result,
                count: result.conflicts,
                blocked: true,
              });
              record("Blocked", "Sample data conflicts");
              return;
            }
            setReview({ change: result, rows: result.rows, diff: result.diff });
            record("Reviewed", "Rollback verified · " + result.diff.map(d => result.table + "." + d.name).join(", "));
          } else {
            const data = await request(action, {
              ...args,
              confirm: action === "check",
            });
            setProfile(data);
            setSchema(data.schema);
            setReview({
              change: c,
              proof: data.proof,
              at: data.at,
              count: data.count,
              blocked: data.blocked,
            });
          }
          return;
        }
        if (!review) return;
        if (review.blocked || review.count) {
          if (action === "reject") {
            setReview(undefined);
            say("Review closed. No change made.");
          }
          return;
        }
        if (action === "export") {
          const result = await request(demo ? "sampleExport" : "export", {
            ...args,
            proof: review.proof,
            count: review.count,
            at: review.at,
          });
          download(result.file, review.change.table);
          if (!demo) setProfile(result);
          else record("Exported", "Sample SQL");
          say("SQL file prepared. No connected database was changed.");
          return;
        }
        if (demo) {
          const db = await database();
          await db.decide(sql, action === "apply");
          setSchema(await db.snapshot());
          record(
            action === "apply" ? "Applied" : "Rejected",
            "Sample database only",
          );
        }
        setReview(undefined);
        say(
          action === "apply"
            ? "Applied to sample tables in this tab."
            : "Review closed. No change made.",
        );
      },
    );
  }
  function submit(form: HTMLFormElement) {
    const data = Object.fromEntries(new FormData(form));
    const connect = dialog === "Connect PostgreSQL";
    void work(connect ? "Verifying access" : "Opening workspace", async () => {
      const result = await request(
        connect ? "connect" : dialog === "Sign in" ? "login" : "register",
        data,
      );
      setProfile(result);
      if (connect) switchTo(result.connection!.id, result.schema);
      show("");
      say(
        connect
          ? "Read-only connection verified."
          : "Signed in as " + result.user + ".",
      );
    });
  }
  const disabled = !!busy || loading;
  const dbName = demo
    ? "Sample database"
    : profile.connection?.label.split(" · ")[0];
  const alerts = (
    <div className="feedback" ref={feedback} aria-live="polite">
      {error && (
        <div role="alert" className="alert">
          <TriangleAlert />
          <div>
            {warning && <strong>Blocked by policy</strong>}
            {error}
          </div>
        </div>
      )}
      {notice && (
        <div className="success">
          <Check />
          {notice}
        </div>
      )}
      {busy && (
        <div className="working">
          <LoaderCircle />
          {busy}…
        </div>
      )}
    </div>
  );
  return (
    <div className="app">
      <header>
        <button
          ref={menuButton}
          className="ghost mobile"
          aria-label="Toggle navigation"
          aria-controls="sidebar"
          aria-expanded={menu}
          onClick={() => open(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
        <Brand />
        <span className="crumb">
          Workspace <ChevronRight />
          <b>{page === "Studio" ? "Migration studio" : page}</b>
        </span>
        <div className="right" inert={menu}>
          <button
            className="dbpicker"
            disabled={disabled}
            onClick={() => navigate("Connections")}
            title="Open database connections"
          >
            <span className={loading ? "dot pending" : "dot"} />
            <span>{dbName}</span>
            <ChevronDown />
          </button>
          <button
            className="ghost icon"
            title={dark ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button
            className="ghost icon docs"
            onClick={() => modal("Quick guide")}
            aria-label="Quick guide"
            title="Quick guide"
          >
            <CircleHelp />
          </button>
          {profile.user ? (
            <button
              className="account"
              title="Sign out"
              aria-label={"Sign out of " + profile.user}
              disabled={disabled}
              onClick={() =>
                work("Signing out", async () => {
                  setProfile(await request("logout"));
                  log([]);
                  await sample(true);
                })
              }
            >
              <span>{profile.user}</span>
              <LogOut />
            </button>
          ) : (
            <button className="primary sign-in" onClick={() => modal("Sign in")}>
              Sign in <ArrowUpRight />
            </button>
          )}
        </div>
      </header>
      {menu && <div className="scrim" aria-hidden="true" onClick={() => open(false)} />}
      <aside id="sidebar" className={menu ? "open" : ""}>
        <nav aria-label="Main navigation">
          <small className="cap">Workspace</small>
          {pages.map(([title, Icon]) => (
            <Fragment key={title}>
              {title === "Connections" && <small className="cap">Manage</small>}
              <button
                disabled={!!busy}
                aria-current={page === title ? "page" : undefined}
                onClick={() => navigate(title)}
              >
                <Icon />
                {title}
                {title === "History" && history.length > 0 && (
                  <small>{history.length}</small>
                )}
              </button>
            </Fragment>
          ))}
          <button className="mobile" onClick={() => modal("Quick guide")}>
            <CircleHelp /> Quick guide
          </button>
        </nav>
        <div className="sidebottom">
          <div className="privacy">
            <LockKeyhole />
            <b>{demo ? "Private sandbox" : "Read-only mode"}</b>
            <p>
              {demo
                ? "Sample changes stay in this tab and reset on refresh."
                : "Export SQL for your own deployment process."}
            </p>
          </div>
          <a
            href="https://github.com/SibgatOfficial/safeschema"
            target="_blank"
            rel="noreferrer"
          >
            <CodeXml />
            Source code
            <ArrowUpRight />
          </a>
        </div>
      </aside>
      <main inert={menu}>
        <div className="wrap">
          {page === "Studio" ? (
            <>
              <div className="pageTitle">
                <div>
                  <h1>Migration studio</h1>
                  <p>{demo
                    ? "Draft SQL and test it on sample data in your browser."
                    : "Review your change and export SQL. Your database stays read-only."}</p>
                </div>
                {demo && (
                  <button className="reset-sample" aria-label="Reset sandbox" title="Reset sandbox" disabled={disabled} onClick={() => modal("Reset sandbox")}>
                    <RotateCcw /> <span>Reset sandbox</span>
                  </button>
                )}
              </div>
              <div className="panes">
                <div className="draft-column">
                  <section className="composer card">
                    <label htmlFor="prompt">
                      <Sparkles />
                      Describe your change
                    </label>
                    <textarea
                      disabled={!!busy}
                      id="prompt"
                      aria-keyshortcuts="Control+Enter Meta+Enter"
                      value={prompt}
                      maxLength={600}
                      placeholder="Add an optional city column to users…"
                      onChange={(e) => choose(e.target.value)}
                      onKeyDown={(e) => {
                        if (
                          !disabled && e.key === "Enter" &&
                          (e.ctrlKey || e.metaKey) &&
                          prompt.trim()
                        )
                          void draft();
                      }}
                    />
                    <div className="row">
                      <button
                        className="ghost engine"
                        onClick={() => modal("Quick guide")}
                      >
                        <span className="dot" />
                        Local assistant
                      </button>
                      <div className="right">
                        {profile.cloud && (
                          <button
                            disabled={disabled || !prompt.trim()}
                            onClick={() => modal("Cloud draft")}
                          >
                            Use Groq
                          </button>
                        )}
                        <button
                          disabled={disabled || !prompt.trim()}
                          className="primary"
                          title="Draft SQL (Ctrl or ⌘ + Enter)"
                          onClick={() => draft()}
                        >
                          Draft SQL
                          {busy === "Drafting SQL" ? <LoaderCircle className="spin" /> : <ArrowRight />}
                        </button>
                      </div>
                    </div>
                  </section>
                  <div className="examples">
                    <span>Try</span>
                    {examples.slice(0, 4).map(([title, value], index) => (
                      <button
                        disabled={disabled}
                        aria-label={title}
                        key={title}
                        onClick={() => example(value)}
                      >
                        {["Add column", "New table"][index] ?? title}
                      </button>
                    ))}
                    <button
                      className="danger"
                      disabled={disabled}
                      onClick={() => example(examples[6][1])}
                    >
                      Test guard
                    </button>
                    {demo && (
                      <button
                        disabled={disabled}
                        aria-label="Try duplicates"
                        onClick={() => example("Make orders.status unique")}
                      >
                        Duplicates
                      </button>
                    )}
                  </div>
                  {!dialog && alerts}
                  <section className="card editor">
                    <div className="row">
                      <h2>
                        <FileCode2 />
                        SQL editor
                      </h2>
                      <div className="right">
                        <button
                          className="ghost"
                          disabled={disabled || !sql}
                          onClick={() => act("save")}
                          title="Save draft"
                        >
                          <Save />
                          Save
                        </button>
                        <button
                          className="ghost"
                          disabled={
                            !review ||
                            review.blocked ||
                            !!review.count ||
                            (!demo && !review.proof) ||
                            disabled
                          }
                          aria-label="Copy reviewed SQL"
                          title="Copy reviewed SQL"
                          onClick={() =>
                            work("Copying", async () => {
                              await navigator.clipboard.writeText(
                                review!.change.sql + ";",
                              );
                              copy(true);
                            })
                          }
                        >
                          {copied ? <Check /> : <Copy />}
                        </button>
                      </div>
                    </div>
                    <div className="code">
                      <span ref={gutter} aria-hidden="true">
                        {Array.from(
                          { length: Math.max(4, sql.split("\n").length) },
                          (_, i) => i + 1,
                        ).join("\n")}
                      </span>
                      <textarea
                        aria-label="SQL editor"
                        ref={editor}
                        spellCheck={false}
                        disabled={!!busy}
                        maxLength={4000}
                        placeholder="Draft a change above or write SQL here…"
                        value={sql}
                        onChange={(e) => change(e.target.value)}
                        onScroll={(e) => {
                          if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
                        }}
                      />
                    </div>
                    <div className="row foot">
                      <small>PostgreSQL · public</small>
                      <button
                        className="primary"
                        disabled={!sql.trim() || disabled}
                        onClick={() => act("review")}
                      >
                        Review SQL
                        <ArrowRight />
                      </button>
                    </div>
                    {review && (
                      <Result
                        review={review}
                        demo={demo}
                        act={act}
                        busy={!!busy}
                        suggestIndex={demo && review.blocked && review.change.kind === "unique" &&
                          !schema.columns.some(col => col.table_name === review.change.table &&
                            col.column_name === review.change.column && col.indexed)
                          ? () => example("Index " + review.change.table + "." + review.change.column)
                          : undefined}
                      />
                    )}
                  </section>
                </div>
                <div className="explorer">
                  {loading ? (
                    <div className="card loading" role="status">
                      <LoaderCircle className="spin" /> Starting PostgreSQL…
                    </div>
                  ) : (
                    <Schema
                      key={target + ":" + (review?.change.table ?? draftTable)}
                      schema={schema}
                      review={review}
                      activeTable={review?.change.table ?? draftTable}
                    />
                  )}
                  <div className="row subtle">
                    <button
                      disabled={disabled}
                      className="ghost"
                      onClick={() => navigate("Schema map")}
                    >
                      <TableProperties />
                      Open schema map <ArrowUpRight />
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="pageTitle">
                <div>
                  <h1>{page}</h1>
                  <p>
                    {page === "Schema map" && "Explore the public tables and relationships in " + dbName + "."}
                    {page === "History" && (profile.user
                      ? "Find your saved drafts, connected reviews and sample runs from this session."
                      : "Sample runs stay in this tab. Sign in to save drafts across sessions.")}
                    {page === "Connections" && "Choose a sandbox or connect a read-only PostgreSQL database."}
                    {page === "Policy checks" && "See which changes SafeSchema allows and which ones it blocks."}
                  </p>
                </div>
                <button disabled={disabled} onClick={() => navigate("Studio")}>
                  <PanelLeft />
                  Studio
                </button>
              </div>
              {!dialog && alerts}

              {page === "Schema map" && <Schema schema={schema} expanded />}
              {page === "History" && (
                <section className="card">
                  {!history.length ? (
                    <div className="empty">
                      <Landscape />
                      <h2>No migrations yet</h2>
                      <p>Review your first change in the studio to see it here.</p>
                      <button className="primary" onClick={() => navigate("Studio")}>
                        Draft your first migration <ArrowRight />
                      </button>
                    </div>
                  ) : (
                    <div className="row history-tools">
                      <h2>Migration history <span className="badge">{entries.length}</span></h2>
                      <label className="search">
                        <Search />
                        <input
                          type="search"
                          aria-label="Search history"
                          placeholder="Search SQL, status or database"
                          value={historySearch}
                          onChange={e => searchHistory(e.target.value)}
                        />
                      </label>
                    </div>
                  )}
                  {history.length > 0 && !entries.length && (
                    <div className="empty" role="status">
                      <h2>No matching changes</h2>
                      <button onClick={() => searchHistory("")}>Clear search</button>
                    </div>
                  )}
                  {entries.map((entry) => (
                    <article key={entry.id}>
                      <div className="row">
                        <div className="record"><b>{entry.state}</b>{entry.note}</div>
                        <small>{new Date(entry.time).toLocaleString()}</small>
                      </div>
                      <p>{entry.database}</p>
                      <pre>{entry.sql}</pre>
                      <div className="actions">
                        <button
                          disabled={disabled}
                          onClick={() => {
                            change(entry.sql);
                            ask("");
                            navigate("Studio");
                            say(
                              "Draft reopened for " +
                                dbName +
                                ". Review again before export.",
                            );
                          }}
                        >
                          Open in editor
                        </button>
                        <button
                          disabled={disabled}
                          aria-label="Delete entry"
                          onClick={() =>
                            work("Deleting", async () => {
                              if (guest.some((x) => x.id === entry.id))
                                log(guest.filter((x) => x.id !== entry.id));
                              else
                                setProfile(
                                  await request("delete", { id: entry.id }),
                                );
                            })
                          }
                        >
                          <Trash2 />
                        </button>
                      </div>
                    </article>
                  ))}
                </section>
              )}
              {page === "Connections" && (
                <section className="card">
                  <h2>
                    <Database />
                    PostgreSQL connections
                  </h2>
                  <p>
                    The sandbox runs locally. Connect one read-only database to
                    review your own public tables and export SQL.
                  </p>
                  <article className="row">
                    <div>
                      <b>Sample database</b>
                      <p>Temporary · in browser</p>
                    </div>
                    <button
                        disabled={disabled}
                        onClick={() => demo ? navigate("Studio") : work("Opening", () => sample())}
                      >
                        {demo ? "Return to sample" : "Use sample"}
                    </button>
                  </article>
                  {profile.connection ? (
                    <article>
                      <b>{profile.connection.label}</b>
                      <p>Encrypted connection · read only</p>
                      <div className="actions">
                        <button
                          disabled={disabled}
                          onClick={() => modal("Disconnect database")}
                        >
                          Disconnect
                        </button>
                        <button
                          className="primary"
                          disabled={disabled}
                          onClick={() =>
                            work("Checking schema", async () => {
                              const id = profile.connection!.id;
                              switchTo(
                                id,
                                (await request("schema", { target: id }))
                                  .schema,
                              );
                            })
                          }
                        >
                          Open database
                        </button>
                      </div>
                    </article>
                  ) : (
                    <button
                      className="primary"
                      disabled={disabled}
                      onClick={() =>
                        modal(profile.user ? "Connect PostgreSQL" : "Sign in")
                      }
                    >
                      <Plus />
                      {profile.user
                        ? "Connect PostgreSQL"
                        : "Sign in to connect"}
                    </button>
                  )}
                </section>
              )}
              {page === "Policy checks" && (
                <section className="card">
                  <h2>SQL policy tests</h2>
                  <p>
                    Check nine fixed examples against the SQL rules without
                    running a migration.
                  </p>
                  <button
                    className="primary"
                    onClick={() => setChecks(evaluate())}
                  >
                    Run checks
                  </button>
                  {checks.length > 0 && (
                    <h3>
                      {checks.filter((c) => c.passed).length} of {checks.length}{" "}
                      passed
                    </h3>
                  )}
                  {checks.map((c) => (
                    <article key={c.name}>
                      <b>
                        {c.passed ? "Pass" : "Fail"} · {c.name} ·{" "}
                        {c.allowed ? "Allowed" : "Blocked"}
                      </b>
                      <pre>{c.sql}</pre>
                    </article>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </main>
      {dialog && (
        <Modal busy={!!busy} title={dialog} close={() => modal("")}>
          {alerts}
          {["Sign in", "Create account", "Connect PostgreSQL"].includes(
            dialog,
          ) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit(e.currentTarget);
              }}
            >
              {dialog === "Connect PostgreSQL" ? (
                <>
                  <p>
                    Use a dedicated read-only role on Neon or Supabase, port
                    5432. The server verifies TLS and encrypts the saved
                    connection. Disconnect to remove it.
                  </p>
                  <label>
                    PostgreSQL URL
                    <input
                      required
                      type="password"
                      name="url"
                      autoComplete="off"
                      placeholder="postgresql://reader:…@host:5432/database"
                    />
                  </label>
                </>
              ) : (
                <>
                  <p>
                    {dialog === "Sign in"
                      ? "Access your private drafts and database connection."
                      : "Choose a unique username and save your password. Email recovery is unavailable."}
                  </p>
                  <label>
                    Username
                    <input
                      autoComplete="username"
                      required
                      name="user"
                      minLength={3}
                      maxLength={30}
                      placeholder="e.g. ada_dev"
                    />
                  </label>
                  <label>
                    Password
                    <input
                      required
                      name="password"
                      type="password"
                      autoComplete={
                        dialog === "Sign in"
                          ? "current-password"
                          : "new-password"
                      }
                      minLength={12}
                      maxLength={128}
                      placeholder="At least 12 characters"
                    />
                  </label>
                </>
              )}
              <button className="primary" disabled={!!busy}>
                {dialog}
                <ArrowRight />
              </button>
              {dialog !== "Connect PostgreSQL" && (
                <button
                  type="button"
                  className="ghost"
                  disabled={!!busy}
                  onClick={() =>
                    modal(dialog === "Sign in" ? "Create account" : "Sign in")
                  }
                >
                  {dialog === "Sign in" ? "Create account" : "Back to sign in"}
                </button>
              )}
            </form>
          )}
          {dialog === "Quick guide" && (
            <>
              <p>
                Ask for one change at a time. Try “Add a fullname column to the user”.
                The local assistant uses your schema and infers a type. Check the
                table, column and type in the draft before you review it.
              </p>
              {examples.map(([title, value, raw]) => (
                <button
                  key={title}
                  className="guide"
                  disabled={disabled}
                  onClick={() => {
                    show("");
                    navigate("Studio");
                    example(value);
                  }}
                >
                  <b>{title}</b>
                  {value}
                  <code>{raw}</code>
                </button>
              ))}
            </>
          )}
          {dialog === "Cloud draft" && (
            <>
              <p>
                Groq will receive this request and the following public schema
                details. Remove secrets from your request.
              </p>
              <pre>{prompt}</pre>
              <pre>{metadata}</pre>
              <button
                className="primary"
                disabled={disabled || metadata.length > 3200}
                onClick={() => draft(true)}
              >
                Send to Groq
              </button>
              {metadata.length > 3200 && (
                <p>Schema too large. Use local drafting.</p>
              )}
            </>
          )}
          {dialog === "Reset sandbox" && (
            <>
              <p>
                Restore the sample tables and clear the editor. Saved drafts
                stay in history.
              </p>
              <button
                className="primary"
                disabled={disabled}
                onClick={() => work("Resetting", () => sample(true))}
              >
                Reset sample tables
              </button>
            </>
          )}
          {dialog === "Disconnect database" && (
            <>
              <p>
                Remove the saved connection and return to the sample database.
                Your migration history will stay available.
              </p>
              <button
                disabled={disabled}
                onClick={() =>
                  work("Disconnecting", async () => {
                    setProfile(await request("disconnect"));
                    await sample();
                  })
                }
              >
                Remove connection
              </button>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}

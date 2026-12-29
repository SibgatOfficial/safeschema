import React, { useEffect, useRef, type ReactNode } from "react";
import {
  CheckCircle2,
  ShieldAlert,
  X,
  KeyRound,
  Table2,
  Link2,
  ChevronDown,
  ArrowRight,
  Search,
  Database,
  Download,
  FlaskConical,
} from "lucide-react";
import { checkQuery, type Snapshot, type Change } from "./policy";
import type { ColumnDelta } from "./diff";
export type Review = {
  change: Change;
  diff?: ColumnDelta[];
  rows?: number;
  blocked?: boolean;
  count?: number | null;
  at?: number;
  proof?: string;
};
export function Modal({
  title,
  children,
  close,
  busy,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="row">
        <h2>{title}</h2>
        <button
          aria-label="Close"
          className="ghost"
          disabled={busy}
          onClick={close}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function constraintLabel(change: Change) {
  switch (change.kind) {
    case "index": return "Index";
    case "unique": return "Unique";
    case "required": return "Not null";
    case "reference": return "Link to " + change.target + "." + change.key;
    default: return "";
  }
}

export function Schema({
  schema,
  review,
  expanded = false,
  activeTable,
}: {
  schema: Snapshot;
  review?: Review;
  expanded?: boolean;
  activeTable?: string;
}) {
  const [folded, toggle] = React.useState<string[]>([]);
  const [filter, setFilter] = React.useState("");
  const query = filter.trim().toLowerCase();
  const c = review?.blocked || review?.count ? undefined : review?.change;
  const tables = new Map<string, Snapshot["columns"]>();
  for (const column of schema.columns) {
    const table = tables.get(column.table_name);
    if (table) table.push(column);
    else tables.set(column.table_name, [column]);
  }
  if (c?.kind === "table") tables.set(c.table, []);
  // Keep the affected table visible alongside the draft and its dry run.
  const ordered = Array.from(tables);
  const active = ordered.findIndex(([name]) => name === activeTable);
  if (active > 0) ordered.unshift(...ordered.splice(active, 1));
  const matches = ordered.filter(([name, columns]) =>
    !query || name.includes(query) ||
    columns.some(col => (name + "." + col.column_name).includes(query)) ||
    (c?.table === name && c.fields.some(f => (name + "." + f.name).includes(query))),
  );
  return (
    <section className={expanded ? "schema map" : "schema card"}>
      <div className="row">
        <h2>
          <Database /> {expanded ? "Public schema" : "Tables"}
        </h2>
        <span className="badge" aria-live="polite">
          {query ? matches.length + " of " + tables.size : tables.size}
        </span>
      </div>
      <label className="search">
        <Search />
        <input
          type="search"
          aria-label="Search tables and columns"
          placeholder="Find a table or column"
          value={filter}
          onChange={e => setFilter(e.target.value)}
        />
      </label>
      <div className="tables">
        {!matches.length && (
          <div className="empty" role="status">
            {query ? (
              <>
                <b>No tables match</b>
                <button onClick={() => setFilter("")}>Clear search</button>
              </>
            ) : <b>No public tables found</b>}
          </div>
        )}
        {matches.map(([name, cols]) => {
          const show = expanded || !!query || !folded.includes(name) || c?.table === name;
          return (
            <div key={name} className={expanded ? "table card" : "table"}>
              <button
                className="tabletitle"
                data-active={name === activeTable || undefined}
                disabled={expanded || !!query || c?.table === name}
                onClick={() =>
                  toggle(
                    show ? [...folded, name] : folded.filter((i) => i !== name),
                  )
                }
                aria-expanded={show}
              >
                <Table2 />
                {name}
                {c?.kind === "table" && name === c.table && (
                  <small>Proposed</small>
                )}
                {!expanded && !query && c?.table !== name && <ChevronDown className={show ? "" : "closed"} />}
              </button>
              {show && (
                <>
                  {cols.map((col) => {
                    const proposal = c?.table === name && c.column === col.column_name
                      ? constraintLabel(c) : "";
                    const current = col.primary ? "" : col.unique_key ? "Unique" : col.indexed ? "Indexed" : "";
                    return (
                      <div className={"schema-row" + (proposal ? " proposed" : "")} key={col.column_name}>
                        <span>
                          {col.primary ? (
                            <KeyRound className="key" />
                          ) : col.reference ? (
                            <Link2 />
                          ) : (
                            <i />
                          )}
                      {query && (name + "." + col.column_name).includes(query) && !name.includes(query)
                        ? <mark>{col.column_name}</mark> : col.column_name}
                        </span>
                        <div className="column-type">
                          <code>
                            {col.data_type.replace(
                              "timestamp with time zone",
                              "timestamptz",
                            )}
                          </code>
                          {proposal ? (
                            <small>Proposed · {proposal}</small>
                          ) : !expanded && current && <small>{current}</small>}
                        </div>
                        {expanded && (
                          <small>
                            {[
                              col.primary
                                ? "Primary key"
                                : col.unique_key
                                  ? "Unique"
                                  : col.indexed
                                    ? "Indexed"
                                    : "",
                              col.nullable === false ? "Required" : "",
                              col.reference ? "→ " + col.reference : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        )}
                      </div>
                    );
                  })}
                  {c?.table === name &&
                    c.fields.map((f) => (
                      <div className="schema-row proposed" key={f.name}>
                        <span>+ {f.name}</span>
                        <code>
                          {f.type} {f.rule}
                        </code>
                      </div>
                    ))}
                </>
              )}
            </div>
          );
        })}
      </div>
      {expanded && (
        <div className="card relations">
          <h2>
            <Link2 />
            Relationships
          </h2>
          {schema.columns.some((c) => c.reference) ? (
            schema.columns
              .filter((c) => c.reference)
              .map((col) => (
                <p key={col.table_name + "." + col.column_name}>
                  <code>
                    {col.table_name}.{col.column_name}
                  </code>
                  <ArrowRight />
                  <code>{col.reference}</code>
                </p>
              ))
          ) : (
            <p>No single-column foreign keys found.</p>
          )}
        </div>
      )}
    </section>
  );
}
const risks = {
  table:
    "Create a new table. Review key types and access rules before using it.",
  column:
    "Existing rows will start with NULL in the new column. Applications must handle missing values.",
  index:
    "An index uses storage and may block writes while it builds. Query speed depends on usage.",
  unique:
    "Duplicate non-null values can prevent this constraint from being added.",
  reference:
    "Every non-null value must point to an existing row in the referenced table.",
  required:
    "Existing NULL values prevent this constraint. Future inserts must supply a value.",
};
export function Result({
  review,
  demo,
  act,
  busy,
  suggestIndex,
}: {
  review: Review;
  demo: boolean;
  act: (s: string) => void;
  busy: boolean;
  suggestIndex?: () => void;
}) {
  const c = review.change,
    query = checkQuery(c);
  const conflict = !!review.count || !!review.blocked;
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({
      block: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [review]);
  const title =
    demo && conflict
      ? "Sample data conflict"
      : demo
        ? "Dry run passed"
        : conflict
          ? "Resolve conflicts"
          : query && review.count == null
            ? "Needs data check"
            : "Schema checked";
  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label="Migration review"
      className={
        "review " +
        (conflict || (!demo && query && review.count == null) ? "warn" : "")
      }
    >
      <h3>
        {conflict || (!demo && query && review.count == null) ? (
          <ShieldAlert />
        ) : (
          <CheckCircle2 />
        )}
        {title}
      </h3>
      <p>
        {risks[c.kind]}{" "}
        {demo && conflict
          ? c.kind === "unique"
            ? "The sample contains repeated values. Choose a different key or resolve the duplicates before adding this constraint."
            : "No sample data changed. Review the conflicting records before adding this constraint."
          : demo
            ? "Rolled back in the sandbox. " +
              review.rows +
              (review.rows === 1 ? " sample row in " : " sample rows in ") +
              c.table +
              "."
            : "No changes made to the connected database."}
      </p>
      {demo && review.diff && !conflict && (
        <div className="verified-diff" aria-label="Observed schema changes" role="group">
          {review.diff.map(field => (
            <div key={field.name}>
              <code>{c.table}.{field.name}</code>
              <dl>
                <div><dt>Before</dt><dd>{field.before ?? "No column"}</dd></div>
                <div><dt>During preview</dt><dd>{field.after}</dd></div>
              </dl>
            </div>
          ))}
          <strong><CheckCircle2 /> Original schema restored and verified</strong>
        </div>
      )}
      <pre>{c.sql};</pre>
      {conflict && suggestIndex && (
        <div className="alternative">
          <b>Do values need to be unique?</b>
          <p>If you only need faster lookups, a regular index allows repeated values. It will not enforce uniqueness.</p>
          <button disabled={busy} onClick={suggestIndex}>Draft a regular index <ArrowRight /></button>
        </div>
      )}
      {(!demo || conflict) && query && (
        <>
          <p>
            {review.count == null
              ? conflict
                ? "A previous check found conflicts. Resolve them and check again."
                : "Optional check · returns a count only."
              : String(review.count) +
                (c.kind === "unique"
                  ? review.count === 1
                    ? " duplicate group."
                    : " duplicate groups."
                  : review.count === 1
                    ? " row in conflict."
                    : " rows in conflict.")}
          </p>
          <details open={review.count == null}>
            <summary>Read-only verification query</summary>
            <pre>{query};</pre>
          </details>
          {!demo && (
            <button disabled={busy} onClick={() => act("check")}>
              <FlaskConical />
              Run this check
            </button>
          )}
        </>
      )}
      <div className="actions">
        <button onClick={() => act("reject")} disabled={busy}>
          Reject
        </button>
        <button
          className={demo ? "" : "primary"}
          onClick={() => act("export")}
          disabled={busy || conflict || (!demo && !review.proof)}
        >
          <Download />
          Export SQL
        </button>
        {demo && !conflict && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => act("apply")}
          >
            Apply to sandbox
          </button>
        )}
      </div>
    </section>
  );
}

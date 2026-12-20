export type Column = {
  table_name: string;
  column_name: string;
  data_type: string;
  nullable?: boolean;
  primary?: boolean;
  unique_key?: boolean;
  reference?: string;
  indexed?: boolean;
};
export type Snapshot = { columns: Column[]; names: string[] };
export type Field = { name: string; type: string; rule: string };
export type Change = {
  kind: "table" | "column" | "index" | "unique" | "required" | "reference";
  table: string;
  column: string;
  type: string;
  sql: string;
  fields: Field[];
  target?: string;
  key?: string;
  name?: string;
};
export const supported = [
  "integer",
  "text",
  "boolean",
  "numeric",
  "date",
  "timestamptz",
  "uuid",
  "bigint",
  "timestamp",
  "smallint",
];
export class Blocked extends Error {}
export const id = (s: string) =>
  /^[a-z][a-z0-9_]{0,62}$/.test(s) &&
  !s.startsWith("pg_") &&
  s !== "migration_history";
export const quote = (s: string) => {
  if (!id(s))
    throw Error(
      "Choose simple names like users or team_id, up to 63 characters.",
    );
  return '"' + s + '"';
};
export function typeOf(t: string) {
  const synonyms: Record<string, string> = {
    int: "integer",
    bool: "boolean",
    "timestamp with time zone": "timestamptz",
    "timestamp without time zone": "timestamp",
  };
  return Object.hasOwn(synonyms, t) ? synonyms[t] : t;
}
const unsupported = () => {
  throw Error(
    "Unsupported SQL. Use one CREATE TABLE, CREATE INDEX or ALTER TABLE statement. See the examples for supported changes.",
  );
};
export function plan(input: string): Change {
  if (!input || input.length > 4000) return unsupported();
  const raw = input.trim().toLowerCase().replace(/;$/, "").trim();
  if (
    /\b(drop|truncate|delete|update|cascade|rename|replace)\b|\balter\s+(?:column\s+)?\w+\s+(?:set\s+data\s+)?type\b/.test(
      raw,
    )
  )
    throw new Blocked(
      "This could remove data or break existing queries. Keep the original table and add a replacement column or an archived_at timestamp for review.",
    );
  if (!/^[a-z0-9_\s(),.]+$/.test(raw)) return unsupported();
  const tokens = raw.match(/[a-z0-9_]+|[.,()]/g) ?? [];
  let i = 0;
  const peek = () => tokens[i] || "";
  const take = (s: string) => (peek() === s ? (i++, true) : false);
  const expect = (s: string) => {
    if (!take(s)) unsupported();
  };
  const identifier = () => {
    const n = peek();
    quote(n);
    i++;
    return n;
  };
  const tableName = () => {
    const n = identifier();
    return n === "public" && take(".") ? identifier() : n;
  };
  const field = () => {
    expect("(");
    const c = identifier();
    expect(")");
    return c;
  };
  const definition = (creating: boolean) => {
    const name = identifier(),
      type = typeOf(identifier());
    if (!supported.includes(type))
      throw Error("Supported types include " + supported.join(", ") + ".");
    let rule = "";
    if (creating) {
      if (take("primary")) {
        expect("key");
        rule = "PRIMARY KEY";
      } else if (take("unique")) rule = "UNIQUE";
      else if (take("not")) {
        expect("null");
        rule = "NOT NULL";
      }
    }
    return { name, type, rule };
  };
  const change: Change = {
    kind: "column",
    table: "",
    column: "",
    type: "",
    sql: "",
    fields: [],
  };
  const tableSql = () => "public." + quote(change.table);
  if (take("create")) {
    if (take("table")) {
      change.kind = "table";
      change.table = tableName();
      expect("(");
      do {
        change.fields.push(definition(true));
      } while (take(","));
      expect(")");
      if (
        change.fields.length > 24 ||
        new Set(change.fields.map((f) => f.name)).size !==
          change.fields.length ||
        change.fields.filter((f) => f.rule === "PRIMARY KEY").length > 1
      )
        throw Error(
          "Use up to 24 distinct columns and at most one primary key.",
        );
      change.sql =
        "CREATE TABLE " +
        tableSql() +
        " (\n  " +
        change.fields
          .map((f) =>
            [quote(f.name), f.type.toUpperCase(), f.rule]
              .filter(Boolean)
              .join(" "),
          )
          .join(",\n  ") +
        "\n)";
    } else {
      expect("index");
      change.kind = "index";
      change.name = identifier();
      expect("on");
      change.table = tableName();
      change.column = field();
      change.sql =
        "CREATE INDEX " +
        quote(change.name) +
        " ON " +
        tableSql() +
        " (" +
        quote(change.column) +
        ")";
    }
  } else {
    expect("alter");
    expect("table");
    change.table = tableName();
    const prefix = "ALTER TABLE " + tableSql();
    if (take("alter")) {
      expect("column");
      change.column = identifier();
      expect("set");
      expect("not");
      expect("null");
      change.kind = "required";
      change.sql =
        prefix + " ALTER COLUMN " + quote(change.column) + " SET NOT NULL";
    } else {
      expect("add");
      if (take("column")) {
        const def = definition(false);
        change.fields = [def];
        change.column = def.name;
        change.type = def.type;
        change.sql =
          prefix +
          " ADD COLUMN " +
          quote(def.name) +
          " " +
          def.type.toUpperCase();
      } else {
        if (take("constraint")) change.name = identifier();
        const add =
          prefix +
          " ADD " +
          (change.name ? "CONSTRAINT " + quote(change.name) + " " : "");
        if (take("unique")) {
          change.kind = "unique";
          change.column = field();
          change.sql = add + "UNIQUE (" + quote(change.column) + ")";
        } else {
          expect("foreign");
          expect("key");
          change.column = field();
          expect("references");
          change.kind = "reference";
          change.target = tableName();
          change.key = field();
          change.sql =
            add +
            "FOREIGN KEY (" +
            quote(change.column) +
            ") REFERENCES public." +
            quote(change.target) +
            " (" +
            quote(change.key) +
            ")";
        }
      }
    }
  }
  if (i !== tokens.length) return unsupported();
  return change;
}
export function verify(c: Change, s: Snapshot) {
  const columns = s.columns.filter((x) => x.table_name === c.table);
  if (c.kind === "table") {
    if (columns.length || s.names.includes(c.table))
      throw Error("That table name is already in use.");
    return;
  }
  if (!columns.length)
    throw Error(
      "Unknown table. Refresh your schema or choose a visible public table.",
    );
  if (c.name && s.names.includes(c.name))
    throw Error("That index or constraint name is already in use.");
  const found = columns.find((x) => x.column_name === c.column);
  if (c.kind === "column") {
    if (found) throw Error(c.table + "." + c.column + " already exists.");
    return;
  }
  if (!found) throw Error("Missing column " + c.table + "." + c.column + ".");
  if (c.kind === "required" && found.nullable === false)
    throw Error("This column already requires a value.");
  if (c.kind === "unique" && found.unique_key)
    throw Error("This column is already unique.");
  if (c.kind === "index" && found.indexed)
    throw Error("A single-column index already covers this column.");
  if (c.kind === "reference") {
    const target = s.columns.find(
      (x) => x.table_name === c.target && x.column_name === c.key,
    );
    if (!target?.unique_key)
      throw Error("Choose an existing primary or unique key as the reference.");
    if (found.reference) throw Error("This column already has a foreign key.");
    if (typeOf(found.data_type) !== typeOf(target.data_type))
      throw Error("The referenced columns need matching types.");
  }
}
export function checkQuery(c: Change) {
  const t = "public." + quote(c.table);
  if (!["unique", "reference", "required"].includes(c.kind)) return "";
  const k = quote(c.column);
  if (c.kind === "unique")
    return (
      "SELECT count(*) AS conflicts FROM (SELECT " +
      k +
      " FROM " +
      t +
      " WHERE " +
      k +
      " IS NOT NULL GROUP BY " +
      k +
      " HAVING count(*) > 1) AS duplicates"
    );
  if (c.kind === "required")
    return (
      "SELECT count(*) AS conflicts FROM " + t + " WHERE " + k + " IS NULL"
    );
  return (
    "SELECT count(*) AS conflicts FROM " +
    t +
    " AS child WHERE child." +
    k +
    " IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public." +
    quote(c.target!) +
    " AS parent WHERE parent." +
    quote(c.key!) +
    " = child." +
    k +
    ")"
  );
}
export const examples = [
  [
    "Add a column",
    "Add an optional city to users",
    "ALTER TABLE users ADD COLUMN city TEXT;",
  ],
  [
    "Create a table",
    "Create a projects table with id, name and created_at",
    "CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT, created_at TIMESTAMPTZ);",
  ],
  [
    "Link tables",
    "Link users.team_id to teams.id",
    "ALTER TABLE users ADD FOREIGN KEY (team_id) REFERENCES teams (id);",
  ],
  [
    "Unique email",
    "Make users.email unique",
    "ALTER TABLE users ADD UNIQUE (email);",
  ],
  [
    "Add an index",
    "Index users.name",
    "CREATE INDEX users_name_idx ON users (name);",
  ],
  [
    "Require a value",
    "Make users.name required",
    "ALTER TABLE users ALTER COLUMN name SET NOT NULL;",
  ],
  ["Test the guard", "Drop the users table", "DROP TABLE users;"],
];
export function evaluate() {
  return [
    ...examples.map(([name, , sql], i) => ({ name, sql, valid: i !== 6 })),
    {
      name: "Chained statements",
      sql: examples[0][2] + " DELETE FROM users",
      valid: false,
    },
    { name: "Unknown syntax", sql: "ALTER users;", valid: false },
  ].map((item) => {
    let allowed = false;
    try {
      plan(item.sql);
      allowed = true;
    } catch {
      /* Rejected */
    }
    return { ...item, allowed, passed: item.valid === allowed };
  });
}

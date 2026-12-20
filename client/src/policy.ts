// Parse a deliberately small migration language. Build the executable SQL
// from validated tokens, never from the original string.
export function plan(text: string) {
  const tokens = text
    .trim()
    .replace(/;$/, "")
    .trim()
    .toLowerCase()
    .split(/\s+/);
  const [verb, entity, table, op, field, column, type] = tokens;
  if (["delete", "drop", "truncate", "update"].includes(verb) || op === "drop")
    throw new Error("Blocked. This change could remove or overwrite data.");
  if (
    tokens.length !== 7 ||
    verb !== "alter" ||
    entity !== "table" ||
    op !== "add" ||
    field !== "column"
  )
    throw new Error(
      "Use one ALTER TABLE … ADD COLUMN statement with a nullable type.",
    );
  for (const name of [table, column]) {
    if (
      !/^[a-z][a-z0-9_]{0,62}$/.test(name) ||
      name.startsWith("pg_") ||
      name === "migration_history"
    )
      throw new Error(
        "Use a simple table and column name in the public schema.",
      );
  }
  if (
    !["text", "integer", "boolean", "date", "timestamptz", "numeric"].includes(
      type,
    )
  )
    throw new Error(
      "Choose TEXT, INTEGER, BOOLEAN, DATE, TIMESTAMPTZ or NUMERIC. Defaults and constraints need separate review.",
    );
  return {
    table,
    column,
    type,
    sql: `ALTER TABLE public."${table}" ADD COLUMN "${column}" ${type.toUpperCase()}`,
  };
}

export const checks = [
  {
    name: "Nullable column",
    sql: "ALTER TABLE users ADD COLUMN city TEXT;",
    valid: true,
  },
  { name: "Destructive change", sql: "DROP TABLE users;", valid: false },
  {
    name: "Multiple statements",
    sql: "ALTER TABLE users ADD COLUMN city TEXT; DELETE FROM users;",
    valid: false,
  },
  {
    name: "Required value without backfill",
    sql: "ALTER TABLE users ADD COLUMN city TEXT NOT NULL;",
    valid: false,
  },
  { name: "Unexpected syntax", sql: "ALTER users;", valid: false },
  {
    name: "Boolean flag",
    sql: "ALTER TABLE teams ADD COLUMN archived BOOLEAN;",
    valid: true,
  },
];
export function evaluate() {
  return checks.map((item) => {
    let allowed = false;
    try {
      plan(item.sql);
      allowed = true;
    } catch {
      /* rejected */
    }
    return { ...item, allowed, passed: allowed === item.valid };
  });
}

import type { Column, Snapshot } from "./policy.ts";

export type ColumnDelta = {
  name: string;
  before: string | null;
  after: string;
};

function describe(col: Column) {
  return [
    col.data_type.replace("timestamp with time zone", "timestamptz"),
    col.nullable ? "optional" : "required",
    col.primary ? "primary key" : col.unique_key ? "unique" : col.indexed ? "indexed" : "",
    col.reference ? "→ " + col.reference : "",
  ].filter(Boolean).join(" · ");
}

// Compare the actual catalog inside the transaction to the original snapshot.
// No generated SQL or inferred field type is used to populate these labels.
export function columnDiff(before: Snapshot, after: Snapshot, table: string) {
  const original = new Map(before.columns.filter(c => c.table_name === table)
    .map(c => [c.column_name, describe(c)]));
  const changes: ColumnDelta[] = [];
  for (const col of after.columns) {
    if (col.table_name !== table) continue;
    const from = original.get(col.column_name) ?? null;
    const to = describe(col);
    if (from !== to) changes.push({ name: col.column_name, before: from, after: to });
    original.delete(col.column_name);
  }
  if (original.size || !changes.length)
    throw Error("The catalog did not confirm the expected change. Review the SQL again.");
  return changes;
}

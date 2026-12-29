import { id, plan, supported, Blocked, type Column } from "./policy.ts";

// Small multinomial Naive Bayes text classifier. Only action selection is learned.
// Identifier resolution and SQL emission are constrained to the supported grammar.
const training = {
  column: [
    "add an optional column to",
    "add a field to",
    "extend with a new column",
    "give an optional",
    "store a new field on",
    "add to",
    "add column for",
    "new column in",
    "add a phone number to",
  ],
  table: [
    "create a table with",
    "create table",
    "build a new table called",
    "new table for",
    "create a table named",
    "make a table with",
    "define a table having",
  ],
  index: [
    "create an index on",
    "add index for",
    "speed up lookup by",
    "index",
    "add an index to",
    "index the column",
    "faster searches on",
  ],
  unique: [
    "make unique",
    "prevent duplicate values in",
    "no duplicates",
    "enforce uniqueness on",
    "add a unique constraint on",
    "each must be unique",
    "ensure is unique",
  ],
  required: [
    "make required",
    "require a value for",
    "set not null on",
    "no missing values",
    "cannot be empty",
    "mandatory field",
    "must be required",
  ],
  reference: [
    "link to",
    "reference",
    "make reference",
    "references",
    "create a relationship between and",
    "add foreign key to",
    "connect to",
    "foreign key from to",
  ],
};
const labels = Object.keys(training) as (keyof typeof training)[];
const vocab = new Set<string>();
const model = labels.map((label) => {
  const words = training[label].join(" ").split(" ");
  const counts = new Map<string, number>();
  for (const w of words) {
    vocab.add(w);
    counts.set(w, 1 + (counts.get(w) || 0));
  }
  return { label, counts, n: words.length };
});
function infer(text: string) {
  const words = text.split(/[\s.,]+/).filter((w) => vocab.has(w));
  const scores = model
    .map((m) => ({
      label: m.label,
      score: words.reduce(
        (total, w) =>
          total +
          Math.log((0.25 + (m.counts.get(w) || 0)) / (m.n + 0.25 * vocab.size)),
        0,
      ),
    }))
    .sort((a, b) => b.score - a.score);
  if (!words.length || scores[0].score - scores[1].score < 0.25)
    throw Error(
      "I couldn’t identify the change. Try “Add a city column to users” or choose an example.",
    );
  return scores[0].label;
}
// Plain articles can outweigh "add" in the statistical model. Honor an
// explicit operation first, leaving the classifier for less direct wording.
function intent(text: string): keyof typeof training {
  const unique = /\b(unique|uniqueness)\b/.test(text);
  const required = /\b(required|mandatory|not null)\b/.test(text);
  if ((unique && (required || /\bindex\b/.test(text))) ||
      (required && /\bindex\b/.test(text)))
    throw Error("Request one constraint or index at a time.");
  if (/^(?:add|create) (?:a |an |the )?unique constraint\b/.test(text))
    return "unique";
  if (/^(?:make|set|ensure|enforce)\b/.test(text)) {
    if (unique) return "unique";
    if (required) return "required";
  }
  if (/^(add|create)\b/.test(text)) {
    const object = text.match(/\b(table|column|field|index|constraint|key)\b/)?.[1];
    if (object === "index") return "index";
    if (object === "column" || object === "field") return "column";
    if (object === "table" && /^(?:create|add) (?:a |an |the )?(?:new )?(?:\w+ )?table\b/.test(text))
      return "table";
    if ((unique || required) && !/\bconstraint\b/.test(text))
      throw Error("Name an existing field to constrain, for example “Make users.email unique”.");
    if (/^add\b/.test(text) && /\b(to|in|into|on)\b/.test(text) &&
        !/\b(table with|index|constraint|key|unique|reference|references|relationship|not null|mandatory|required)\b/.test(text))
      return "column";
  }
  return infer(text);
}
function guess(name: string) {
  if (
    name === "id" ||
    name.endsWith("_id") ||
    /^(count|age|quantity)$/.test(name)
  )
    return "integer";
  if (/^(is_|has_|active$|archived$|enabled$)/.test(name)) return "boolean";
  if (name.endsWith("_at")) return "timestamptz";
  if (name.endsWith("date") || name === "date_of_birth") return "date";
  if (/amount|price|cost/.test(name)) return "numeric";
  return "text";
}
export function localDraft(input: string, columns: Column[]) {
  let text = input
    .trim()
    .toLowerCase()
    .replace(/['"\x60’]/g, "")
    .replace(/[?.!]$/, "")
    .replace(/\s+/g, " ")
    .replace(/^(?:please |(?:can|could|would) you |i (?:want|need) (?:you )?to )+/, "")
    .replace(/,? please$/, "")
    .replace(/e-mail/g, "email")
    .replace(/phone number/g, "phone_number")
    .replace(/date of birth/g, "date_of_birth");
  if (!text || text.length > 600)
    throw Error("Write a request of up to 600 characters.");
  if (
    /\b(drop|delete|erase|remove|wipe|destroy|truncate|rename|replace|discard|purge|overwrite)\b/.test(
      text,
    )
  )
    throw new Blocked(
      "This request could remove data. Keep the original table and consider adding an archived_at timestamp.",
    );
  if (/^(alter table |create (?:table \w+ *\(|index \w+ on ))/.test(text)) {
    plan(text);
    return text;
  }
  if (
    /;|\b(default|cascade|backfill|update|insert|or|except|modify)\b/.test(text)
  )
    throw Error(
      "Please request one supported change without a default or backfill.",
    );
  if (/\b(?:dont|do not|never|avoid|cancel|without)\b|^(?:show|list|describe|what|where|why|how|tell|explain)\b/.test(text))
    throw Error("No change drafted. Open Schema map to explore your tables, or ask for one specific change.");
  const names = new Set(columns.map((c) => c.table_name));
  if (/\b(?:non[ -]?nullable|unique index)\b/.test(text))
    throw Error(
      "Add a nullable column first, then check existing values before adding a constraint. Use UNIQUE for a unique key.",
    );
  const kind = intent(text);
  if (kind === "column") {
    text = text
      .replace(/\bint\b/g, "integer")
      .replace(/\bbool\b/g, "boolean")
      .replace(/\bstring\b/g, "text")
      .replace(/\(([a-z]+)\)/g, (original, type) => supported.includes(type) ? type : original)
      .replace(/ database$/, "");
  }
  const words: string[] = text.match(/[a-z][a-z0-9_]*/g) || [];
  let sql: string;
  if (kind === "table") {
    const parts = text.split(/\s+(?:with|having|containing)\s+|\s*\(\s*/);
    const name = parts[0]
      .split(/\s+/)
      .filter(
        (x) =>
          ![
            "a",
            "an",
            "called",
            "named",
            "table",
            "new",
            "for",
            "add",
            "create",
            "build",
            "define",
            "make",
            "please",
          ].includes(x),
      )
      .at(-1);
    if (!name || !id(name))
      throw Error(
        "Give the new table a name, for example “Create a projects table”.",
      );
    const fields = (parts[1] || "id, name")
      .replace(/\)$/, "")
      .replace(/\b(columns?|fields?)\b/g, "")
      .split(/,|\band\b/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const [col, type, ...rest] = s.replace(/\s*:\s*/, " ").split(/\s+/);
        if (!id(col) || rest.length)
          throw Error(
            "List simple column names separated by commas, with an optional type.",
          );
        return (
          col +
          " " +
          (type || guess(col)).toUpperCase() +
          (col === "id" ? " PRIMARY KEY" : "")
        );
      });
    sql = "CREATE TABLE " + name + " (\n  " + fields.join(",\n  ") + "\n);";
  } else {
    const resolve = (w: string) =>
      names.has(w) ? w : names.has(w + "s") ? w + "s" : w;
    const normalized = words.map(resolve);
    const tables = [...new Set(normalized.filter((w) => names.has(w)))];
    const table = tables[0];
    if (!table)
      throw Error(
        "Name a visible table such as " +
          [...names].slice(0, 3).join(" or ") +
          ".",
      );
    if (tables.length > 1 && kind !== "reference")
      throw Error("Specify one table at a time.");
    const type = words.find((w) => supported.includes(w));
    const existing = [
      ...new Set(
        words.filter((w) =>
          columns.some((c) => c.table_name === table && c.column_name === w),
        ),
      ),
    ];
    const col = existing[0];
    const prefix = "ALTER TABLE " + table;
    if (kind === "column") {
      if (/[,()]|\b(?:and|then|columns|fields|also)\b/.test(text))
        throw Error("Ask for one column at a time. Use a simple name and a supported type.");
      if (/\b(?:varchar|char|jsonb?|float|double|serial|decimal|datetime|array)\b/.test(text))
        throw Error("Choose a supported type such as text, integer or boolean.");
      if (words.filter((word) => supported.includes(word)).length > 1)
        throw Error("Choose one type for the new column.");
      if (
        /\b(?:required|mandatory|unique|not null|primary key|foreign key|index)\b/.test(
          text,
        )
      )
        throw Error(
          "Draft a nullable column first. Then request a separate constraint or index.",
        );
      const destination = text.match(
        /\b(?:to|into|in|on) (?:the |my )?(?:table )?(?:public\.)?([a-z][a-z0-9_]*)(?: table)?$/,
      )?.[1];
      if (destination && resolve(destination) !== table)
        throw Error(
          "Check the destination table name. Choose a table in the schema.",
        );
      const ignore = new Set([
        "each",
        "every",
        "field",
        "column",
        "called",
        "named",
        "optional",
        "nullable",
        "the",
        "an",
        "a",
        "please",
        "to",
        "for",
        "on",
        "in",
        "with",
        "as",
        "of",
        "new",
        "add",
        "give",
        "table",
        "create",
        "store",
        "extend",
        "can",
        "you",
        "my",
        "i",
        "want",
        "public",
        "type",
        "data",
        "include",
        "into",
        type,
      ]);
      const destinationIndex = normalized.lastIndexOf(table);
      const parts = words.filter(
        (w, index) => index !== destinationIndex && !ignore.has(w),
      );
      if (!parts.length || parts.length > 3 || parts.some((w) => !id(w)))
        throw Error(
          "Name one new column. Try “Add a city column to " + table + "”.",
        );
      const name = parts.join("_");
      sql =
        prefix +
        " ADD COLUMN " +
        name +
        " " +
        (type || guess(name)).toUpperCase() +
        ";";
    } else {
      if (!col) throw Error("Choose an existing column in " + table + ".");
      if (kind !== "reference" && existing.length > 1)
        throw Error("Choose just one column to review.");
      if (kind === "index")
        sql =
          "CREATE INDEX " +
          table +
          "_" +
          col +
          "_idx ON " +
          table +
          " (" +
          col +
          ");";
      else if (kind === "unique") sql = prefix + " ADD UNIQUE (" + col + ");";
      else if (kind === "required")
        sql = prefix + " ALTER COLUMN " + col + " SET NOT NULL;";
      else {
        const target = tables[1];
        const key =
          words
            .slice(normalized.indexOf(target) + 1)
            .find((w) =>
              columns.some(
                (c) => c.table_name === target && c.column_name === w,
              ),
            ) || "id";
        if (!target)
          throw Error(
            "Use both table names, for example “Link users.team_id to teams.id”.",
          );
        sql =
          prefix +
          " ADD FOREIGN KEY (" +
          col +
          ") REFERENCES " +
          target +
          " (" +
          key +
          ");";
      }
    }
  }
  plan(sql);
  return sql;
}

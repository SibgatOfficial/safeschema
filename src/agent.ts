import { entrypoint, task, interrupt, MemorySaver } from "@langchain/langgraph";
import { plan } from "../client/src/policy.js";

export type Column = {
  table_name: string;
  column_name: string;
  data_type: string;
};
export type Services = {
  columns: () => Promise<Column[]>;
  apply: (raw: string) => Promise<void>;
  draft: (prompt: string, schema: Column[]) => Promise<string>;
};
export class ReviewError extends Error {}
export async function draft(prompt: string, schema: Column[]) {
  const { GROQ_API_KEY, GROQ_MODEL } = process.env;
  if (!GROQ_API_KEY || !GROQ_MODEL)
    throw new ReviewError(
      "Configure Groq on the local server or enter SQL manually.",
    );
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      signal: AbortSignal.timeout(16000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + GROQ_API_KEY,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        max_tokens: 400,
        messages: [
          {
            role: "system",
            content:
              "Return just ALTER TABLE name ADD COLUMN name type; Use simple identifiers. Type must be text, integer, date, boolean, numeric or timestamptz. Reply UNSUPPORTED for other requests.",
          },
          { role: "user", content: JSON.stringify({ prompt, schema }) },
        ],
      }),
    },
  );
  if (!response.ok)
    throw new ReviewError("Groq could not draft a change. Try manual SQL.");
  const text = (await response.json()).choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new ReviewError("No SQL received.");
  return text.trim();
}

export function makeWorkflow(service: Services) {
  const inspect = task(
    "checkSchema",
    async (input: { prompt?: string; sql?: string }) => {
      const schema = await service.columns();
      const raw = input.sql ?? (await service.draft(input.prompt!, schema));
      let change;
      try {
        change = plan(raw);
      } catch (e) {
        throw new ReviewError((e as Error).message);
      }
      const columns = schema.filter((c) => c.table_name === change.table);
      if (!columns.length) throw new ReviewError("Unknown table.");
      if (columns.some((c) => c.column_name === change.column))
        throw new ReviewError("This column already exists.");
      return raw;
    },
  );
  const execute = task("applyReviewedChange", service.apply);
  return entrypoint(
    { name: "migration", checkpointer: new MemorySaver() },
    async (input: { prompt?: string; sql?: string }) => {
      const raw = await inspect(input);
      const approved = interrupt({ proposed_sql: raw });
      if (approved !== true) return "Rejected";
      await execute(raw);
      return "Applied";
    },
  );
}

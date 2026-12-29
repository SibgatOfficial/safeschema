import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Schema } from "./src/ui.tsx";
import { plan } from "./src/policy.ts";

const column = { table_name: "orders", column_name: "status", data_type: "text" };
const index = plan("CREATE INDEX orders_status_idx ON orders (status);");
const render = (col, review) => renderToStaticMarkup(
  createElement(Schema, { schema: { columns: [col], names: ["orders"] }, review }),
);

test("preview annotates the existing field and never invents a second status column", () => {
  const html = render(column, { change: index });
  assert.equal((html.match(/class="schema-row/g) ?? []).length, 1);
  assert.match(html, /Proposed · Index/);
  assert.match(html, />text</);
  assert.doesNotMatch(render(column, { change: index, blocked: true }), /Proposed/);
  assert.doesNotMatch(render(column, { change: index, count: 1 }), /Proposed/);
});

test("committed and proposed index states look different", () => {
  const applied = render({ ...column, indexed: true });
  assert.match(applied, />Indexed</);
  assert.doesNotMatch(applied, /Proposed/);
  const addColumn = plan("ALTER TABLE orders ADD COLUMN region TEXT;");
  const html = render(column, { change: addColumn });
  assert.equal((html.match(/class="schema-row/g) ?? []).length, 2);
  assert.match(html, /\+ region/);
});

test("the active table is pinned without mutating the schema or pre-applying changes", () => {
  const schema = {
    columns: [column, { table_name: "users", column_name: "name", data_type: "text" }],
    names: ["orders", "users"],
  };
  const html = renderToStaticMarkup(createElement(Schema, { schema, activeTable: "users" }));
  assert.match(html, /Search tables and columns/);
  assert.ok(html.indexOf("users") < html.indexOf("orders"));
  assert.doesNotMatch(html, /fullname|Proposed/);
  assert.equal(schema.columns[0].table_name, "orders");
});

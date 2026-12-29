import { test } from "node:test";
import assert from "node:assert/strict";
import { localDraft } from "./src/language.ts";
import { Blocked, plan, verify } from "./src/policy.ts";

const schema = {
  columns: [
    { table_name: "users", column_name: "name", data_type: "text" },
    { table_name: "users", column_name: "email", data_type: "text" },
    { table_name: "orders", column_name: "id", data_type: "integer" },
  ],
  names: ["users", "orders"],
};
const draft = (prompt) => localDraft(prompt, schema.columns);

test("articles, singular table names and the word table do not change a column request", () => {
  for (const article of ["", "a ", "an ", "the "]) {
    for (const table of ["user", "the user", "users", "the users table", "public.users"]) {
      const prompt = "Add " + article + "fullname column to " + table;
      assert.equal(draft(prompt), "ALTER TABLE users ADD COLUMN fullname TEXT;", prompt);
    }
  }
});

test("field names and types survive common natural phrasing", () => {
  for (const [prompt, expected] of [
    ["Can you add a full name column to the user table?", "full_name TEXT"],
    ["Please create a new field called full_name in users", "full_name TEXT"],
    ["Add an optional field to users called fullname", "fullname TEXT"],
    ["Add an age column to the user", "age INTEGER"],
    ["Add an integer column called score to the user", "score INTEGER"],
    ["Add an is_verified column to the user", "is_verified BOOLEAN"],
    ["Add a column named nickname to users as text", "nickname TEXT"],
    ["Could you add   an  FULLNAME column to the user, please?", "fullname TEXT"],
    ["Add an fullname to the user", "fullname TEXT"],
    ["add a field for full name to users", "full_name TEXT"],
  ]) assert.equal(draft(prompt), "ALTER TABLE users ADD COLUMN " + expected + ";", prompt);
});

test("explicit fields stay separate from indexes, constraints and new tables", () => {
  assert.equal(plan(draft("Create an index on the users.name column")).kind, "index");
  assert.equal(plan(draft("Create a projects table with columns id, name")).kind, "table");
  assert.equal(plan(draft("Add a unique constraint on users.email")).kind, "unique");
  assert.equal(plan(draft("Make the users.name column required")).kind, "required");
  assert.throws(() => verify(plan(draft("Add an email column to the user")), schema), /already exists/);
});

test("type aliases cannot become part of the new field name", () => {
  for (const [prompt, column] of [
    ["Add an int column score in users", "score INTEGER"],
    ["Add a column balance to users as int", "balance INTEGER"],
    ["Create a bool field named subscribed on the user table", "subscribed BOOLEAN"],
    ["Add a new column fullname (text) to the user table", "fullname TEXT"],
    ["Add an optional amount column as a string to users", "amount TEXT"],
    ["Add a full name column to the user database", "full_name TEXT"],
    ["Add a user name column to the user", "user_name TEXT"],
  ]) assert.equal(draft(prompt), "ALTER TABLE users ADD COLUMN " + column + ";", prompt);
});

test("explicit constraints are never silently downgraded to ordinary indexes", () => {
  for (const prompt of [
    "Add unique constraint to email column on the user table",
    "Create a unique constraint on the users.email column",
    "Make the email field in the user table unique",
    "Ensure users.email is unique",
  ]) assert.equal(draft(prompt), "ALTER TABLE users ADD UNIQUE (email);", prompt);
  assert.equal(plan(draft("Add an index to the email column of users")).kind, "index");
  assert.equal(plan(draft("Set the name column in users to not null")).kind, "required");
  for (const prompt of [
    "Do not add a city column to users", "Don't add an index on users.email",
    "show me columns in the users table", "What is the users table?",
    "Add a unique index on users.email", "Make users.email unique and required",
    "Add a unique constraint and an index to users.email", "Add a city column to users (varchar)",
    "Add an age column to users as a bool and int",
  ]) assert.throws(() => draft(prompt), Error, prompt);
});

test("unsafe or incomplete requests stay blocked instead of producing a guessed field", () => {
  assert.throws(() => draft("Add a column to users then drop orders"), Blocked);
  for (const prompt of [
    "Add a fullname column to customers",
    "Add an fullname column to users and orders",
    "Add an fullname column",
    "Add a column to users",
    "Add a name and an age column to users",
    "Add a fullname, city column to users",
    "Add a required fullname column to users",
    "Add a unique email column to the users table",
    "Add an fullname column to the user; update users",
    "Add a fullname varchar(80) column to users",
    "Add a fullname column to users with a default",
    "Add a fullname column to users then create an index",
  ]) assert.throws(() => draft(prompt), Error, prompt);
});

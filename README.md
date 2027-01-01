# SafeSchema

[Open the migration studio](https://safeschema.vercel.app/) · [Workspace setup](client/README.md)

Draft a PostgreSQL change in plain English, inspect the proposed SQL and check what could prevent it from working. The public sandbox runs PostgreSQL in your browser. Connected databases stay read-only.

[![SafeSchema live migration studio with successful dry run and verified rollback](docs/migration-review-demo.jpg)](https://safeschema.vercel.app/)

*Live sandbox review: adding a sample column, previewing the schema change and verifying rollback.*

## Architecture

```mermaid
flowchart TD
    UI["React migration studio"] --> Draft["Local intent classifier / SQL builder"]
    UI --> Manual["Manual SQL editor"]
    Draft --> Policy["SQL policy and schema checks"]
    Manual --> Policy
    Policy --> Sandbox["Browser PGlite sample database"]
    Sandbox --> Preview["Preview, rollback and verify"]
    Preview --> Result["Review result / SQL export"]
    Policy --> API["Node workspace API"]
    API --> Reader["Read-only PostgreSQL metadata / count checks"]
    API --> Storage["Encrypted workspace records"]
    API -. Optional .-> Groq["Groq drafting"]
    Reader --> Result
```

The sandbox runs a real PostgreSQL preview in the browser. Connected-database reviews use metadata and fixed count queries only; deployment of exported SQL remains separate.

## Try it in a minute

1. Start with **Add an optional city to users**. Click **Draft SQL**, then **Review SQL**. Compare the catalog before and inside the transaction. The sandbox rolls back the change and verifies that the original schema is restored.
2. Choose **Apply to sandbox** and find `city` in the sample schema. **Reset** restores the original tables.
3. Choose **Try duplicates**, then **Review SQL**. Two sample orders share a status. SafeSchema reports one duplicate group and blocks the proposed unique constraint. If the goal is faster lookups instead, choose **Draft a regular index**. Review this new draft separately. An index alone does not enforce uniqueness.
4. Try **Test guard**. You can also type `DROP TABLE users;` directly in the editor. The policy blocks the change and suggests a safer approach.

## What it understands

| Example request | What the review covers |
| --- | --- |
| Create a projects table with id, name and created_at | New table, field names, supported types and simple key rules |
| Add an optional city to users | Existing table and possible name collision |
| Index users.name | Column and known single-column indexes |
| Link users.team_id to teams.id | Compatible types, unique target key and missing references |
| Make users.email unique | Existing keys and duplicate non-null values |
| Make users.name required | Nullability and existing nulls |

Try “Add a fullname column to the user” in the sample workspace. The local assistant resolves `user` to `users` and drafts `ALTER TABLE users ADD COLUMN fullname TEXT;`. Review the SQL to preview the change and see the automatic rollback.

The local assistant recognizes explicit column, field, table and index requests first. It uses a small Naive Bayes classifier for other phrasing and a constrained SQL builder. Check inferred identifiers and types before approving a draft. Manual SQL uses the same parser. Groq is an optional server integration that stays off until configured. Only the sample database can run the proposed migration inside SafeSchema.

## Review a connected database

Create a personal account and open **Connections**. Use a dedicated reader for a Neon or Supabase PostgreSQL database. The workspace inspects visible tables in `public`. For constraints, it displays a fixed verification query. **Run this check** returns a count. No record values are returned.

- Skipping a check leaves a warning and the commented verification query in the downloaded file. If a check fails, resolve the issue or review again.
- A known conflict blocks connected export until a fresh check succeeds for that connection and check. Resolve conflicts outside SafeSchema.
- The server rechecks the schema and binds the review to your account, connection, SQL, result and review time. Review again after editing or after five minutes.
- **Exported** records file preparation. Run your own staging tests and deployment process. Locks, application compatibility, permissions and data changes after review can still cause failures.

One statement per review. Simple lowercase identifiers only. Destructive changes, arbitrary queries, data updates, scripts, composite relationships and custom expressions are outside the supported grammar.

## Run locally

Use Node.js 24 and npm. From the repository root run

```sh
cd client
npm ci
npm run dev
```

Vite serves the app and workspace endpoint together. No account, hosting token or model key is needed to try the sandbox.

```sh
# From client
npm test
npm run lint
npm run build

# Optional legacy API checks from the repo root, after installing client dependencies
cd ..
npm ci
npm test
```

The client suite uses disposable PostgreSQL databases via PGlite. It covers dry runs, edits, account isolation, stale reviews, duplicate groups, missing references, insufficient permissions, a simulated timeout, a simulated provider outage and spending limits. These tests do not establish compatibility with every hosted PostgreSQL provider.

The root `server.ts` and `src/` retain the separate loopback LangGraph experiment for reviewing optional column additions. It no longer applies migrations. The deployed app uses `client/api/workspace.ts`.

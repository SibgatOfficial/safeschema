# SafeSchema workspace

[Try the app](https://safeschema.vercel.app/) · [Examples and local commands](../README.md)

The Vite development server loads the same Node handler used by the Vercel deployment. Use `npm run dev` on localhost. The development store writes encrypted files and a development key to `~/.safeschema-dev`. Use disposable credentials locally. Use environment variables in the server process for optional integrations. Never prefix secrets with `VITE_`.

## Deployment

Use `client` as the Vercel project root with the Vite preset. Provision a private Vercel Blob store and make its `BLOB_READ_WRITE_TOKEN` available to the server. Set `WORKSPACE_KEY` to a separate random 32-byte secret encoded as 64 lowercase hex characters. Keep this key stable and backed up privately. Losing it makes the saved workspaces inaccessible. Isolate preview and production stores and keys.

One encrypted account record contains a salted scrypt password hash, one active session digest, an optional connection, known conflicts and up to 100 history entries. Private Blob writes use version checks. A concurrent update may require a refresh. The HttpOnly session lasts one day and a new login replaces the previous session. There is no email recovery. Use a unique password.

**Disconnect** removes the saved connection from the account. History retains database labels and SQL until deleted. Keep passwords, connection strings and personal data out of SQL and prompts. Guest runs live in tab memory. Signed-in users can save a draft from the sandbox.

## Optional cloud drafting

Set all five server variables to enable the Groq button.

| Variable | Purpose |
| --- | --- |
| `GROQ_API_KEY` | Private provider key |
| `GROQ_MODEL` | Model identifier available to the account |
| `DAILY_AI_REQUESTS` | Daily request ceiling, up to 300 |
| `AI_DAILY_CENTS` | Daily budget in positive whole cents |
| `AI_MAX_CENTS_PER_CALL` | Conservative per-call cost reservation in whole cents |

The server reserves the configured maximum per attempt, including failed attempts, against a UTC daily budget. Set the reservation high enough for the selected model and pricing. The limits bound requests using your estimate. They do not read the provider’s billing ledger. Use provider-side spending controls as well. Guests get up to five attempts per IP per day and signed-in users get up to 30 per account.

Users can inspect the prompt and matching schema metadata before sharing them. Generated SQL still has to pass the policy. Request length is limited to 600 characters, metadata to 3,200 characters and output to 350 tokens. Local drafting and manual review remain available without a cloud provider.

## Read-only connections

Use a dedicated PostgreSQL login with `USAGE` on `public` and `SELECT` on the relevant tables. Do not use the database owner, a service role or a login with write access. Use the provider’s TLS endpoint on port 5432. Supported destinations are Neon, Supabase direct endpoints and Supabase session poolers. Network reachability, certificate trust and provider restrictions can affect connections.

The server opens a read-only transaction with a four-second statement timeout and a one-second lock timeout. It inspects public metadata and runs only fixed count queries when requested. A table subject to row security can cause a count to be unavailable. Schema inspection is bounded to 1,000 visible columns and 3,000 relation and constraint names. Test your specific provider with a disposable database before relying on it.

## Code guide

- `src/language.ts` identifies request intent and creates editable SQL.
- `src/policy.ts` parses and rebuilds supported SQL, validates metadata and generates count queries.
- `src/sandbox.ts` runs disposable browser previews.
- `server/postgres.ts` checks permissions and runs connected inspections.
- `server/service.ts` enforces account ownership, draft policy, review freshness and export decisions.
- `server/storage.ts` handles private records, sessions and usage limits.
- `workspace.test.mjs` exercises the service with test accounts and disposable PostgreSQL databases.

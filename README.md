# SafeSchema

[Try the browser sandbox](https://safeschema.vercel.app) · React, TypeScript, PostgreSQL and LangGraph

Review a small database migration before approving it. Start with **Add a column**, choose **Preview change**, then approve or reject. Try the destructive example to see the policy block it. **Checks** runs six rule examples. **History** is a temporary tab log.

### Browser demo

Use Node 24. From `client` run `npm ci` then `npm run dev`. The demo downloads PostgreSQL WebAssembly (PGlite) on first use. It runs on fictional tables in tab memory, previews with a rolled-back transaction and resets on reload. No API, credentials or AI service is involved in the public demo.

### Optional private development API

From the repository root run `npm ci`. Configure a private `.env` with `DATABASE_URL` pointing to a disposable test database and a long random `SAFESCHEMA_TOKEN` (24+ characters). Run `npm start`. The API listens on loopback, allows the local Vite origin by default and needs a bearer token. Set `VITE_REVIEW_API=http://127.0.0.1:3000` in `client/.env.local` and restart Vite. Enter your token in the local UI only. Never put secrets in VITE variables.

Manual SQL works without a model. To enable drafting set `GROQ_API_KEY` and `GROQ_MODEL` on the server. Draft with AI sends your prompt and public table and column metadata to Groq. Use only data you have permission to share.

The private API checks metadata only. LangGraph pauses the proposal for an explicit decision. Editing requires another preview. Each review expires in ten minutes and is consumed once. The API defaults to read-only. Enable `SAFESCHEMA_ENABLE_WRITES=true` only for isolated test databases. Approval executes the rebuilt change inside a transaction with a lock timeout. Refresh the schema if the connection drops during approval.

### Scope and verification

Only a single nullable ADD COLUMN on a simple public table is supported. Allowed types are text, integer, date, numeric, boolean and timestamptz. No backfills, defaults, constraints or arbitrary SQL. Schema drift, permissions and locks can still cause failure. This single-user prototype has no durable audit log or distributed approval store.

Install both dependency sets and run `npm test` from the root. Tests use PGlite, an injected draft and an ephemeral Express server. No remote Postgres or Groq account needed. In `client` run `npm run lint` and `npm run build`.

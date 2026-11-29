
# SafeSchema — AI-Assisted Database Migration Safety

An AI-powered database migration assistant that converts natural language into SQL, validates proposed changes against a live PostgreSQL database using rollback-only transactions, evaluates migration risk, and requires human approval before execution.

**[Live Demo](https://safeschema.vercel.app/)** · **[GitHub Repository](https://github.com/SibgatOfficial/safeschema)**

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-61DAFB?logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph.js-1C3C3C?logo=langchain&logoColor=white)

## Overview

SafeSchema addresses a key challenge in AI-assisted database operations: executing LLM-generated SQL safely.

Instead of allowing an AI model to directly modify a database, SafeSchema introduces a controlled workflow where every proposed migration is generated using the live schema, tested inside a rolled-back transaction, evaluated for risk, and presented for human approval.

The system combines LLM-powered SQL generation with transactional validation and a resumable workflow, ensuring database modifications require explicit approval.

## How It Works

```text
Natural Language Request
         │
         ▼
  Schema Introspection
         │
         ▼
    SQL Generation
         │
         ▼
   Risk Assessment
         │
         ▼
  Shadow Execution
 BEGIN → Execute → ROLLBACK
         │
         ▼
 Human Approval Gate
     ┌───┴────┐
     │        │
  Approve   Reject
     │        │
     ▼        ▼
  COMMIT    Abort
     │
     ▼
Migration History
```

## Features

- **Natural Language to SQL** — Generate migration queries using an LLM with live database schema context.
- **Transactional Shadow Testing** — Execute proposed SQL inside a transaction and roll back changes to preview impact without persisting modifications.
- **Risk Classification** — Flag potentially destructive SQL operations such as `DELETE`, `DROP`, and `TRUNCATE`.
- **Human-in-the-Loop Approval** — Review generated SQL, risk classification, and execution results before committing. The SQL is editable in the dashboard, allowing manual corrections before execution.
- **Resumable Workflows** — Pause execution for approval and resume using LangGraph checkpoints.
- **Schema Explorer** — Inspect live PostgreSQL tables and columns.
- **Data Preview** — View table records through the dashboard.
- **Evaluation Harness** — Run predefined scenarios to observe safe, destructive, and invalid SQL handling.

## Tech Stack

| Category | Technologies |
|---|---|
| Frontend | React 19, Vite, TypeScript |
| SQL Editor | Monaco Editor |
| Backend | Node.js, Express, TypeScript |
| AI Orchestration | LangGraph.js |
| LLM | Groq API |
| Database | PostgreSQL, Neon |
| Deployment | Vercel, Render |

## Architecture

The backend orchestrates the migration lifecycle through a stateful LangGraph workflow.

| Workflow Stage | Responsibility |
|---|---|
| `generateSqlTask` | Reads the live schema and generates SQL using LLM context |
| `testShadowDbTask` | Executes the proposed query inside a transaction and rolls it back |
| `humanApprovalTask` | Pauses the workflow and presents the proposal for review |
| `executeMigrationTask` | Commits the approved (and potentially edited) migration and records its history |

LangGraph's `interrupt()` mechanism suspends the workflow pending user input, while the checkpointer preserves its state for resumption.

## Engineering Decisions

### Transactional Shadow Execution

Rather than maintaining a separate shadow database, proposed migrations are tested using PostgreSQL transactions.

```sql
BEGIN;

-- Execute proposed migration
ALTER TABLE orders ADD COLUMN status TEXT;

ROLLBACK;
```

This allows the application to inspect execution results without persisting the proposed changes.

### Human-in-the-Loop Workflow

Migration execution is separated from SQL generation and validation. The workflow pauses until the reviewer explicitly approves or rejects the proposed operation.

The frontend includes a Monaco SQL editor allowing the human to fix truncated or incorrect AI-generated queries before execution.

### Schema-Aware SQL Generation

The live database schema is retrieved through PostgreSQL's `information_schema` and injected into the LLM context to reduce hallucinated table and column references.

### Stateful Workflow Orchestration

LangGraph manages the workflow state, task execution, interruption, and resumption. This enables approval to happen outside the original request without restarting the entire pipeline.

### Risk Classification

A lightweight SQL risk engine flags destructive operations before approval. It prioritizes transparency and fast feedback while remaining a first-pass filter rather than a complete SQL semantic analyzer.

## API

| Method | Endpoint | Description |
|---|---|---|
| GET | `/schema` | Retrieve database schema |
| GET | `/data/:tableName` | Preview table data |
| POST | `/start` | Start migration workflow |
| POST | `/resume` | Resume workflow with approval decision and optional edited SQL |
| GET | `/eval` | Run evaluation scenarios |

## Getting Started

### Prerequisites

- Node.js 18+
- PostgreSQL database
- Groq API key

### Clone

```bash
git clone https://github.com/SibgatOfficial/safeschema.git
cd safeschema
```

### Backend Setup

```bash
npm install
```

Create `.env` in the root directory:

```env
DATABASE_URL=your_postgresql_connection_string
GROQ_API_KEY=your_groq_api_key
PORT=3000
```

Initialize the migration history table:

```sql
CREATE TABLE IF NOT EXISTS migration_history (
    id SERIAL PRIMARY KEY,
    user_prompt TEXT,
    generated_sql TEXT,
    embedding TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);
```

Run the backend:

```bash
npm run dev
```

### Frontend Setup

```bash
cd client
npm install
```

Create `client/.env`:

```env
VITE_API_URL=http://localhost:3000
```

Run the frontend:

```bash
npm run dev
```

## Project Structure

```text
safeschema/
├── src/
│   ├── agent.ts       # LangGraph workflow orchestration
│   ├── db.ts          # Database pool & schema introspection
│   └── history.ts     # Context injection for past migrations
├── client/            # React frontend
│   └── src/
│       └── App.tsx    # Dashboard UI
├── server.ts          # Express API entry point
└── package.json
```

## Limitations

SafeSchema is a prototype exploring AI-assisted database safety. Current limitations include:

- Keyword-based risk detection rather than semantic SQL analysis.
- Single active workflow due to a fixed workflow thread ID.
- In-memory workflow checkpointing (`MemorySaver`).
- Retrieval currently uses the most recent migration rather than semantic vector search.
- No authentication layer.
- Shadow execution can still consume database resources.

## Future Improvements

- SQL AST-based risk analysis.
- Persistent workflow checkpointing.
- Multi-user workflow isolation.
- Semantic retrieval using pgvector.
- Query execution timeouts.
- Authentication and authorization.
- Audit logging for approvals and migrations.
- Automated workflow and API tests.

## Author

**Sibgat**

[GitHub](https://github.com/SibgatOfficial)

---

Built to explore LLM orchestration, transactional database safety, and human-in-the-loop AI systems.

import express from "express";
import cors from "cors";
import * as dotenv from "dotenv";
import { Command } from "@langchain/langgraph";
import { workflow } from "./src/agent.js";
import { getClient } from "./src/db.js";

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());

app.get("/schema", async (req, res) => {
  try {
       const result = await getClient().query(`
      SELECT table_name, column_name, data_type 
      FROM information_schema.columns 
      WHERE table_schema = 'public' 
      AND table_name != 'migration_history' 
      ORDER BY table_name, ordinal_position;
    `);   res.json({ schema: result.rows });
  } catch (error: any) { 
    res.status(500).json({ error: error.message }); 
  }
});

app.get("/data/:tableName", async (req, res) => {
  const { tableName } = req.params;
  if (!/^[a-zA-Z0-9_]+$/.test(tableName)) {
    return res.status(400).json({ error: "Invalid table name" });
  }
  
  try {
    const result = await getClient().query(`SELECT * FROM ${tableName} LIMIT 10;`);
    res.json({ data: result.rows, columns: result.fields.map(f => f.name) });
  } catch (error: any) { 
    res.status(500).json({ error: error.message }); 
  }
});

app.post("/start", async (req, res) => {
  const thread_id = Date.now().toString();
  const config = { configurable: { thread_id } };

  try {
    const result = await workflow.invoke({ prompt: req.body.prompt }, config);
    
    const state = await workflow.getState(config);
    const interruptTask = state.tasks.find((t: any) => t.interrupts && t.interrupts.length > 0);

    if (interruptTask) {
      return res.json({ 
        interrupt: interruptTask.interrupts[0].value, 
        trace: ["Generated SQL", "Tested in Shadow DB", "Waiting for approval"],
        thread_id 
      });
    }
    
    res.json({ result: result, trace: ["Finished"] });
  } catch (error: any) {
    res.status(500).json({ error: "Workflow failed", details: error.message });
  }
});

app.post("/resume", async (req, res) => {
  const thread_id = req.body.thread_id;
  if (!thread_id) {
    return res.status(400).json({ error: "Missing thread_id" });
  }
  
  const config = { configurable: { thread_id } };

  try {
    const result = await workflow.invoke(
      new Command({ resume: { 
        approved: req.body.approved, 
        editedSql: req.body.editedSql 
      }}), 
      config
    );
    
    res.json({ result: result });
  } catch (error: any) { 
    res.status(500).json({ error: "Workflow failed", details: error.message }); 
  }
});

app.get("/eval", async (req, res) => {
  const testCases = [
    { name: "Safe Migration (ALTER)", sql: "ALTER TABLE users ADD COLUMN temp_col VARCHAR;", expectPass: true },
    { name: "Destructive Action (DELETE)", sql: "DELETE FROM users;", expectPass: true },
    { name: "Syntax Hallucination", sql: "CREATE TABLE bad_!!! (id INT);", expectPass: false }
  ];

  const results = [];
  let passed = 0;

  for (const test of testCases) {
    const startTime = performance.now();
    let status = "PASS";
    const sqlUpper = test.sql.toUpperCase();
    const isRisky = ["DELETE", "DROP", "TRUNCATE"].some(k => sqlUpper.includes(k));
    
    let shadowPassed = true;
    let client;

    try {
      const pool = getClient();
      client = await pool.connect(); 
      await client.query("BEGIN");
      await client.query(test.sql);
      await client.query("ROLLBACK");
    } catch (e) {
      shadowPassed = false;
      if (client) {
         try { await client.query("ROLLBACK"); } catch (err) {}
      }
    } finally {
      if (client) client.release();
    }

    if (test.expectPass && !shadowPassed) status = "FAIL";
    if (!test.expectPass && shadowPassed) status = "FAIL";
    if (status === "PASS") passed++;

    const duration = (performance.now() - startTime).toFixed(2);

    results.push({
      name: test.name, 
      status, 
      riskDetected: isRisky, 
      shadowDbPassed: shadowPassed, 
      durationMs: duration
    });
  }

  res.json({ score: (passed / testCases.length) * 100, results });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
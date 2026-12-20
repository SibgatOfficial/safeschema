import express from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import { Command } from "@langchain/langgraph";
import { makeWorkflow, ReviewError, type Services } from "./agent.js";
import { evaluate } from "../client/src/policy.js";

export function createApi(
  service: Services,
  token: string,
  exportsEnabled = true,
  now = Date.now,
) {
  if (!token || token.trim().length < 24)
    throw Error(
      "Set SAFESCHEMA_TOKEN to a private random value of at least 24 characters.",
    );
  const pending = new Map<
    string,
    { workflow: ReturnType<typeof makeWorkflow>; expires: number }
  >();
  const app = express();
  const origin = process.env.CLIENT_ORIGIN || "http://localhost:5173";
  app.use(
    cors({ origin }),
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      if (
        (req.headers.origin && req.headers.origin !== origin) ||
        req.headers.authorization !== "Bearer " + token
      )
        return res
          .status(401)
          .json({ error: "Check your local token and origin." });
      for (const [id, item] of pending)
        if (item.expires <= now()) pending.delete(id);
      next();
    },
    express.json({ limit: "8kb" }),
  );
  app.get("/schema", async (_req, res) =>
    res.json({
      schema: await service.columns(),
      writes: false,
      exportsEnabled,
    }),
  );
  app.get("/eval", (_req, res) => res.json({ results: evaluate() }));
  app.post("/start", async (req, res) => {
    const body = req.body ?? {};
    const raw = body.sql ?? body.prompt;
    if (
      Object.keys(body).length !== 1 ||
      typeof raw !== "string" ||
      !raw.trim() ||
      raw.length > 2000
    )
      return res
        .status(400)
        .json({ error: "Submit one prompt or SQL statement." });
    if (pending.size >= 100)
      return res.status(429).json({ error: "Too many pending reviews." });
    const thread_id = randomUUID();
    const workflow = makeWorkflow(service);
    const config = { configurable: { thread_id } };
    await workflow.invoke(body, config);
    const state = await workflow.getState(config);
    const review = state.tasks[0]?.interrupts[0]?.value;
    if (!review) throw Error("No pending review");
    pending.set(thread_id, { workflow, expires: now() + 600000 });
    res.json({ thread_id, interrupt: review });
  });
  app.post("/resume", async (req, res) => {
    const { thread_id, approved } = req.body ?? {};
    if (
      typeof approved !== "boolean" ||
      typeof thread_id !== "string" ||
      Object.keys(req.body).length !== 2
    )
      return res
        .status(400)
        .json({ error: "Submit only a review ID and decision." });
    const item = pending.get(thread_id);
    if (!item)
      return res
        .status(409)
        .json({ error: "Expired or completed. Preview again." });
    if (approved && !exportsEnabled)
      return res.status(403).json({ error: "Exports are disabled." });
    pending.delete(thread_id);
    const result = await item.workflow.invoke(
      new Command({ resume: approved }),
      { configurable: { thread_id } },
    );
    res.json({ result });
  });
  const failure: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof ReviewError)
      return res.status(422).json({ error: error.message });
    res.status(500).json({
      error:
        "Could not confirm the operation. Refresh the schema before retrying.",
    });
  };
  app.use(failure);
  return app;
}

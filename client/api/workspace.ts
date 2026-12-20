import type { IncomingMessage, ServerResponse } from "node:http";
import { configure, Notice, store } from "../server/storage.js";
import { service } from "../server/service.js";
const execute = service(store);
export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "private, no-store");
  try {
    if (
      req.method !== "POST" ||
      req.headers["x-safeschema"] !== "1" ||
      !req.headers["content-type"]?.startsWith("application/json") ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      throw new Notice("Use the SafeSchema workspace.", 403);
    if (
      req.headers.origin &&
      new URL(req.headers.origin).host !== req.headers.host
    )
      throw new Notice("Invalid origin.", 403);
    await configure();
    let body = req.body;
    if (body === undefined) {
      let buffer = "";
      for await (const chunk of req) {
        buffer += chunk;
        if (buffer.length > 16000) throw new Notice("Request too large.", 413);
      }
      body = JSON.parse(buffer);
    }
    if (
      !body ||
      typeof body !== "object" ||
      JSON.stringify(body).length > 16000
    )
      throw new Notice("Invalid request.");
    const cookie =
      req.headers.cookie?.match(/(?:^|;\s*)ss_session=([^;]+)/)?.[1] ?? "";
    const ip = String(
      req.headers["x-vercel-forwarded-for"] ||
        req.socket.remoteAddress ||
        "local",
    ).split(",")[0];
    const out = await execute(
      body as Record<string, unknown>,
      cookie,
      ip,
      (value) =>
        res.setHeader(
          "Set-Cookie",
          "ss_session=" +
            value +
            "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
            (value ? 86400 : 0) +
            (process.env.VERCEL ? "; Secure" : ""),
        ),
    );
    res.end(JSON.stringify(out));
  } catch (e) {
    res.statusCode = e instanceof Notice ? e.status : 503;
    if (!(e instanceof Notice))
      console.error("Workspace error", e instanceof Error ? e.name : "unknown");
    res.end(
      JSON.stringify({
        error:
          e instanceof Notice
            ? e.message
            : "The service is unavailable. Your editor is still here. Try again.",
      }),
    );
  }
}

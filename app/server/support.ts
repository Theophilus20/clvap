/**
 * Node adapter for the support desk (dev server and self-hosted `server/serve.ts`).
 * The logic lives in ../api/_lib/support.ts, shared with the Vercel functions in ../api/support/.
 *
 *   GET  /api/support/challenge  → signed proof-of-work challenge
 *   POST /api/support            → validated, bot-checked ticket → delivered privately to the team
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { MAX_BODY_BYTES, handleTicket, issueChallenge } from "../api/_lib/support.ts";

/** Only honour X-Forwarded-For behind a trusted reverse proxy; otherwise anyone could spoof their IP. */
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
// Number of trusted proxies in front of the app. Each appends the address it saw on the right of
// X-Forwarded-For, so the client address is the Nth entry from the right; entries further left are
// client-supplied and can be forged.
const PROXY_HOPS = Math.max(1, Number(process.env.TRUST_PROXY_HOPS ?? 1) || 1);

function clientIp(req: IncomingMessage): string {
  if (TRUST_PROXY) {
    const fwd = req.headers["x-forwarded-for"];
    const hops = (Array.isArray(fwd) ? fwd.join(",") : fwd ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const client = hops[hops.length - PROXY_HOPS];
    if (client) return client;
  }
  return req.socket.remoteAddress || "unknown";
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

class PayloadTooLarge extends Error {}

function readBody(req: IncomingMessage, limit = MAX_BODY_BYTES, hardCap = 1_048_576): Promise<string> {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    let over = false;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > hardCap) {
        // stop reading an abusive stream; the handler answers 413 and closes the connection
        req.pause();
        reject(new PayloadTooLarge());
      } else if (size > limit) over = true; // keep draining small overruns so the client still receives the 413
      else chunks.push(c);
    });
    req.on("end", () => (over ? reject(new PayloadTooLarge()) : resolveBody(Buffer.concat(chunks).toString("utf8"))));
    req.on("error", reject);
  });
}

/** Returns true if the request was handled. */
export async function handleSupport(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = (req.url ?? "").split("?")[0];
  if (url === "/api/support/challenge" && req.method === "GET") {
    json(res, 200, issueChallenge());
    return true;
  }
  if (url !== "/api/support" || req.method !== "POST") return false;

  let bodyText: string;
  try {
    bodyText = await readBody(req);
  } catch (e) {
    if (e instanceof PayloadTooLarge) {
      res.setHeader("connection", "close");
      json(res, 413, { error: "payload_too_large" });
      res.on("finish", () => req.destroy());
      return true;
    }
    json(res, 400, { error: "bad_request" });
    return true;
  }
  const result = await handleTicket({ ip: clientIp(req), bodyText });
  json(res, result.status, result.body);
  return true;
}

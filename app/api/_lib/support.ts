/**
 * CLVAP support desk: platform-neutral core used by the Vercel functions (app/api/support/*),
 * the self-hosted server (app/server/serve.ts) and the dev server. Zero dependencies.
 *
 *   issueChallenge()          → signed proof-of-work challenge
 *   handleTicket({ip, body})  → validated, bot-checked ticket → delivered privately to the team
 *
 * Bot defences (layered, no third-party account required):
 *   1. Proof of work: SHA-256(salt + nonce) must start with `difficulty` zero bits. Challenges are
 *      HMAC-signed, expire after 10 minutes and are single-use.
 *   2. Honeypot field that humans never see, and a minimum fill time (bots submit instantly).
 *   3. Per-IP rate limit (5 tickets per hour).
 *   4. Optional Cloudflare Turnstile when TURNSTILE_SECRET is set.
 *
 * Shared state (single-use challenges, rate limits) lives in Upstash Redis when its REST URL and
 * token are set, so it holds across serverless instances. Without them it is kept in memory,
 * which is only reliable on a single long-running server.
 *
 * Delivery (at least one channel must succeed):
 *   - Email via SMTP (SUPPORT_EMAIL_TO + SMTP_USER + SMTP_PASS; Gmail by default). The team address
 *     only lives in server configuration and is never shown to visitors.
 *   - Slack or Discord webhook (SUPPORT_WEBHOOK_URL).
 *   - Append-only JSONL file (SUPPORT_INBOX), only for self-hosted servers with a persistent disk.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { connect as connectNet, type Socket } from "node:net";
import { connect as connectTls } from "node:tls";

const env = (name: string) => {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
};

const SECRET = env("SUPPORT_SECRET") ?? randomBytes(32).toString("hex");
const DIFFICULTY = Number(env("SUPPORT_POW_DIFFICULTY") ?? 17); // ~131k hashes on average (≈0.5 s desktop, 1–2 s phone)
const CHALLENGE_TTL = 10 * 60 * 1000;
const MIN_FILL_MS = 3000;
const RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 5 };
export const MAX_BODY_BYTES = 16_384;
const CATEGORIES = ["integration", "technical", "security", "partnership", "other"] as const;
const IS_PRODUCTION = env("NODE_ENV") === "production" || !!env("VERCEL");

if (!env("SUPPORT_SECRET") && IS_PRODUCTION) {
  console.error("[support] SUPPORT_SECRET is not set: each instance signs challenges with its own key, so verification fails across instances.");
}

export type SupportResult = { status: number; body: Record<string, unknown> };
export type Ticket = {
  id: string;
  at: string;
  category: string;
  name: string;
  email: string;
  project: string;
  message: string;
  locale: string;
  ip: string;
};

// ─── shared state ────────────────────────────────────────────────────────────────────────────

interface Store {
  /** Marks a challenge as used. Resolves false if it was already used. */
  claimChallenge(id: string, ttlMs: number): Promise<boolean>;
  /** Tickets accepted from this IP in the current window. */
  hits(ip: string): Promise<number>;
  /** Records one more accepted ticket and returns the new count (atomic across instances). */
  addHit(ip: string): Promise<number>;
}

class MemoryStore implements Store {
  private used = new Map<string, number>(); // challenge id → expiry
  private counts = new Map<string, { n: number; reset: number }>(); // ip → window
  private prune() {
    const now = Date.now();
    for (const [k, e] of this.used) if (e < now) this.used.delete(k);
    for (const [k, w] of this.counts) if (w.reset < now) this.counts.delete(k);
  }
  async claimChallenge(id: string, ttlMs: number) {
    this.prune();
    if (this.used.has(id)) return false;
    this.used.set(id, Date.now() + ttlMs);
    return true;
  }
  async hits(ip: string) {
    const w = this.counts.get(ip);
    return w && w.reset > Date.now() ? w.n : 0;
  }
  async addHit(ip: string) {
    const now = Date.now();
    const w = this.counts.get(ip);
    if (!w || w.reset < now) {
      this.counts.set(ip, { n: 1, reset: now + RATE_LIMIT.windowMs });
      return 1;
    }
    return ++w.n;
  }
}

/** Upstash Redis over its REST API (works from serverless functions; no client library needed). */
class UpstashStore implements Store {
  private url: string;
  private token: string;
  constructor(url: string, token: string) {
    this.url = url;
    this.token = token;
  }
  private async pipeline(commands: (string | number)[][]): Promise<unknown[]> {
    const res = await fetch(`${this.url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`upstash responded ${res.status}`);
    const out = (await res.json()) as { result?: unknown; error?: string }[];
    const failed = out.find((r) => r.error);
    if (failed) throw new Error(`upstash: ${failed.error}`);
    return out.map((r) => r.result);
  }
  async claimChallenge(id: string, ttlMs: number) {
    const [r] = await this.pipeline([["SET", `clvap:pow:${id}`, "1", "PX", ttlMs, "NX"]]);
    return r === "OK";
  }
  async hits(ip: string) {
    const [r] = await this.pipeline([["GET", `clvap:rl:${ip}`]]);
    return Number(r ?? 0);
  }
  async addHit(ip: string) {
    const key = `clvap:rl:${ip}`;
    // SET … NX starts the window with its expiry; INCR keeps that expiry.
    const [, n] = await this.pipeline([["SET", key, "0", "PX", RATE_LIMIT.windowMs, "NX"], ["INCR", key]]);
    return Number(n);
  }
}

const memory = new MemoryStore();
const redisUrl = env("UPSTASH_REDIS_REST_URL") ?? env("KV_REST_API_URL");
const redisToken = env("UPSTASH_REDIS_REST_TOKEN") ?? env("KV_REST_API_TOKEN");
const shared: Store | undefined = redisUrl && redisToken ? new UpstashStore(redisUrl, redisToken) : undefined;
if (!shared && env("VERCEL")) {
  console.warn("[support] No Upstash Redis configured: replay protection and rate limits only hold within one serverless instance.");
}

/** Uses the shared store; if it is unreachable, falls back to memory so the form keeps working. */
async function store<T>(op: (s: Store) => Promise<T>): Promise<T> {
  if (shared) {
    try {
      return await op(shared);
    } catch (e) {
      console.error("[support] shared store unavailable, using memory", e);
    }
  }
  return op(memory);
}

// ─── bot checks ──────────────────────────────────────────────────────────────────────────────

const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sign = (payload: string) => createHmac("sha256", SECRET).update(payload).digest("base64url");

export function issueChallenge() {
  const id = randomBytes(12).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const payload = JSON.stringify({ id, salt, difficulty: DIFFICULTY, exp: Date.now() + CHALLENGE_TTL });
  return { token: `${b64(payload)}.${sign(payload)}`, salt, difficulty: DIFFICULTY };
}

function leadingZeroBits(hex: string): number {
  let bits = 0;
  for (const ch of hex) {
    const v = parseInt(ch, 16);
    if (v === 0) {
      bits += 4;
      continue;
    }
    return bits + Math.clz32(v) - 28;
  }
  return bits;
}

export async function verifyPow(token: string, nonce: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const [p64, sig] = String(token).split(".");
  if (!p64 || !sig) return { ok: false, reason: "malformed challenge" };
  const payload = Buffer.from(p64, "base64url").toString();
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "invalid challenge signature" };
  const { id, salt, difficulty, exp } = JSON.parse(payload) as { id: string; salt: string; difficulty: number; exp: number };
  if (Date.now() > exp) return { ok: false, reason: "challenge expired" };
  const hash = createHash("sha256").update(salt + String(nonce)).digest("hex");
  if (leadingZeroBits(hash) < difficulty) return { ok: false, reason: "proof of work failed" };
  // Claimed only after the work checks out, so a wrong nonce does not burn the challenge.
  if (!(await store((s) => s.claimChallenge(id, Math.max(1, exp - Date.now()))))) return { ok: false, reason: "challenge already used" };
  return { ok: true };
}

async function verifyTurnstile(token: string | undefined, ip: string): Promise<boolean> {
  const secret = env("TURNSTILE_SECRET");
  if (!secret) return true; // optional layer
  if (!token) return false;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret, response: token, remoteip: ip }),
    signal: AbortSignal.timeout(5000),
  });
  return Boolean(((await r.json()) as { success?: boolean }).success);
}

const clean = (v: unknown, max: number) =>
  String(v ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);

const decoyId = () => "CLV-" + randomBytes(3).toString("hex").toUpperCase();

// ─── ticket handling ─────────────────────────────────────────────────────────────────────────

/** Validates, bot-checks and delivers one ticket. `bodyText` must already be size-limited by the caller. */
export async function handleTicket({ ip, bodyText }: { ip: string; bodyText: string }): Promise<SupportResult> {
  if ((await store((s) => s.hits(ip))) >= RATE_LIMIT.max) return { status: 429, body: { error: "rate_limited" } };

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return { status: 400, body: { error: "bad_request" } };
  }

  // Honeypot and timing: answer like a success so bots learn nothing.
  const elapsed = Number(body.elapsedMs);
  if (clean(body.website, 200) !== "" || !Number.isFinite(elapsed) || elapsed < MIN_FILL_MS) {
    return { status: 200, body: { ok: true, id: decoyId() } };
  }
  const pow = await verifyPow(String(body.token ?? ""), String(body.nonce ?? ""));
  if (!pow.ok) return { status: 403, body: { error: "bot_check_failed", reason: pow.reason } };
  if (!(await verifyTurnstile(body.turnstileToken as string | undefined, ip))) {
    return { status: 403, body: { error: "bot_check_failed", reason: "turnstile" } };
  }

  const ticket: Ticket = {
    id: decoyId(),
    at: new Date().toISOString(),
    category: CATEGORIES.includes(body.category as (typeof CATEGORIES)[number]) ? String(body.category) : "other",
    name: clean(body.name, 120),
    email: clean(body.email, 200),
    project: clean(body.project, 120),
    message: clean(body.message, 5000),
    locale: clean(body.locale, 10),
    ip,
  };
  if (!ticket.name || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(ticket.email) || ticket.message.length < 20) {
    return { status: 422, body: { error: "invalid_fields" } };
  }
  // Atomic count: concurrent requests (or other instances) all passed the first check while this
  // one was verifying, so this increment is what actually enforces the limit.
  if ((await store((s) => s.addHit(ip))) > RATE_LIMIT.max) return { status: 429, body: { error: "rate_limited" } };

  try {
    await deliver(ticket);
  } catch (e) {
    console.error("[support] delivery failed", e);
    return { status: 502, body: { error: "delivery_failed" } };
  }
  return { status: 200, body: { ok: true, id: ticket.id } };
}

// ─── delivery ────────────────────────────────────────────────────────────────────────────────

async function deliver(ticket: Ticket) {
  const channels: [string, () => Promise<void>][] = [];
  if (env("SUPPORT_EMAIL_TO") && env("SMTP_USER") && env("SMTP_PASS")) channels.push(["email", () => sendEmail(ticket)]);
  if (env("SUPPORT_WEBHOOK_URL")) channels.push(["webhook", () => sendWebhook(ticket, env("SUPPORT_WEBHOOK_URL")!)]);
  if (env("SUPPORT_INBOX")) channels.push(["inbox", () => appendInbox(ticket, env("SUPPORT_INBOX")!)]);

  if (channels.length === 0) {
    if (IS_PRODUCTION) throw new Error("no delivery channel configured (set SUPPORT_EMAIL_TO + SMTP_USER + SMTP_PASS)");
    console.info("[support] (dev) no delivery channel configured; ticket:", JSON.stringify(ticket));
    return;
  }
  const results = await Promise.allSettled(channels.map(([, send]) => send()));
  results.forEach((r, i) => r.status === "rejected" && console.error(`[support] ${channels[i][0]} delivery failed`, r.reason));
  if (!results.some((r) => r.status === "fulfilled")) throw new Error("every delivery channel failed");
}

async function appendInbox(ticket: Ticket, path: string) {
  await mkdir(dirname(path), { recursive: true });
  await appendFile(path, JSON.stringify(ticket) + "\n");
}

async function sendWebhook(ticket: Ticket, hook: string) {
  // Neutralise markup and mentions: user text must never ping @channel/@everyone or inject links.
  const esc = (s: unknown) =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/@(everyone|here|channel)/gi, "@​$1");
  const text = `*New CLVAP support ticket ${ticket.id}* [${ticket.category}]\nFrom: ${esc(ticket.name)} (${esc(ticket.email)})${ticket.project ? ` · ${esc(ticket.project)}` : ""}\n\n${esc(ticket.message)}`;
  const res = await fetch(hook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, content: text.slice(0, 1900), allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`webhook responded ${res.status}`);
}

/** RFC 2047 encoded header value: safe for any Unicode and immune to header injection. */
const encodeHeader = (s: string) => `=?UTF-8?B?${Buffer.from(s.replace(/[\r\n]+/g, " ")).toString("base64")}?=`;
const wrap76 = (s: string) => s.replace(/.{1,76}/g, "$&\r\n").trimEnd();

export function buildEmail(ticket: Ticket, from: string, to: string): string {
  const subject = `[CLVAP support] ${ticket.category} · ${ticket.id} · ${ticket.name}`;
  const text = [
    `New support ticket ${ticket.id}`,
    "",
    `Category: ${ticket.category}`,
    `From:     ${ticket.name} <${ticket.email}>`,
    `Project:  ${ticket.project || "-"}`,
    `Language: ${ticket.locale || "-"}`,
    `Received: ${ticket.at}`,
    "",
    ticket.message,
    "",
    "--",
    "Reply to this email to answer the sender directly. Sent by the CLVAP support form after its bot check.",
  ].join("\r\n");
  return [
    `From: ${encodeHeader("CLVAP Support")} <${from}>`,
    `To: <${to}>`,
    `Reply-To: <${ticket.email}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${ticket.id}.${randomBytes(8).toString("hex")}@clvap.support>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(Buffer.from(text).toString("base64")),
  ].join("\r\n");
}

/**
 * Minimal SMTP client (implicit TLS on 465 by default, as Gmail expects). Only what one message
 * needs: EHLO, AUTH PLAIN, MAIL FROM, RCPT TO, DATA, QUIT.
 */
async function sendEmail(ticket: Ticket) {
  const host = env("SMTP_HOST") ?? "smtp.gmail.com";
  const port = Number(env("SMTP_PORT") ?? 465);
  const secure = env("SMTP_SECURE") !== "false";
  const user = env("SMTP_USER")!;
  const pass = env("SMTP_PASS")!.replace(/\s+/g, ""); // Gmail shows app passwords in groups of four
  const to = env("SUPPORT_EMAIL_TO")!;
  for (const a of [user, to]) if (/[\r\n<>]/.test(a)) throw new Error("invalid address in SMTP configuration");

  const socket: Socket = secure ? connectTls({ host, port, servername: host }) : connectNet({ host, port });
  socket.setTimeout(12_000);
  let buffer = "";
  const waiters: ((line: string) => void)[] = [];
  const failures: ((e: Error) => void)[] = [];
  socket.setEncoding("utf8");
  socket.on("data", (chunk: string) => {
    buffer += chunk;
    // A reply is complete when a line has "NNN " (space) after the code; "NNN-" lines continue it.
    let m: RegExpExecArray | null;
    while ((m = /^(\d{3}) .*\r?\n/m.exec(buffer))) {
      const end = m.index + m[0].length;
      const reply = buffer.slice(0, end);
      buffer = buffer.slice(end);
      waiters.shift()?.(reply);
    }
  });
  const fail = (e: Error) => failures.splice(0).forEach((f) => f(e));
  socket.on("error", fail);
  socket.on("timeout", () => {
    fail(new Error("SMTP timeout"));
    socket.destroy();
  });

  const reply = () =>
    new Promise<string>((resolve, reject) => {
      waiters.push(resolve);
      failures.push(reject);
    });
  const expect = async (pending: Promise<string>, code: string) => {
    const r = await pending;
    if (!r.startsWith(code)) throw new Error(`SMTP: expected ${code}, got ${r.trim().split("\n").pop()}`);
    return r;
  };
  const send = (line: string, code: string) => {
    const pending = reply();
    socket.write(line + "\r\n");
    return expect(pending, code);
  };

  try {
    await expect(reply(), "220");
    await send("EHLO clvap.support", "250");
    await send(`AUTH PLAIN ${Buffer.from(`\u0000${user}\u0000${pass}`).toString("base64")}`, "235");
    await send(`MAIL FROM:<${user}>`, "250");
    await send(`RCPT TO:<${to}>`, "250");
    await send("DATA", "354");
    // base64 body lines never start with "." so no dot-stuffing is needed
    await send(`${buildEmail(ticket, user, to)}\r\n.`, "250");
    socket.write("QUIT\r\n");
  } finally {
    socket.end();
  }
}

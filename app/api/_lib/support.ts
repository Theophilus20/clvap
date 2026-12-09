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
 *   - Email via Resend (SUPPORT_EMAIL_TO + RESEND_API_KEY + SUPPORT_EMAIL_FROM on a verified domain),
 *     or via SMTP (SMTP_USER + SMTP_PASS; Gmail by default) when no Resend key is set. The team
 *     address only lives in server configuration and is never shown to visitors.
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
  /** Current count for a rate-limit key (e.g. "ip:1.2.3.4") within its window. */
  hits(key: string): Promise<number>;
  /** Adds one to the key's count and returns the new value (atomic across instances). */
  addHit(key: string, windowMs: number): Promise<number>;
}

class MemoryStore implements Store {
  private used = new Map<string, number>(); // challenge id → expiry
  private counts = new Map<string, { n: number; reset: number }>(); // key → window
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
  async hits(key: string) {
    const w = this.counts.get(key);
    return w && w.reset > Date.now() ? w.n : 0;
  }
  async addHit(key: string, windowMs: number) {
    const now = Date.now();
    const w = this.counts.get(key);
    if (!w || w.reset < now) {
      this.counts.set(key, { n: 1, reset: now + windowMs });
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
  async hits(key: string) {
    const [r] = await this.pipeline([["GET", `clvap:rl:${key}`]]);
    return Number(r ?? 0);
  }
  async addHit(key: string, windowMs: number) {
    const k = `clvap:rl:${key}`;
    // SET … NX starts the window with its expiry; INCR keeps that expiry.
    const [, n] = await this.pipeline([["SET", k, "0", "PX", windowMs, "NX"], ["INCR", k]]);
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

/** Single-line fields (name, email, project): line breaks collapse to a space. */
const line = (v: unknown, max: number) => clean(String(v ?? "").replace(/[\r\n\u2028\u2029]+/g, " "), max);

const decoyId = () => "CLV-" + randomBytes(3).toString("hex").toUpperCase();

// ─── ticket handling ─────────────────────────────────────────────────────────────────────────

/** Validates, bot-checks and delivers one ticket. `bodyText` must already be size-limited by the caller. */
export async function handleTicket({ ip, bodyText }: { ip: string; bodyText: string }): Promise<SupportResult> {
  if ((await store((s) => s.hits(`ip:${ip}`))) >= RATE_LIMIT.max) return { status: 429, body: { error: "rate_limited" } };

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
    name: line(body.name, 120),
    email: line(body.email, 200),
    project: line(body.project, 120),
    message: clean(body.message, 5000),
    locale: line(body.locale, 10),
    ip,
  };
  if (!ticket.name || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(ticket.email) || ticket.message.length < 20) {
    return { status: 422, body: { error: "invalid_fields" } };
  }
  // Atomic count: concurrent requests (or other instances) all passed the first check while this
  // one was verifying, so this increment is what actually enforces the limit.
  if ((await store((s) => s.addHit(`ip:${ip}`, RATE_LIMIT.windowMs))) > RATE_LIMIT.max) return { status: 429, body: { error: "rate_limited" } };

  try {
    await deliver(ticket);
  } catch (e) {
    console.error("[support] delivery failed", e);
    return { status: 502, body: { error: "delivery_failed" } };
  }
  return { status: 200, body: { ok: true, id: ticket.id } };
}

// ─── delivery ────────────────────────────────────────────────────────────────────────────────

type Mail = {
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  /** Resend tag value (letters, digits, "_" and "-"). */
  tag: string;
  /** Same key, same email: retries never send twice. */
  idempotencyKey: string;
  /** Marks an automatic reply (RFC 3834) so mail systems never answer it with their own auto-replies. */
  autoReply?: boolean;
};

/** Confirmations to one address per day: stops anyone using the form to mail-bomb a third party. */
const ACK_LIMIT = { windowMs: 24 * 60 * 60 * 1000, max: 3 };
const mailerConfigured = () => !!env("RESEND_API_KEY") || !!(env("SMTP_USER") && env("SMTP_PASS"));

async function deliver(ticket: Ticket) {
  const to = env("SUPPORT_EMAIL_TO");
  const channels: [string, () => Promise<void>][] = [];
  if (to && mailerConfigured()) channels.push(["email", () => sendMail(teamEmail(ticket, to))]);
  if (env("SUPPORT_WEBHOOK_URL")) channels.push(["webhook", () => sendWebhook(ticket, env("SUPPORT_WEBHOOK_URL")!)]);
  if (env("SUPPORT_INBOX")) channels.push(["inbox", () => appendInbox(ticket, env("SUPPORT_INBOX")!)]);

  if (channels.length === 0) {
    if (IS_PRODUCTION) throw new Error("no delivery channel configured (set SUPPORT_EMAIL_TO + RESEND_API_KEY + SUPPORT_EMAIL_FROM)");
    console.info("[support] (dev) no delivery channel configured; ticket:", JSON.stringify(ticket));
    return;
  }
  const results = await Promise.allSettled(channels.map(([, send]) => send()));
  results.forEach((r, i) => r.status === "rejected" && console.error(`[support] ${channels[i][0]} delivery failed`, r.reason));
  if (!results.some((r) => r.status === "fulfilled")) throw new Error("every delivery channel failed");

  // The team has the ticket; now acknowledge it to the sender. Best effort: never fails the request.
  if (to && mailerConfigured() && env("SUPPORT_CONFIRMATION") !== "off") {
    try {
      const sent = await store((s) => s.addHit(`ack:${ticket.email.toLowerCase()}`, ACK_LIMIT.windowMs));
      if (sent > ACK_LIMIT.max) console.info(`[support] confirmation for ${ticket.id} skipped: daily limit for this address`);
      else await sendMail(confirmationEmail(ticket));
    } catch (e) {
      console.error(`[support] confirmation for ${ticket.id} failed`, e);
    }
  }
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

// ─── email templates ─────────────────────────────────────────────────────────────────────────
// Table-based, inline-styled HTML with a plain-text twin: renders the same in Gmail, Outlook and
// Apple Mail, adapts to dark mode where supported, and loads no remote images (nothing to block,
// nothing that tracks). The logo is the Compound mark drawn with table cells.

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif";
const MONO = "'SFMono-Regular',Menlo,Consolas,'Liberation Mono',monospace";
const C = { paper: "#f4f3ef", card: "#ffffff", soft: "#f7f6f3", line: "#e7e5e0", ink: "#0e0e10", text: "#3d3d43", muted: "#6b6a72", red: "#f2453d", redInk: "#bf2b23", redSoft: "#fdecea", good: "#056b18" };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const paragraphs = (s: string) => esc(s).replace(/\r?\n/g, "<br>");

const CATEGORY_EN: Record<string, string> = { integration: "Integration help", technical: "Technical issue", security: "Security report", partnership: "Partnership", other: "Other" };

/** The Compound mark: three blocks growing 1 → 2 → 3, the largest in brand red. */
function logo(): string {
  const cell = (r: number, c: number) => {
    if (r <= 2 && c >= 3) return `<td width="4" height="4" style="width:4px;height:4px;font-size:0;line-height:0;background:${C.red};"></td>`;
    if (((r === 3 || r === 4) && (c === 1 || c === 2)) || (r === 5 && c === 0)) return `<td width="4" height="4" class="mark" style="width:4px;height:4px;font-size:0;line-height:0;background:${C.ink};"></td>`;
    return `<td width="4" height="4" style="width:4px;height:4px;font-size:0;line-height:0;"></td>`;
  };
  const grid = Array.from({ length: 6 }, (_, r) => `<tr>${Array.from({ length: 6 }, (_, c) => cell(r, c)).join("")}</tr>`).join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="padding-right:10px;vertical-align:middle;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" aria-hidden="true">${grid}</table></td>
    <td class="ink" style="vertical-align:middle;font:700 17px/1 ${FONT};letter-spacing:-0.02em;color:${C.ink};">CLVAP</td>
  </tr></table>`;
}

function layout(o: { lang: string; title: string; preheader: string; body: string; footer: string }): string {
  return `<!doctype html>
<html lang="${esc(o.lang)}" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(o.title)}</title>
<style>
  body { margin:0; padding:0; background:${C.paper}; -webkit-text-size-adjust:100%; }
  a { color:${C.redInk}; }
  @media (max-width:620px) { .card { padding:28px 22px !important; } .h1 { font-size:23px !important; } .stack { display:block !important; width:100% !important; } }
  @media (prefers-color-scheme:dark) {
    body, .bg { background:#0a0a0b !important; }
    .card { background:#141416 !important; border-color:#26262a !important; }
    .soft { background:#1a1a1d !important; border-color:#26262a !important; }
    .ink { color:#f3f2ef !important; }
    .text { color:#d6d5d1 !important; }
    .muted { color:#a1a0a8 !important; }
    .line { border-color:#26262a !important; }
    .mark { background:#f3f2ef !important; }
    .btn { background:#f3f2ef !important; }
    .btn a { color:#0e0e10 !important; }
  }
</style>
</head>
<body class="bg" style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(o.preheader)}${"&#8199;&#847;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background:${C.paper};">
  <tr><td align="center" style="padding:36px 12px 40px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
      <tr><td style="padding:0 6px 22px;">${logo()}</td></tr>
      <tr><td class="card" style="background:${C.card};border:1px solid ${C.line};border-radius:16px;padding:40px 44px;">${o.body}</td></tr>
      <tr><td class="muted" style="padding:22px 12px 0;font:12px/1.65 ${FONT};color:${C.muted};text-align:center;">${o.footer}</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

const eyebrow = (s: string) => `<div class="muted" style="font:600 11px/1 ${MONO};letter-spacing:0.12em;text-transform:uppercase;color:${C.muted};margin:0 0 14px;">${s}</div>`;
const h1 = (s: string) => `<h1 class="h1 ink" style="margin:0 0 18px;font:700 27px/1.2 ${FONT};letter-spacing:-0.025em;color:${C.ink};">${s}</h1>`;
const p = (s: string, extra = "") => `<p class="text" style="margin:0 0 16px;font:15px/1.65 ${FONT};color:${C.text};${extra}">${s}</p>`;
const pill = (s: string, color: string, bg: string) => `<span style="display:inline-block;padding:5px 10px;border-radius:999px;background:${bg};color:${color};font:600 12px/1 ${FONT};">${s}</span>`;
const button = (href: string, label: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 6px;"><tr><td class="btn" style="background:${C.ink};border-radius:10px;"><a href="${esc(href)}" style="display:inline-block;padding:13px 22px;font:600 14px/1 ${FONT};color:#ffffff;text-decoration:none;border-radius:10px;">${label}</a></td></tr></table>`;
const rows = (items: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${items
    .map(([k, v], i) => `<tr><td class="muted stack line" style="width:120px;padding:11px 12px 11px 0;${i ? `border-top:1px solid ${C.line};` : ""}font:13px/1.5 ${FONT};color:${C.muted};vertical-align:top;">${k}</td><td class="ink stack line" style="padding:11px 0;${i ? `border-top:1px solid ${C.line};` : ""}font:14px/1.5 ${FONT};color:${C.ink};vertical-align:top;">${v}</td></tr>`)
    .join("")}</table>`;
const panel = (inner: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 22px;"><tr><td class="soft" style="background:${C.soft};border:1px solid ${C.line};border-radius:12px;padding:6px 18px;">${inner}</td></tr></table>`;

/** First name only, and only when it looks like a name: the confirmation never repeats free text. */
function safeFirstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}\p{M}][\p{L}\p{M}'’.-]{0,29}$/u.test(first) ? first : "";
}

const LOCALE_TAG: Record<string, string> = { en: "en-GB", zh: "zh-CN", ja: "ja-JP", ko: "ko-KR", fr: "fr-FR", es: "es-ES", de: "de-DE", pt: "pt-BR", ru: "ru-RU" };
function formatDate(iso: string, lang: string): string {
  try {
    return `${new Intl.DateTimeFormat(LOCALE_TAG[lang] ?? "en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(new Date(iso))} UTC`;
  } catch {
    return iso;
  }
}

export function teamEmail(ticket: Ticket, to: string): Mail {
  const security = ticket.category === "security";
  const topic = CATEGORY_EN[ticket.category] ?? "Other";
  const first = safeFirstName(ticket.name) || ticket.name.slice(0, 30);
  const subject = `${security ? "[Security] " : ""}New ticket from ${ticket.name} · ${topic} · ${ticket.id}`.replace(/[\r\n]+/g, " ");
  const replyHref = `mailto:${ticket.email}?subject=${encodeURIComponent(`Re: Your CLVAP support request [${ticket.id}]`)}`;
  const received = formatDate(ticket.at, "en");
  const banner = security
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;"><tr><td style="background:${C.redSoft};border-radius:10px;padding:12px 16px;font:600 13px/1.4 ${FONT};color:${C.redInk};">&#9679;&nbsp; Security report: triage within 24 hours</td></tr></table>`
    : "";
  const body = `${banner}
    ${eyebrow(`New support ticket · ${esc(ticket.id)}`)}
    ${h1(esc(ticket.name))}
    <div style="margin:0 0 22px;">${pill(esc(topic), security ? C.redInk : C.ink, security ? C.redSoft : "#efeeea")}&nbsp;${pill(esc((ticket.locale || "en").toUpperCase()), C.muted, "#efeeea")}</div>
    ${panel(rows([
      ["From", `${esc(ticket.name)}<br><a href="mailto:${esc(ticket.email)}" style="color:${C.redInk};text-decoration:none;">${esc(ticket.email)}</a>`],
      ["Project", ticket.project ? esc(ticket.project) : `<span class="muted" style="color:${C.muted};">Not given</span>`],
      ["Received", esc(received)],
      ["Ticket", `<span style="font-family:${MONO};">${esc(ticket.id)}</span>`],
    ]))}
    <div class="muted" style="font:600 11px/1 ${MONO};letter-spacing:0.12em;text-transform:uppercase;color:${C.muted};margin:0 0 10px;">Message</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 26px;"><tr><td class="soft text" style="background:${C.soft};border-left:3px solid ${C.red};border-radius:4px 10px 10px 4px;padding:16px 18px;font:15px/1.65 ${FONT};color:${C.text};">${paragraphs(ticket.message)}</td></tr></table>
    ${button(replyHref, `Reply to ${esc(first)} &rarr;`)}
    <p class="muted" style="margin:10px 0 0;font:13px/1.6 ${FONT};color:${C.muted};">Or simply press Reply: the sender's address is set as Reply-To. They have already received an automatic confirmation with this ticket number.</p>`;
  const footer = `CLVAP support &middot; Delivered after a proof-of-work bot check &middot; Sender IP ${esc(ticket.ip)}`;
  const text = [
    `${security ? "SECURITY REPORT: triage within 24 hours\n\n" : ""}New support ticket ${ticket.id}`,
    "",
    `From:     ${ticket.name} <${ticket.email}>`,
    `Topic:    ${topic}`,
    `Project:  ${ticket.project || "-"}`,
    `Language: ${ticket.locale || "-"}`,
    `Received: ${received}`,
    "",
    ticket.message,
    "",
    "--",
    "Reply to this email to answer the sender directly. They have already received an automatic confirmation.",
  ].join("\n");
  return { to, replyTo: ticket.email, subject, html: layout({ lang: "en", title: subject, preheader: `${topic} · ${ticket.message.slice(0, 90)}`, body, footer }), text, tag: "team", idempotencyKey: `clvap-team-${ticket.id}` };
}

export function confirmationEmail(ticket: Ticket): Mail {
  const lang = ACK[ticket.locale] ? ticket.locale : "en";
  const t = ACK[lang];
  const fill = (s: string) => s.replace("{id}", ticket.id);
  const name = safeFirstName(ticket.name);
  const greeting = name ? t.hi.replace("{name}", name) : t.hiAnon;
  const topic = CATEGORY[lang]?.[ticket.category] ?? CATEGORY.en[ticket.category] ?? "";
  const security = ticket.category === "security";
  const eta = security ? t.etaSecurity : t.etaOther;
  const submitted = formatDate(ticket.at, lang);
  const site = env("SITE_URL")?.replace(/\/$/, "");
  const body = `${eyebrow(`${esc(t.ticket)} · ${esc(ticket.id)}`)}
    ${h1(esc(t.heading))}
    ${p(esc(greeting))}
    ${p(esc(t.intro))}
    ${panel(rows([
      [esc(t.ticket), `<span style="font:600 15px/1.5 ${MONO};letter-spacing:0.02em;">${esc(ticket.id)}</span>`],
      [esc(t.topic), esc(topic)],
      [esc(t.submitted), esc(submitted)],
    ]))}
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;"><tr>
      <td style="vertical-align:top;padding:7px 10px 0 0;"><div style="width:8px;height:8px;border-radius:2px;background:${security ? C.red : C.good};font-size:0;line-height:0;">&nbsp;</div></td>
      <td class="ink" style="font:600 15px/1.6 ${FONT};color:${C.ink};">${esc(eta)}</td>
    </tr></table>
    ${security ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;"><tr><td style="background:${C.redSoft};border-radius:10px;padding:13px 16px;font:14px/1.55 ${FONT};color:${C.redInk};">${esc(t.securityNote)}</td></tr></table>` : ""}
    ${p(esc(t.followup))}
    ${site ? button(`${site}/docs`, `${esc(t.docs)} &rarr;`) : ""}
    <p class="text" style="margin:22px 0 0;font:15px/1.65 ${FONT};color:${C.text};">${esc(t.team)}</p>`;
  const footer = `${esc(t.footer)}<br><span style="color:${C.muted};">CLVAP &middot; Cross-L1 Value Accrual Protocol</span>`;
  const text = [
    t.heading,
    "",
    greeting,
    "",
    t.intro,
    "",
    `${t.ticket}: ${ticket.id}`,
    `${t.topic}: ${topic}`,
    `${t.submitted}: ${submitted}`,
    "",
    eta,
    ...(security ? ["", t.securityNote] : []),
    "",
    t.followup,
    ...(site ? ["", `${t.docs}: ${site}/docs`] : []),
    "",
    t.team,
    "",
    "--",
    t.footer,
  ].join("\n");
  const subject = fill(t.subject);
  return {
    to: ticket.email,
    replyTo: env("SUPPORT_REPLY_TO") ?? env("SUPPORT_EMAIL_TO"),
    subject,
    html: layout({ lang, title: subject, preheader: fill(t.preheader), body, footer }),
    text,
    tag: "confirmation",
    idempotencyKey: `clvap-ack-${ticket.id}`,
    autoReply: true,
  };
}

// Confirmation email text, in the languages of the site. Topic names come from app/src/locales.
type AckStrings = Record<"docs" | "etaOther" | "etaSecurity" | "followup" | "footer" | "heading" | "hi" | "hiAnon" | "intro" | "preheader" | "securityNote" | "subject" | "submitted" | "team" | "ticket" | "topic", string>;
const ACK: Record<string, AckStrings> = {
  "en": {
    "subject": "We’ve received your request · {id}",
    "preheader": "Your ticket number is {id}. We’ll reply to this address.",
    "heading": "We’ve received your request",
    "hi": "Hi {name},",
    "hiAnon": "Hello,",
    "intro": "Thanks for contacting the CLVAP team. Your request has reached us, and a member of the team will reply to this email address.",
    "ticket": "Ticket",
    "topic": "Topic",
    "submitted": "Submitted",
    "etaSecurity": "Security reports are reviewed within 24 hours.",
    "etaOther": "Integration and technical questions are answered within 2 business days.",
    "followup": "Keep your ticket number for any follow-up. To add details, simply reply to this email.",
    "securityNote": "Please don’t include exploit details, private keys or seed phrases in email. If needed, we’ll arrange a secure channel.",
    "docs": "Browse the documentation",
    "footer": "You’re receiving this because this address was entered in the CLVAP support form. If that wasn’t you, you can safely ignore this email.",
    "team": "The CLVAP team"
  },
  "zh": {
    "subject": "我们已收到你的请求 · {id}",
    "preheader": "你的工单编号是 {id}。我们会回复到这个邮箱地址。",
    "heading": "我们已收到你的请求",
    "hi": "{name}，你好：",
    "hiAnon": "你好：",
    "intro": "感谢你联系 CLVAP 团队。我们已收到你的请求，团队成员会通过这个邮箱地址回复你。",
    "ticket": "工单",
    "topic": "主题",
    "submitted": "提交时间",
    "etaSecurity": "安全报告会在 24 小时内处理。",
    "etaOther": "集成和技术问题会在 2 个工作日内答复。",
    "followup": "请保留工单编号以便后续沟通。如需补充信息，直接回复这封邮件即可。",
    "securityNote": "请不要在邮件中附上漏洞利用细节、私钥或助记词。如有需要，我们会安排安全的沟通渠道。",
    "docs": "浏览文档",
    "footer": "你收到这封邮件，是因为有人在 CLVAP 支持表单中填写了这个邮箱地址。如果不是你本人，请忽略这封邮件。",
    "team": "CLVAP 团队"
  },
  "ja": {
    "subject": "お問い合わせを受け付けました · {id}",
    "preheader": "チケット番号は {id} です。このアドレスに返信します。",
    "heading": "お問い合わせを受け付けました",
    "hi": "{name} 様",
    "hiAnon": "こんにちは。",
    "intro": "CLVAP チームへのお問い合わせありがとうございます。お問い合わせ内容を受け付けました。担当者からこのメールアドレス宛てにご連絡します。",
    "ticket": "チケット",
    "topic": "トピック",
    "submitted": "受付日時",
    "etaSecurity": "セキュリティ報告は 24 時間以内に確認します。",
    "etaOther": "連携や技術に関するご質問には 2 営業日以内に回答します。",
    "followup": "今後のやり取りのため、チケット番号をお控えください。詳細を追加する場合は、このメールに返信してください。",
    "securityNote": "脆弱性の悪用手順、秘密鍵、シードフレーズはメールに記載しないでください。必要に応じて安全な連絡手段をご用意します。",
    "docs": "ドキュメントを見る",
    "footer": "このメールは、CLVAP のサポートフォームでこのアドレスが入力されたため送信されています。お心当たりがない場合は、このメールを無視してください。",
    "team": "CLVAP チーム"
  },
  "ko": {
    "subject": "요청이 접수되었습니다 · {id}",
    "preheader": "티켓 번호는 {id}입니다. 이 주소로 답장해 드립니다.",
    "heading": "요청이 접수되었습니다",
    "hi": "{name}님, 안녕하세요.",
    "hiAnon": "안녕하세요.",
    "intro": "CLVAP 팀에 문의해 주셔서 감사합니다. 요청이 정상적으로 접수되었으며, 팀원이 이 이메일 주소로 답장해 드리겠습니다.",
    "ticket": "티켓",
    "topic": "주제",
    "submitted": "접수 시각",
    "etaSecurity": "보안 보고는 24시간 이내에 검토합니다.",
    "etaOther": "연동 및 기술 문의는 영업일 기준 2일 이내에 답변합니다.",
    "followup": "후속 문의를 위해 티켓 번호를 보관해 주세요. 내용을 추가하려면 이 이메일에 답장하시면 됩니다.",
    "securityNote": "익스플로잇 세부 정보, 개인 키, 시드 문구는 이메일에 포함하지 마세요. 필요하면 안전한 연락 채널을 마련해 드립니다.",
    "docs": "문서 보기",
    "footer": "CLVAP 지원 양식에 이 주소가 입력되어 이 이메일을 보내 드렸습니다. 본인이 아니라면 이 이메일은 무시하셔도 됩니다.",
    "team": "CLVAP 팀"
  },
  "fr": {
    "subject": "Nous avons bien reçu votre demande · {id}",
    "preheader": "Votre numéro de ticket est {id}. Nous vous répondrons à cette adresse.",
    "heading": "Nous avons bien reçu votre demande",
    "hi": "Bonjour {name},",
    "hiAnon": "Bonjour,",
    "intro": "Merci d’avoir contacté l’équipe CLVAP. Votre demande nous est bien parvenue et un membre de l’équipe vous répondra à cette adresse e-mail.",
    "ticket": "Ticket",
    "topic": "Sujet",
    "submitted": "Envoyé le",
    "etaSecurity": "Les rapports de sécurité sont examinés sous 24 heures.",
    "etaOther": "Les questions d’intégration et techniques reçoivent une réponse sous 2 jours ouvrés.",
    "followup": "Conservez votre numéro de ticket pour tout suivi. Pour ajouter des précisions, répondez simplement à cet e-mail.",
    "securityNote": "N’incluez pas de détails d’exploitation, de clés privées ni de phrases de récupération dans vos e-mails. Si nécessaire, nous mettrons en place un canal sécurisé.",
    "docs": "Consulter la documentation",
    "footer": "Vous recevez cet e-mail car cette adresse a été saisie dans le formulaire d’assistance CLVAP. Si ce n’était pas vous, vous pouvez l’ignorer.",
    "team": "L’équipe CLVAP"
  },
  "es": {
    "subject": "Hemos recibido tu solicitud · {id}",
    "preheader": "Tu número de ticket es {id}. Te responderemos a esta dirección.",
    "heading": "Hemos recibido tu solicitud",
    "hi": "Hola, {name}:",
    "hiAnon": "Hola:",
    "intro": "Gracias por contactar con el equipo de CLVAP. Tu solicitud nos ha llegado y un miembro del equipo te responderá a esta dirección de correo.",
    "ticket": "Ticket",
    "topic": "Tema",
    "submitted": "Enviado",
    "etaSecurity": "Los informes de seguridad se revisan en menos de 24 horas.",
    "etaOther": "Las dudas de integración y técnicas se responden en 2 días laborables.",
    "followup": "Guarda tu número de ticket para cualquier seguimiento. Si quieres añadir detalles, responde a este correo.",
    "securityNote": "No incluyas detalles de explotación, claves privadas ni frases semilla en el correo. Si hace falta, organizaremos un canal seguro.",
    "docs": "Ver la documentación",
    "footer": "Recibes este correo porque esta dirección se introdujo en el formulario de soporte de CLVAP. Si no fuiste tú, puedes ignorarlo.",
    "team": "El equipo de CLVAP"
  },
  "de": {
    "subject": "Wir haben Ihre Anfrage erhalten · {id}",
    "preheader": "Ihre Ticketnummer lautet {id}. Wir antworten an diese Adresse.",
    "heading": "Wir haben Ihre Anfrage erhalten",
    "hi": "Hallo {name},",
    "hiAnon": "Hallo,",
    "intro": "Danke, dass Sie das CLVAP-Team kontaktiert haben. Ihre Anfrage ist bei uns eingegangen, und ein Teammitglied antwortet Ihnen an diese E-Mail-Adresse.",
    "ticket": "Ticket",
    "topic": "Thema",
    "submitted": "Eingegangen",
    "etaSecurity": "Sicherheitsmeldungen prüfen wir innerhalb von 24 Stunden.",
    "etaOther": "Integrations- und Technikfragen beantworten wir innerhalb von 2 Werktagen.",
    "followup": "Bitte bewahren Sie Ihre Ticketnummer für Rückfragen auf. Um Details zu ergänzen, antworten Sie einfach auf diese E-Mail.",
    "securityNote": "Bitte senden Sie keine Exploit-Details, privaten Schlüssel oder Seed-Phrasen per E-Mail. Bei Bedarf richten wir einen sicheren Kanal ein.",
    "docs": "Zur Dokumentation",
    "footer": "Sie erhalten diese E-Mail, weil diese Adresse im CLVAP-Supportformular angegeben wurde. Falls Sie das nicht waren, können Sie sie ignorieren.",
    "team": "Ihr CLVAP-Team"
  },
  "pt": {
    "subject": "Recebemos sua solicitação · {id}",
    "preheader": "O número do seu chamado é {id}. Responderemos para este endereço.",
    "heading": "Recebemos sua solicitação",
    "hi": "Olá, {name},",
    "hiAnon": "Olá,",
    "intro": "Obrigado por entrar em contato com a equipe CLVAP. Sua solicitação chegou até nós e alguém da equipe responderá para este endereço de e-mail.",
    "ticket": "Chamado",
    "topic": "Assunto",
    "submitted": "Enviado em",
    "etaSecurity": "Relatos de segurança são analisados em até 24 horas.",
    "etaOther": "Dúvidas de integração e técnicas são respondidas em até 2 dias úteis.",
    "followup": "Guarde o número do chamado para qualquer acompanhamento. Para acrescentar detalhes, basta responder a este e-mail.",
    "securityNote": "Não inclua detalhes de exploração, chaves privadas nem frases de recuperação no e-mail. Se necessário, combinaremos um canal seguro.",
    "docs": "Ver a documentação",
    "footer": "Você está recebendo este e-mail porque este endereço foi informado no formulário de suporte do CLVAP. Se não foi você, pode ignorá-lo.",
    "team": "Equipe CLVAP"
  },
  "ru": {
    "subject": "Мы получили ваш запрос · {id}",
    "preheader": "Номер вашего обращения — {id}. Мы ответим на этот адрес.",
    "heading": "Мы получили ваш запрос",
    "hi": "Здравствуйте, {name}!",
    "hiAnon": "Здравствуйте!",
    "intro": "Спасибо, что связались с командой CLVAP. Ваш запрос получен, и сотрудник команды ответит вам на этот адрес электронной почты.",
    "ticket": "Обращение",
    "topic": "Тема",
    "submitted": "Отправлено",
    "etaSecurity": "Сообщения о безопасности рассматриваются в течение 24 часов.",
    "etaOther": "На вопросы по интеграции и технические вопросы мы отвечаем в течение 2 рабочих дней.",
    "followup": "Сохраните номер обращения для дальнейшей переписки. Чтобы добавить подробности, просто ответьте на это письмо.",
    "securityNote": "Не присылайте по почте детали эксплойтов, приватные ключи или сид-фразы. При необходимости мы организуем защищённый канал.",
    "docs": "Открыть документацию",
    "footer": "Вы получили это письмо, потому что этот адрес был указан в форме поддержки CLVAP. Если это были не вы, просто проигнорируйте его.",
    "team": "Команда CLVAP"
  }
};
const CATEGORY: Record<string, Record<string, string>> = {
  "en": {
    "integration": "Integration help",
    "technical": "Technical issue",
    "security": "Security report",
    "partnership": "Partnership",
    "other": "Other"
  },
  "de": {
    "integration": "Integrationshilfe",
    "technical": "Technisches Problem",
    "security": "Sicherheitsmeldung",
    "partnership": "Partnerschaft",
    "other": "Sonstiges"
  },
  "es": {
    "integration": "Ayuda con la integración",
    "technical": "Problema técnico",
    "security": "Informe de seguridad",
    "partnership": "Colaboración",
    "other": "Otro"
  },
  "fr": {
    "integration": "Aide à l’intégration",
    "technical": "Problème technique",
    "security": "Rapport de sécurité",
    "partnership": "Partenariat",
    "other": "Autre"
  },
  "ja": {
    "integration": "統合のサポート",
    "technical": "技術的な問題",
    "security": "セキュリティ報告",
    "partnership": "パートナーシップ",
    "other": "その他"
  },
  "ko": {
    "integration": "연동 지원",
    "technical": "기술 문제",
    "security": "보안 신고",
    "partnership": "파트너십",
    "other": "기타"
  },
  "pt": {
    "integration": "Ajuda com integração",
    "technical": "Problema técnico",
    "security": "Relato de segurança",
    "partnership": "Parceria",
    "other": "Outro"
  },
  "ru": {
    "integration": "Помощь с интеграцией",
    "technical": "Техническая проблема",
    "security": "Отчёт о безопасности",
    "partnership": "Партнёрство",
    "other": "Другое"
  },
  "zh": {
    "integration": "接入帮助",
    "technical": "技术问题",
    "security": "安全报告",
    "partnership": "合作",
    "other": "其他"
  }
};


// ─── sending ─────────────────────────────────────────────────────────────────────────────────

function sendMail(mail: Mail): Promise<void> {
  return env("RESEND_API_KEY") ? sendResend(mail) : sendSmtp(mail);
}

const AUTO_REPLY_HEADERS = { "Auto-Submitted": "auto-replied", "X-Auto-Response-Suppress": "All" };

/** "Name <a@b.c>" or "a@b.c" → parts. */
function parseFrom(value: string): { name: string; address: string } {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(value);
  return m ? { name: m[1].trim(), address: m[2].trim() } : { name: "", address: value.trim() };
}

/**
 * Resend (https://resend.com) over its HTTPS API: no SMTP connection, so it is fast and reliable from
 * serverless functions. SUPPORT_EMAIL_FROM must be an address on a domain verified in Resend.
 */
async function sendResend(mail: Mail) {
  const from = env("SUPPORT_EMAIL_FROM") ?? "CLVAP Support <onboarding@resend.dev>";
  for (const a of [from, mail.to, mail.replyTo ?? ""]) if (/[\r\n]/.test(a)) throw new Error("invalid address in email");
  const res = await fetch(`${env("RESEND_API_URL") ?? "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env("RESEND_API_KEY")}`,
      "content-type": "application/json",
      "idempotency-key": mail.idempotencyKey,
    },
    body: JSON.stringify({
      from,
      to: [mail.to],
      ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      tags: [{ name: "type", value: mail.tag }],
      ...(mail.autoReply ? { headers: AUTO_REPLY_HEADERS } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const detail = ((await res.json().catch(() => ({}))) as { message?: string }).message ?? "";
    throw new Error(`resend responded ${res.status}${detail ? `: ${detail}` : ""}`);
  }
}

/** RFC 2047 encoded header value: safe for any Unicode and immune to header injection. */
const encodeHeader = (s: string) => `=?UTF-8?B?${Buffer.from(s.replace(/[\r\n]+/g, " ")).toString("base64")}?=`;
const wrap76 = (s: string) => s.replace(/.{1,76}/g, "$&\r\n").trimEnd();

export function buildMime(mail: Mail, fromAddress: string, fromName: string): string {
  const boundary = `clvap-${randomBytes(12).toString("hex")}`;
  const part = (type: string, content: string) =>
    [`--${boundary}`, `Content-Type: ${type}; charset=utf-8`, "Content-Transfer-Encoding: base64", "", wrap76(Buffer.from(content).toString("base64"))].join("\r\n");
  return [
    `From: ${encodeHeader(fromName || "CLVAP Support")} <${fromAddress}>`,
    `To: <${mail.to}>`,
    ...(mail.replyTo ? [`Reply-To: <${mail.replyTo}>`] : []),
    `Subject: ${encodeHeader(mail.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${mail.idempotencyKey}.${randomBytes(6).toString("hex")}@clvap.support>`,
    ...(mail.autoReply ? Object.entries(AUTO_REPLY_HEADERS).map(([k, v]) => `${k}: ${v}`) : []),
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    part("text/plain", mail.text),
    part("text/html", mail.html),
    `--${boundary}--`,
  ].join("\r\n");
}

/**
 * Minimal SMTP client (implicit TLS on 465 by default, as Gmail expects). Only what one message
 * needs: EHLO, AUTH PLAIN, MAIL FROM, RCPT TO, DATA, QUIT.
 */
async function sendSmtp(mail: Mail) {
  const host = env("SMTP_HOST") ?? "smtp.gmail.com";
  const port = Number(env("SMTP_PORT") ?? 465);
  const secure = env("SMTP_SECURE") !== "false";
  const user = env("SMTP_USER")!;
  const pass = env("SMTP_PASS")!.replace(/\s+/g, ""); // Gmail shows app passwords in groups of four
  const from = env("SUPPORT_EMAIL_FROM") ? parseFrom(env("SUPPORT_EMAIL_FROM")!) : { name: "CLVAP Support", address: user };
  for (const a of [user, from.address, mail.to, mail.replyTo ?? ""]) if (/[\r\n<>]/.test(a)) throw new Error("invalid address in email");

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
    await send(`RCPT TO:<${mail.to}>`, "250");
    await send("DATA", "354");
    // base64 parts and MIME headers never start a line with "." so no dot-stuffing is needed
    await send(`${buildMime(mail, from.address, from.name)}\r\n.`, "250");
    socket.write("QUIT\r\n");
  } finally {
    socket.end();
  }
}

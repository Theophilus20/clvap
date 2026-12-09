/** Vercel function: POST /api/support → validated, bot-checked ticket delivered privately to the team. */
import { MAX_BODY_BYTES, handleTicket } from "../_lib/support.js";

const reply = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return reply(413, { error: "payload_too_large" });
  const bodyText = await request.text();
  if (Buffer.byteLength(bodyText) > MAX_BODY_BYTES) return reply(413, { error: "payload_too_large" });
  // Vercel sets x-real-ip / x-forwarded-for itself and overwrites client-supplied values.
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const result = await handleTicket({ ip, bodyText });
  return reply(result.status, result.body);
}

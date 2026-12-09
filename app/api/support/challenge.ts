/** Vercel function: GET /api/support/challenge → signed proof-of-work challenge. */
import { issueChallenge } from "../_lib/support.js";

export function GET(): Response {
  return Response.json(issueChallenge(), { headers: { "cache-control": "no-store" } });
}

/**
 * Production server: serves the built SPA (dist/) and the support API.
 *   npm run build && npm start         (PORT defaults to 8080)
 */
import { createServer } from "node:http";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { promisify } from "node:util";
import zlib, { brotliCompress, gzip } from "node:zlib";
import { handleSupport } from "./support.ts";

const DIST = resolve(import.meta.dirname, "..", "dist");
const PORT = Number(process.env.PORT ?? 8080);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".ico": "image/x-icon",
  ".jpg": "image/jpeg", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8",
  ".md": "text/markdown; charset=utf-8", ".webmanifest": "application/manifest+json",
};
// Content Security Policy. Live mode reads the published deployment (public/deployment.json: Fuji's RPC and
// the Routescan logs API); RPC_ORIGIN replaces those origins for another chain. Turnstile (optional) needs its
// script and frame origin.
const RPC = process.env.RPC_ORIGIN ?? "https://api.avax-test.network https://api.routescan.io";
const TURNSTILE = process.env.TURNSTILE_SECRET ? " https://challenges.cloudflare.com" : "";
const CSP = [
  "default-src 'self'",
  `script-src 'self'${TURNSTILE}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:", // Vite inlines the smallest font subsets as data: URLs
  `connect-src 'self' ${RPC}`.trim(),
  "worker-src 'self' blob:",
  `frame-src${TURNSTILE || " 'none'"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy": CSP,
  "cross-origin-opener-policy": "same-origin",
  ...(process.env.HSTS === "1" ? { "strict-transport-security": "max-age=63072000; includeSubDomains; preload" } : {}),
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

// Text assets are compressed once (off the main thread) and cached: dist/ is immutable at runtime.
const ASSETS = join(DIST, "assets") + sep;
const COMPRESSIBLE = new Set([".html", ".js", ".css", ".svg", ".json", ".txt", ".xml", ".md"]);
const brotli = promisify(brotliCompress);
const gzipAsync = promisify(gzip);
const compressed = new Map<string, Promise<Buffer>>();
function compressedFile(file: string, encoding: "br" | "gzip"): Promise<Buffer> {
  const key = `${encoding}:${file}`;
  let p = compressed.get(key);
  if (!p) {
    const raw = readFileSync(file);
    p = encoding === "br" ? brotli(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }) : gzipAsync(raw, { level: 9 });
    compressed.set(key, p);
    p.catch(() => compressed.delete(key)); // never cache a failure; the next request retries
  }
  return p;
}

function resolveFile(url: string): { file: string; found: boolean } {
  const path = normalize(decodeURIComponent(url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  const file = join(DIST, path);
  const isFile = (f: string) => f.startsWith(DIST + sep) && existsSync(f) && !statSync(f).isDirectory();
  if (isFile(file)) return { file, found: true };
  // prerendered routes: /docs/architecture → dist/docs/architecture.html (same as Vercel's cleanUrls)
  if (!extname(file) && isFile(`${file}.html`)) return { file: `${file}.html`, found: true };
  return { file, found: false };
}

createServer(async (req, res) => {
  try {
    if (await handleSupport(req, res)) return;
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { allow: "GET, HEAD", ...SECURITY_HEADERS }).end();
      return;
    }
    let resolved: { file: string; found: boolean };
    try {
      resolved = resolveFile(req.url ?? "/");
    } catch {
      res.writeHead(400, SECURITY_HEADERS).end(); // malformed percent-encoding
      return;
    }
    // decided on the resolved path, so /assets/..%2findex.html can't get an immutable cache header
    const isAsset = resolved.file.startsWith(ASSETS) || (!resolved.found && (req.url ?? "").startsWith("/assets/"));
    if (!resolved.found && isAsset) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8", ...SECURITY_HEADERS }).end("Not found");
      return;
    }
    const file = resolved.found ? resolved.file : join(DIST, "index.html"); // SPA fallback for app routes
    const ext = extname(file);
    const accept = String(req.headers["accept-encoding"] ?? "");
    const encoding = COMPRESSIBLE.has(ext) ? (/\bbr\b/.test(accept) ? "br" : /\bgzip\b/.test(accept) ? "gzip" : undefined) : undefined;
    const headers: Record<string, string | number> = {
      "content-type": TYPES[ext] ?? "application/octet-stream",
      "cache-control": isAsset ? "public, max-age=31536000, immutable" : "no-cache",
      vary: "accept-encoding",
      ...SECURITY_HEADERS,
    };
    const body = encoding ? await compressedFile(file, encoding).catch(() => undefined) : undefined;
    if (encoding && body) {
      res.writeHead(200, { ...headers, "content-encoding": encoding, "content-length": body.length });
      res.end(req.method === "HEAD" ? undefined : body);
      return;
    }
    res.writeHead(200, { ...headers, "content-length": statSync(file).size });
    if (req.method === "HEAD") res.end();
    else createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500, SECURITY_HEADERS);
    res.end();
  }
}).listen(PORT, () => console.log(`CLVAP serving on http://localhost:${PORT}`));

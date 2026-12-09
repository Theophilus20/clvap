#!/usr/bin/env node
/**
 * i18n completeness check (runs inside `npm run build` and CI).
 *   node scripts/i18n-check.mjs          → exit 1 on any missing key, placeholder mismatch or missing doc page
 *   node scripts/i18n-check.mjs --emit   → also writes scripts/i18n-keys.json (source strings, sorted)
 *
 * UI: keys are the English source strings passed to t("…"), tr("…") or msg("…").
 * Docs: every page in /docs (and /docs/legal) must exist in /docs/i18n/<lang>/, keep its
 * front-matter `order`, and keep every fenced code block byte-identical to the English.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "src");
const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|jsx?)$/.test(f)) files.push(p);
  }
})(src);

const callRe = /\b(?:t|tr|msg)\(\s*"((?:[^"\\]|\\.)*)"/g;
const keys = new Set();
for (const f of files) {
  const code = readFileSync(f, "utf8");
  for (const m of code.matchAll(callRe)) keys.add(JSON.parse(`"${m[1]}"`));
}
const sorted = [...keys].sort((a, b) => a.localeCompare(b));
if (process.argv.includes("--emit")) {
  writeFileSync(join(root, "scripts", "i18n-keys.json"), JSON.stringify(sorted, null, 2));
  console.log(`emitted ${sorted.length} keys`);
}

const placeholders = (s) => (String(s).match(/\{\w+\}/g) ?? []).sort().join();
const locDir = join(src, "locales");
const locales = readdirSync(locDir).filter((f) => f.endsWith(".json"));
let failed = false;

for (const f of locales) {
  const dict = JSON.parse(readFileSync(join(locDir, f), "utf8"));
  const missing = sorted.filter((k) => !(k in dict) || !String(dict[k]).trim());
  const extra = Object.keys(dict).filter((k) => !keys.has(k));
  const badVars = sorted.filter((k) => k in dict && placeholders(k) !== placeholders(dict[k]));
  const ok = !missing.length && !badVars.length;
  console.log(`${ok ? "✔" : "✖"} ui/${f.padEnd(9)} ${sorted.length - missing.length}/${sorted.length} strings${extra.length ? ` · ${extra.length} unused` : ""}`);
  for (const k of missing.slice(0, 15)) console.log(`    missing: ${JSON.stringify(k)}`);
  for (const k of badVars.slice(0, 10)) console.log(`    placeholders differ: ${JSON.stringify(k)} → ${JSON.stringify(dict[k])}`);
  if (!ok) failed = true;
}

const docsRoot = join(root, "..", "docs");
const enDocs = [
  ...readdirSync(docsRoot).filter((f) => f.endsWith(".md")),
  ...readdirSync(join(docsRoot, "legal")).filter((f) => f.endsWith(".md")).map((f) => `legal/${f}`),
];
const unixify = (s) => s.split("\r").join("");
const fences = (md) => unixify(md).match(/^```[^\n]*\n[\s\S]*?^```/gm) ?? [];
const order = (md) => unixify(md).match(/^order:\s*(\d+)/m)?.[1] ?? "";

for (const f of locales) {
  const lang = f.replace(/\.json$/, "");
  const problems = [];
  let present = 0;
  for (const rel of enDocs) {
    const en = readFileSync(join(docsRoot, rel), "utf8");
    let tr;
    try {
      tr = readFileSync(join(docsRoot, "i18n", lang, rel), "utf8");
    } catch {
      problems.push(`missing ${rel}`);
      continue;
    }
    present++;
    const a = fences(en);
    const b = fences(tr);
    if (a.length !== b.length || a.some((x, j) => x !== b[j])) problems.push(`code blocks differ in ${rel}`);
    if (order(en) !== order(tr)) problems.push(`front-matter order differs in ${rel}`);
  }
  console.log(`${problems.length ? "✖" : "✔"} docs/${lang.padEnd(7)} ${present}/${enDocs.length} pages`);
  for (const pr of problems.slice(0, 10)) console.log(`    ${pr}`);
  if (problems.length) failed = true;
}

if (!locales.length) {
  console.log("no locale files found");
  failed = true;
}
process.exit(failed ? 1 : 0);

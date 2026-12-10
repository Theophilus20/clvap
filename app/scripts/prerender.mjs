// Post-build: makes every public page readable without JavaScript, for search engines and AI crawlers.
// Writes dist/<route>.html (title, description, canonical, Open Graph, JSON-LD and the page's real text),
// plus sitemap.xml, robots.txt, llms.txt, llms-full.txt and a Markdown copy of each doc.
// React replaces the static content on load (createRoot), so visitors see the normal app.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(APP, "dist");
const DOCS = join(APP, "..", "docs");
const SITE = (process.env.SITE_URL || "https://www.clvap.xyz").replace(/\/+$/, "");
const NAME = "CLVAP";
const FULL = "CLVAP · Cross-L1 Value Accrual Protocol";
const TAGLINE = "Every Avalanche L1's growth, compounding into AVAX.";
const SAME_AS = [process.env.VITE_LINK_X, process.env.VITE_LINK_GITHUB, process.env.VITE_LINK_DISCORD].filter((u) => /^https:\/\//.test(u ?? ""));
const today = new Date().toISOString().slice(0, 10);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (s) => s.toLowerCase().replace(/`/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

// ── docs ───────────────────────────────────────────────────────────────────────────────────
function parse(file, slug) {
  let body = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const meta = {};
  const fm = body.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    for (const l of fm[1].split("\n")) { const i = l.indexOf(":"); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
    body = body.slice(fm[0].length);
  }
  body = body.replace(/<!--[\s\S]*?-->/g, "").trim();
  const firstPara = body.split(/\n\s*\n/).find((p) => p.trim() && !/^(#|```|\||>|-|\d+\.)/.test(p.trim())) ?? "";
  const description = firstPara.replace(/[`*_]/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
  return { slug, title: meta.title ?? slug, order: Number(meta.order ?? 99), body, description: description.length > 158 ? `${description.slice(0, 155).replace(/\s+\S*$/, "")}…` : description };
}
// Pages that open with a list or questions get a written description instead of their first paragraph.
const DESCRIPTIONS = {
  faq: "Answers to common questions about CLVAP: gas tokens, rate limits, failed deliveries, relayer fees and USD pricing.",
  changelog: "Release notes for the CLVAP contracts, app and documentation.",
};
const docs = readdirSync(DOCS).filter((f) => f.endsWith(".md")).map((f) => parse(join(DOCS, f), f === "index.md" ? "" : f.slice(0, -3))).map((d) => (DESCRIPTIONS[d.slug] ? { ...d, description: DESCRIPTIONS[d.slug] } : d))
  .sort((a, b) => a.order - b.order);
const legal = readdirSync(join(DOCS, "legal")).filter((f) => f.endsWith(".md")).map((f) => parse(join(DOCS, "legal", f), f.slice(0, -3)));
const docPath = (d) => (d.slug ? `/docs/${d.slug}` : "/docs");

/** Small Markdown → HTML for the subset the docs use. */
function inline(t) {
  return esc(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, txt, href) => `<a href="${href.startsWith("/") ? SITE + href : href}">${txt}</a>`)
    .replace(/(^|\s)_([^_\s][^_]*)_/g, "$1<em>$2</em>");
}
function md(src) {
  const lines = src.split("\n");
  const out = [];
  for (let i = 0; i < lines.length; ) {
    const l = lines[i];
    if (/^```/.test(l)) {
      const buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++; out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`); continue;
    }
    const h = l.match(/^(#{1,4})\s+(.+)$/);
    if (h) { const n = h[1].length; out.push(`<h${n} id="${slugify(h[2])}">${inline(h[2])}</h${n}>`); i++; continue; }
    if (/^\|/.test(l)) {
      const rows = []; while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const [head, , ...rest] = rows;
      out.push(`<table><thead><tr>${cells(head).map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rest.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l); const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ""));
      out.push(`<${ordered ? "ol" : "ul"}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`); continue;
    }
    if (/^>\s?/.test(l)) {
      const buf = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote><p>${inline(buf.join(" "))}</p></blockquote>`); continue;
    }
    if (!l.trim()) { i++; continue; }
    const buf = []; while (i < lines.length && lines[i].trim() && !/^(#|```|\||>|\s*([-*]|\d+\.)\s)/.test(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${inline(buf.join(" "))}</p>`);
  }
  return out.join("\n");
}

// ── pages ──────────────────────────────────────────────────────────────────────────────────
const intro = docs.find((d) => d.slug === "");
const PAGES = [
  { path: "/", title: FULL, description: "CLVAP lets any Avalanche L1 route a share of its revenue into AVAX: burned, staked, locked or sent to a treasury, on-chain and automatically.", html: md(intro.body), priority: "1.0" },
  { path: "/protocol", title: "How the protocol works", description: "How CLVAP works: the Accrual Module on each L1, delivery over ICM and ICTT, the receiver, the strategy router and the contribution registry on the C-Chain.", html: md(docs.find((d) => d.slug === "architecture").body), priority: "0.9" },
  { path: "/integrate", title: "Integrate your L1", description: "Configure a CLVAP Accrual Module for your Avalanche L1, choose a rate and strategy, and copy the deployment code.", html: md(docs.find((d) => d.slug === "integration").body), priority: "0.9" },
  { path: "/leaderboard", title: "Contribution leaderboard", description: "Avalanche L1s ranked by the AVAX they have delivered to the Primary Network through CLVAP.", html: "<p>Every registered L1, ranked by the AVAX it has delivered to the Primary Network. Scores come straight from the on-chain Contribution Registry, so any contract can read them too.</p>", priority: "0.8" },
  { path: "/simulator", title: "Simulator", description: "Model how growth across Avalanche L1s turns into burned, staked and locked AVAX with CLVAP.", html: "<p>Model how growth across L1s turns into burned, staked and locked AVAX. The mechanics match the contracts: revenue × accrual rate → AVAX → allocation vector, with time-locked AVAX released when it matures.</p>", priority: "0.7" },
  { path: "/status", title: "Status", description: "Live status of the CLVAP contracts and services.", html: "<p>Live status of the CLVAP contracts and services.</p>", priority: "0.4" },
  { path: "/brand", title: "Brand", description: "The CLVAP logo, colours and brand assets, with usage guidance.", html: "<p>The CLVAP logo, colours and brand assets.</p>", priority: "0.3" },
  { path: "/support", title: "Support", description: "Contact the CLVAP team about integration, security or anything else.", html: "<p>Contact the CLVAP team about integration, security or anything else. Security reports are triaged within 24 hours.</p>", priority: "0.4" },
  ...docs.map((d) => ({ path: docPath(d), title: d.slug ? `${d.title} · Docs` : "Documentation", description: d.description, html: md(d.body), priority: d.slug ? "0.8" : "0.9", doc: d })),
  ...legal.map((d) => ({ path: `/legal/${d.slug}`, title: d.title, description: d.description, html: md(d.body), priority: "0.2" })),
];

const nav = `<nav aria-label="Site"><ul>${[["/", "Overview"], ["/protocol", "Protocol"], ["/integrate", "Integrate"], ["/leaderboard", "Leaderboard"], ["/simulator", "Simulator"], ["/docs", "Docs"], ["/status", "Status"], ["/support", "Support"]].map(([h, t]) => `<li><a href="${SITE}${h === "/" ? "/" : h}">${t}</a></li>`).join("")}</ul><ul>${docs.map((d) => `<li><a href="${SITE}${docPath(d)}">${esc(d.title)}</a></li>`).join("")}</ul></nav>`;

const org = { "@type": "Organization", "@id": `${SITE}/#org`, name: NAME, alternateName: "Cross-L1 Value Accrual Protocol", url: `${SITE}/`, logo: `${SITE}/icons/icon-512.png`, description: TAGLINE, ...(SAME_AS.length ? { sameAs: SAME_AS } : {}) };
function jsonld(page) {
  const graph = [org, { "@type": "WebSite", "@id": `${SITE}/#site`, url: `${SITE}/`, name: FULL, publisher: { "@id": `${SITE}/#org` }, inLanguage: "en" }];
  const url = SITE + (page.path === "/" ? "/" : page.path);
  if (page.path === "/") {
    graph.push({ "@type": "SoftwareApplication", name: FULL, applicationCategory: "FinanceApplication", operatingSystem: "Web", url, description: page.description, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, publisher: { "@id": `${SITE}/#org` } });
  } else if (page.doc) {
    graph.push({ "@type": "TechArticle", headline: page.doc.title, description: page.description, url, inLanguage: "en", isPartOf: { "@id": `${SITE}/#site` }, publisher: { "@id": `${SITE}/#org` }, dateModified: today });
    graph.push({ "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Docs", item: `${SITE}/docs` }, ...(page.doc.slug ? [{ "@type": "ListItem", position: 2, name: page.doc.title, item: url }] : [])] });
  }
  if (page.path === "/docs/faq") {
    const qa = [...page.doc.body.matchAll(/^###\s+(.+)\n([\s\S]*?)(?=\n###\s|$)/gm)].map((m) => ({ "@type": "Question", name: m[1].trim(), acceptedAnswer: { "@type": "Answer", text: m[2].replace(/[`*]/g, "").trim() } }));
    graph.push({ "@type": "FAQPage", mainEntity: qa });
  }
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}

const template = readFileSync(join(DIST, "index.html"), "utf8");
if (!template.includes('<div id="root"></div>')) throw new Error("prerender: dist/index.html has no empty #root");
for (const page of PAGES) {
  const url = SITE + (page.path === "/" ? "/" : page.path);
  const title = page.path === "/" ? FULL : `${page.title} · ${NAME}`;
  const head = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large" />`,
    `<meta property="og:type" content="${page.doc ? "article" : "website"}" />`,
    `<meta property="og:site_name" content="${NAME}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE}/og.jpg" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="CLVAP. Every L1's growth, compounding into AVAX." />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(page.description)}" />`,
    `<meta name="twitter:image" content="${SITE}/og.jpg" />`,
    `<link rel="alternate" type="text/plain" title="LLM summary" href="${SITE}/llms.txt" />`,
    `<script type="application/ld+json">${jsonld(page)}</script>`,
  ].join("\n    ");
  const body = `<div id="root"><div class="prerender"><header><a href="${SITE}/"><strong>${NAME}</strong></a> · Cross-L1 Value Accrual Protocol</header>${nav}<main><article>${page.doc || page.path.startsWith("/legal") || ["/", "/protocol", "/integrate"].includes(page.path) ? "" : `<h1>${esc(page.title)}</h1>`}\n${page.html}</article></main></div></div>`;
  const html = template
    .replace(/<title>[\s\S]*?<\/title>/, "")
    .replace(/<meta name="description"[^>]*>/, "")
    .replace("</head>", `    ${head}\n  </head>`)
    .replace('<div id="root"></div>', body);
  const out = page.path === "/" ? join(DIST, "index.html") : join(DIST, `${page.path.slice(1)}.html`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  // /docs is both a page and a folder (dist/docs/*.html); serve it whichever way the host resolves folders
  if (page.path === "/docs") { mkdirSync(join(DIST, "docs"), { recursive: true }); writeFileSync(join(DIST, "docs", "index.html"), html); }
}

// ── sitemap, robots, llms.txt ──────────────────────────────────────────────────────────────
writeFileSync(join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map((p) => `  <url><loc>${SITE}${p.path === "/" ? "/" : p.path}</loc><lastmod>${today}</lastmod><priority>${p.priority}</priority></url>`).join("\n")}
</urlset>
`);

const AI_BOTS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "anthropic-ai", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended", "meta-externalagent", "Amazonbot", "DuckAssistBot", "MistralAI-User", "cohere-ai", "CCBot"];
writeFileSync(join(DIST, "robots.txt"), `# Search engines and AI assistants are welcome to read and cite everything public.
User-agent: *
Allow: /
Disallow: /api/

${AI_BOTS.map((b) => `User-agent: ${b}`).join("\n")}
Allow: /
Disallow: /api/

Sitemap: ${SITE}/sitemap.xml
`);

const docLinks = docs.map((d) => `- [${d.title}](${SITE}${d.slug ? `/docs/${d.slug}` : "/docs/index"}.md): ${d.description}`).join("\n");
writeFileSync(join(DIST, "llms.txt"), `# ${NAME}

> ${NAME} (Cross-L1 Value Accrual Protocol) is a set of smart contracts that sends a share of an Avalanche L1's revenue to AVAX. The L1's governance picks the share (1–20%) and where the AVAX goes: burned, staked, locked or sent to a treasury.

- An Accrual Module on the L1 keeps the share, converts it to AVAX and sends it to the C-Chain in one ICTT sendAndCall.
- The CLVAP Receiver on the C-Chain counts the AVAX it actually receives, checks that the sender is registered, and splits the AVAX in one transaction.
- The Contribution Registry records every contribution; other contracts can read it.
- Rates must stay within 1–20%, and a change waits 7 days in an on-chain timelock.
- Status: live on the Fuji testnet. The internal review is complete (16 findings, all fixed); an independent audit comes before mainnet.

## Docs

${docLinks}

## Optional

- [Full documentation in one file](${SITE}/llms-full.txt)
- [Terms of Use](${SITE}/legal/terms)
- [Privacy Policy](${SITE}/legal/privacy)
- [Risk Disclosure](${SITE}/legal/risk)
`);
writeFileSync(join(DIST, "llms-full.txt"), docs.map((d) => `<!-- ${SITE}${docPath(d)} -->\n${d.body}`).join("\n\n---\n\n") + "\n");
mkdirSync(join(DIST, "docs"), { recursive: true });
for (const d of docs) writeFileSync(join(DIST, "docs", `${d.slug || "index"}.md`), `# ${d.title}\n\n${d.body.replace(/^#\s+.+\n+/, "")}\n`);

console.log(`prerender: ${PAGES.length} pages, sitemap, robots.txt, llms.txt, llms-full.txt → ${SITE}`);

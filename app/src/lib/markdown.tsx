import { Fragment, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Code } from "../components/Code";
import { useT } from "./i18n";

export interface Doc {
  slug: string;
  title: string;
  order: number;
  body: string;
  headings: { id: string; text: string; level: number }[];
}

export const slugify = (s: string) =>
  // Unicode-aware so headings in Chinese, Japanese, Korean or Russian still get stable anchors.
  s.toLowerCase().normalize("NFKC").replace(/[`*_]/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

export function parseDoc(slug: string, raw: string): Doc {
  let body = raw.replace(/\r\n/g, "\n");
  const meta: Record<string, string> = {};
  const fm = body.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    fm[1].split("\n").forEach((l) => {
      const i = l.indexOf(":");
      if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim();
    });
    body = body.slice(fm[0].length);
  }
  body = body.replace(/<!--[\s\S]*?-->/g, "").trim();
  const headings = [...body.matchAll(/^(#{2,3})\s+(.+)$/gm)].map((m) => ({ level: m[1].length, text: m[2], id: slugify(m[2]) }));
  return { slug, title: meta.title ?? slug, order: Number(meta.order ?? 99), body, headings };
}

/** Inline: `code`, **bold**, _italic_, [text](url) */
function inline(text: string, keyBase = ""): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\([^)]+\))|(_[^_\s][^_]*_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyBase}-${k++}`;
    if (m[1]) out.push(<code key={key}>{tok.slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={key}>{inline(tok.slice(2, -2), key)}</strong>);
    else if (m[3]) {
      const [, label, href] = tok.match(/\[([^\]]+)\]\(([^)]+)\)/)!;
      // only internal paths, anchors, http(s) and mailto become links (no javascript: etc.)
      if (!/^(\/|#|https?:\/\/|mailto:)/i.test(href)) {
        out.push(<span key={key}>{inline(label, key)}</span>);
        last = m.index + tok.length;
        continue;
      }
      out.push(
        href.startsWith("/") ? (
          <Link key={key} to={href}>{inline(label, key)}</Link>
        ) : (
          <a key={key} href={href} target="_blank" rel="noreferrer">{inline(label, key)}</a>
        ),
      );
    } else if (m[4]) out.push(<em key={key}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ source }: { source: string }) {
  const t = useT();
  const lines = source.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    // fenced code
    const fence = line.match(/^```(\w*)/);
    if (fence) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) buf.push(lines[i++]);
      i++;
      const lang = fence[1] || "text";
      blocks.push(<Code key={key++} code={buf.join("\n")} title={lang === "bash" ? t("terminal") : lang} lang={lang} />);
      continue;
    }
    // headings
    const h = line.match(/^(#{1,3})\s+(.+)$/);
    if (h) {
      const level = h[1].length;
      const id = slugify(h[2]);
      const content = inline(h[2], `h${key}`);
      blocks.push(level === 1 ? <h1 key={key++}>{content}</h1> : level === 2 ? <h2 key={key++} id={id}>{content}</h2> : <h3 key={key++} id={id}>{content}</h3>);
      i++;
      continue;
    }
    // table
    if (line.trim().startsWith("|") && lines[i + 1]?.match(/^\s*\|?\s*:?-{2,}/)) {
      const row = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = row(line);
      i += 2;
      const body: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) body.push(row(lines[i++]));
      blocks.push(
        <div key={key++} style={{ overflowX: "auto" }}>
          <table>
            <thead><tr>{head.map((c, j) => <th key={j}>{inline(c, `th${j}`)}</th>)}</tr></thead>
            <tbody>{body.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j}>{inline(c, `td${ri}${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    // blockquote
    if (line.startsWith(">")) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) buf.push(lines[i++].replace(/^>\s?/, ""));
      blocks.push(<blockquote key={key++}><p>{inline(buf.join(" "), `bq${key}`)}</p></blockquote>);
      continue;
    }
    // lists
    const li = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
    if (li) {
      const ordered = /\d+\./.test(li[2]);
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*([-*]|\d+\.)\s+(.*)$/);
        if (!m) break;
        items.push(m[2]);
        i++;
      }
      const render = items.map((it, j) => {
        const cb = it.match(/^\[( |x)\]\s+(.*)$/);
        return (
          <li key={j} style={cb ? { listStyle: "none", marginLeft: -22 } : undefined}>
            {cb ? (
              <span style={{ display: "inline-flex", gap: 10, alignItems: "baseline" }}>
                <span style={{ width: 12, height: 12, borderRadius: 3, boxShadow: "inset 0 0 0 1.5px var(--text-3)", background: cb[1] === "x" ? "var(--brand)" : "transparent", flex: "none", transform: "translateY(1px)" }} />
                <span>{inline(cb[2], `li${j}`)}</span>
              </span>
            ) : (
              inline(it, `li${j}`)
            )}
          </li>
        );
      });
      blocks.push(ordered ? <ol key={key++}>{render}</ol> : <ul key={key++}>{render}</ul>);
      continue;
    }
    if (/^-{3,}$/.test(line.trim())) {
      blocks.push(<hr key={key++} className="divider" style={{ margin: "28px 0" }} />);
      i++;
      continue;
    }
    // paragraph
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|>|\s*([-*]|\d+\.)\s|\|)/.test(lines[i])) buf.push(lines[i++]);
    if (buf.length === 0) {
      blocks.push(<p key={key++}>{inline(lines[i++], `p${key}`)}</p>);
      continue;
    }
    blocks.push(<p key={key++}>{inline(buf.join(" "), `p${key}`)}</p>);
  }
  return <Fragment>{blocks}</Fragment>;
}

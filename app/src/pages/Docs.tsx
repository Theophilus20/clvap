import { useEffect } from "react";
import { Link, NavLink, useLocation, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { docsFor, useDocsLocale } from "../lib/docs";
import { Markdown } from "../lib/markdown";
import { InView } from "../components/Motion";
import { useI18n } from "../lib/i18n";

export function Docs() {
  const { slug = "" } = useParams();
  const { t, locale } = useI18n();
  const ready = useDocsLocale(locale);
  const DOCS = docsFor(locale);
  const { hash } = useLocation();
  const idx = DOCS.findIndex((d) => d.slug === slug);
  const doc = DOCS[idx] ?? DOCS[0];
  useEffect(() => { document.title = doc.slug ? `${doc.title} · Docs · CLVAP` : "Documentation · CLVAP"; }, [doc.slug, doc.title]);
  const prev = DOCS[idx - 1];
  const next = DOCS[idx + 1];

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
    else window.scrollTo({ top: 0 });
  }, [slug, hash]);

  if (!ready) return <div className="container" style={{ minHeight: "70vh" }} aria-busy="true" />;

  return (
    <div className="container" style={{ paddingTop: 48, paddingBottom: 40 }}>
      <div className="docs">
        <aside>
          <nav className="docs-nav" aria-label={t("Documentation")}>
            <span className="label" style={{ padding: "0 10px 10px" }}>{t("Documentation")}</span>
            {DOCS.map((d) => (
              <NavLink key={d.slug} to={d.slug ? `/docs/${d.slug}` : "/docs"} end className={() => (d.slug === doc.slug ? "active" : "")}>
                {d.title}
              </NavLink>
            ))}
          </nav>
        </aside>
        <InView key={doc.slug} y={8}>
          <article className="prose">
            {doc.fallback && (
              <blockquote style={{ marginBottom: 28 }}>
                <p>{t("This page has not been translated yet, so it is shown in English.")}</p>
              </blockquote>
            )}
            <Markdown source={doc.body} />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 48, paddingTop: 22, borderTop: "1px solid var(--line)" }}>
              {prev && (
                <Link to={prev.slug ? `/docs/${prev.slug}` : "/docs"} className="btn btn-secondary" style={{ textDecoration: "none" }}>
                  <ArrowLeft size={14} /> {prev.title}
                </Link>
              )}
              {next && (
                <Link to={`/docs/${next.slug}`} className="btn btn-secondary" style={{ marginLeft: "auto", textDecoration: "none" }}>
                  {next.title} <ArrowRight size={14} />
                </Link>
              )}
            </div>
          </article>
        </InView>
        <aside className="toc" aria-label={t("On this page")}>
          {doc.headings.length > 0 && <span className="label" style={{ marginBottom: 4 }}>{t("On this page")}</span>}
          {doc.headings.map((h) => (
            <a key={h.id} href={`#${h.id}`} style={{ paddingLeft: h.level === 3 ? 12 : 0 }} onClick={(e) => { e.preventDefault(); document.getElementById(h.id)?.scrollIntoView({ behavior: "smooth" }); history.replaceState(null, "", `#${h.id}`); }}>
              {h.text.replace(/[`*]/g, "")}
            </a>
          ))}
        </aside>
      </div>
    </div>
  );
}

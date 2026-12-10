import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { legalFor, useDocsLocale } from "../lib/docs";
import { Markdown } from "../lib/markdown";
import { useI18n } from "../lib/i18n";

export function Legal() {
  const { page = "terms" } = useParams();
  const { t, locale } = useI18n();
  const ready = useDocsLocale(locale);
  const LEGAL = legalFor(locale);
  const doc = LEGAL[page] ?? LEGAL.terms;
  useEffect(() => { document.title = `${doc.title} · CLVAP`; }, [doc.title]);
  if (!ready) return <div className="container" style={{ minHeight: "70vh" }} aria-busy="true" />;
  return (
    <div className="container" style={{ paddingTop: 56, paddingBottom: 40, maxWidth: 820 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 32 }}>
        {Object.entries(LEGAL).map(([k, d]) => (
          <Link key={k} to={`/legal/${k}`} className={`btn btn-sm ${k === page ? "btn-secondary" : "btn-ghost"}`}>{d.title}</Link>
        ))}
      </div>
      <article className="prose">
        {locale !== "en" && (
          <blockquote style={{ marginBottom: 28 }}>
            <p>{doc.fallback
              ? t("This legal text is provided in English, which is the governing version.")
              : t("This translation is provided for convenience. If it differs from the English version, the English version governs.")}</p>
          </blockquote>
        )}
        <Markdown source={doc.body} />
      </article>
    </div>
  );
}

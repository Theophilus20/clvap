import { useEffect, useState } from "react";
import { parseDoc, type Doc } from "./markdown";

// Single source of truth: the repository's /docs folder (English) and /docs/i18n/<lang>/ (translations),
// rendered by the site and browsable on GitHub alike. English ships with the docs page; each translation
// is its own chunk (see vite.config.ts), fetched only when a reader picks that language.
const enFiles = import.meta.glob("../../../docs/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const enLegal = import.meta.glob("../../../docs/legal/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const i18nLoaders = import.meta.glob(["../../../docs/i18n/*/*.md", "../../../docs/i18n/*/legal/*.md"], {
  query: "?raw",
  import: "default",
}) as Record<string, () => Promise<string>>;

const name = (path: string) => path.split("/").pop()!.replace(/\.md$/, "");
const slugOf = (path: string) => (name(path) === "index" ? "" : name(path));
const langOf = (path: string) => path.match(/\/i18n\/([a-z]{2})\//)?.[1] ?? "en";

const EN_DOCS: Doc[] = Object.entries(enFiles)
  .map(([p, raw]) => parseDoc(slugOf(p), raw))
  .sort((a, b) => a.order - b.order);
const EN_LEGAL: Record<string, Doc> = Object.fromEntries(Object.entries(enLegal).map(([p, raw]) => [name(p), parseDoc(name(p), raw)]));

const LOCAL: Record<string, Record<string, Doc>> = {};
const LOCAL_LEGAL: Record<string, Record<string, Doc>> = {};
const loading = new Map<string, Promise<void>>();
const settled = new Set<string>(["en"]);
const attempted = new Set<string>();

/** Fetches every translated page for `locale` once. Resolves (never rejects) so the UI can fall back to English. */
export function loadDocsLocale(locale: string): Promise<void> {
  if (settled.has(locale)) return Promise.resolve();
  let p = loading.get(locale);
  if (!p) {
    attempted.add(locale);
    const entries = Object.entries(i18nLoaders).filter(([path]) => langOf(path) === locale);
    p = Promise.all(
      entries.map(async ([path, load]) => {
        const raw = await load();
        if (path.includes("/legal/")) (LOCAL_LEGAL[locale] ??= {})[name(path)] = parseDoc(name(path), raw);
        else (LOCAL[locale] ??= {})[slugOf(path)] = parseDoc(slugOf(path), raw);
      }),
    )
      .then(
        () => void settled.add(locale),
        () => void loading.delete(locale), // offline or a failed chunk: show English now, retry on the next visit
      );
    loading.set(locale, p);
  }
  return p;
}

/** True once the reader's language is loaded; until then pages should not flash English. */
export function useDocsLocale(locale: string): boolean {
  const [, rerender] = useState(0);
  useEffect(() => {
    if (settled.has(locale)) return;
    let live = true;
    loadDocsLocale(locale).then(() => live && rerender((n) => n + 1));
    return () => {
      live = false;
    };
  }, [locale]);
  // Ready once loaded, or once a load attempt has finished (failed) so English can be shown.
  return settled.has(locale) || (!loading.has(locale) && attempted.has(locale));
}

/** Docs in the reader's language; any page not yet translated falls back to English (flagged). */
export function docsFor(locale: string): (Doc & { fallback: boolean })[] {
  return EN_DOCS.map((d) => {
    const local = LOCAL[locale]?.[d.slug];
    return local ? { ...local, order: d.order, fallback: false } : { ...d, fallback: locale !== "en" };
  });
}

export function legalFor(locale: string): Record<string, Doc & { fallback: boolean }> {
  return Object.fromEntries(
    Object.entries(EN_LEGAL).map(([k, d]) => {
      const local = LOCAL_LEGAL[locale]?.[k];
      return [k, local ? { ...local, fallback: false } : { ...d, fallback: locale !== "en" }];
    }),
  );
}

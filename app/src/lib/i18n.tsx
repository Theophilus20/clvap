import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/**
 * Gettext-style i18n: English source strings are the keys. Every string shown to users goes
 * through `t()` (in components) or `msg()` (static tables), and `npm run i18n:check` fails if any
 * locale is missing a translation. Locales load lazily; English needs no file.
 */

export const LOCALES = [
  { code: "en", native: "English", intl: "en-US" },
  { code: "zh", native: "简体中文", intl: "zh-CN" },
  { code: "ja", native: "日本語", intl: "ja-JP" },
  { code: "ko", native: "한국어", intl: "ko-KR" },
  { code: "fr", native: "Français", intl: "fr-FR" },
  { code: "es", native: "Español", intl: "es-ES" },
  { code: "de", native: "Deutsch", intl: "de-DE" },
  { code: "pt", native: "Português", intl: "pt-BR" },
  { code: "ru", native: "Русский", intl: "ru-RU" },
] as const;

export type LocaleCode = (typeof LOCALES)[number]["code"];
type Dict = Record<string, string>;

const loaders = import.meta.glob("../locales/*.json", { import: "default" }) as Record<string, () => Promise<Dict>>;
const KEY = "clvap-lang";

// module state so non-React helpers (formatters) can translate too
let current: { code: LocaleCode; intl: string; dict: Dict } = { code: "en", intl: "en-US", dict: {} };

function interpolate(s: string, vars?: Record<string, string | number>) {
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`)) : s;
}

/** Translate outside React (formatters). Re-rendering is driven by the provider. */
export function tr(source: string, vars?: Record<string, string | number>): string {
  return interpolate(current.dict[source] ?? source, vars);
}

/** Marks a static string for extraction; translate it at render time with `t(value)`. */
export const msg = <T extends string>(s: T) => s;

export function intlLocale() {
  return current.intl;
}

function detect(): LocaleCode {
  const stored = localStorage.getItem(KEY);
  if (stored && LOCALES.some((l) => l.code === stored)) return stored as LocaleCode;
  const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
  return (LOCALES.find((l) => l.code === nav)?.code ?? "en") as LocaleCode;
}

async function load(code: LocaleCode): Promise<Dict> {
  if (code === "en") return {};
  const loader = loaders[`../locales/${code}.json`];
  return loader ? await loader() : {};
}

interface I18nState {
  locale: LocaleCode;
  setLocale: (c: LocaleCode) => void;
  t: (source: string, vars?: Record<string, string | number>) => string;
  ready: boolean;
}

const Ctx = createContext<I18nState | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<LocaleCode>(detect);
  const [dict, setDict] = useState<Dict | null>(null);

  useEffect(() => {
    let cancelled = false;
    load(locale).then((d) => {
      if (cancelled) return;
      const meta = LOCALES.find((l) => l.code === locale)!;
      current = { code: locale, intl: meta.intl, dict: d };
      document.documentElement.lang = meta.intl;
      setDict(d);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const setLocale = useCallback((c: LocaleCode) => {
    localStorage.setItem(KEY, c);
    setLocaleState(c);
  }, []);

  const value = useMemo<I18nState>(
    () => ({
      locale,
      setLocale,
      ready: dict !== null,
      t: (s, vars) => interpolate((dict ?? {})[s] ?? s, vars),
    }),
    [locale, dict, setLocale],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n outside I18nProvider");
  return v;
}

export function useT() {
  return useI18n().t;
}

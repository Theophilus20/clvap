import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ArrowUpRight, Check, Download, Globe, LifeBuoy, Menu, X, BookOpen, Calculator, Database, FileText, FlaskConical, LayoutDashboard, Moon, Network, Search, ShieldCheck, Sun, Trophy, Wrench, Activity } from "lucide-react";
import { Avatar } from "./Primitives";
import { Logo } from "./Logo";
import { DotMatrix } from "./DotMatrix";
import { Magnetic } from "./Motion";
import { useData } from "../lib/data";
import { useTheme } from "../lib/theme";
import { LINKS as SOCIAL, VERSION, YEAR } from "../config";
import { LOCALES, msg, useI18n, useT } from "../lib/i18n";
import { useInstallPrompt } from "../lib/pwa";

const NAV = [
  { to: "/", label: msg("Overview"), icon: LayoutDashboard },
  { to: "/leaderboard", label: msg("Leaderboard"), icon: Trophy },
  { to: "/simulator", label: msg("Simulator"), icon: Calculator },
  { to: "/integrate", label: msg("Integrate"), icon: Wrench },
  { to: "/protocol", label: msg("Protocol"), icon: Network },
  { to: "/docs", label: msg("Docs"), icon: BookOpen },
];

export function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const { pathname } = useLocation();
  const t = useT();
  useEffect(() => setMenu(false), [pathname]);
  // Open menu: Escape closes it and the page behind it does not scroll. The lock goes on <html>,
  // not <body>: with html { overflow-x: clip }, overflow on <body> would make it a scroll container
  // and the sticky header (with the close button) would jump back to the top of the page.
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "/" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!location.hash) window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="shell">
      <a href="#main" className="btn btn-secondary btn-sm" style={{ position: "absolute", left: -9999, top: 8, zIndex: 100 }} onFocus={(e) => (e.currentTarget.style.left = "12px")} onBlur={(e) => (e.currentTarget.style.left = "-9999px")}>
        {t("Skip to content")}
      </a>
      <nav className="nav" aria-label={t("Primary navigation")}>
        <div className="nav-inner">
          <Link to="/" aria-label="CLVAP home">
            <Logo />
          </Link>
          <div className="nav-links">
            {NAV.map((l) => {
              const active = l.to === "/" ? pathname === "/" : pathname.startsWith(l.to);
              return (
                <NavLink key={l.to} to={l.to} className={`nav-link ${active ? "active" : ""}`}>
                  {active && <motion.span layoutId="navpill" className="nav-pill" transition={{ type: "spring", stiffness: 480, damping: 36 }} />}
                  {t(l.label)}
                </NavLink>
              );
            })}
          </div>
          <div className="nav-right">
            <SourceSwitch />
            <LanguageMenu />
            <button className="icon-btn" onClick={() => setOpen(true)} aria-label={t("Search (Ctrl K)")} title={t("Search (Ctrl K)")}>
              <Search size={16} />
            </button>
            <ThemeToggle />
            <Link to="/integrate" className="btn btn-primary btn-sm hide-sm">
              {t("Integrate your L1")}
            </Link>
            <button className="icon-btn menu-btn" aria-label={menu ? t("Close menu") : t("Open menu")} aria-expanded={menu} onClick={() => setMenu((m) => !m)} style={{ position: "relative", zIndex: 95 }}>
              {menu ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </nav>
      <main id="main">{children}</main>
      <Footer />
      <AnimatePresence>{open && <CommandPalette onClose={() => setOpen(false)} />}</AnimatePresence>
      <AnimatePresence>{menu && <MobileSheet pathname={pathname} />}</AnimatePresence>
    </div>
  );
}

export function ThemeToggle({ inverted = false }: { inverted?: boolean }) {
  const { theme, toggle } = useTheme();
  const t = useT();
  const dark = theme === "dark";
  const label = dark ? t("Switch to light mode") : t("Switch to dark mode");
  return (
    <button
      className="icon-btn"
      style={inverted ? { color: "inherit" } : undefined}
      aria-label={label}
      title={label}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        toggle({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={theme} initial={{ rotate: -90, opacity: 0, scale: 0.6 }} animate={{ rotate: 0, opacity: 1, scale: 1 }} exit={{ rotate: 90, opacity: 0, scale: 0.6 }} transition={{ duration: 0.25 }} style={{ display: "grid" }}>
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

function SourceSwitch() {
  const { source, setSource, deployment, status } = useData();
  const t = useT();
  if (!deployment) {
    return (
      <span className="badge hide-sm" title={t("A deterministic simulation of an ecosystem running CLVAP. Deploy locally (see Docs → Quickstart) to read on-chain data.")}>
        <FlaskConical size={12} /> {t("Simulation")}
      </span>
    );
  }
  return (
    <button className={`badge hide-sm ${source === "local" ? "badge-good" : ""}`} onClick={() => setSource(source === "local" ? "simulation" : "local")} title={t("Toggle simulation / on-chain registry")}>
      {source === "local" ? <Database size={12} /> : <FlaskConical size={12} />}
      {source === "local" ? (status === "loading" ? t("Connecting…") : status === "error" ? t("Chain offline") : (deployment.network ?? t("Chain {id}", { id: deployment.chainId }))) : t("Simulation")}
    </button>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   Footer
   ───────────────────────────────────────────────────────────────────────── */

function Footer() {
  const { source, status, eco } = useData();
  const t = useT();
  const healthy = source === "simulation" || status === "ready";
  const cols: { title: string; links: { label: string; to: string; ext?: boolean }[] }[] = [
    {
      title: t("Protocol"),
      links: [
        { label: t("Overview"), to: "/" },
        { label: t("Leaderboard"), to: "/leaderboard" },
        { label: t("Supply simulator"), to: "/simulator" },
        { label: t("Architecture"), to: "/protocol" },
        { label: t("System status"), to: "/status" },
      ],
    },
    {
      title: t("Developers"),
      links: [
        { label: t("Documentation"), to: "/docs" },
        { label: t("Quickstart"), to: "/docs/quickstart" },
        { label: t("Integrate an L1"), to: "/integrate" },
        { label: t("Mainnet deployment"), to: "/docs/deployment" },
        { label: t("Contract reference"), to: "/docs/contracts" },
      ],
    },
    {
      title: t("Resources"),
      links: [
        { label: t("Contact support"), to: "/support" },
        { label: t("Security"), to: "/docs/security" },
        { label: t("Governance"), to: "/docs/governance" },
        { label: t("Brand kit"), to: "/brand" },
        { label: t("FAQ"), to: "/docs/faq" },
        { label: t("Changelog"), to: "/docs/changelog" },
      ],
    },
    {
      title: t("Legal"),
      links: [
        { label: t("Terms of Use"), to: "/legal/terms" },
        { label: t("Privacy Policy"), to: "/legal/privacy" },
        { label: t("Risk Disclosure"), to: "/legal/risk" },
        ...(SOCIAL.email ? [{ label: t("Email"), to: `mailto:${SOCIAL.email}`, ext: true }] : []),
      ],
    },
  ];
  const socials = [
    SOCIAL.github && { label: "GitHub", href: SOCIAL.github },
    SOCIAL.x && { label: "X", href: SOCIAL.x },
    SOCIAL.discord && { label: "Discord", href: SOCIAL.discord },
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <footer className="footer" style={{ marginTop: 64 }}>
      <div className="footer-card">
        <div className="footer-cols">
          <div className="footer-col" style={{ display: "grid", alignContent: "start", gap: 18 }}>
            <span className="brand" style={{ color: "var(--invert)" }}>
              <svg width="22" height="22" viewBox="0 0 6 6" aria-hidden>
                <rect x="0" y="5" width="1" height="1" fill="var(--invert)" />
                <rect x="1" y="3" width="2" height="2" fill="var(--invert)" />
                <rect x="3" y="0" width="3" height="3" fill="var(--brand)" />
              </svg>
              CLVAP
            </span>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, maxWidth: 300, color: "color-mix(in oklab, var(--invert) 62%, transparent)" }}>
              {t("The Cross-L1 Value Accrual Protocol. Every Avalanche L1’s growth, compounding into AVAX.")}
            </p>
            <Link to="/status" style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
              <span style={{ width: 7, height: 7, borderRadius: 1.5, background: healthy ? "var(--good)" : "var(--critical)" }} />
              {healthy ? t("All systems operational") : t("Data source degraded")} · {t("{n} L1s indexed", { n: eco.l1s.length })}
            </Link>
            <Magnetic>
              <Link to="/integrate" className="btn btn-sm" style={{ background: "var(--invert)", color: "var(--ink)", width: "fit-content" }}>
                {t("Route value to AVAX")} <ArrowRight size={14} />
              </Link>
            </Magnetic>
          </div>
          {cols.map((c) => (
            <div key={c.title} className="footer-col">
              <h2>{c.title}</h2>
              <ul>
                {c.links.map((l) => (
                  <li key={l.label}>{l.ext ? <a href={l.to}>{l.label}</a> : <Link to={l.to}>{l.label}</Link>}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* giant dot-matrix wordmark */}
        <div style={{ padding: "8px 40px 28px", color: "var(--invert)", overflow: "hidden" }}>
          <div style={{ width: "100%" }}>
            <DotMatrix text="CLVAP" dot={22} pitch={30} color="var(--invert)" accent={{ from: 4, to: 5, color: "var(--brand)" }} ghost scramble className="footer-wordmark" />
          </div>
        </div>

        <div className="footer-bottom">
          <span>© {YEAR} CLVAP Protocol. {t("All rights reserved.")}</span>
          <Link to="/legal/terms">{t("Terms")}</Link>
          <Link to="/legal/privacy">{t("Privacy")}</Link>
          <Link to="/docs/security">{t("Security")}</Link>
          <Link to="/support">{t("Support")}</Link>
          <Link to="/brand">{t("Brand")}</Link>
          <InstallLink />
          {socials.map((s) => (
            <a key={s.label} href={s.href} target="_blank" rel="noreferrer" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
              {s.label} <ArrowUpRight size={12} />
            </a>
          ))}
          <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12 }}>
            <span className="mono" style={{ fontSize: 11 }}>v{VERSION}</span>
            <span>{t("Built for Avalanche · Independent project, not affiliated with Ava Labs")}</span>
            <span style={{ color: "var(--invert)", display: "flex" }}>
              <LanguageMenu inverted up />
              <ThemeToggle inverted />
            </span>
          </span>
        </div>
      </div>
    </footer>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   Command palette
   ───────────────────────────────────────────────────────────────────────── */

type Item = { id: string; group: string; label: string; hint?: string; icon: ReactNode; run: () => void };

function CommandPalette({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const { eco, deployment, source, setSource } = useData();
  const { theme, toggle } = useTheme();
  const t = useT();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<Item[]>(() => {
    const go = (to: string) => () => {
      nav(to);
      onClose();
    };
    const pages: Item[] = [
      ...NAV.map((l) => ({ id: l.to, group: t("Pages"), label: t(l.label), icon: <l.icon size={16} />, run: go(l.to) })),
      { id: "/support", group: t("Pages"), label: t("Contact support"), icon: <LifeBuoy size={16} />, run: go("/support") },
      { id: "/status", group: t("Pages"), label: t("System status"), icon: <Activity size={16} />, run: go("/status") },
      { id: "/brand", group: t("Pages"), label: t("Brand kit"), icon: <FileText size={16} />, run: go("/brand") },
    ];
    const docs: Item[] = [
      ["quickstart", t("Quickstart")],
      ["deployment", t("Mainnet deployment")],
      ["contracts", t("Contract reference")],
      ["security", t("Security model")],
      ["integration", t("Integration guide")],
    ].map(([slug, label]) => ({ id: `doc-${slug}`, group: t("Docs"), label, icon: <BookOpen size={16} />, run: go(`/docs/${slug}`) }));
    const l1s: Item[] = eco.l1s.map((l) => ({ id: l.id, group: t("L1s"), label: l.name, hint: `${t(l.category)} · ${(l.rateBps / 100).toFixed(0)}%`, icon: <Avatar name={l.name} hue={l.hue} />, run: go(`/l1/${l.id}`) }));
    const actions: Item[] = [
      { id: "theme", group: t("Actions"), label: theme === "dark" ? t("Switch to light mode") : t("Switch to dark mode"), icon: theme === "dark" ? <Sun size={16} /> : <Moon size={16} />, run: () => { toggle(); onClose(); } },
      { id: "sec", group: t("Actions"), label: t("Review the threat model"), icon: <ShieldCheck size={16} />, run: go("/protocol") },
    ];
    if (deployment)
      actions.push({ id: "src", group: t("Actions"), label: source === "local" ? t("Switch to simulation") : t("Switch to on-chain data"), icon: <Database size={16} />, run: () => { setSource(source === "local" ? "simulation" : "local"); onClose(); } });
    const all = [...pages, ...docs, ...l1s, ...actions];
    const needle = q.trim().toLowerCase();
    return needle ? all.filter((i) => `${i.label} ${i.hint ?? ""} ${i.group}`.toLowerCase().includes(needle)) : all;
  }, [q, eco.l1s, deployment, source, theme, t]);

  useEffect(() => {
    setSel(0);
  }, [q]);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(items.length - 1, s + 1));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    }
    if (e.key === "Enter") items[sel]?.run();
  };

  let lastGroup = "";
  return (
    <motion.div className="cmdk-overlay" onMouseDown={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
      <motion.div className="cmdk" role="dialog" aria-label={t("Command palette")} onMouseDown={(e) => e.stopPropagation()} initial={{ opacity: 0, scale: 0.97, y: -8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
        <div className="cmdk-input">
          <Search size={17} color="var(--text-3)" />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={t("Search L1s, docs, pages and actions…")} aria-label={t("Search")} />
          <span className="kbd">Esc</span>
        </div>
        <div className="cmdk-list">
          {items.length === 0 && <div className="cmdk-group label">{t("No results for “{q}”", { q })}</div>}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            return (
              <div key={it.id}>
                {header && <div className="cmdk-group label">{header}</div>}
                <button className={`cmdk-item ${i === sel ? "sel" : ""}`} onMouseMove={() => setSel(i)} onClick={it.run}>
                  {it.icon}
                  {it.label}
                  <span className="hint">{it.hint}</span>
                  {i === sel && <ArrowRight size={14} />}
                </button>
              </div>
            );
          })}
        </div>
      </motion.div>
    </motion.div>
  );
}

/** Language switcher: every locale listed in its own script. */
export function LanguageMenu({ inverted = false, up = false }: { inverted?: boolean; up?: boolean }) {
  const { locale, setLocale } = useI18n();
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="icon-btn" style={{ width: "auto", padding: "0 8px", gap: 6, display: "inline-flex", color: inverted ? "inherit" : undefined }} aria-haspopup="listbox" aria-expanded={open} aria-label={t("Language")} title={t("Language")} onClick={() => setOpen((o) => !o)}>
        <Globe size={15} />
        <span className="mono" style={{ fontSize: 11, textTransform: "uppercase" }}>{locale}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            aria-label={t("Language")}
            initial={{ opacity: 0, y: up ? 6 : -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: up ? 6 : -6 }}
            transition={{ duration: 0.16 }}
            style={{ position: "absolute", right: 0, [up ? "bottom" : "top"]: "calc(100% + 8px)", zIndex: 60, listStyle: "none", margin: 0, padding: 6, minWidth: 190, borderRadius: 12, background: "var(--card)", boxShadow: "var(--shadow-pop)", color: "var(--text)" }}
          >
            {LOCALES.map((l) => (
              <li key={l.code}>
                <button
                  role="option"
                  aria-selected={l.code === locale}
                  lang={l.intl}
                  onClick={() => {
                    setLocale(l.code);
                    setOpen(false);
                  }}
                  style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "8px 10px", borderRadius: 8, fontSize: 13.5, textAlign: "left", background: l.code === locale ? "var(--hover)" : "transparent" }}
                >
                  <span className="mono faint" style={{ fontSize: 10.5, width: 18, textTransform: "uppercase" }}>{l.code}</span>
                  {l.native}
                  {l.code === locale && <Check size={14} style={{ marginLeft: "auto" }} />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Full-screen navigation for phones and tablets. */
function MobileSheet({ pathname }: { pathname: string }) {
  const t = useT();
  const { canInstall, install } = useInstallPrompt();
  const links = [...NAV, { to: "/support", label: msg("Support"), icon: LifeBuoy }];
  return (
    <motion.div className="mobile-sheet" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} role="dialog" aria-label={t("Menu")}>
      <nav>
        {links.map((l, i) => {
          const active = l.to === "/" ? pathname === "/" : pathname.startsWith(l.to);
          return (
            <motion.div key={l.to} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 * i, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
              <Link to={l.to} className="m-link" style={{ color: active ? "var(--text)" : "var(--text-2)" }}>
                {t(l.label)}
                {active ? <span style={{ width: 10, height: 10, background: "var(--brand)" }} /> : <ArrowRight size={18} />}
              </Link>
            </motion.div>
          );
        })}
      </nav>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} style={{ marginTop: "auto", paddingTop: 28, display: "grid", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <LanguageMenu up />
          <ThemeToggle />
          {canInstall && (
            <button className="btn btn-secondary btn-sm" onClick={install} style={{ marginLeft: "auto" }}>
              <Download size={14} /> {t("Install app")}
            </button>
          )}
        </div>
        <Link to="/integrate" className="btn btn-primary btn-lg" style={{ justifyContent: "flex-start" }}>
          <span className="btn-icon"><ArrowRight size={15} /></span>
          {t("Integrate your L1")}
        </Link>
      </motion.div>
    </motion.div>
  );
}

function InstallLink() {
  const t = useT();
  const { canInstall, install } = useInstallPrompt();
  if (!canInstall) return null;
  return (
    <button onClick={install} style={{ display: "inline-flex", gap: 6, alignItems: "center", color: "inherit" }}>
      <Download size={12} /> {t("Install app")}
    </button>
  );
}

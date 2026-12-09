import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, BookOpen, Check, Clock, LifeBuoy, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { DotMatrix } from "../components/DotMatrix";
import { InView } from "../components/Motion";
import { msg, useI18n } from "../lib/i18n";

const CATEGORIES = [
  { id: "integration", label: msg("Integration help") },
  { id: "technical", label: msg("Technical issue") },
  { id: "security", label: msg("Security report") },
  { id: "partnership", label: msg("Partnership") },
  { id: "other", label: msg("Other") },
] as const;

type Check = { state: "idle" | "solving" | "verified" | "error"; token?: string; nonce?: string; ms?: number; hashes?: number };
type Result = { ok: true; id: string } | { ok: false; error: string };

const TURNSTILE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

export function Support() {
  const { t, locale } = useI18n();
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]["id"]>("integration");
  const [form, setForm] = useState({ name: "", email: "", project: "", message: "", website: "" });
  const [check, setCheck] = useState<Check>({ state: "idle" });
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string>();
  const openedAt = useRef(Date.now());
  const workerRef = useRef<Worker | null>(null);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email);
  const valid = form.name.trim().length > 0 && emailOk && form.message.trim().length >= 20;
  const msgShort = Math.max(0, 20 - form.message.trim().length);
  // Say exactly why the button is disabled instead of leaving people guessing.
  const missing = [
    !form.name.trim() && t("your name"),
    !emailOk && t("a valid email"),
    msgShort > 0 && t("a message of at least 20 characters"),
    check.state !== "verified" && t("the human check"),
  ].filter(Boolean) as string[];

  // Proof-of-work bot check: starts quietly as soon as someone begins filling the form.
  const startCheck = async () => {
    if (check.state === "solving" || check.state === "verified") return;
    setCheck({ state: "solving", hashes: 0 });
    try {
      const res = await fetch("/api/support/challenge");
      if (!res.ok) throw new Error("challenge");
      const { token, salt, difficulty } = await res.json();
      const worker = new Worker(new URL("../lib/pow.worker.ts", import.meta.url), { type: "module" });
      workerRef.current = worker;
      worker.onmessage = (e) => {
        if (e.data.done) {
          setCheck({ state: "verified", token, nonce: e.data.nonce, ms: e.data.ms, hashes: e.data.hashes });
          worker.terminate();
        } else setCheck((c) => ({ ...c, hashes: e.data.hashes }));
      };
      worker.postMessage({ salt, difficulty });
    } catch {
      setCheck({ state: "error" });
    }
  };
  useEffect(() => () => workerRef.current?.terminate(), []);

  // Optional Cloudflare Turnstile (only when a site key is configured)
  useEffect(() => {
    if (!TURNSTILE_KEY) return;
    (window as unknown as { onTurnstile: (tok: string) => void }).onTurnstile = (tok: string) => setTurnstileToken(tok);
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    s.async = true;
    document.head.appendChild(s);
    return () => s.remove();
  }, []);

  const update = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    startCheck();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || check.state !== "verified" || sending) return;
    setSending(true);
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, category, token: check.token, nonce: check.nonce, elapsedMs: Date.now() - openedAt.current, turnstileToken, locale }),
      });
      const data = await res.json().catch(() => ({}));
      setResult(res.ok ? { ok: true, id: data.id } : { ok: false, error: data.error ?? "unknown" });
      if (!res.ok) setCheck({ state: "idle" }); // challenges are single-use
    } catch {
      setResult({ ok: false, error: "network" });
    } finally {
      setSending(false);
    }
  };

  const errorText = (code: string) =>
    code === "rate_limited"
      ? t("Too many requests from your network. Please try again in an hour.")
      : code === "bot_check_failed"
        ? t("The bot check could not be verified. Please verify again and resend.")
        : code === "invalid_fields"
          ? t("Please check your name, email and message (at least 20 characters).")
          : t("We couldn’t send your message. Please try again.");

  return (
    <div className="container" style={{ paddingTop: 48, paddingBottom: 40 }}>
      <span className="label">{t("Support")}</span>
      <h1 className="h-page" style={{ marginTop: 16 }}>{t("Contact the team")}</h1>
      <p className="lede">{t("Integrating an L1, hit an issue, or found something we should know about? Send it here and it goes straight to the CLVAP team.")}</p>

      <div className="split-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)", gap: 14, marginTop: 32, alignItems: "start" }}>
        <InView>
          <div className="card" style={{ overflow: "hidden" }}>
            <AnimatePresence mode="wait">
              {result?.ok ? (
                <motion.div key="done" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} style={{ padding: 40, display: "grid", gap: 18, justifyItems: "start" }}>
                  <span style={{ width: 44, height: 44, borderRadius: 12, background: "var(--good-soft)", display: "grid", placeItems: "center" }}>
                    <Check size={22} color="var(--good)" />
                  </span>
                  <div style={{ fontSize: 24, letterSpacing: "-0.03em" }}>{t("Message received")}</div>
                  <p className="muted" style={{ margin: 0 }}>{t("Your ticket reference is below. Keep it for any follow-up.")}</p>
                  <DotMatrix text={result.id} dot={5} color="var(--text)" />
                  <button className="btn btn-secondary btn-sm" onClick={() => { setResult(null); setForm({ name: "", email: "", project: "", message: "", website: "" }); setCheck({ state: "idle" }); openedAt.current = Date.now(); }}>
                    {t("Send another message")}
                  </button>
                </motion.div>
              ) : (
                <motion.form key="form" onSubmit={submit} initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ padding: 26, display: "grid", gap: 20 }} noValidate>
                  <div className="field">
                    <label>{t("What do you need help with?")}</label>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="radiogroup" aria-label={t("What do you need help with?")}>
                      {CATEGORIES.map((c) => (
                        <button type="button" key={c.id} role="radio" aria-checked={category === c.id} onClick={() => setCategory(c.id)} className={`btn btn-sm ${category === c.id ? "btn-secondary" : "btn-ghost"}`} style={category === c.id ? { boxShadow: "0 0 0 1px var(--text)" } : undefined}>
                          {t(c.label)}
                        </button>
                      ))}
                    </div>
                    {category === "security" && (
                      <div className="badge badge-brand" style={{ height: "auto", padding: "8px 10px", whiteSpace: "normal", lineHeight: 1.4 }}>
                        <ShieldAlert size={14} style={{ flex: "none" }} /> {t("For vulnerabilities, share only what’s needed to reproduce. Never post exploit details publicly.")}
                      </div>
                    )}
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }} className="split-grid">
                    <div className="field">
                      <label htmlFor="s-name">{t("Your name")}</label>
                      <input id="s-name" className="input" autoComplete="name" value={form.name} onChange={update("name")} maxLength={120} required />
                    </div>
                    <div className="field">
                      <label htmlFor="s-email">{t("Email")}</label>
                      <input id="s-email" className="input" type="email" autoComplete="email" value={form.email} onChange={update("email")} maxLength={200} required aria-invalid={form.email.length > 3 && !emailOk} />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="s-project">{t("Project or L1 (optional)")}</label>
                    <input id="s-project" className="input" value={form.project} onChange={update("project")} maxLength={120} />
                  </div>
                  <div className="field">
                    <div className="field-row">
                      <label htmlFor="s-msg">{t("Message")}</label>
                      <span className="field-value faint" aria-live="polite">
                        {msgShort > 1 ? t("{n} more characters needed", { n: msgShort }) : msgShort === 1 ? t("1 more character needed") : `${form.message.length} / 5000`}
                      </span>
                    </div>
                    <textarea id="s-msg" className="input" rows={6} value={form.message} onChange={update("message")} maxLength={5000} required style={{ height: "auto", padding: 12, resize: "vertical", lineHeight: 1.55 }} placeholder={t("Describe the issue, what you expected, and any transaction hashes or addresses involved.")} />
                  </div>

                  {/* honeypot — invisible to people, irresistible to bots */}
                  <div aria-hidden style={{ position: "absolute", left: -10000, width: 1, height: 1, overflow: "hidden" }}>
                    <label htmlFor="s-website">Website</label>
                    <input id="s-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))} />
                  </div>

                  <BotCheck check={check} onStart={startCheck} />
                  {TURNSTILE_KEY && <div className="cf-turnstile" data-sitekey={TURNSTILE_KEY} data-callback="onTurnstile" />}

                  {result && !result.ok && <div className="badge" style={{ color: "var(--critical)", height: "auto", padding: "8px 10px", whiteSpace: "normal" }}>{errorText(result.error)}</div>}

                  <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                    <button type="submit" className="btn btn-primary" disabled={!valid || check.state !== "verified" || sending} style={{ opacity: !valid || check.state !== "verified" ? 0.5 : 1 }}>
                      <span className="btn-icon">{sending ? <Loader2 size={14} className="spin" /> : <ArrowRight size={14} />}</span>
                      {sending ? t("Sending…") : t("Send message")}
                    </button>
                    <span className="faint" style={{ fontSize: 12.5 }}>{t("We only use your email to reply to this request.")}</span>
                  </div>
                  {missing.length > 0 && !sending && (
                    <div className="muted" style={{ fontSize: 12.5, marginTop: -6 }} aria-live="polite">
                      {t("Still needed:")} {missing.join(" · ")}
                    </div>
                  )}
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </InView>

        <div style={{ display: "grid", gap: 14 }}>
          {[
            { icon: <Clock size={16} />, title: t("Response times"), body: t("Security reports: within 24 hours. Integration and technical questions: within 2 business days.") },
            { icon: <ShieldCheck size={16} />, title: t("Security reports"), body: t("Choose “Security report” above. Reports are triaged privately and credited once fixed."), to: "/docs/security", cta: t("Security policy") },
            { icon: <BookOpen size={16} />, title: t("Self-serve answers"), body: t("Most integration questions are answered in the docs and FAQ."), to: "/docs/faq", cta: t("Read the FAQ") },
            { icon: <LifeBuoy size={16} />, title: t("System status"), body: t("Check live data-source and RPC health before reporting an outage."), to: "/status", cta: t("View status") },
          ].map((c, i) => (
            <InView key={c.title} delay={i * 0.05}>
              <div className="card card-pad" style={{ display: "grid", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600 }}>{c.icon} {c.title}</div>
                <div className="muted" style={{ fontSize: 13.5 }}>{c.body}</div>
                {c.to && <Link to={c.to} className="btn btn-ghost btn-sm" style={{ width: "fit-content", marginLeft: -12 }}>{c.cta} <ArrowRight size={13} /></Link>}
              </div>
            </InView>
          ))}
        </div>
      </div>
    </div>
  );
}

function BotCheck({ check, onStart }: { check: Check; onStart: () => void }) {
  const { t } = useI18n();
  const cells = 12;
  const lit = check.state === "verified" ? cells : check.state === "solving" ? Math.min(cells - 1, Math.floor(((check.hashes ?? 0) / 131072) * cells)) : 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", borderRadius: 12, background: "var(--card-2)", boxShadow: "inset 0 0 0 1px var(--line)" }} aria-live="polite">
      <button type="button" onClick={onStart} disabled={check.state === "solving" || check.state === "verified"} aria-label={t("Verify you’re human")}
        style={{ width: 22, height: 22, borderRadius: 6, display: "grid", placeItems: "center", background: check.state === "verified" ? "var(--good)" : "var(--card)", boxShadow: "0 0 0 1.5px var(--line-strong)", flex: "none" }}>
        {check.state === "verified" ? <Check size={14} color="#fff" /> : check.state === "solving" ? <Loader2 size={13} className="spin" /> : null}
      </button>
      <div style={{ display: "grid", gap: 2, minWidth: 0 }}>
        <span style={{ fontSize: 13.5, fontWeight: 560 }}>
          {check.state === "verified" ? t("Verified human") : check.state === "solving" ? t("Verifying you’re human…") : check.state === "error" ? t("Verification unavailable. Try again.") : t("Verify you’re human")}
        </span>
        <span className="faint mono" style={{ fontSize: 11 }}>
          {check.state === "verified" ? t("Proof of work solved in {ms} ms · {hashes} hashes", { ms: check.ms ?? 0, hashes: (check.hashes ?? 0).toLocaleString() }) : t("Private proof-of-work check. No tracking, no third parties.")}
        </span>
      </div>
      <div style={{ display: "flex", gap: 3, marginLeft: "auto" }} aria-hidden>
        {Array.from({ length: cells }, (_, i) => (
          <span key={i} style={{ width: 6, height: 14, background: i < lit ? (check.state === "verified" ? "var(--good)" : "var(--text)") : "var(--line-strong)", transition: "background .2s" }} />
        ))}
      </div>
    </div>
  );
}

import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ArrowUpRight, Flame, Landmark, Lock, MousePointerClick } from "lucide-react";
import { PixelField } from "../components/PixelField";
import { DotMatrix } from "../components/DotMatrix";
import { NodeHub } from "../components/NodeHub";
import { GlyphField } from "../components/GlyphField";
import { StackedArea } from "../components/StackedArea";
import { InView, Magnetic, ScrollWords } from "../components/Motion";
import { AllocationBar, Avatar, Card, Segmented, Sparkline } from "../components/Primitives";
import { useData, useNow } from "../lib/data";
import { aggregateDaily, growth, standings, totals } from "../lib/derive";
import { fmtAvax, fmtPct, fmtUsd, shortHex, strategyOf, timeAgo } from "../lib/format";
import { SINKS } from "../lib/types";
import { useT } from "../lib/i18n";

function compact(n: number) {
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e4) return (n / 1e3).toFixed(1) + "K";
  return n.toFixed(0);
}

export function Overview() {
  const { eco, source, deployment } = useData();
  const t = useT();
  const [range, setRange] = useState<30 | 90 | 365>(90);
  const daily = useMemo(() => aggregateDaily(eco), [eco]);
  const life = useMemo(() => totals(daily), [daily]);
  const d30 = useMemo(() => totals(daily, 30), [daily]);
  const g30 = useMemo(() => growth(daily, 30), [daily]);
  const top = useMemo(() => standings(eco, 30), [eco]);
  const annualBurn = d30.burned * (365 / 30);
  const annualRemoved = (d30.burned + d30.locked) * (365 / 30);

  return (
    <>
      <Hero />

      {/* ── ACCRUE. CONVERT. / hub / BURN. ─────────────────────────────── */}
      <section className="container" style={{ paddingTop: 96, paddingBottom: 24, textAlign: "center" }}>
        <div style={{ display: "grid", justifyItems: "center", gap: 36 }}>
          <DotMatrix text={t("ACCRUE. CONVERT.")} dot={6.5} color="var(--text)" scramble />
          <InView style={{ width: "100%" }}>
            <NodeHub />
          </InView>
          <DotMatrix text={t("BURN.")} dot={6.5} color="var(--text)" accent={{ from: 0, to: Math.max(1, t("BURN.").length - 1), color: "var(--brand)" }} scramble />
          <p className="lede" style={{ textAlign: "center", fontSize: 16 }}>
            {t("Revenue comes in from L1s on the left. AVAX goes out to burn, stake, lock and treasury on the right. Everything travels over Avalanche's native messaging (ICM), and only AVAX that actually arrives is counted.")}
          </p>
          <Magnetic>
            <Link to="/integrate" className="btn btn-primary btn-lg">
              <span className="btn-icon"><DotIcon /></span>
              {t("Integrate your L1")}
            </Link>
          </Magnetic>
        </div>
      </section>

      {/* ── KPI strip (dot-matrix numbers) ─────────────────────────────── */}
      <section className="container section">
        <InView>
          <div className="card impact-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1.05fr", overflow: "hidden" }}>
            <Kpi label={t("AVAX accrued, lifetime")} value={compact(life.avax)} foot={t("{usd} at time of contribution", { usd: fmtUsd(life.usd) })} />
            <Kpi label={t("Permanently burned")} value={`${Math.round((life.burned / (life.avax || 1)) * 100)}%`} foot={t("{n} AVAX to the C-Chain blackhole", { n: fmtAvax(life.burned, 0) })} accent />
            <Kpi label={t("30-day growth")} value={`${g30 >= 0 ? "+" : ""}${Math.round(g30 * 100)}%`} foot={t("{n} AVAX in the last 30 days", { n: fmtAvax(d30.avax, 0) })} />
            <div style={{ padding: "26px 26px", display: "grid", alignContent: "space-between", gap: 18 }}>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>
                {top.filter((r) => r.window > 0).length === 1 ? t("1 L1 contributes through one shared on-chain registry.") : t("{n} L1s contribute through one shared on-chain registry.", { n: top.filter((r) => r.window > 0).length })} {source === "local" ? (deployment?.network ? t("Read live from the {network}.", { network: deployment.network }) : t("Read live from your chain.")) : t("Shown with fictional L1s in simulation.")}
              </p>
              <Link to="/leaderboard" className="btn btn-secondary btn-sm" style={{ width: "fit-content" }}>
                <span style={{ width: 18, height: 18, borderRadius: 5, background: "var(--ink)", display: "grid", placeItems: "center" }}><DotIcon size={10} color="var(--invert)" /></span>
                {t("Open leaderboard")}
              </Link>
            </div>
          </div>
        </InView>
      </section>

      {/* ── Introducing: scroll-lit statement + glyph ecosystem map ─────── */}
      <section className="container" style={{ paddingTop: 72, paddingBottom: 40 }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 0.9fr) minmax(0, 1.1fr)", gap: 32, alignItems: "center" }} className="split-grid">
          <div style={{ display: "grid", gap: 28 }}>
            <span className="label">{t("The ecosystem, rendered as value")}</span>
            <ScrollWords
              text={t("Each island is an L1, sized by the AVAX it delivered this month.")}
              style={{ fontSize: "clamp(28px, 3.2vw, 42px)", lineHeight: 1.12, letterSpacing: "-0.035em", fontWeight: 400 }}
            />
            <p className="muted" style={{ margin: 0, maxWidth: 380, fontSize: 14 }}>
              {t("Hover an island to inspect it, or click to open its contribution history, rate log and recent ICTT deliveries.")}
            </p>
            <Link to="/protocol" className="btn btn-secondary btn-sm" style={{ width: "fit-content" }}>
              {t("How value flows")} <ArrowRight size={14} />
            </Link>
          </div>
          <InView>
            <GlyphField height={460} />
          </InView>
        </div>
      </section>

      {/* ── chart ──────────────────────────────────────────────────────── */}
      <section className="container section">
        <InView>
          <Card
            title={t("AVAX contributed per day, by destination")}
            sub={t("Every contribution is split atomically by its L1’s allocation vector")}
            right={<Segmented value={range} onChange={setRange} label={t("Range")} options={[{ value: 30, label: t("30D") }, { value: 90, label: t("90D") }, { value: 365, label: t("1Y") }]} />}
          >
            <div style={{ padding: "18px 22px 16px" }}>
              <StackedArea data={daily.slice(-range)} height={300} />
            </div>
          </Card>
        </InView>
      </section>

      {/* ── contributors + live feed ───────────────────────────────────── */}
      <section className="container split-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.35fr) minmax(0, 1fr)", gap: 14, paddingBottom: 40 }}>
        <InView style={{ minWidth: 0, display: "flex" }}><TopL1s rows={top.slice(0, 7)} /></InView>
        <InView delay={0.08} style={{ minWidth: 0, display: "flex" }}><LiveFeed /></InView>
      </section>

      {/* ── supply impact ──────────────────────────────────────────────── */}
      <section className="container" style={{ paddingBottom: 40 }}>
        <InView>
          <div className="card" style={{ overflow: "hidden" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1fr 1fr 1fr" }} className="impact-grid">
              <div style={{ padding: 26, borderRight: "1px solid var(--line)" }}>
                <div className="card-title" style={{ fontSize: 17, fontWeight: 500, letterSpacing: "-0.02em" }}>{t("Supply impact at the current run-rate")}</div>
                <p className="muted" style={{ margin: "8px 0 18px", fontSize: 13 }}>{t("Annualised from the last 30 days. Burned AVAX leaves supply for good. Locked AVAX leaves circulation for 1 to 4 years.")}</p>
                <Link to="/simulator" className="btn btn-secondary btn-sm">{t("Open the simulator")} <ArrowUpRight size={14} /></Link>
              </div>
              <Impact icon={<Flame size={14} color="var(--sink-burn)" />} label={t("Burned / year")} value={fmtAvax(annualBurn, 0)} foot={t("{pct} of circulating supply", { pct: fmtPct(annualBurn / eco.circulatingSupply, 3) })} />
              <Impact icon={<Lock size={14} color="var(--sink-lock)" />} label={t("Out of circulation / year")} value={fmtAvax(annualRemoved, 0)} foot={t("burned + time-locked")} />
              <Impact icon={<Landmark size={14} color="var(--sink-stake)" />} label={t("Protocol-owned stake / year")} value={fmtAvax(d30.staked * (365 / 30), 0)} foot={t("permanent validator security")} />
            </div>
          </div>
        </InView>
      </section>

      {/* ── closing statement ──────────────────────────────────────────── */}
      <section className="container" style={{ paddingTop: 56, paddingBottom: 24 }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: 32, alignItems: "end" }} className="split-grid">
          <ScrollWords
            text={t("Make every L1’s success AVAX’s success, and keep it verifiable on-chain.")}
            style={{ fontSize: "clamp(30px, 3.6vw, 48px)", lineHeight: 1.08, letterSpacing: "-0.04em" }}
          />
          <p className="muted" style={{ margin: 0, fontSize: 15, maxWidth: 360, justifySelf: "end" }}>
            {t("Joining is optional. L1s keep their own gas tokens, set their own rates, and every rate change waits behind a timelock. Each contribution is recorded on-chain, where anyone can check it.")}
          </p>
        </div>
      </section>
    </>
  );
}

/* ─────────────────────────────────────────────────────────────────────── */

function Hero() {
  const { eco, l1ById } = useData();
  const t = useT();
  const headRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const now = useNow(1000);
  const latest = eco.feed[0];
  const l1 = latest ? l1ById(latest.l1Id) : undefined;
  return (
    <section style={{ padding: "16px 12px 0" }}>
      <div style={{ position: "relative", maxWidth: "calc(var(--container) - 24px)", margin: "0 auto", height: "min(720px, calc(100vh - 100px))", minHeight: 560, borderRadius: 22, overflow: "hidden", boxShadow: "0 0 0 1px var(--line)" }}>
        <PixelField avoid={[headRef, footRef]} />
        {/* headline: sits in the field's clear top-left zone */}
        <div style={{ position: "absolute", left: "clamp(24px, 4vw, 52px)", top: "clamp(32px, 7vh, 72px)", pointerEvents: "none", maxWidth: 640 }}>
          <motion.div ref={headRef} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.2, ease: [0.22, 1, 0.36, 1] }} style={{ width: "fit-content", maxWidth: "100%" }}>
            <span className="tag" style={{ marginBottom: 22 }}>
              <span className="live-dot" /> {t("Cross-L1 Value Accrual Protocol")}
            </span>
            <h1 className="display" style={{ fontSize: "clamp(46px, 6.4vw, 88px)", marginTop: 22, color: "var(--text)" }}>
              {t("Every L1’s growth,")}
              <br />
              {t("compounding into")} <span style={{ color: "var(--brand)" }}>AVAX.</span>
            </h1>
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.45 }} style={{ display: "flex", gap: 10, marginTop: 30, pointerEvents: "auto", flexWrap: "wrap" }}>
            <Magnetic>
              <Link to="/integrate" className="btn btn-primary btn-lg">
                <span className="btn-icon"><DotIcon /></span>
                {t("Integrate your L1")}
              </Link>
            </Magnetic>
            <Link to="/docs" className="btn btn-secondary btn-lg">{t("Read the docs")}</Link>
          </motion.div>
        </div>
        {/* footnote: clear bottom-right zone */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7 }}
          style={{ position: "absolute", right: "clamp(20px, 3.4vw, 44px)", bottom: "clamp(20px, 4vh, 40px)", width: "min(330px, 80vw)", pointerEvents: "none", display: "grid", gap: 14 }}
        >
          <p ref={footRef as React.RefObject<HTMLParagraphElement>} style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--text)" }}>
            {t("Helping Avalanche L1s route a share of their revenue into AVAX: burned, staked or locked, with every contribution settled on-chain.")}
          </p>
          <AnimatePresence mode="popLayout">
            {latest && l1 && (
              <motion.div key={latest.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="tag" style={{ width: "fit-content", height: 26 }}>
                <span style={{ width: 6, height: 6, background: "var(--brand)" }} />
                +{fmtAvax(latest.amount)} AVAX · {l1.name} · {timeAgo(latest.at, eco.source === "local" ? eco.now : now)}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
        <div className="mono hide-sm" style={{ position: "absolute", left: "clamp(24px, 4vw, 52px)", bottom: 22, fontSize: 10.5, color: "var(--text-3)", display: "flex", gap: 6, alignItems: "center", pointerEvents: "none" }}>
          <MousePointerClick size={12} /> {t("MOVE TO CARVE · CLICK TO CONTRIBUTE")}
        </div>
      </div>
    </section>
  );
}

function DotIcon({ size = 14, color = "#fff" }: { size?: number; color?: string }) {
  const u = size / 6;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      {[[0, 5, 1], [1, 3, 2], [3, 0, 3]].map(([x, y, s], i) => (
        <rect key={i} x={x * u} y={y * u} width={s * u} height={s * u} fill={color} />
      ))}
    </svg>
  );
}

function Kpi({ label, value, foot, accent }: { label: string; value: string; foot: string; accent?: boolean }) {
  return (
    <div style={{ padding: "26px 26px 24px", borderRight: "1px solid var(--line)", display: "grid", gap: 26, minWidth: 0 }}>
      <span className="label">{label}</span>
      <div>
        <DotMatrix text={value} dot={5} color={accent ? "var(--brand)" : "var(--text)"} reveal />
        <div className="faint" style={{ fontSize: 12.5, marginTop: 12 }}>{foot}</div>
      </div>
    </div>
  );
}

function Impact({ icon, label, value, foot }: { icon: React.ReactNode; label: string; value: string; foot: string }) {
  return (
    <div style={{ padding: 26, borderRight: "1px solid var(--line)" }}>
      <div className="metric-label">{icon} {label}</div>
      <div className="metric-value" style={{ fontSize: 26 }}>{value}<small>AVAX</small></div>
      <div className="metric-foot">{foot}</div>
    </div>
  );
}

function TopL1s({ rows }: { rows: ReturnType<typeof standings> }) {
  const nav = useNavigate();
  const t = useT();
  return (
    <Card style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }} title={t("Top contributors")} sub={t("Ranked by AVAX delivered over the last 30 days")} right={<Link to="/leaderboard" className="btn btn-ghost btn-sm">{t("Full leaderboard")} <ArrowRight size={14} /></Link>}>
      <div className="table-wrap desk-only">
      <table className="table">
        <thead>
          <tr>
            <th style={{ width: 44 }}>#</th>
            <th>L1</th>
            <th>{t("Strategy")}</th>
            <th className="r">{t("30d AVAX")}</th>
            <th className="r">{t("Share")}</th>
            <th className="r">{t("12w")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.l1.id} className="clickable" onClick={() => nav(`/l1/${r.l1.id}`)}>
              <td><span className={`rank ${r.rank <= 3 ? "top" : ""}`}>{r.rank}</span></td>
              <td>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Avatar name={r.l1.name} hue={r.l1.hue} />
                  <div>
                    <div style={{ fontWeight: 560 }}>{r.l1.name}</div>
                    <div className="faint" style={{ fontSize: 12 }}>{t(r.l1.category)} · {t("{n}% rate", { n: (r.l1.rateBps / 100).toFixed(0) })}</div>
                  </div>
                </div>
              </td>
              <td><AllocationBar split={r.l1.split} width={96} /></td>
              <td className="r num" style={{ fontWeight: 560 }}>{fmtAvax(r.window, 0)}</td>
              <td className="r">
                <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <span className="num muted" style={{ fontSize: 12.5 }}>{fmtPct(r.share)}</span>
                  <div className="share-bar"><div style={{ width: `${(r.share / rows[0].share) * 100}%` }} /></div>
                </div>
              </td>
              <td className="r"><Sparkline data={r.trend} width={84} height={24} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="only-sm m-rows flush">
        {rows.map((r) => (
          <Link key={r.l1.id} to={`/l1/${r.l1.id}`} className="m-row">
            <div className="m-row-head">
              <span className={`rank ${r.rank <= 3 ? "top" : ""}`}>{r.rank}</span>
              <Avatar name={r.l1.name} hue={r.l1.hue} />
              <div className="grow">
                <div style={{ fontWeight: 560 }}>{r.l1.name}</div>
                <div className="faint" style={{ fontSize: 12 }}>{t(r.l1.category)} · {t("{n}% rate", { n: (r.l1.rateBps / 100).toFixed(0) })}</div>
              </div>
              <div className="m-row-value">
                <div className="num" style={{ fontWeight: 600 }}>{fmtAvax(r.window, 0)}</div>
                <div className="faint" style={{ fontSize: 11.5 }}>{t("30d AVAX")}</div>
              </div>
            </div>
            <div className="m-stats">
              <div className="m-stat">
                <span className="k">{t("Share")}</span>
                <span className="v"><span className="num">{fmtPct(r.share)}</span><span className="share-bar"><span style={{ display: "block", height: "100%", width: `${(r.share / rows[0].share) * 100}%` }} /></span></span>
              </div>
              <div className="m-stat">
                <span className="k">{t("Strategy")}</span>
                <span className="v"><AllocationBar split={r.l1.split} width={70} /><span className="faint mono" style={{ fontSize: 11 }}>{strategyOf(r.l1.split)}</span></span>
              </div>
              <div className="m-stat wide"><span className="k">{t("12w")}</span><span className="v" style={{ overflow: "hidden" }}><Sparkline data={r.trend} width={290} height={28} /></span></div>
            </div>
          </Link>
        ))}
      </div>
    </Card>
  );
}

function LiveFeed() {
  const { eco, l1ById } = useData();
  const t = useT();
  const now = useNow(1000);
  const ref = eco.source === "local" ? eco.now : now;
  return (
    <Card style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }} title={<span style={{ display: "flex", alignItems: "center", gap: 8 }}><span className="live-dot" /> {t("Live contributions")}</span>} sub={t("ICTT deliveries accepted by the receiver")}>
      <div className="feed-body">
        <AnimatePresence initial={false}>
          {eco.feed.slice(0, 8).map((c) => {
            const l1 = l1ById(c.l1Id);
            if (!l1) return null;
            return (
              <motion.div
                key={c.id}
                initial={{ opacity: 0, height: 0, backgroundColor: "var(--brand-soft)" }}
                animate={{ opacity: 1, height: "auto", backgroundColor: "rgba(0,0,0,0)" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                style={{ overflow: "hidden" }}
              >
                <Link to={`/l1/${l1.id}`} className="feed-item">
                  <Avatar name={l1.name} hue={l1.hue} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 560, fontSize: 13.5 }}>{l1.name} <span className="faint" style={{ fontWeight: 400 }}>· {t("nonce {n}", { n: c.nonce })}</span></div>
                    <div className="feed-meta">
                      <span style={{ display: "inline-flex", gap: 3 }}>
                        {SINKS.filter((s) => c.amounts[s.key] > 0).map((s) => <span key={s.key} className="swatch" style={{ background: s.color }} title={t(s.label)} />)}
                      </span>
                      {c.strategy} · <span className="mono">{shortHex(c.digest, 8, 4)}</span>
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="num" style={{ fontWeight: 600 }}>+{fmtAvax(c.amount)} <span className="faint" style={{ fontWeight: 400, fontSize: 12 }}>AVAX</span></div>
                    <div className="faint" style={{ fontSize: 12 }}>{timeAgo(c.at, ref)}</div>
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </Card>
  );
}

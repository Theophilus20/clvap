import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Clock } from "lucide-react";
import { StackedArea } from "../components/StackedArea";
import { AllocationBar, AnimatedNumber, Avatar, Card, CopyButton, Reveal, Segmented } from "../components/Primitives";
import { useData, useNow } from "../lib/data";
import { standings, totals } from "../lib/derive";
import { fmtAvax, fmtBps, fmtDate, fmtPct, fmtUsd, LOCK_TIERS, shortHex, strategyOf, timeAgo } from "../lib/format";
import { SINKS } from "../lib/types";
import { useT } from "../lib/i18n";

export function L1Detail() {
  const { id } = useParams();
  const { eco, l1ById } = useData();
  const t = useT();
  const now = useNow(1000);
  const [range, setRange] = useState<30 | 90 | 365>(90);
  const l1 = id ? l1ById(id) : undefined;
  const rank = useMemo(() => standings(eco, 30).find((s) => s.l1.id === id), [eco, id]);

  if (!l1) {
    return (
      <div className="container" style={{ paddingTop: 80, paddingBottom: 80 }}>
        <h1 className="h-page">{t("L1 not found")}</h1>
        <p className="lede">{t("This blockchain ID isn’t registered in the current data source.")}</p>
        <Link to="/leaderboard" className="btn btn-secondary" style={{ marginTop: 20 }}>{t("Back to leaderboard")}</Link>
      </div>
    );
  }

  const life = totals(l1.daily);
  const d30 = totals(l1.daily, 30);
  const ref = eco.source === "local" ? eco.now : now;
  const parts = [l1.split.burn, l1.split.stake, l1.split.lock, l1.split.treasury];
  const rangeOptions = [
    { value: 30 as const, label: t("30D") },
    { value: 90 as const, label: t("90D") },
    { value: 365 as const, label: t("1Y") },
  ];

  return (
    <div className="container" style={{ paddingTop: 36, paddingBottom: 40 }}>
      <Link to="/leaderboard" className="btn btn-ghost btn-sm" style={{ marginLeft: -10 }}>
        <ArrowLeft size={14} /> {t("Leaderboard")}
      </Link>

      <Reveal>
        <header style={{ display: "flex", gap: 18, alignItems: "center", margin: "18px 0 26px", flexWrap: "wrap" }}>
          <Avatar name={l1.name} hue={l1.hue} size="lg" />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h1 className="h-page" style={{ margin: 0 }}>{l1.name}</h1>
              <span className={`badge ${l1.active ? "badge-good" : ""}`}>
                <CheckCircle2 size={12} /> {l1.active ? t("Active") : t("Suspended")}
              </span>
              {rank && <span className="badge">{t("#{rank} · 30d", { rank: rank.rank })}</span>}
            </div>
            <div className="muted" style={{ marginTop: 6, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
              <span>{t(l1.category)}</span>
              <span className="faint">·</span>
              <span>{t("Registered {date}", { date: fmtDate(l1.registeredAt, { month: "short", day: "numeric", year: "numeric" }) })}</span>
              <span className="faint">·</span>
              <span className="mono" style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                {shortHex(l1.id, 10, 6)} <CopyButton text={l1.id} label={t("Copy blockchain ID")} />
              </span>
            </div>
          </div>
        </header>
      </Reveal>

      <div className="metrics">
        <div className="metric">
          <div className="metric-label">{t("Lifetime contributed")}</div>
          <div className="metric-value"><AnimatedNumber value={life.avax} format={(n) => fmtAvax(n, 0)} /><small>AVAX</small></div>
          <div className="metric-foot">{t("{usd} normalised", { usd: fmtUsd(life.usd) })}</div>
        </div>
        <div className="metric">
          <div className="metric-label">{t("Last 30 days")}</div>
          <div className="metric-value"><AnimatedNumber value={d30.avax} format={(n) => fmtAvax(n, 0)} /><small>AVAX</small></div>
          <div className="metric-foot">{rank ? t("{pct} of ecosystem", { pct: fmtPct(rank.share) }) : "–"}</div>
        </div>
        <div className="metric">
          <div className="metric-label">{t("Accrual rate")}</div>
          <div className="metric-value">{fmtBps(l1.rateBps)}</div>
          <div className="metric-foot">{t("of gross L1 revenue · bounds 1–20%")}</div>
        </div>
        <div className="metric">
          <div className="metric-label">{t("Contributions")}</div>
          <div className="metric-value">{l1.contributions[0]?.nonce ?? 0}</div>
          <div className="metric-foot">{t("latest nonce · replay-nullified")}</div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)", gap: 14, marginTop: 14 }} className="split-grid">
        <Card title={t("Daily contributions")} sub={t("Split by destination when executed")} right={<Segmented value={range} onChange={setRange} label={t("Range")} options={rangeOptions} />}>
          <div style={{ padding: "16px 20px 14px" }}>
            <StackedArea data={l1.daily.slice(-range)} height={260} />
          </div>
        </Card>

        <Card title={t("Strategy")} sub={t("{strategy} · allocation vector", { strategy: strategyOf(l1.split) })}>
          <div className="card-pad">
            <AllocationBar split={l1.split} />
            <div style={{ marginTop: 16, display: "grid", gap: 10 }}>
              {SINKS.map((s, i) => (
                <div key={s.key} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
                  <span className="swatch" style={{ background: s.color }} />
                  <span>{t(s.label)}</span>
                  <span className="mono faint" style={{ marginLeft: "auto" }}>{fmtBps(parts[i])}</span>
                  <span className="num" style={{ width: 92, textAlign: "right" }}>{fmtAvax(life[s.key], 0)}</span>
                </div>
              ))}
            </div>
            {l1.split.lock > 0 && <div className="faint" style={{ fontSize: 12, marginTop: 12 }}>{t("Lock tier: {tier}", { tier: t(LOCK_TIERS[l1.lockTier]) })}</div>}
            <hr className="divider" style={{ margin: "18px 0 14px" }} />
            <div style={{ display: "grid", gap: 8, fontSize: 12.5 }}>
              <Row label={t("Accrual Module")} value={l1.module} />
              <Row label={t("AVAX remote (ICTT)")} value={l1.avaxRemote} />
            </div>
          </div>
        </Card>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 2fr)", gap: 14, marginTop: 14 }} className="split-grid">
        <Card title={t("Config history")} sub={t("Time-locked changes, announced via Teleporter")}>
          <div className="card-pad" style={{ display: "grid", gap: 0 }}>
            {[...l1.history].reverse().map((h, i, arr) => (
              <div key={h.at} style={{ display: "grid", gridTemplateColumns: "18px 1fr", gap: 12 }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <span style={{ width: 9, height: 9, borderRadius: 2, marginTop: 5, background: i === 0 ? "var(--brand)" : "var(--text-3)", boxShadow: i === 0 ? "0 0 0 4px var(--brand-soft)" : undefined }} />
                  {i < arr.length - 1 && <span style={{ flex: 1, width: 1, background: "var(--line-strong)", margin: "4px 0" }} />}
                </div>
                <div style={{ paddingBottom: 18 }}>
                  <div style={{ fontWeight: 580, fontSize: 13.5 }}>
                    {fmtBps(h.rateBps)} · {strategyOf(h.split)} {i === 0 && <span className="badge badge-brand" style={{ marginLeft: 6, height: 19 }}>{t("live")}</span>}
                  </div>
                  <div className="faint" style={{ fontSize: 12, margin: "2px 0 8px" }}>{fmtDate(h.at, { month: "short", day: "numeric", year: "numeric" })}</div>
                  <AllocationBar split={h.split} width={140} />
                </div>
              </div>
            ))}
            {l1.history.length === 0 && <div className="faint">{t("No config announcements recorded yet.")}</div>}
          </div>
        </Card>

        <Card title={t("Recent contributions")} sub={t("Each row is one ICTT sendAndCall accepted by the receiver")}>
          <div className="desk-only" style={{ overflowX: "auto" }}>
            <table className="table">
              <thead>
                <tr>
                  <th>{t("Nonce")}</th>
                  <th>{t("Amount")}</th>
                  <th>{t("Split")}</th>
                  <th>{t("Conversion digest")}</th>
                  <th className="r">USD</th>
                  <th className="r">{t("Age")}</th>
                </tr>
              </thead>
              <tbody>
                {l1.contributions.slice(0, 10).map((c) => (
                  <tr key={c.id}>
                    <td className="mono">{c.nonce}</td>
                    <td className="num" style={{ fontWeight: 580 }}>{fmtAvax(c.amount)} <span className="faint">AVAX</span></td>
                    <td>
                      <div className="alloc" style={{ width: 80 }}>
                        {SINKS.map((s) => (c.amounts[s.key] > 0 ? <div key={s.key} style={{ flex: c.amounts[s.key], background: s.color }} /> : null))}
                      </div>
                    </td>
                    <td className="mono faint" style={{ fontSize: 12 }}>
                      {shortHex(c.digest, 10, 6)} · {t("{n} conv.", { n: c.conversions })}
                    </td>
                    <td className="r num muted">{fmtUsd(c.usd)}</td>
                    <td className="r faint" style={{ fontSize: 12.5 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Clock size={12} />{timeAgo(c.at, ref)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="only-sm m-rows flush">
            {l1.contributions.slice(0, 10).map((c) => (
              <div key={c.id} className="m-row">
                <div className="m-row-head">
                  <div className="grow">
                    <div className="num" style={{ fontWeight: 600 }}>{fmtAvax(c.amount)} <span className="faint">AVAX</span></div>
                    <div className="faint mono" style={{ fontSize: 12 }}>{t("Nonce")} {c.nonce}</div>
                  </div>
                  <div className="m-row-value">
                    <div className="num muted">{fmtUsd(c.usd)}</div>
                    <div className="faint" style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}><Clock size={12} />{timeAgo(c.at, ref)}</div>
                  </div>
                </div>
                <div className="m-stats">
                  <div className="m-stat wide">
                    <span className="k">{t("Split")}</span>
                    <span className="v">
                      <span className="alloc" style={{ width: 110, display: "flex" }}>
                        {SINKS.map((s) => (c.amounts[s.key] > 0 ? <span key={s.key} style={{ flex: c.amounts[s.key], background: s.color }} /> : null))}
                      </span>
                    </span>
                  </div>
                  <div className="m-stat wide">
                    <span className="k">{t("Conversion digest")}</span>
                    <span className="v mono faint" style={{ fontSize: 12 }}>{shortHex(c.digest, 10, 6)} · {t("{n} conv.", { n: c.conversions })}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const t = useT();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span className="faint">{label}</span>
      <span className="mono" style={{ marginLeft: "auto" }}>{shortHex(value, 8, 6)}</span>
      <CopyButton text={value} label={t("Copy {label}", { label })} />
    </div>
  );
}

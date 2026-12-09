import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { AllocationBar, Avatar, Reveal, Segmented, Sparkline } from "../components/Primitives";
import { useData } from "../lib/data";
import { standings, type Standing } from "../lib/derive";
import { fmtAvax, fmtBps, fmtPct, fmtUsd, strategyOf } from "../lib/format";
import { useT } from "../lib/i18n";

type SortKey = "rank" | "rate" | "window" | "lifetime" | "usd" | "delta";

export function Leaderboard() {
  const { eco } = useData();
  const nav = useNavigate();
  const t = useT();
  const [win, setWin] = useState<30 | 90 | 365 | 0>(30);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "rank", dir: 1 });

  const rows = useMemo(() => {
    const base = standings(eco, win);
    const needle = q.trim().toLowerCase();
    const filtered = needle
      ? base.filter((r) => `${r.l1.name} ${r.l1.category} ${t(r.l1.category)} ${strategyOf(r.l1.split)}`.toLowerCase().includes(needle))
      : base;
    const val = (r: Standing): number => {
      switch (sort.key) {
        case "rank": return r.rank;
        case "rate": return r.l1.rateBps;
        case "window": return r.window;
        case "lifetime": return r.lifetime;
        case "usd": return r.lifetimeUsd;
        case "delta": return r.prevWindow > 0 ? r.window / r.prevWindow : 0;
      }
    };
    return [...filtered].sort((a, b) => (val(a) - val(b)) * sort.dir);
  }, [eco, win, q, sort, t]);

  const total = rows.reduce((s, r) => s + r.window, 0);
  const top = rows.reduce((m, r) => Math.max(m, r.share), 0) || 1;

  const th = (key: SortKey, label: string, right = true, cls = "") => (
    <th
      className={`sortable ${right ? "r" : ""} ${cls}`}
      aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
      onClick={() => setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === "rank" ? 1 : -1 }))}
    >
      <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
        {label}
        {sort.key === key && (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
      </span>
    </th>
  );

  const windowLabel = win === 0 ? t("Lifetime AVAX") : t("{n}d AVAX", { n: win });

  return (
    <div className="container" style={{ paddingTop: 48, paddingBottom: 40 }}>
      <Reveal>
        <span className="label">{t("Leaderboard")}</span>
        <h1 className="h-page" style={{ marginTop: 16 }}>{t("Contribution leaderboard")}</h1>
        <p className="lede">
          {t("Every registered L1, ranked by the AVAX it has delivered to the Primary Network. The data comes from the canonical Contribution Registry, and other protocols can read the same scores on-chain.")}
        </p>
      </Reveal>

      <div style={{ display: "flex", gap: 10, alignItems: "center", margin: "28px 0 14px", flexWrap: "wrap" }}>
        <Segmented
          value={win}
          onChange={setWin}
          label={t("Window")}
          options={[
            { value: 30, label: t("30D") },
            { value: 90, label: t("90D") },
            { value: 365, label: t("365D") },
            { value: 0, label: t("All time") },
          ]}
        />
        <div style={{ position: "relative", marginLeft: "auto" }}>
          <Search size={14} style={{ position: "absolute", left: 11, top: 12, color: "var(--text-3)" }} />
          <input className="input" style={{ paddingLeft: 32, width: 280 }} placeholder={t("Filter by name, category, strategy")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("Filter L1s")} />
        </div>
      </div>

      <div className="card" style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              {th("rank", "#", false)}
              <th>L1</th>
              {th("rate", t("Accrual rate"))}
              <th className="hide-sm">{t("Allocation")}</th>
              {th("window", windowLabel)}
              <th className="r hide-sm">{t("Share")}</th>
              {win !== 0 && th("delta", t("Δ prior"), true, "hide-sm")}
              {th("lifetime", t("Lifetime AVAX"), true, "hide-sm")}
              {th("usd", t("Lifetime USD"), true, "hide-sm")}
              <th className="r hide-sm">{t("12w")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const delta = r.prevWindow > 0 ? r.window / r.prevWindow - 1 : null;
              return (
                <tr key={r.l1.id} className="clickable" onClick={() => nav(`/l1/${r.l1.id}`)}>
                  <td style={{ width: 44 }}>
                    <span className={`rank ${r.rank <= 3 ? "top" : ""}`}>{r.rank}</span>
                  </td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                      <Avatar name={r.l1.name} hue={r.l1.hue} />
                      <div>
                        <div style={{ fontWeight: 580 }}>{r.l1.name}</div>
                        <div className="faint" style={{ fontSize: 12 }}>{t(r.l1.category)}</div>
                      </div>
                    </div>
                  </td>
                  <td className="r mono">{fmtBps(r.l1.rateBps)}</td>
                  <td className="hide-sm">
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <AllocationBar split={r.l1.split} width={90} />
                      <span className="faint mono" style={{ fontSize: 11 }}>{strategyOf(r.l1.split)}</span>
                    </div>
                  </td>
                  <td className="r num" style={{ fontWeight: 600 }}>{fmtAvax(r.window, 0)}</td>
                  <td className="r hide-sm">
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span className="num muted" style={{ fontSize: 12.5, minWidth: 42, textAlign: "right" }}>{fmtPct(r.share)}</span>
                      <div className="share-bar"><div style={{ width: `${(r.share / top) * 100}%` }} /></div>
                    </div>
                  </td>
                  {win !== 0 && (
                    <td className="r hide-sm num" style={{ fontSize: 12.5 }}>
                      {delta == null ? <span className="faint">{t("new")}</span> : <span className={delta >= 0 ? "delta-up" : "delta-down"}>{delta >= 0 ? "+" : ""}{fmtPct(delta)}</span>}
                    </td>
                  )}
                  <td className="r num hide-sm">{fmtAvax(r.lifetime, 0)}</td>
                  <td className="r num hide-sm muted">{fmtUsd(r.lifetimeUsd)}</td>
                  <td className="r hide-sm"><Sparkline data={r.trend} width={80} height={24} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="faint" style={{ fontSize: 12.5, marginTop: 12, display: "flex", gap: 16, flexWrap: "wrap" }}>
        <span>{t("{n} L1s · {avax} AVAX in window", { n: rows.length, avax: fmtAvax(total, 0) })}</span>
        <span style={{ marginLeft: "auto" }}>
          {t("Registry view:")} <span className="mono">leaderboard(days, limit)</span>
        </span>
      </div>
    </div>
  );
}

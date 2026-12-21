import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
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
          {t("Every registered L1, ranked by the AVAX it has delivered to the Primary Network. Scores come straight from the on-chain Contribution Registry, so any contract can read them too.")}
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

      <div className="card desk-only" style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              {th("rank", "#", false)}
              <th>L1</th>
              {th("rate", t("Accrual rate"))}
              <th className="">{t("Allocation")}</th>
              {th("window", windowLabel)}
              <th className="r">{t("Share")}</th>
              {win !== 0 && th("delta", t("Δ prior"), true, "")}
              {th("lifetime", t("Lifetime AVAX"), true, "")}
              {th("usd", t("Lifetime USD"), true, "")}
              <th className="r">{t("12w")}</th>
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
                  <td className="">
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <AllocationBar split={r.l1.split} width={90} />
                      <span className="faint mono" style={{ fontSize: 11 }}>{strategyOf(r.l1.split)}</span>
                    </div>
                  </td>
                  <td className="r num" style={{ fontWeight: 600 }}>{fmtAvax(r.window, 0)}</td>
                  <td className="r">
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span className="num muted" style={{ fontSize: 12.5, minWidth: 42, textAlign: "right" }}>{fmtPct(r.share)}</span>
                      <div className="share-bar"><div style={{ width: `${(r.share / top) * 100}%` }} /></div>
                    </div>
                  </td>
                  {win !== 0 && (
                    <td className="r num" style={{ fontSize: 12.5 }}>
                      {delta == null ? <span className="faint">{t("new")}</span> : <span className={delta >= 0 ? "delta-up" : "delta-down"}>{delta >= 0 ? "+" : ""}{fmtPct(delta)}</span>}
                    </td>
                  )}
                  <td className="r num">{fmtAvax(r.lifetime, 0)}</td>
                  <td className="r num muted">{fmtUsd(r.lifetimeUsd)}</td>
                  <td className="r"><Sparkline data={r.trend} width={80} height={24} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* phones: one card per L1 with every column of the table */}
      <div className="only-sm m-rows">
        <div className="m-sort">
          <label className="faint" htmlFor="lb-sort" style={{ fontSize: 12.5 }}>{t("Sort by")}</label>
          <select id="lb-sort" className="input" value={sort.key} onChange={(e) => setSort({ key: e.target.value as SortKey, dir: e.target.value === "rank" ? 1 : -1 })}>
            <option value="rank">{t("Rank")}</option>
            <option value="window">{windowLabel}</option>
            <option value="rate">{t("Accrual rate")}</option>
            {win !== 0 && <option value="delta">{t("Δ prior")}</option>}
            <option value="lifetime">{t("Lifetime AVAX")}</option>
            <option value="usd">{t("Lifetime USD")}</option>
          </select>
          <button className="icon-btn" aria-label={t("Reverse order")} onClick={() => setSort((s) => ({ ...s, dir: (s.dir * -1) as 1 | -1 }))}>
            {sort.dir === 1 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
          </button>
        </div>
        {rows.map((r) => {
          const delta = r.prevWindow > 0 ? r.window / r.prevWindow - 1 : null;
          return (
            <Link key={r.l1.id} to={`/l1/${r.l1.id}`} className="m-row">
              <div className="m-row-head">
                <span className={`rank ${r.rank <= 3 ? "top" : ""}`}>{r.rank}</span>
                <Avatar name={r.l1.name} hue={r.l1.hue} />
                <div className="grow">
                  <div style={{ fontWeight: 580 }}>{r.l1.name}</div>
                  <div className="faint" style={{ fontSize: 12 }}>{t(r.l1.category)}</div>
                </div>
                <div className="m-row-value">
                  <div className="num" style={{ fontWeight: 600 }}>{fmtAvax(r.window, 0)}</div>
                  <div className="faint" style={{ fontSize: 11.5 }}>{windowLabel}</div>
                </div>
              </div>
              <div className="m-stats">
                <div className="m-stat"><span className="k">{t("Accrual rate")}</span><span className="v mono">{fmtBps(r.l1.rateBps)}</span></div>
                <div className="m-stat">
                  <span className="k">{t("Share")}</span>
                  <span className="v"><span className="num">{fmtPct(r.share)}</span><span className="share-bar"><span style={{ display: "block", height: "100%", width: `${(r.share / top) * 100}%` }} /></span></span>
                </div>
                {win !== 0 && (
                  <div className="m-stat">
                    <span className="k">{t("Δ prior")}</span>
                    <span className="v num">{delta == null ? <span className="faint">{t("new")}</span> : <span className={delta >= 0 ? "delta-up" : "delta-down"}>{delta >= 0 ? "+" : ""}{fmtPct(delta)}</span>}</span>
                  </div>
                )}
                <div className="m-stat"><span className="k">{t("Lifetime AVAX")}</span><span className="v num">{fmtAvax(r.lifetime, 0)}</span></div>
                <div className="m-stat"><span className="k">{t("Lifetime USD")}</span><span className="v num muted">{fmtUsd(r.lifetimeUsd)}</span></div>
                <div className="m-stat wide">
                  <span className="k">{t("Allocation")}</span>
                  <span className="v"><AllocationBar split={r.l1.split} width={120} /><span className="faint mono" style={{ fontSize: 11 }}>{strategyOf(r.l1.split)}</span></span>
                </div>
                <div className="m-stat wide"><span className="k">{t("12w")}</span><span className="v" style={{ overflow: "hidden" }}><Sparkline data={r.trend} width={290} height={30} /></span></div>
              </div>
            </Link>
          );
        })}
      </div>
      <div className="faint" style={{ fontSize: 12.5, marginTop: 12, display: "flex", gap: 16, flexWrap: "wrap" }}>
        <span>{rows.length === 1 ? t("1 L1 · {avax} AVAX in window", { avax: fmtAvax(total, 0) }) : t("{n} L1s · {avax} AVAX in window", { n: rows.length, avax: fmtAvax(total, 0) })}</span>
        <span style={{ marginLeft: "auto" }}>
          {t("Registry view:")} <span className="mono">leaderboard(days, limit)</span>
        </span>
      </div>
    </div>
  );
}

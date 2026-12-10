import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { StackedArea } from "../components/StackedArea";
import { AllocationBar, AnimatedNumber, Card, Reveal } from "../components/Primitives";
import { fmtAvax, fmtPct, fmtUsd, LOCK_TIERS, strategyOf } from "../lib/format";
import { SINKS, type DayPoint, type Split } from "../lib/types";
import { intlLocale, msg, useT } from "../lib/i18n";

interface Params {
  l1s: number;
  dailyRevenue: number; // USD per L1 per day
  rateBps: number;
  monthlyGrowth: number; // 0.05 = 5%
  price: number;
  years: number;
  split: Split;
  lockTier: number;
  supply: number;
}

const DEFAULTS: Params = {
  l1s: 40,
  dailyRevenue: 60_000,
  rateBps: 1000,
  monthlyGrowth: 0.04,
  price: 35,
  years: 4,
  split: { burn: 6000, stake: 2000, lock: 2000, treasury: 0 },
  lockTier: 1,
  supply: 432_000_000,
};

const PRESETS: { label: string; split: Split }[] = [
  { label: msg("Burn"), split: { burn: 10000, stake: 0, lock: 0, treasury: 0 } },
  { label: msg("Stake"), split: { burn: 0, stake: 10000, lock: 0, treasury: 0 } },
  { label: msg("Balanced"), split: { burn: 6000, stake: 2000, lock: 2000, treasury: 0 } },
  { label: msg("Ecosystem"), split: { burn: 4000, stake: 2000, lock: 1000, treasury: 3000 } },
];

/** Monthly model mirroring the protocol: revenue × rate ÷ price → AVAX → split; locks release at maturity. */
function project(p: Params) {
  const months = p.years * 12;
  const lockMonths = [12, 24, 48][p.lockTier];
  const start = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1) / 1000;
  const monthlyLocked: number[] = [];
  const points: DayPoint[] = [];
  let burned = 0, staked = 0, treasury = 0, lockedOutstanding = 0, usd = 0;
  let year1Burn = 0, lastMonthAvax = 0;
  for (let m = 0; m < months; m++) {
    const revenue = p.l1s * p.dailyRevenue * 30.4 * (1 + p.monthlyGrowth) ** m;
    const avax = (revenue * p.rateBps) / 10000 / p.price;
    const b = (avax * p.split.burn) / 10000;
    const s = (avax * p.split.stake) / 10000;
    const l = (avax * p.split.lock) / 10000;
    const t = (avax * p.split.treasury) / 10000;
    burned += b;
    staked += s;
    treasury += t;
    lockedOutstanding += l;
    monthlyLocked.push(l);
    if (m >= lockMonths) lockedOutstanding -= monthlyLocked[m - lockMonths];
    usd += avax * p.price;
    if (m < 12) year1Burn += b;
    lastMonthAvax = avax;
    const d = new Date(start * 1000);
    d.setUTCMonth(d.getUTCMonth() + m);
    points.push({ t: d.getTime() / 1000, burned, staked, locked: lockedOutstanding, treasury, usd });
  }
  return { points, burned, staked, treasury, lockedOutstanding, usd, year1Burn, runRate: lastMonthAvax * 12 };
}

export function Simulator() {
  const t = useT();
  const [p, setP] = useState<Params>(DEFAULTS);
  const set = <K extends keyof Params>(k: K, v: Params[K]) => setP((o) => ({ ...o, [k]: v }));
  const r = useMemo(() => project(p), [p]);
  const removed = r.burned + r.lockedOutstanding;

  const setSplit = (key: keyof Split, value: number) => {
    // keep the vector summing to 10_000: rescale the other sinks proportionally
    const others = (Object.keys(p.split) as (keyof Split)[]).filter((k) => k !== key);
    const rest = 10000 - value;
    const curRest = others.reduce((s, k) => s + p.split[k], 0);
    const next = { ...p.split, [key]: value } as Split;
    let assigned = 0;
    others.forEach((k, i) => {
      const v = i === others.length - 1 ? rest - assigned : Math.round(curRest > 0 ? (p.split[k] / curRest) * rest : rest / others.length);
      next[k] = Math.max(0, v);
      assigned += next[k];
    });
    set("split", next);
  };

  const monthFmt = (ts: number) => new Date(ts * 1000).toLocaleDateString(intlLocale(), { month: "short", year: "2-digit", timeZone: "UTC" });
  const monthLong = (ts: number) => new Date(ts * 1000).toLocaleDateString(intlLocale(), { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="container" style={{ paddingTop: 48, paddingBottom: 40 }}>
      <Reveal>
        <span className="label">{t("Simulator")}</span>
        <h1 className="h-page" style={{ marginTop: 16 }}>{t("Supply impact simulator")}</h1>
        <p className="lede">{t("Model how growth across L1s turns into burned, staked and locked AVAX. The mechanics match the contracts: revenue × accrual rate → AVAX → allocation vector, with time-locked AVAX released when it matures.")}</p>
      </Reveal>

      <div style={{ display: "grid", gridTemplateColumns: "340px minmax(0,1fr)", gap: 14, marginTop: 28 }} className="split-grid">
        <Card title={t("Assumptions")} right={<button className="btn btn-ghost btn-sm" onClick={() => setP(DEFAULTS)}><RotateCcw size={13} /> {t("Reset")}</button>}>
          <div className="card-pad" style={{ display: "grid", gap: 20 }}>
            <Slider label={t("Participating L1s")} value={p.l1s} min={1} max={250} step={1} display={String(p.l1s)} onChange={(v) => set("l1s", v)} />
            <Slider label={t("Avg. revenue per L1 / day")} value={Math.log10(p.dailyRevenue)} min={3} max={6.5} step={0.01} display={fmtUsd(p.dailyRevenue)} onChange={(v) => set("dailyRevenue", Math.round(10 ** v / 100) * 100)} />
            <Slider label={t("Accrual rate")} value={p.rateBps} min={100} max={2000} step={50} display={fmtPct(p.rateBps / 10000)} onChange={(v) => set("rateBps", v)} />
            <Slider label={t("Monthly ecosystem growth")} value={p.monthlyGrowth * 100} min={0} max={15} step={0.5} display={fmtPct(p.monthlyGrowth)} onChange={(v) => set("monthlyGrowth", v / 100)} />
            <Slider label={t("AVAX price")} value={p.price} min={5} max={200} step={1} display={fmtUsd(p.price)} onChange={(v) => set("price", v)} />
            <Slider label={t("Horizon")} value={p.years} min={1} max={6} step={1} display={t("{n} yr", { n: p.years })} onChange={(v) => set("years", v)} />

            <div className="field">
              <div className="field-row">
                <label>{t("Allocation")}</label>
                <span className="field-value">{strategyOf(p.split)}</span>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {PRESETS.map((pr) => (
                  <button key={pr.label} className="btn btn-secondary btn-sm" style={{ height: 26, fontSize: 12 }} onClick={() => set("split", pr.split)}>{t(pr.label)}</button>
                ))}
              </div>
              <AllocationBar split={p.split} />
              {SINKS.map((s, i) => {
                const key = (["burn", "stake", "lock", "treasury"] as const)[i];
                return (
                  <Slider key={s.key} compact label={t(s.label)} color={s.color} value={p.split[key]} min={0} max={10000} step={100} display={fmtPct(p.split[key] / 10000, 0)} onChange={(v) => setSplit(key, v)} />
                );
              })}
              {p.split.lock > 0 && (
                <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                  {LOCK_TIERS.map((tier, i) => (
                    <button key={tier} className={`btn btn-sm ${p.lockTier === i ? "btn-secondary" : "btn-ghost"}`} style={{ height: 26, fontSize: 12 }} onClick={() => set("lockTier", i)}>{t(tier)}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Card>

        <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <div className="metrics">
            <div className="metric">
              <div className="metric-label">{t("Burned in year 1")}</div>
              <div className="metric-value"><AnimatedNumber value={r.year1Burn} format={(n) => fmtAvax(n, 0)} /><small>AVAX</small></div>
              <div className="metric-foot">{t("{pct} of supply", { pct: fmtPct(r.year1Burn / p.supply, 3) })}</div>
            </div>
            <div className="metric">
              <div className="metric-label">{t("Removed after {n}y", { n: p.years })}</div>
              <div className="metric-value"><AnimatedNumber value={removed} format={(n) => fmtAvax(n, 0)} /><small>AVAX</small></div>
              <div className="metric-foot"><span className="delta-up">{fmtPct(removed / p.supply, 2)}</span> {t("of circulating")}</div>
            </div>
            <div className="metric">
              <div className="metric-label">{t("Protocol-owned stake")}</div>
              <div className="metric-value"><AnimatedNumber value={r.staked} format={(n) => fmtAvax(n, 0)} /><small>AVAX</small></div>
              <div className="metric-foot">{t("permanent security")}</div>
            </div>
            <div className="metric">
              <div className="metric-label">{t("Exit run-rate")}</div>
              <div className="metric-value"><AnimatedNumber value={r.runRate} format={(n) => fmtAvax(n, 0)} /><small>{t("AVAX/yr")}</small></div>
              <div className="metric-foot">{t("{usd} / yr", { usd: fmtUsd(r.runRate * p.price) })}</div>
            </div>
          </div>

          <Card title={t("Cumulative AVAX by destination")} sub={t("Locked shows the balance still outstanding. Matured locks release to the treasury.")}>
            <div style={{ padding: "16px 20px 14px" }}>
              <StackedArea data={r.points} height={320} xFormat={monthFmt} titleFormat={monthLong} showUsd={false} label={t("Cumulative AVAX by destination over the projection period")} />
            </div>
          </Card>

          <div className="card card-pad" style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 240 }}>
              <div className="card-title">{t("Ecosystem revenue routed")}</div>
              <div className="faint" style={{ fontSize: 12.5 }}>{t("Total AVAX burned, staked, locked or sent to treasury over the period")}</div>
            </div>
            <div className="metric-value" style={{ margin: 0, fontSize: 24 }}>{fmtUsd(r.usd)}</div>
            <div className="faint" style={{ fontSize: 12, width: "100%" }}>{t("Illustrative model, not a forecast. Circulating supply is assumed at {n}M AVAX.", { n: fmtAvax(p.supply / 1e6, 0) })}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step, display, onChange, color, compact }: { label: string; value: number; min: number; max: number; step: number; display: string; onChange: (v: number) => void; color?: string; compact?: boolean }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="field" style={compact ? { gap: 2 } : undefined}>
      <div className="field-row">
        <label style={compact ? { display: "flex", alignItems: "center", gap: 7, fontSize: 12.5 } : undefined}>
          {color && <span className="swatch" style={{ background: color }} />}
          {label}
        </label>
        <span className="field-value">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ["--pct" as string]: `${pct}%`, ["--track" as string]: color ?? "var(--ink)" }}
      />
    </div>
  );
}

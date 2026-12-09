import { dayTotal } from "./format";
import type { DayPoint, Ecosystem, L1, SinkKey } from "./types";

export function aggregateDaily(eco: Ecosystem, filter?: (l: L1) => boolean): DayPoint[] {
  const out: DayPoint[] = eco.days.map((t) => ({ t, burned: 0, staked: 0, locked: 0, treasury: 0, usd: 0 }));
  for (const l of eco.l1s) {
    if (filter && !filter(l)) continue;
    l.daily.forEach((d, i) => {
      const o = out[i];
      o.burned += d.burned;
      o.staked += d.staked;
      o.locked += d.locked;
      o.treasury += d.treasury;
      o.usd += d.usd;
    });
  }
  return out;
}

export interface Totals extends Record<SinkKey, number> {
  avax: number;
  usd: number;
}

export function totals(days: DayPoint[], lastN = days.length): Totals {
  const t: Totals = { burned: 0, staked: 0, locked: 0, treasury: 0, avax: 0, usd: 0 };
  for (let i = Math.max(0, days.length - lastN); i < days.length; i++) {
    const d = days[i];
    t.burned += d.burned;
    t.staked += d.staked;
    t.locked += d.locked;
    t.treasury += d.treasury;
    t.usd += d.usd;
  }
  t.avax = t.burned + t.staked + t.locked + t.treasury;
  return t;
}

export interface Standing {
  l1: L1;
  rank: number;
  window: number;
  prevWindow: number;
  lifetime: number;
  lifetimeUsd: number;
  share: number;
  trend: number[];
}

/** windowDays = 0 → lifetime ranking */
export function standings(eco: Ecosystem, windowDays: number): Standing[] {
  const rows = eco.l1s.map((l1) => {
    const life = totals(l1.daily);
    const w = windowDays === 0 ? life.avax : totals(l1.daily, windowDays).avax;
    const prev =
      windowDays === 0 ? 0 : totals(l1.daily.slice(0, Math.max(0, l1.daily.length - windowDays)), windowDays).avax;
    const trend = weekly(l1.daily.slice(-84));
    return { l1, rank: 0, window: w, prevWindow: prev, lifetime: life.avax, lifetimeUsd: life.usd, share: 0, trend };
  });
  const sum = rows.reduce((s, r) => s + r.window, 0) || 1;
  rows.sort((a, b) => b.window - a.window);
  rows.forEach((r, i) => {
    r.rank = i + 1;
    r.share = r.window / sum;
  });
  return rows;
}

function weekly(days: DayPoint[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < days.length; i += 7) out.push(days.slice(i, i + 7).reduce((s, d) => s + dayTotal(d), 0));
  return out;
}

export function growth(days: DayPoint[], window: number): number {
  const cur = totals(days, window).avax;
  const prev = totals(days.slice(0, days.length - window), window).avax;
  return prev > 0 ? cur / prev - 1 : 0;
}

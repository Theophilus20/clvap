import { mulberry32, hex } from "./rng";
import { strategyOf } from "./format";
import { msg } from "./i18n";
import type { Contribution, DayPoint, Ecosystem, L1, SinkKey, Split } from "./types";

/**
 * Deterministic model of an Avalanche ecosystem running CLVAP.
 * Fictional L1s — the numbers are illustrative, the mechanics mirror the contracts:
 * revenue × accrualRate → AVAX → split across sinks by the L1's allocation vector,
 * with time-locked config changes and per-flush contributions carrying nonces + digests.
 */

const DAY = 86_400;
const HISTORY = 365;

interface Profile {
  name: string;
  category: string;
  hue: number;
  revenueUsd: number; // daily gross revenue at registration
  growth: number; // daily compounding growth
  joinDay: number; // day index of registration (0 = a year ago)
  configs: { day: number; rateBps: number; split: Split; lockTier: number }[];
}

const S = (burn: number, stake: number, lock: number, treasury: number): Split => ({ burn, stake, lock, treasury });

const PROFILES: Profile[] = [
  { name: "Helix", category: msg("Gaming"), hue: 25, revenueUsd: 210_000, growth: 0.0042, joinDay: 0,
    configs: [{ day: 0, rateBps: 800, split: S(10000, 0, 0, 0), lockTier: 0 }, { day: 190, rateBps: 1200, split: S(10000, 0, 0, 0), lockTier: 0 }] },
  { name: "Orbit", category: msg("DeFi"), hue: 265, revenueUsd: 340_000, growth: 0.0031, joinDay: 0,
    configs: [{ day: 0, rateBps: 1000, split: S(6000, 4000, 0, 0), lockTier: 0 }, { day: 240, rateBps: 1000, split: S(5000, 3000, 2000, 0), lockTier: 1 }] },
  { name: "Lumen", category: msg("Payments"), hue: 195, revenueUsd: 160_000, growth: 0.0052, joinDay: 22,
    configs: [{ day: 22, rateBps: 500, split: S(0, 10000, 0, 0), lockTier: 0 }, { day: 300, rateBps: 700, split: S(2000, 8000, 0, 0), lockTier: 0 }] },
  { name: "Atlas", category: msg("RWA"), hue: 150, revenueUsd: 120_000, growth: 0.0047, joinDay: 41,
    configs: [{ day: 41, rateBps: 1500, split: S(0, 0, 10000, 0), lockTier: 2 }] },
  { name: "Nova", category: msg("AI Agents"), hue: 300, revenueUsd: 40_000, growth: 0.0105, joinDay: 120,
    configs: [{ day: 120, rateBps: 1000, split: S(7000, 0, 0, 3000), lockTier: 0 }, { day: 280, rateBps: 1400, split: S(8000, 0, 0, 2000), lockTier: 0 }] },
  { name: "Kairo", category: msg("Enterprise"), hue: 230, revenueUsd: 95_000, growth: 0.0028, joinDay: 64,
    configs: [{ day: 64, rateBps: 300, split: S(0, 0, 0, 10000), lockTier: 0 }, { day: 210, rateBps: 600, split: S(5000, 0, 0, 5000), lockTier: 0 }] },
  { name: "Quanta", category: msg("Perps"), hue: 50, revenueUsd: 260_000, growth: 0.0036, joinDay: 88,
    configs: [{ day: 88, rateBps: 1800, split: S(10000, 0, 0, 0), lockTier: 0 }] },
  { name: "Vesta", category: msg("Social"), hue: 340, revenueUsd: 55_000, growth: 0.0061, joinDay: 140,
    configs: [{ day: 140, rateBps: 900, split: S(5000, 5000, 0, 0), lockTier: 0 }] },
  { name: "Meridian", category: msg("Treasuries"), hue: 175, revenueUsd: 70_000, growth: 0.0039, joinDay: 175,
    configs: [{ day: 175, rateBps: 1100, split: S(0, 5000, 5000, 0), lockTier: 1 }] },
  { name: "Cobalt", category: msg("Gaming"), hue: 215, revenueUsd: 48_000, growth: 0.0072, joinDay: 205,
    configs: [{ day: 205, rateBps: 1300, split: S(10000, 0, 0, 0), lockTier: 0 }] },
  { name: "Tessera", category: msg("Identity"), hue: 110, revenueUsd: 22_000, growth: 0.0083, joinDay: 250,
    configs: [{ day: 250, rateBps: 2000, split: S(4000, 2000, 2000, 2000), lockTier: 0 }] },
  { name: "Halo", category: msg("Consumer"), hue: 10, revenueUsd: 30_000, growth: 0.0098, joinDay: 312,
    configs: [{ day: 312, rateBps: 1000, split: S(10000, 0, 0, 0), lockTier: 0 }] },
];

export function avaxPriceAt(dayIndex: number): number {
  // smooth, deterministic path around $35
  return 35 * Math.exp(0.18 * Math.sin(dayIndex / 47) + 0.07 * Math.sin(dayIndex / 9.3) + 0.0006 * (dayIndex - 180));
}

function configAt(p: Profile, day: number) {
  let c = p.configs[0];
  for (const x of p.configs) if (x.day <= day) c = x;
  return c;
}

function splitAmount(avax: number, s: Split): Record<SinkKey, number> {
  return {
    burned: (avax * s.burn) / 10000,
    staked: (avax * s.stake) / 10000,
    locked: (avax * s.lock) / 10000,
    treasury: (avax * s.treasury) / 10000,
  };
}

export function buildSimulation(nowSec = Math.floor(Date.now() / 1000)): Ecosystem {
  const rand = mulberry32(0xc1a7a9);
  const today = Math.floor(nowSec / DAY) * DAY;
  const days = Array.from({ length: HISTORY }, (_, i) => today - (HISTORY - 1 - i) * DAY);
  const dayFraction = (nowSec - today) / DAY;

  const l1s: L1[] = PROFILES.map((p, idx) => {
    const id = hex(mulberry32(idx * 7919 + 17), 32);
    const daily: DayPoint[] = days.map((t, d) => {
      if (d < p.joinDay) return { t, burned: 0, staked: 0, locked: 0, treasury: 0, usd: 0 };
      const age = d - p.joinDay;
      const weekly = 1 + 0.08 * Math.sin(((d % 7) / 7) * Math.PI * 2);
      const noise = 0.72 + rand() * 0.56;
      const ramp = Math.min(1, 0.35 + age / 30); // onboarding ramp
      let revenue = p.revenueUsd * Math.exp(p.growth * age) * weekly * noise * ramp;
      if (d === HISTORY - 1) revenue *= dayFraction; // today is partial
      const cfg = configAt(p, d);
      const price = avaxPriceAt(d);
      const avax = (revenue * cfg.rateBps) / 10000 / price;
      const parts = splitAmount(avax, cfg.split);
      return { t, ...parts, usd: avax * price };
    });

    const history = p.configs.map((c) => ({ at: days[c.day] + 3600 * 15, rateBps: c.rateBps, split: c.split, lockTier: c.lockTier }));
    const live = configAt(p, HISTORY - 1);

    // individual flushes over the last 10 days
    const contributions: Contribution[] = [];
    let nonce = (HISTORY - p.joinDay) * 2 + history.length;
    const firstDay = Math.max(p.joinDay, HISTORY - 10);
    const events: Contribution[] = [];
    for (let d = firstDay; d < HISTORY; d++) {
      const point = daily[d];
      const total = point.burned + point.staked + point.locked + point.treasury;
      if (total <= 0) continue;
      const k = 1 + Math.floor(rand() * 3);
      const w = Array.from({ length: k }, () => 0.4 + rand());
      const ws = w.reduce((a, b) => a + b, 0);
      const span = d === HISTORY - 1 ? Math.max(60, nowSec - days[d] - 30) : DAY;
      const times = w.map(() => days[d] + Math.floor(rand() * span)).sort((a, b) => a - b);
      const cfg = configAt(p, d);
      w.forEach((wi, j) => {
        const amount = (total * wi) / ws;
        events.push({
          id: `${idx}-${d}-${j}`,
          l1Id: id,
          nonce: 0,
          at: times[j],
          amount,
          usd: amount * avaxPriceAt(d),
          strategy: strategyOf(cfg.split),
          amounts: splitAmount(amount, cfg.split),
          conversions: 1 + Math.floor(rand() * 6),
          digest: hex(rand, 32),
        });
      });
    }
    events.sort((a, b) => a.at - b.at).forEach((e) => (e.nonce = ++nonce));
    contributions.push(...events.reverse());

    return {
      id,
      name: p.name,
      category: p.category,
      hue: p.hue,
      rateBps: live.rateBps,
      split: live.split,
      lockTier: live.lockTier,
      registeredAt: days[p.joinDay] + 3600 * 14,
      active: true,
      module: hex(rand, 20),
      avaxRemote: hex(rand, 20),
      daily,
      history,
      contributions,
    };
  });

  const feed = l1s
    .flatMap((l) => l.contributions.slice(0, 12))
    .sort((a, b) => b.at - a.at)
    .slice(0, 40);

  return {
    source: "simulation",
    now: nowSec,
    days,
    avaxPrice: avaxPriceAt(HISTORY - 1),
    circulatingSupply: 432_000_000,
    l1s,
    feed,
  };
}

/** Append one synthetic flush (weighted by each L1's recent activity) — drives the live feel. */
export function simulateTick(eco: Ecosystem, rand: () => number, nowSec: number): Ecosystem {
  const weights = eco.l1s.map((l) => {
    const recent = l.daily.slice(-7);
    return recent.reduce((s, d) => s + d.burned + d.staked + d.locked + d.treasury, 0);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  let i = 0;
  while (i < weights.length - 1 && (r -= weights[i]) > 0) i++;

  const l1 = eco.l1s[i];
  const perDay = weights[i] / 7;
  const amount = (perDay / 2.2) * (0.35 + rand() * 1.1);
  const amounts = splitAmount(amount, l1.split);
  const c: Contribution = {
    id: `live-${nowSec}-${Math.floor(rand() * 1e9)}`,
    l1Id: l1.id,
    nonce: (l1.contributions[0]?.nonce ?? 0) + 1,
    at: nowSec,
    amount,
    usd: amount * eco.avaxPrice,
    strategy: strategyOf(l1.split),
    amounts,
    conversions: 1 + Math.floor(rand() * 6),
    digest: hex(rand, 32),
  };

  const daily = l1.daily.slice();
  const last = { ...daily[daily.length - 1] };
  last.burned += amounts.burned;
  last.staked += amounts.staked;
  last.locked += amounts.locked;
  last.treasury += amounts.treasury;
  last.usd += c.usd;
  daily[daily.length - 1] = last;

  const l1s = eco.l1s.slice();
  l1s[i] = { ...l1, daily, contributions: [c, ...l1.contributions].slice(0, 60) };
  return { ...eco, now: nowSec, l1s, feed: [c, ...eco.feed].slice(0, 40) };
}

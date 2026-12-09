export type SinkKey = "burned" | "staked" | "locked" | "treasury";

export interface Split {
  burn: number; // bps
  stake: number;
  lock: number;
  treasury: number;
}

export interface DayPoint {
  t: number; // unix seconds at day start (UTC)
  burned: number; // AVAX
  staked: number;
  locked: number;
  treasury: number;
  usd: number;
}

export interface ConfigChange {
  at: number;
  rateBps: number;
  split: Split;
  lockTier: number;
}

export interface Contribution {
  id: string;
  l1Id: string;
  nonce: number;
  at: number;
  amount: number; // AVAX
  usd: number;
  strategy: string;
  amounts: Record<SinkKey, number>;
  conversions: number;
  digest: string;
}

export interface L1 {
  id: string; // bytes32 blockchain ID
  name: string;
  category: string;
  hue: number;
  rateBps: number;
  split: Split;
  lockTier: number;
  registeredAt: number;
  active: boolean;
  module: string;
  avaxRemote: string;
  daily: DayPoint[]; // aligned to Ecosystem.days
  history: ConfigChange[];
  contributions: Contribution[]; // most recent first
}

export interface Ecosystem {
  source: "simulation" | "local";
  now: number;
  days: number[]; // day starts, oldest → newest
  avaxPrice: number;
  circulatingSupply: number;
  l1s: L1[];
  feed: Contribution[]; // most recent first, across L1s
}

import { msg } from "./i18n";

export const SINKS: { key: SinkKey; label: string; color: string; verb: string }[] = [
  { key: "burned", label: msg("Burn"), color: "var(--sink-burn)", verb: msg("burned") },
  { key: "staked", label: msg("Stake"), color: "var(--sink-stake)", verb: msg("staked") },
  { key: "locked", label: msg("Lock"), color: "var(--sink-lock)", verb: msg("locked") },
  { key: "treasury", label: msg("Treasury"), color: "var(--sink-treasury)", verb: msg("to treasury") },
];

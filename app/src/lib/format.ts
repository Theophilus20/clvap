import type { DayPoint, Split } from "./types";
import { intlLocale, msg, tr } from "./i18n";

const compactFmt = () => new Intl.NumberFormat(intlLocale(), { notation: "compact", maximumFractionDigits: 2 });

export function fmtAvax(n: number, digits?: number): string {
  if (!isFinite(n)) return "–";
  const abs = Math.abs(n);
  if (abs >= 1e6) return compactFmt().format(n);
  const d = digits ?? (abs >= 1000 ? 0 : abs >= 10 ? 1 : 2);
  if (abs > 0 && abs < 1) {
    // Small amounts (testnet, a new L1) keep two significant digits instead of rounding to 0.
    const max = Math.min(6, Math.max(d, Math.ceil(-Math.log10(abs)) + 1));
    return n.toLocaleString(intlLocale(), { minimumFractionDigits: Math.min(d, max), maximumFractionDigits: max });
  }
  return n.toLocaleString(intlLocale(), { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function fmtUsd(n: number, compactMode = true): string {
  if (!isFinite(n)) return "–";
  if (compactMode && Math.abs(n) >= 10_000) return "$" + compactFmt().format(n);
  return "$" + n.toLocaleString(intlLocale(), { maximumFractionDigits: n < 100 ? 2 : 0 });
}

export function fmtPct(n: number, digits = 1): string {
  return (n * 100).toLocaleString(intlLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }) + "%";
}

export function fmtBps(bps: number): string {
  return (bps / 100).toLocaleString(intlLocale(), { maximumFractionDigits: 2 }) + "%";
}

export function shortHex(h: string, head = 6, tail = 4): string {
  if (!h) return "";
  return h.length <= head + tail + 2 ? h : `${h.slice(0, head)}…${h.slice(-tail)}`;
}

export function timeAgo(t: number, now: number): string {
  const s = Math.max(0, Math.round(now - t));
  if (s < 5) return tr("just now");
  if (s < 60) return tr("{n}s ago", { n: s });
  if (s < 3600) return tr("{n}m ago", { n: Math.floor(s / 60) });
  if (s < 86400) return tr("{n}h ago", { n: Math.floor(s / 3600) });
  return tr("{n}d ago", { n: Math.floor(s / 86400) });
}

export function fmtDate(t: number, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }): string {
  return new Date(t * 1000).toLocaleDateString(intlLocale(), { timeZone: "UTC", ...opts });
}

export const dayTotal = (d: DayPoint) => d.burned + d.staked + d.locked + d.treasury;

export function sumDays(days: DayPoint[], from = 0): number {
  let s = 0;
  for (let i = from; i < days.length; i++) s += dayTotal(days[i]);
  return s;
}

export function strategyOf(s: Split): string {
  if (s.burn === 10000) return "BURN";
  if (s.stake === 10000) return "STAKE";
  if (s.lock === 10000) return "TIMELOCK";
  if (s.treasury === 10000) return "TREASURY";
  return "HYBRID";
}

/** Matches Allocation.pack in Solidity: burn<<48 | stake<<32 | lock<<16 | treasury */
export function packSplit(s: Split): string {
  const v = (BigInt(s.burn) << 48n) | (BigInt(s.stake) << 32n) | (BigInt(s.lock) << 16n) | BigInt(s.treasury);
  return "0x" + v.toString(16).padStart(16, "0");
}

export function unpackSplit(p: bigint): Split {
  return {
    burn: Number((p >> 48n) & 0xffffn),
    stake: Number((p >> 32n) & 0xffffn),
    lock: Number((p >> 16n) & 0xffffn),
    treasury: Number(p & 0xffffn),
  };
}

export const LOCK_TIERS = [msg("1 year"), msg("2 years"), msg("4 years")]; // translated at render with t()

export function hueColor(h: number, l = 58, c = 0.15): string {
  return `oklch(${l}% ${c} ${h})`;
}

export function avatarBg(h: number): string {
  return `oklch(58% 0.15 ${h})`;
}

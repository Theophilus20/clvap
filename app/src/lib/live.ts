import { createPublicClient, decodeEventLog, http, parseAbi, formatEther, type Hex, type PublicClient } from "viem";
import { strategyOf, unpackSplit } from "./format";
import { msg } from "./i18n";
import type { Contribution, DayPoint, Ecosystem, L1 } from "./types";
import type { Deployment } from "./deployment";

/**
 * Reads the ContributionRegistry from a chain: a local Hardhat node during development, or a public
 * network such as Fuji in production.
 *
 * Totals, configs and daily series come from the registry's own view functions. Individual contributions
 * come from its `ContributionRecorded` events. A local node can return every event at once; public
 * RPCs cap log queries (Fuji: 100 blocks), so on a public network the history is fetched once from an
 * explorer logs API (`deployment.logsApi`) and new blocks are then read from the RPC in small ranges.
 * If the logs API is unavailable, charts fall back to the registry's daily totals so they never show
 * zero by mistake, and the contribution list fills in as new contributions arrive.
 */

export const registryAbi = parseAbi([
  "function l1Ids() view returns (bytes32[])",
  "function l1Info(bytes32) view returns ((bytes32 blockchainId, address accrualModule, address avaxRemote, uint40 registeredAt, bool active, string name))",
  "function configOf(bytes32) view returns (uint16 rateBps, uint64 split, uint8 lockTier, uint64 nonce, uint64 effectiveAt)",
  "function configHistory(bytes32) view returns ((uint16 rateBps, uint64 split, uint8 lockTier, uint64 effectiveAt, uint64 recordedAt)[])",
  "function dailySeries(bytes32 key, uint256 days_) view returns (uint256[] avax, uint256[] usd)",
  "function quoteUsd(uint256 avaxAmount) view returns (uint256 usd, bool priced)",
  "event ContributionRecorded(bytes32 indexed blockchainId, uint64 indexed nonce, uint256 avax, uint256 usd, bytes32 strategy, (uint256 burned, uint256 staked, uint256 locked, uint256 treasury) amounts, uint32 conversions, bytes32 conversionDigest, uint64 sourceTimestamp)",
]);

const DAY = 86_400;
const HISTORY = 365;
const RPC_LOG_RANGE = 100n; // Fuji's public RPC limit per eth_getLogs
const MAX_INCREMENTAL = 3_000n; // beyond this gap (a tab left asleep), re-read the history instead
const n = (v: bigint) => Number(formatEther(v));

type Recorded = {
  id: string;
  blockchainId: Hex;
  nonce: number;
  at: number;
  avax: bigint;
  usd: bigint;
  strategy: Hex;
  amounts: { burned: bigint; staked: bigint; locked: bigint; treasury: bigint };
  conversions: number;
  digest: Hex;
};

// History cache for public networks, so each poll only reads the new blocks.
let cache: { registry: string; events: Map<string, Recorded>; scannedTo: bigint; complete: boolean; triedAt: number } | null = null;

function hueFromId(id: string): number {
  let h = 0;
  for (let i = 2; i < id.length; i += 2) h = (h * 31 + parseInt(id.slice(i, i + 2), 16)) % 360;
  return h;
}

function decode(log: { data: Hex; topics: readonly Hex[] }, txHash: string, logIndex: number, at: number): Recorded | null {
  try {
    const { args } = decodeEventLog({ abi: registryAbi, eventName: "ContributionRecorded", data: log.data, topics: log.topics as [Hex, ...Hex[]] });
    return {
      id: `${txHash}-${logIndex}`,
      blockchainId: args.blockchainId,
      nonce: Number(args.nonce),
      at,
      avax: args.avax,
      usd: args.usd,
      strategy: args.strategy,
      amounts: { ...args.amounts },
      conversions: Number(args.conversions),
      digest: args.conversionDigest,
    };
  } catch {
    return null;
  }
}

/** Every event at once: fine on a local node, which has no log range limit. */
async function eventsFromNode(client: PublicClient, registry: Hex, fromBlock: bigint, toBlock: bigint): Promise<Recorded[]> {
  const logs = await client.getContractEvents({ address: registry, abi: registryAbi, eventName: "ContributionRecorded", fromBlock, toBlock });
  const times = new Map<bigint, number>();
  await Promise.all([...new Set(logs.map((l) => l.blockNumber!))].map(async (bn) => times.set(bn, Number((await client.getBlock({ blockNumber: bn })).timestamp))));
  return logs.flatMap((l) => decode(l as { data: Hex; topics: Hex[] }, l.transactionHash!, l.logIndex!, times.get(l.blockNumber!) ?? 0) ?? []);
}

/** History from an Etherscan-compatible logs API (Routescan for Fuji): one request per 1,000 events. */
async function eventsFromApi(dep: Deployment, toBlock: bigint): Promise<Recorded[]> {
  const topic0 = "0x73e492a4e4e7ddf6e6a3980e56d9abfbf5e018375fc32e6975e3eef206399062"; // ContributionRecorded
  const out: Recorded[] = [];
  for (let page = 1; page <= 10; page++) {
    const url = `${dep.logsApi}?module=logs&action=getLogs&address=${dep.contracts.registry}&topic0=${topic0}&fromBlock=${dep.fromBlock ?? 0}&toBlock=${toBlock}&page=${page}&offset=1000`;
    const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) throw new Error(`logs API ${res.status}`);
    const body = (await res.json()) as { status: string; message: string; result: { topics: Hex[]; data: Hex; transactionHash: string; logIndex: string; timeStamp: string }[] | string };
    if (!Array.isArray(body.result)) {
      if (/no records/i.test(body.message)) break;
      throw new Error(`logs API: ${body.message}`);
    }
    for (const l of body.result) {
      const r = decode({ data: l.data, topics: l.topics }, l.transactionHash, Number(l.logIndex), Number(l.timeStamp));
      if (r) out.push(r);
    }
    if (body.result.length < 1000) break;
  }
  return out;
}

/** New blocks only, within the RPC's range limit. */
async function eventsFromRpcRange(client: PublicClient, registry: Hex, from: bigint, to: bigint): Promise<Recorded[]> {
  const out: Recorded[] = [];
  for (let start = from; start <= to; start += RPC_LOG_RANGE) {
    const end = start + RPC_LOG_RANGE - 1n < to ? start + RPC_LOG_RANGE - 1n : to;
    out.push(...(await eventsFromNode(client, registry, start, end)));
  }
  return out;
}

async function loadEvents(client: PublicClient, dep: Deployment, head: bigint): Promise<{ events: Recorded[]; complete: boolean }> {
  const registry = dep.contracts.registry;
  if (!dep.logsApi) return { events: await eventsFromNode(client, registry, 0n, head), complete: true }; // local node

  const stale = !cache || cache.registry !== registry || head - cache.scannedTo > MAX_INCREMENTAL;
  const retry = cache && !cache.complete && Date.now() - cache.triedAt > 60_000;
  if (stale || retry) {
    try {
      const events = await eventsFromApi(dep, head);
      cache = { registry, events: new Map(events.map((e) => [e.id, e])), scannedTo: head, complete: true, triedAt: Date.now() };
    } catch {
      // keep what we have; charts fall back to the registry's daily totals until the history loads
      cache = { registry, events: cache?.registry === registry ? cache.events : new Map(), scannedTo: head, complete: false, triedAt: Date.now() };
    }
  } else if (cache && head > cache.scannedTo) {
    for (const e of await eventsFromRpcRange(client, registry, cache.scannedTo + 1n, head)) cache.events.set(e.id, e);
    cache.scannedTo = head;
  }
  return { events: [...cache!.events.values()], complete: cache!.complete };
}

export async function loadLive(dep: Deployment): Promise<Ecosystem> {
  const client = createPublicClient({ transport: http(dep.rpcUrl, { batch: true, retryCount: 2 }) }) as PublicClient;
  const registry = dep.contracts.registry;
  const [ids, block] = await Promise.all([
    client.readContract({ address: registry, abi: registryAbi, functionName: "l1Ids" }),
    client.getBlock(),
  ]);
  const { events, complete } = await loadEvents(client, dep, block.number);

  const now = Number(block.timestamp);
  const today = Math.floor(now / DAY) * DAY;
  const days = Array.from({ length: HISTORY }, (_, i) => today - (HISTORY - 1 - i) * DAY);

  let lastPrice = 0;
  for (const e of [...events].sort((a, b) => a.at - b.at)) if (e.avax > 0n && e.usd > 0n) lastPrice = n(e.usd) / n(e.avax);
  const quote = await client.readContract({ address: registry, abi: registryAbi, functionName: "quoteUsd", args: [10n ** 18n] }).catch(() => null);
  if (quote?.[1]) lastPrice = n(quote[0]);

  const l1s: L1[] = await Promise.all(
    ids.map(async (id) => {
      const [info, cfg, hist, series] = await Promise.all([
        client.readContract({ address: registry, abi: registryAbi, functionName: "l1Info", args: [id] }),
        client.readContract({ address: registry, abi: registryAbi, functionName: "configOf", args: [id] }),
        client.readContract({ address: registry, abi: registryAbi, functionName: "configHistory", args: [id] }),
        complete ? null : client.readContract({ address: registry, abi: registryAbi, functionName: "dailySeries", args: [id, BigInt(HISTORY)] }),
      ]);
      const split = unpackSplit(cfg[1]);
      const daily: DayPoint[] = days.map((t) => ({ t, burned: 0, staked: 0, locked: 0, treasury: 0, usd: 0 }));
      const contributions: Contribution[] = [];
      for (const e of events) {
        if (e.blockchainId.toLowerCase() !== id.toLowerCase()) continue;
        const c: Contribution = {
          id: e.id,
          l1Id: id,
          nonce: e.nonce,
          at: e.at,
          amount: n(e.avax),
          usd: n(e.usd),
          strategy: hexToAscii(e.strategy),
          amounts: { burned: n(e.amounts.burned), staked: n(e.amounts.staked), locked: n(e.amounts.locked), treasury: n(e.amounts.treasury) },
          conversions: e.conversions,
          digest: e.digest,
        };
        contributions.push(c);
        const idx = HISTORY - 1 - Math.floor((today - Math.floor(e.at / DAY) * DAY) / DAY);
        if (complete && idx >= 0 && idx < HISTORY) {
          const d = daily[idx];
          d.burned += c.amounts.burned;
          d.staked += c.amounts.staked;
          d.locked += c.amounts.locked;
          d.treasury += c.amounts.treasury;
          d.usd += c.usd;
        }
      }
      if (series) {
        // History unavailable: use the registry's daily totals, divided by the L1's current split.
        const total = split.burn + split.stake + split.lock + split.treasury || 1;
        series[0].forEach((avax, i) => {
          const a = n(avax);
          Object.assign(daily[i], { burned: (a * split.burn) / total, staked: (a * split.stake) / total, locked: (a * split.lock) / total, treasury: (a * split.treasury) / total, usd: n(series[1][i]) });
        });
      }
      contributions.sort((x, y) => y.at - x.at || y.nonce - x.nonce);
      return {
        id,
        name: info.name,
        category: msg("Registered L1"),
        hue: hueFromId(id),
        rateBps: cfg[0],
        split,
        lockTier: cfg[2],
        registeredAt: Number(info.registeredAt),
        active: info.active,
        module: info.accrualModule,
        avaxRemote: info.avaxRemote,
        daily,
        history: hist.map((h) => ({ at: Number(h.recordedAt), rateBps: h.rateBps, split: unpackSplit(h.split), lockTier: h.lockTier })),
        contributions: contributions.slice(0, 60),
      } satisfies L1;
    }),
  );

  const feed = l1s.flatMap((l) => l.contributions).sort((a, b) => b.at - a.at).slice(0, 40);
  return { source: "local", now, days, avaxPrice: lastPrice || 35, circulatingSupply: 432_000_000, l1s, feed };
}

function hexToAscii(h: string): string {
  let s = "";
  for (let i = 2; i < h.length; i += 2) {
    const c = parseInt(h.slice(i, i + 2), 16);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s || strategyOf({ burn: 10000, stake: 0, lock: 0, treasury: 0 });
}

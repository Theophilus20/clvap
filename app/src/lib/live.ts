import { createPublicClient, http, parseAbi, formatEther } from "viem";
import { strategyOf, unpackSplit } from "./format";
import { msg } from "./i18n";
import type { Contribution, DayPoint, Ecosystem, L1 } from "./types";
import type { Deployment } from "./deployment";

/** Reads the canonical ContributionRegistry from a chain (local Hardhat node by default). */

export const registryAbi = parseAbi([
  "function l1Ids() view returns (bytes32[])",
  "function l1Info(bytes32) view returns ((bytes32 blockchainId, address accrualModule, address avaxRemote, uint40 registeredAt, bool active, string name))",
  "function configOf(bytes32) view returns (uint16 rateBps, uint64 split, uint8 lockTier, uint64 nonce, uint64 effectiveAt)",
  "function configHistory(bytes32) view returns ((uint16 rateBps, uint64 split, uint8 lockTier, uint64 effectiveAt, uint64 recordedAt)[])",
  "event ContributionRecorded(bytes32 indexed blockchainId, uint64 indexed nonce, uint256 avax, uint256 usd, bytes32 strategy, (uint256 burned, uint256 staked, uint256 locked, uint256 treasury) amounts, uint32 conversions, bytes32 conversionDigest, uint64 sourceTimestamp)",
]);

const DAY = 86_400;
const HISTORY = 365;
const n = (v: bigint) => Number(formatEther(v));

function hueFromId(id: string): number {
  let h = 0;
  for (let i = 2; i < id.length; i += 2) h = (h * 31 + parseInt(id.slice(i, i + 2), 16)) % 360;
  return h;
}

export async function loadLocal(dep: Deployment): Promise<Ecosystem> {
  const client = createPublicClient({ transport: http(dep.rpcUrl) });
  const registry = dep.contracts.registry;
  const [ids, block, logs] = await Promise.all([
    client.readContract({ address: registry, abi: registryAbi, functionName: "l1Ids" }),
    client.getBlock(),
    client.getContractEvents({ address: registry, abi: registryAbi, eventName: "ContributionRecorded", fromBlock: 0n }),
  ]);

  const now = Number(block.timestamp);
  const today = Math.floor(now / DAY) * DAY;
  const days = Array.from({ length: HISTORY }, (_, i) => today - (HISTORY - 1 - i) * DAY);

  // block timestamps for every log (batched by unique block)
  const blockNumbers = [...new Set(logs.map((l) => l.blockNumber!))];
  const blockTimes = new Map<bigint, number>();
  await Promise.all(
    blockNumbers.map(async (bn) => blockTimes.set(bn, Number((await client.getBlock({ blockNumber: bn })).timestamp))),
  );

  let lastPrice = 35;
  const l1s: L1[] = await Promise.all(
    ids.map(async (id) => {
      const [info, cfg, hist] = await Promise.all([
        client.readContract({ address: registry, abi: registryAbi, functionName: "l1Info", args: [id] }),
        client.readContract({ address: registry, abi: registryAbi, functionName: "configOf", args: [id] }),
        client.readContract({ address: registry, abi: registryAbi, functionName: "configHistory", args: [id] }),
      ]);
      const daily: DayPoint[] = days.map((t) => ({ t, burned: 0, staked: 0, locked: 0, treasury: 0, usd: 0 }));
      const contributions: Contribution[] = [];
      for (const log of logs) {
        if (log.args.blockchainId !== id) continue;
        const a = log.args.amounts!;
        const at = blockTimes.get(log.blockNumber!) ?? now;
        const amount = n(log.args.avax!);
        const usd = n(log.args.usd!);
        if (amount > 0 && usd > 0) lastPrice = usd / amount;
        const c: Contribution = {
          id: `${log.transactionHash}-${log.logIndex}`,
          l1Id: id,
          nonce: Number(log.args.nonce!),
          at,
          amount,
          usd,
          strategy: hexToAscii(log.args.strategy!),
          amounts: { burned: n(a.burned), staked: n(a.staked), locked: n(a.locked), treasury: n(a.treasury) },
          conversions: Number(log.args.conversions!),
          digest: log.args.conversionDigest!,
        };
        contributions.push(c);
        const idx = HISTORY - 1 - Math.floor((today - Math.floor(at / DAY) * DAY) / DAY);
        if (idx >= 0 && idx < HISTORY) {
          const d = daily[idx];
          d.burned += c.amounts.burned;
          d.staked += c.amounts.staked;
          d.locked += c.amounts.locked;
          d.treasury += c.amounts.treasury;
          d.usd += usd;
        }
      }
      contributions.sort((x, y) => y.at - x.at || y.nonce - x.nonce);
      const split = unpackSplit(cfg[1]);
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
        history: hist.map((h) => ({
          at: Number(h.recordedAt),
          rateBps: h.rateBps,
          split: unpackSplit(h.split),
          lockTier: h.lockTier,
        })),
        contributions: contributions.slice(0, 60),
      } satisfies L1;
    }),
  );

  const feed = l1s.flatMap((l) => l.contributions).sort((a, b) => b.at - a.at).slice(0, 40);
  return { source: "local", now, days, avaxPrice: lastPrice, circulatingSupply: 432_000_000, l1s, feed };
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

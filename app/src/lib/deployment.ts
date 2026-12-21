import type { Address, Hex } from "viem";

/**
 * Where Live mode reads from. The site ships `public/deployment.json` (the Fuji testnet deployment);
 * during development, `public/deployment.local.json` from contracts/scripts/deploy-local.ts takes precedence.
 */
export interface Deployment {
  network?: string; // shown in the header badge, e.g. "Avalanche Fuji testnet"
  chainId: number;
  rpcUrl: string;
  explorer?: string;
  logsApi?: string; // Etherscan-compatible logs API for event history on public networks
  fromBlock?: number; // registry deployment block
  contracts: { registry: Address } & Record<string, Address>;
  l1s: { name: string; blockchainId: Hex; module: Address; avaxRemote: Address }[];
}

export const LOCAL_CHAIN_ID = 31337;

async function load(path: string): Promise<Deployment | null> {
  try {
    const res = await fetch(path, { cache: "no-store" });
    if (!res.ok) return null;
    const d = (await res.json()) as Deployment; // the SPA fallback answers missing files with HTML, which fails here
    return typeof d?.chainId === "number" && d.contracts?.registry ? d : null;
  } catch {
    return null;
  }
}

/** Kept separate from live.ts so the chain client (viem) only loads once Live mode is used. */
export async function fetchDeployment(): Promise<Deployment | null> {
  if (import.meta.env.DEV) {
    const local = await load("/deployment.local.json");
    if (local) return local;
  }
  return load("/deployment.json");
}

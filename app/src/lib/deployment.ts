import type { Address, Hex } from "viem";

/** Shape of public/deployment.local.json, written by contracts/scripts/deploy-local.ts. */
export interface Deployment {
  chainId: number;
  rpcUrl: string;
  contracts: { registry: Address } & Record<string, Address>;
  l1s: { name: string; blockchainId: Hex; module: Address; avaxRemote: Address }[];
}

/** Kept separate from live.ts so the chain client (viem) only loads once Live mode is used. */
export async function fetchDeployment(): Promise<Deployment | null> {
  try {
    const res = await fetch("/deployment.local.json", { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as Deployment;
  } catch {
    return null;
  }
}

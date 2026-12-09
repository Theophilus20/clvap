import { getAddress, isAddress, parseAbi, type PublicClient, type Address } from "viem";
import { HardhatPluginError } from "@nomicfoundation/hardhat-errors";
import { WARP_PRECOMPILE } from "./presets.js";

const feedAbi = parseAbi([
  "function description() view returns (string)",
  "function decimals() view returns (uint8)",
  "function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)",
]);
const erc20Abi = parseAbi(["function symbol() view returns (string)"]);
const warpAbi = parseAbi(["function getBlockchainID() view returns (bytes32)"]);

export class Checks {
  results: { ok: boolean; label: string; detail: string }[] = [];
  constructor(private client: PublicClient) {}

  private record(ok: boolean, label: string, detail: string) {
    this.results.push({ ok, label, detail });
    console.log(`  ${ok ? "✔" : "✖"} ${label.padEnd(34)} ${detail}`);
  }

  async hasCode(label: string, address: Address) {
    const code = await this.client.getCode({ address });
    this.record(!!code && code !== "0x", label, `${address} (${code ? (code.length - 2) / 2 : 0} bytes)`);
  }

  async isContract(address: Address) {
    const code = await this.client.getCode({ address });
    return !!code && code !== "0x";
  }

  async priceFeed(address: Address, maxAge: number) {
    try {
      const [desc, dec, round] = await Promise.all([
        this.client.readContract({ address, abi: feedAbi, functionName: "description" }),
        this.client.readContract({ address, abi: feedAbi, functionName: "decimals" }),
        this.client.readContract({ address, abi: feedAbi, functionName: "latestRoundData" }),
      ]);
      const block = await this.client.getBlock();
      const age = Number(block.timestamp) - Number(round[3]);
      const price = Number(round[1]) / 10 ** dec;
      this.record(desc === "AVAX / USD", "Chainlink feed description", `"${desc}"`);
      this.record(price > 0 && age <= maxAge, "Chainlink feed fresh", `$${price.toFixed(2)} · ${age}s old (max ${maxAge}s)`);
    } catch (e) {
      this.record(false, "Chainlink feed", (e as Error).message.split("\n")[0]);
    }
  }

  async symbol(label: string, address: Address, expected: string) {
    try {
      const s = await this.client.readContract({ address, abi: erc20Abi, functionName: "symbol" });
      this.record(s === expected, label, `${address} symbol "${s}"`);
    } catch (e) {
      this.record(false, label, (e as Error).message.split("\n")[0]);
    }
  }

  /** Reads the chain's Avalanche blockchain ID from the Warp precompile (not available on EDR forks). */
  async blockchainId(expected?: `0x${string}`, fork = false): Promise<`0x${string}` | undefined> {
    if (fork) {
      this.record(true, "Warp blockchain ID", `fork: using preset ${expected}`);
      return expected;
    }
    try {
      const id = await this.client.readContract({ address: WARP_PRECOMPILE, abi: warpAbi, functionName: "getBlockchainID" });
      this.record(!expected || id === expected, "Warp blockchain ID", id);
      return id;
    } catch (e) {
      this.record(false, "Warp blockchain ID", (e as Error).message.split("\n")[0]);
      return undefined;
    }
  }

  /**
   * Uses an operator-supplied blockchain ID (for chains without the Warp precompile, such as local
   * test networks). When Warp is available the override must match it, so it can never mask a mistake.
   */
  async blockchainIdOverride(id: `0x${string}`): Promise<`0x${string}` | undefined> {
    if (!/^0x[0-9a-fA-F]{64}$/.test(id)) {
      this.record(false, "Blockchain ID override", `${id} is not a 32-byte hex value`);
      return undefined;
    }
    try {
      const warp = await this.client.readContract({ address: WARP_PRECOMPILE, abi: warpAbi, functionName: "getBlockchainID" });
      this.record(warp.toLowerCase() === id.toLowerCase(), "Blockchain ID override matches Warp", warp);
    } catch {
      this.record(true, "Blockchain ID (override, no Warp precompile)", id);
    }
    return id;
  }

  assert(label: string, ok: boolean, detail: string) {
    this.record(ok, label, detail);
  }

  get passed() {
    return this.results.every((r) => r.ok);
  }
}

/** Ends the script after a failed preflight with a clear message and a non-zero exit code. */
export function abort(): never {
  throw new HardhatPluginError("clvap", "Preflight failed. Nothing was deployed. Fix the items marked ✖ above and run again.");
}

/**
 * Reads an address from the environment and validates it before anything is deployed.
 * All-lowercase addresses are accepted; mixed-case addresses must carry a valid EIP-55 checksum,
 * so a mistyped character is caught here instead of halfway through a deployment.
 */
export function addressEnv(name: string, opts: { required: true }): Address;
export function addressEnv(name: string, opts?: { required?: false }): Address | undefined;
export function addressEnv(name: string, opts: { required?: boolean } = {}): Address | undefined {
  const v = opts.required ? required(name) : env(name);
  return v === undefined ? undefined : parseAddress(name, v);
}

/** Validates one address value (see addressEnv); exits before deploying anything if it is invalid. */
export function parseAddress(label: string, v: string): Address {
  if (!isAddress(v, { strict: true })) {
    const hint = isAddress(v, { strict: false }) ? "the checksum does not match (check for a typo, or use all-lowercase)" : "not a 20-byte hex address";
    throw new HardhatPluginError("clvap", `Invalid ${label}: ${v} (${hint}). Nothing was deployed.`);
  }
  return getAddress(v);
}

export function env(name: string, fallback?: string): string | undefined {
  const v = process.env[name];
  return v && v.length > 0 ? v : fallback;
}

export function required(name: string): string {
  const v = env(name);
  if (!v) throw new Error(`Missing required env var ${name}`);
  return v;
}

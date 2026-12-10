/**
 * Testnet helper: sends the transactions of a Safe Transaction Builder bundle (written by
 * deploy-cchain.ts / deploy-l1.ts) from the deployer account, for testnets where a single
 * wallet stands in for the multisig (deployed with ALLOW_EOA_ADMIN=1).
 *
 *   BUNDLE=deployments/fuji-handoff-1-schedule.safe.json npx hardhat run scripts/run-bundle.ts --network fuji
 *
 * Refuses to run on mainnet: there, load the bundle into the Safe app instead.
 */
import { network } from "hardhat";
import { readFileSync } from "node:fs";
import { HardhatPluginError } from "@nomicfoundation/hardhat-errors";
import { PRESETS } from "./lib/presets.js";
import { parseAddress, required } from "./lib/preflight.js";

type Bundle = { chainId: string; meta?: { name?: string; description?: string }; transactions: { to: string; value: string; data: `0x${string}` }[] };

const fail = (msg: string): never => {
  throw new HardhatPluginError("clvap", msg);
};

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const [wallet] = await viem.getWalletClients();
const chainId = await publicClient.getChainId();
if (chainId === 43114) fail("This helper is for testnets only. On mainnet, load the bundle into the Safe Transaction Builder.");

const path = required("BUNDLE");
let bundle: Bundle;
try {
  bundle = JSON.parse(readFileSync(path, "utf8")) as Bundle;
} catch (e) {
  fail(`Could not read ${path}: ${(e as Error).message}`);
}
if (Number(bundle!.chainId) !== chainId) fail(`Bundle is for chain ${bundle!.chainId}, but this network is chain ${chainId}.`);

const explorer = PRESETS[chainId]?.explorer;
console.log(`\n${bundle!.meta?.name ?? path}`);
if (bundle!.meta?.description) console.log(bundle!.meta.description);
console.log(`From ${wallet.account.address} on chain ${chainId}\n`);

for (const [i, tx] of bundle!.transactions.entries()) {
  const to = parseAddress(`transaction ${i + 1} target`, tx.to);
  try {
    // Simulate first: a timelock that is not ready yet fails here with a readable reason.
    await publicClient.call({ account: wallet.account, to, data: tx.data, value: BigInt(tx.value || "0") });
  } catch (e) {
    const reason = (e as Error).message.split("\n").find((l) => /reverted|reason|Timelock/i.test(l)) ?? (e as Error).message.split("\n")[0];
    fail(`Transaction ${i + 1} would fail: ${reason.trim()}\nIf this is the 'execute' bundle, the delay may not have passed yet. Nothing was sent.`);
  }
  const hash = await wallet.sendTransaction({ to, data: tx.data, value: BigInt(tx.value || "0"), account: wallet.account, chain: wallet.chain });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") fail(`Transaction ${i + 1} reverted: ${hash}`);
  console.log(`  ✔ ${i + 1}/${bundle!.transactions.length}  ${explorer ? `${explorer}/tx/${hash}` : hash}`);
}
console.log("\nDone.");

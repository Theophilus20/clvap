/**
 * Testnet end-to-end check: sends test revenue into an L1's Accrual Module, flushes the accrued
 * AVAX to the C-Chain, waits for delivery and prints what the Contribution Registry recorded.
 *
 *   MODULE        Accrual Module on the L1
 *   AMOUNT        revenue to deposit, in the module's AVAX token (default 0.1; 0 flushes what is already accrued)
 *   ANNOUNCE=1    also announce the module's config to the C-Chain (ICM-authenticated rate log)
 *   FUJI_RPC_URL  C-Chain RPC for the delivery check (default: Fuji)
 *   CLVAP_REGISTRY  Contribution Registry on the C-Chain (default: deployments/fuji.json)
 *
 *   npx hardhat run scripts/contribute.ts --network l1
 *
 * If a message is not delivered within 3 minutes, it prints the relay.ts command that delivers it.
 */
import { network } from "hardhat";
import { createPublicClient, decodeEventLog, formatEther, http, parseAbi, parseAbiItem, parseEther, type Hex } from "viem";
import { readFileSync } from "node:fs";
import { abort, addressEnv, env } from "./lib/preflight.js";

const TELEPORTER = "0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf";
const moduleAbi = parseAbi([
  "function avax() view returns (address)",
  "function deposit(address token, uint256 amount)",
  "function flush() returns (uint64 nonce, uint256 amount)",
  "function flushDue() view returns (bool due, uint256 pending)",
  "function announceConfig()",
]);
const erc20 = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
]);
const sendEvent = parseAbiItem(
  "event SendCrossChainMessage(bytes32 indexed messageID, bytes32 indexed destinationBlockchainID, (uint256 messageNonce, address originSenderAddress, bytes32 destinationBlockchainID, address destinationAddress, uint256 requiredGasLimit, address[] allowedRelayerAddresses, (uint256 receivedMessageNonce, address relayerRewardAddress)[] receipts, bytes message) message, (address feeTokenAddress, uint256 amount) feeInfo)",
);
const registryAbi = parseAbi([
  "function stats(bytes32) view returns ((uint128 lifetimeAvax, uint128 lifetimeUsd, uint128 burned, uint128 staked, uint128 locked, uint128 treasury, uint64 contributions, uint40 firstContributionAt, uint40 lastContributionAt))",
]);

const { viem } = await network.create();
const l1 = await viem.getPublicClient();
const [wallet] = await viem.getWalletClients();
const me = wallet.account.address;
const module = addressEnv("MODULE", { required: true });
const amount = parseEther(env("AMOUNT", "0.1")!);
const fujiRpc = env("FUJI_RPC_URL", "https://api.avax-test.network/ext/bc/C/rpc")!;
const cchain = createPublicClient({ transport: http(fujiRpc, { retryCount: 3 }) });
const registry =
  addressEnv("CLVAP_REGISTRY") ??
  (JSON.parse(readFileSync(new URL("../deployments/fuji.json", import.meta.url), "utf8")).contracts.ContributionRegistry as `0x${string}`);
const l1Id = (await l1.readContract({ address: "0x0200000000000000000000000000000000000005", abi: parseAbi(["function getBlockchainID() view returns (bytes32)"]), functionName: "getBlockchainID" })) as Hex;

const wait = async (hash: Hex, label: string) => {
  const r = await l1.waitForTransactionReceipt({ hash });
  console.log(`  ${r.status === "success" ? "✔" : "✖"} ${label.padEnd(30)} ${hash}`);
  if (r.status !== "success") abort();
  return r;
};
const messagesIn = (logs: { address: string; data: Hex; topics: readonly Hex[] }[]) =>
  logs.filter((l) => l.address.toLowerCase() === TELEPORTER.toLowerCase())
    .flatMap((l) => { try { return [decodeEventLog({ abi: [sendEvent], data: l.data, topics: l.topics as [Hex, ...Hex[]] }).args.messageID]; } catch { return []; } });

const before = await cchain.readContract({ address: registry, abi: registryAbi, functionName: "stats", args: [l1Id] });
const avax = await l1.readContract({ address: module, abi: moduleAbi, functionName: "avax" });
const balance = await l1.readContract({ address: avax, abi: erc20, functionName: "balanceOf", args: [me] });
console.log(`\nCLVAP contribution test · L1 ${l1Id.slice(0, 10)}… → C-Chain registry ${registry}\n`);
if (amount > 0n && balance < amount) {
  console.log(`  ✖ Wallet holds ${formatEther(balance)} of the module's AVAX token; ${formatEther(amount)} needed. Bridge more first.`);
  abort();
}

const pending: { id: Hex; tx: Hex; label: string }[] = [];
if (env("ANNOUNCE") === "1") {
  const r = await wait(await wallet.writeContract({ address: module, abi: moduleAbi, functionName: "announceConfig" }), "Announce config");
  for (const id of messagesIn(r.logs)) pending.push({ id, tx: r.transactionHash, label: "config announcement" });
}
if (amount > 0n) {
  if ((await l1.readContract({ address: avax, abi: erc20, functionName: "allowance", args: [me, module] })) < amount) {
    await wait(await wallet.writeContract({ address: avax, abi: erc20, functionName: "approve", args: [module, amount] }), "Approve");
  }
  await wait(await wallet.writeContract({ address: module, abi: moduleAbi, functionName: "deposit", args: [avax, amount] }), `Deposit ${formatEther(amount)} revenue`);
}
const [due, accrued] = await l1.readContract({ address: module, abi: moduleAbi, functionName: "flushDue" });
console.log(`    accrued for CLVAP: ${formatEther(accrued)} AVAX · flush due: ${due}`);
if (!due) {
  console.log("  ✖ Not enough accrued to flush yet (below FLUSH_THRESHOLD). Deposit more.");
  abort();
}
const fr = await wait(await wallet.writeContract({ address: module, abi: moduleAbi, functionName: "flush" }), "Flush to C-Chain");
for (const id of messagesIn(fr.logs)) pending.push({ id, tx: fr.transactionHash, label: "contribution" });

console.log("\nWaiting for delivery on the C-Chain (up to 3 minutes)…");
const received = parseAbi(["function messageReceived(bytes32) view returns (bool)"]);
const deadline = Date.now() + 180_000;
let left = [...pending];
while (left.length && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 10_000));
  const states = await Promise.all(left.map((m) => cchain.readContract({ address: TELEPORTER, abi: received, functionName: "messageReceived", args: [m.id] })));
  for (const [i, ok] of states.entries()) if (ok) console.log(`  ✔ Delivered: ${left[i].label}`);
  left = left.filter((_, i) => !states[i]);
}
for (const m of left) {
  console.log(`  … Not delivered yet: ${m.label}. Deliver it yourself:`);
  console.log(`    $env:SOURCE_RPC = "${env("L1_RPC_URL") ?? "<L1 RPC>"}"; $env:TX = "${m.tx}"; npx hardhat run scripts/relay.ts --network fuji`);
}

const after = await cchain.readContract({ address: registry, abi: registryAbi, functionName: "stats", args: [l1Id] });
const d = (k: "lifetimeAvax" | "burned" | "staked" | "locked" | "treasury") => formatEther(after[k] - before[k]);
console.log(`\nRegistry on the C-Chain (change from this run)`);
console.log(`  contributions  ${after.contributions - before.contributions}   (lifetime ${after.contributions})`);
console.log(`  AVAX received  ${d("lifetimeAvax")}`);
console.log(`  burned ${d("burned")} · staked ${d("staked")} · locked ${d("locked")} · treasury ${d("treasury")}`);
console.log(`  USD value      $${formatEther(after.lifetimeUsd - before.lifetimeUsd)}\n`);

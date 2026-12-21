/**
 * Delivers one Teleporter (ICM) message yourself, without waiting for a relayer.
 *
 * It reads the message from the source transaction, asks Avalanche's public signature aggregator
 * (Glacier) for the validators' BLS signatures, and calls `receiveCrossChainMessage` on the
 * destination chain with the signed Warp message attached, the same way a relayer does.
 * The wallet running it pays the destination gas. Testnet use.
 *
 *   SOURCE_RPC   RPC of the chain the message was sent from
 *   TX           hash of the transaction that sent it
 *   MESSAGE      which message in that transaction, if it sent several (default 0)
 *   SIGNING_SUBNET  subnet ID whose validators must sign (optional; the aggregator picks the
 *                   source chain's validators by default)
 *
 * Echo → Fuji C-Chain:
 *   $env:SOURCE_RPC = "https://subnets.avax.network/echo/testnet/rpc"; $env:TX = "0x…"
 *   npx hardhat run scripts/relay.ts --network fuji
 * Fuji C-Chain → Echo:
 *   $env:SOURCE_RPC = "https://api.avax-test.network/ext/bc/C/rpc"; $env:TX = "0x…"
 *   $env:L1_RPC_URL = "https://subnets.avax.network/echo/testnet/rpc"
 *   npx hardhat run scripts/relay.ts --network l1
 */
import { network } from "hardhat";
import { createPublicClient, decodeEventLog, encodeFunctionData, http, parseAbi, parseAbiItem, type Hex } from "viem";
import { abort, env, required } from "./lib/preflight.js";

const TELEPORTER = "0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf";
const WARP = "0x0200000000000000000000000000000000000005";
const AGGREGATOR = env("AGGREGATOR_URL", "https://glacier-api.avax.network/v1/signatureAggregator/fuji/aggregateSignatures")!;

const sendEvent = parseAbiItem(
  "event SendCrossChainMessage(bytes32 indexed messageID, bytes32 indexed destinationBlockchainID, (uint256 messageNonce, address originSenderAddress, bytes32 destinationBlockchainID, address destinationAddress, uint256 requiredGasLimit, address[] allowedRelayerAddresses, (uint256 receivedMessageNonce, address relayerRewardAddress)[] receipts, bytes message) message, (address feeTokenAddress, uint256 amount) feeInfo)",
);
const warpEvent = parseAbiItem("event SendWarpMessage(address indexed sourceAddress, bytes32 indexed unsignedMessageID, bytes message)");
const teleporterAbi = parseAbi([
  "function receiveCrossChainMessage(uint32 messageIndex, address relayerRewardAddress)",
  "function messageReceived(bytes32 messageID) view returns (bool)",
  "function blockchainID() view returns (bytes32)",
]);

const { viem } = await network.create();
const dest = await viem.getPublicClient();
const [wallet] = await viem.getWalletClients();
const source = createPublicClient({ transport: http(required("SOURCE_RPC"), { retryCount: 3 }) });
const tx = required("TX") as Hex;
const index = Number(env("MESSAGE", "0"));

const receipt = await source.getTransactionReceipt({ hash: tx });
const sends = receipt.logs.filter((l) => l.address.toLowerCase() === TELEPORTER.toLowerCase())
  .flatMap((l) => { try { return [decodeEventLog({ abi: [sendEvent], ...l })]; } catch { return []; } });
const warps = receipt.logs.filter((l) => l.address.toLowerCase() === WARP)
  .flatMap((l) => { try { return [decodeEventLog({ abi: [warpEvent], ...l })]; } catch { return []; } });
if (!sends[index] || !warps[index]) {
  console.log(`  ✖ No Teleporter message #${index} in ${tx} (found ${sends.length}).`);
  abort();
}
const msg = sends[index].args;
const destId = await dest.readContract({ address: TELEPORTER, abi: teleporterAbi, functionName: "blockchainID" });
console.log(`\nMessage ${msg.messageID}\n  to ${msg.message.destinationAddress} · gas ${msg.message.requiredGasLimit}`);
if (msg.destinationBlockchainID.toLowerCase() !== destId.toLowerCase()) {
  console.log(`  ✖ This message is for chain ${msg.destinationBlockchainID}, but --network is ${destId}.`);
  abort();
}
if (await dest.readContract({ address: TELEPORTER, abi: teleporterAbi, functionName: "messageReceived", args: [msg.messageID] })) {
  console.log("  ✔ Already delivered. Nothing to do.");
  process.exit(0);
}

const body: Record<string, unknown> = { message: warps[index].args.message.slice(2) };
const signingSubnet = env("SIGNING_SUBNET");
if (signingSubnet) body.signingSubnetId = signingSubnet;
const res = await fetch(AGGREGATOR, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const json = (await res.json().catch(() => ({}))) as { signedMessage?: string; message?: string };
if (!res.ok || !json.signedMessage) {
  console.log(`  ✖ Signature aggregation failed (${res.status}): ${json.message ?? "no signed message"}`);
  abort();
}
console.log("  ✔ Validator signatures collected");

// Warp predicate: the signed message, then 0xff, zero-padded to 32-byte words, as access-list storage keys.
let packed = json.signedMessage.replace(/^0x/, "") + "ff";
packed = packed.padEnd(Math.ceil(packed.length / 64) * 64, "0");
const storageKeys = packed.match(/.{64}/g)!.map((w) => `0x${w}` as Hex);

const data = encodeFunctionData({ abi: teleporterAbi, functionName: "receiveCrossChainMessage", args: [0, wallet.account.address] });
const gas = msg.message.requiredGasLimit + 300_000n + BigInt(storageKeys.length) * 2_100n;
const hash = await wallet.sendTransaction({ to: TELEPORTER, data, gas, accessList: [{ address: WARP, storageKeys }] });
const done = await dest.waitForTransactionReceipt({ hash });
const delivered = await dest.readContract({ address: TELEPORTER, abi: teleporterAbi, functionName: "messageReceived", args: [msg.messageID] });
console.log(`  ${done.status === "success" && delivered ? "✔ Delivered" : "✖ Delivery failed"}  tx ${hash}\n`);
if (done.status !== "success" || !delivered) process.exitCode = 1;

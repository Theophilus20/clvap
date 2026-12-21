/**
 * Deploy an Accrual Module on a sovereign Avalanche L1 (Subnet-EVM).
 *
 *   L1_RPC_URL=https://…/rpc DEPLOYER_KEY=0x… \
 *   L1_NAME=MyL1 L1_ADMIN=0xL1Timelock L1_TREASURY=0x… KEEPER=0x… \
 *   AVAX_REMOTE=0x…           # ICTT ERC20TokenRemote for AVAX on this L1
 *   WRAPPED_NATIVE=0x…        # WETH9-style wrapper of the L1 gas token
 *   C_CHAIN_TOKEN_HOME=0x…    # AVAX NativeTokenHome on the C-Chain (the remote's home)
 *   CLVAP_RECEIVER=0x…        # from deployments/avalanche.json
 *   CLVAP_FALLBACK=0x…        # CLVAP treasury on the C-Chain
 *   RATE_BPS=1000 SPLIT=10000,0,0,0 LOCK_TIER=0 FLUSH_THRESHOLD=250 MAX_FLUSH_INTERVAL=86400 RELAYER_FEE=0 \
 *   C_CHAIN=avalanche|fuji  *   L1_BLOCKCHAIN_ID=0x…      # optional: only for chains without the Warp precompile; must match Warp if present
 *   TELEPORTER=0x…            # optional: custom TeleporterMessenger (defaults to the canonical address)
\
 *   npx hardhat run scripts/deploy-l1.ts --network l1
 *
 * Preflight reads the L1's Avalanche blockchain ID from the Warp precompile and checks the
 * Teleporter + AVAX remote + wrapped native contracts exist. Output includes a Safe bundle for
 * CLVAP governance (via its timelock) to register this L1 on the C-Chain registry.
 */
import { network } from "hardhat";
import { encodeFunctionData, parseAbi, parseEther, zeroHash, keccak256, toHex, type Address } from "viem";
import { mkdirSync, writeFileSync } from "node:fs";
import { PRESETS } from "./lib/presets.js";
import { Checks, abort, addressEnv, env, required } from "./lib/preflight.js";

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const [deployer] = await viem.getWalletClients();
const cchain = env("C_CHAIN", "avalanche") === "fuji" ? PRESETS[43113] : PRESETS[43114];

const name = required("L1_NAME");
const admin = addressEnv("L1_ADMIN", { required: true });
const treasury = addressEnv("L1_TREASURY", { required: true });
const avax = addressEnv("AVAX_REMOTE", { required: true });
const wrapped = addressEnv("WRAPPED_NATIVE", { required: true });
const home = addressEnv("C_CHAIN_TOKEN_HOME", { required: true });
const receiver = addressEnv("CLVAP_RECEIVER", { required: true });
const fallback = addressEnv("CLVAP_FALLBACK", { required: true });
const keeper = addressEnv("KEEPER");
const rate = Number(env("RATE_BPS", "1000"));
const [burn, stake, lock, tre] = (env("SPLIT", "10000,0,0,0") as string).split(",").map(Number);
const tier = Number(env("LOCK_TIER", "0"));

console.log(`\nCLVAP Accrual Module → ${name} (C-Chain: ${cchain.name})\n\nPreflight`);
const checks = new Checks(publicClient);
const idOverride = env("L1_BLOCKCHAIN_ID") as `0x${string}` | undefined;
const blockchainId = idOverride ? await checks.blockchainIdOverride(idOverride) : await checks.blockchainId();
const teleporter = addressEnv("TELEPORTER") ?? cchain.teleporter;
await checks.hasCode("TeleporterMessenger", teleporter);
await checks.hasCode("AVAX token remote (ICTT)", avax);
await checks.hasCode("Wrapped native token", wrapped);
checks.assert("Accrual rate within global bounds", rate >= 100 && rate <= 2000, `${rate} bps`);
checks.assert("Receiver gas fits in message gas", BigInt(env("RECIPIENT_GAS_LIMIT", "2000000")!) > 0n && BigInt(env("RECIPIENT_GAS_LIMIT", "2000000")!) < BigInt(env("REQUIRED_GAS_LIMIT", "2500000")!), `${env("RECIPIENT_GAS_LIMIT", "2000000")} < ${env("REQUIRED_GAS_LIMIT", "2500000")}`);
checks.assert("Allocation sums to 100%", burn + stake + lock + tre === 10000, `${burn}/${stake}/${lock}/${tre}`);
if (await checks.isContract(admin)) checks.assert("Admin is a contract (timelock)", true, admin);
else checks.assert(env("ALLOW_EOA_ADMIN") === "1" ? "Admin is an EOA (ALLOW_EOA_ADMIN=1, testing only)" : "Admin is a contract (timelock)", env("ALLOW_EOA_ADMIN") === "1", admin);
if (!checks.passed || !blockchainId) abort();

const me = deployer.account.address;
const module = await viem.deployContract("AccrualModule", [
  { avax, wrappedNative: wrapped, teleporter, cChainBlockchainId: cchain.cChainBlockchainId, cChainTokenHome: home, minRateBps: 100, maxRateBps: 2000, configDelay: 7 * 86400 },
  me,
  treasury,
  rate,
  { burnBps: burn, stakeBps: stake, lockBps: lock, treasuryBps: tre },
  tier,
  {
    receiver,
    fallbackRecipient: fallback,
    // ICTT requires recipientGasLimit < requiredGasLimit: the receiver call runs inside the message budget.
    requiredGasLimit: BigInt(env("REQUIRED_GAS_LIMIT", "2500000")!),
    recipientGasLimit: BigInt(env("RECIPIENT_GAS_LIMIT", "2000000")!),
    flushThreshold: parseEther(env("FLUSH_THRESHOLD", "250")!),
    maxFlushInterval: Number(env("MAX_FLUSH_INTERVAL", "86400")),
    relayerFee: parseEther(env("RELAYER_FEE", "0")!),
  },
]);
console.log(`\n  AccrualModule ${module.address}`);

const wait = async (h: `0x${string}`) => {
  const r = await publicClient.waitForTransactionReceipt({ hash: h });
  if (r.status !== "success") throw new Error(`tx failed ${h}`);
};
if (keeper) await wait(await module.write.grantRole([await module.read.KEEPER_ROLE(), keeper]));
await wait(await module.write.grantRole([await module.read.GUARDIAN_ROLE(), admin]));
if (admin.toLowerCase() !== me.toLowerCase()) await wait(await module.write.revokeRole([await module.read.GUARDIAN_ROLE(), me]));
await wait(await module.write.beginDefaultAdminTransfer([admin]));
console.log(`  Admin transfer to ${admin} started (accept after 2 days via the L1 timelock)`);

// C-Chain governance bundle: CLVAP timelock.scheduleBatch(registry.registerL1(...))
const registryAddr = addressEnv("CLVAP_REGISTRY");
const clvapTimelock = addressEnv("CLVAP_TIMELOCK");
mkdirSync(new URL("../deployments/", import.meta.url), { recursive: true });
const out: Record<string, unknown> = { l1: name, blockchainId, accrualModule: module.address, avaxRemote: avax, deployedAt: new Date().toISOString() };
if (registryAddr && clvapTimelock) {
  const call = encodeFunctionData({ abi: parseAbi(["function registerL1(bytes32,address,address,string)"]), functionName: "registerL1", args: [blockchainId, module.address, avax, name] });
  const delay = BigInt(env("CLVAP_TIMELOCK_DELAY", String(2 * 86400))!);
  const salt = keccak256(toHex(`clvap-register-${blockchainId}`));
  const tl = parseAbi(["function schedule(address,uint256,bytes,bytes32,bytes32,uint256)", "function execute(address,uint256,bytes,bytes32,bytes32) payable"]);
  out.governance = {
    schedule: { to: clvapTimelock, data: encodeFunctionData({ abi: tl, functionName: "schedule", args: [registryAddr, 0n, call, zeroHash, salt, delay] }) },
    execute: { to: clvapTimelock, data: encodeFunctionData({ abi: tl, functionName: "execute", args: [registryAddr, 0n, call, zeroHash, salt] }) },
  };
}
const file = new URL(`../deployments/l1-${name.toLowerCase()}.json`, import.meta.url);
writeFileSync(file, JSON.stringify(out, null, 2));
console.log(`  Wrote ${file.pathname}\n\nNext: on ${name}, point RewardManager (0x0200…0004) at the module, then call announceConfig() once registered.`);

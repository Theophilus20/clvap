/**
 * CLVAP C-Chain deployment (Avalanche mainnet / Fuji), with a full mainnet-fork rehearsal.
 *
 *   # Rehearse against live mainnet state (no keys, no funds):
 *   npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
 *
 *   # Real deployment:
 *   CLVAP_MULTISIG=0xSafe… AVAX_TOKEN_HOMES=0xHome1,0xHome2 \
 *   npx hardhat run scripts/deploy-cchain.ts --network avalanche
 *
 * Steps
 *   1. Preflight: every external dependency is verified on-chain (Teleporter code, Chainlink
 *      AVAX/USD description + freshness, sAVAX symbol, Warp blockchain ID, multisig is a contract).
 *   2. Deploy CLVAPTimelock (multisig proposes/executes) + core contracts, wired and role-scoped.
 *   3. Start two-step admin transfer of every contract to the timelock; deployer keeps nothing.
 *   4. Emit deployments/<network>.json and a Safe Transaction Builder bundle that schedules and
 *      executes `acceptDefaultAdminTransfer()` through the timelock.
 *   5. On a fork: impersonate the multisig, execute the hand-off, and run an end-to-end smoke
 *      test through real Chainlink + real sAVAX + the real C-Chain blackhole.
 */
import { network } from "hardhat";
import { encodeFunctionData, formatEther, keccak256, parseAbi, parseEther, toHex, zeroHash, type Address } from "viem";
import { mkdirSync, writeFileSync } from "node:fs";
import { PRESETS, BLACKHOLE } from "./lib/presets.js";
import { abort, addressEnv, Checks, env, parseAddress } from "./lib/preflight.js";

const conn = await network.create();
const { viem, networkName } = conn;
const publicClient = await viem.getPublicClient();
const [deployer] = await viem.getWalletClients();
const chainId = await publicClient.getChainId();
const fork = networkName.toLowerCase().includes("fork");
const preset = PRESETS[chainId];
if (!preset) throw new Error(`Unsupported chain ${chainId}. Use avalanche (43114), fuji (43113) or avalancheFork.`);

const ADMIN_DELAY = 2 * 86400; // ProtocolConstants.ADMIN_TRANSFER_DELAY
const timelockDelay = Number(env("TIMELOCK_MIN_DELAY", chainId === 43114 ? String(2 * 86400) : "3600"));
const maxPriceAge = Number(env("PRICE_FEED_MAX_AGE", String(25 * 3600)));
let multisig = addressEnv("CLVAP_MULTISIG");
const treasuryEnv = addressEnv("CLVAP_TREASURY"); // validated now, before anything is deployed
const tokenHomes = (env("AVAX_TOKEN_HOMES", "") ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((a) => parseAddress("AVAX_TOKEN_HOMES entry", a));

console.log(`\nCLVAP C-Chain deployment → ${preset.name}${fork ? ` (${preset.name.toUpperCase()} FORK REHEARSAL)` : ""}`);
console.log(`Deployer ${deployer.account.address}\n\nPreflight`);

if (fork && !multisig) multisig = "0x000000000000000000000000000000000000c1a9";
if (!multisig) throw new Error("CLVAP_MULTISIG is required (a Safe on this chain).");

const checks = new Checks(publicClient);
await checks.blockchainId(preset.cChainBlockchainId, fork);
await checks.hasCode("TeleporterMessenger", preset.teleporter);
await checks.priceFeed(preset.avaxUsdFeed, maxPriceAge);
let liquidStaking = addressEnv("LIQUID_STAKING") ?? preset.liquidStaking;
if (liquidStaking) await checks.symbol("Liquid staking token", liquidStaking, env("LIQUID_STAKING_SYMBOL", "sAVAX")!);
if (!fork) {
  const isSafe = await checks.isContract(multisig);
  if (isSafe) checks.assert("Admin multisig is a contract", true, multisig);
  else checks.assert(env("ALLOW_EOA_ADMIN") === "1" ? "Admin is a wallet (ALLOW_EOA_ADMIN=1, testnet only)" : "Admin multisig is a contract", env("ALLOW_EOA_ADMIN") === "1", multisig);
}
for (const h of tokenHomes) await checks.hasCode("AVAX NativeTokenHome", h);
checks.assert("Timelock delay", chainId !== 43114 || timelockDelay >= 86400, `${timelockDelay}s`);
if (!checks.passed) abort();

// ── deploy ────────────────────────────────────────────────────────────────
console.log("\nDeploying");
const me = deployer.account.address;
const log = (n: string, a: string) => console.log(`  ${n.padEnd(22)} ${a}`);

if (!liquidStaking) {
  if (env("ALLOW_TEST_STAKING") !== "1") throw new Error("No liquid staking target for this chain. Set LIQUID_STAKING or ALLOW_TEST_STAKING=1 (testnet only).");
  liquidStaking = (await viem.deployContract("MockLiquidStaking")).address;
  log("TestLiquidStaking", liquidStaking);
}

const timelock = await viem.deployContract("CLVAPTimelock", [BigInt(timelockDelay), [multisig], [multisig]]);
log("CLVAPTimelock", timelock.address);
const treasury = treasuryEnv ?? timelock.address;

const registry = await viem.deployContract("ContributionRegistry", [me, preset.avaxUsdFeed, maxPriceAge]);
const router = await viem.deployContract("StrategyRouter", [me]);
const receiver = await viem.deployContract("CLVAPReceiver", [me, registry.address, router.address, preset.teleporter]);
const burnEx = await viem.deployContract("BurnExecutor", [router.address, me]);
const stakeEx = await viem.deployContract("StakeExecutor", [router.address, me, liquidStaking]);
const lockEx = await viem.deployContract("TimelockExecutor", [router.address, me, treasury]);
const treasuryEx = await viem.deployContract("TreasuryExecutor", [router.address, me, treasury]);
for (const [n, c] of Object.entries({ ContributionRegistry: registry, StrategyRouter: router, CLVAPReceiver: receiver, BurnExecutor: burnEx, StakeExecutor: stakeEx, TimelockExecutor: lockEx, TreasuryExecutor: treasuryEx })) log(n, c.address);

const wait = async (hash: `0x${string}`) => {
  const r = await publicClient.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`tx failed ${hash}`);
};

console.log("\nWiring roles");
await wait(await router.write.setExecutors([burnEx.address, stakeEx.address, lockEx.address, treasuryEx.address]));
await wait(await router.write.grantRole([await router.read.CALLER_ROLE(), receiver.address]));
await wait(await registry.write.grantRole([await registry.read.WRITER_ROLE(), receiver.address]));
await wait(await registry.write.grantRole([await registry.read.GOVERNOR_ROLE(), timelock.address]));
await wait(await registry.write.revokeRole([await registry.read.GOVERNOR_ROLE(), me]));
for (const h of tokenHomes) await wait(await receiver.write.setTokenHome([h, true]));
const GUARDIAN = await receiver.read.GUARDIAN_ROLE();
await wait(await receiver.write.grantRole([GUARDIAN, multisig]));
// On testnets the multisig can be the deployer's own wallet: revoking would then remove the role it just got.
if (multisig.toLowerCase() !== me.toLowerCase()) await wait(await receiver.write.revokeRole([GUARDIAN, me]));

console.log("Starting two-step admin transfer to the timelock");
const owned = [registry, router, receiver, burnEx, stakeEx, lockEx, treasuryEx];
const adminRulesAbi = parseAbi(["function beginDefaultAdminTransfer(address)"]);
for (const c of owned) {
  await wait(await deployer.writeContract({ address: c.address, abi: adminRulesAbi, functionName: "beginDefaultAdminTransfer", args: [timelock.address], account: deployer.account, chain: deployer.chain }));
}

// ── hand-off bundle (Safe Transaction Builder JSON) ───────────────────────
const acceptData = encodeFunctionData({ abi: parseAbi(["function acceptDefaultAdminTransfer()"]), functionName: "acceptDefaultAdminTransfer" });
const targets = owned.map((c) => c.address);
const values = targets.map(() => 0n);
const payloads = targets.map(() => acceptData);
const salt = keccak256(toHex(`clvap-handoff-${timelock.address}`));
const timelockAbi = parseAbi([
  "function scheduleBatch(address[] targets, uint256[] values, bytes[] payloads, bytes32 predecessor, bytes32 salt, uint256 delay)",
  "function executeBatch(address[] targets, uint256[] values, bytes[] payloads, bytes32 predecessor, bytes32 salt) payable",
]);
const scheduleData = encodeFunctionData({ abi: timelockAbi, functionName: "scheduleBatch", args: [targets, values, payloads, zeroHash, salt, BigInt(timelockDelay)] });
const executeData = encodeFunctionData({ abi: timelockAbi, functionName: "executeBatch", args: [targets, values, payloads, zeroHash, salt] });
const notBefore = Math.max(ADMIN_DELAY, timelockDelay);

mkdirSync(new URL("../deployments/", import.meta.url), { recursive: true });
const tag = fork ? `${preset.name}-fork` : preset.name;
const safeBundle = (name: string, data: `0x${string}`) => ({
  version: "1.0",
  chainId: String(chainId),
  createdAt: Date.now(),
  meta: { name, description: `CLVAP admin hand-off. Run 'schedule' now, then 'execute' after ${notBefore}s.` },
  transactions: [{ to: timelock.address, value: "0", data }],
});
writeFileSync(new URL(`../deployments/${tag}-handoff-1-schedule.safe.json`, import.meta.url), JSON.stringify(safeBundle("CLVAP hand-off 1/2 schedule", scheduleData), null, 2));
writeFileSync(new URL(`../deployments/${tag}-handoff-2-execute.safe.json`, import.meta.url), JSON.stringify(safeBundle("CLVAP hand-off 2/2 execute", executeData), null, 2));

const deployment = {
  network: preset.name,
  chainId,
  fork,
  deployedAt: new Date().toISOString(),
  deployer: me,
  multisig,
  cChainBlockchainId: preset.cChainBlockchainId,
  external: { teleporter: preset.teleporter, avaxUsdFeed: preset.avaxUsdFeed, liquidStaking, tokenHomes },
  params: { timelockDelay, adminTransferDelay: ADMIN_DELAY, maxPriceAge },
  contracts: Object.fromEntries([["CLVAPTimelock", timelock.address], ...Object.entries({ ContributionRegistry: registry, StrategyRouter: router, CLVAPReceiver: receiver, BurnExecutor: burnEx, StakeExecutor: stakeEx, TimelockExecutor: lockEx, TreasuryExecutor: treasuryEx }).map(([k, v]) => [k, v.address])]),
};
writeFileSync(new URL(`../deployments/${tag}.json`, import.meta.url), JSON.stringify(deployment, null, 2));
console.log(`\nWrote deployments/${tag}.json and Safe hand-off bundles`);

// ── fork rehearsal: execute hand-off + end-to-end smoke test ──────────────
if (fork) {
  const { networkHelpers } = conn;
  // Smoke test first, while the Chainlink round is fresh (the hand-off below fast-forwards 2 days).
  console.log(`Rehearsal: smoke test against live ${preset.name} integrations`);
  const home = await viem.deployContract("MockNativeTokenHome");
  await networkHelpers.setBalance(home.address, parseEther("1000"));
  const timelockClient = timelock.address;
  await networkHelpers.impersonateAccount(timelockClient);
  await networkHelpers.setBalance(timelockClient, parseEther("10"));
  const tl = await viem.getWalletClient(timelockClient);
  const L1 = keccak256(toHex("rehearsal:l1"));
  const fakeModule = "0x000000000000000000000000000000000000a11e" as Address;
  const fakeRemote = "0x000000000000000000000000000000000000beef" as Address;
  const regAbi = parseAbi(["function registerL1(bytes32,address,address,string)"]);
  await wait(await tl.writeContract({ address: registry.address, abi: regAbi, functionName: "registerL1", args: [L1, fakeModule, fakeRemote, "Rehearsal L1"], chain: null }));
  // the deployer is still DEFAULT_ADMIN while the two-step transfer is pending
  await wait(await receiver.write.setTokenHome([home.address, true]));

  const blackholeBefore = await publicClient.getBalance({ address: BLACKHOLE });
  const split = (4000n << 48n) | (3000n << 32n) | (2000n << 16n) | 1000n;
  const { encodeAbiParameters } = await import("viem");
  const payload = encodeAbiParameters(
    [{ type: "uint8" }, { type: "uint8" }, { type: "tuple", components: [{ type: "uint64" }, { type: "uint64" }, { type: "uint64" }, { type: "uint8" }, { type: "uint32" }, { type: "bytes32" }] }],
    [1, 1, [1n, BigInt(Math.floor(Date.now() / 1000)), split, 0, 1, keccak256(toHex("rehearsal"))]],
  );
  // simulate the receiver call as the token home first, so any revert reason is surfaced
  await networkHelpers.impersonateAccount(home.address);
  try {
    await publicClient.simulateContract({
      account: home.address,
      address: receiver.address,
      abi: receiver.abi,
      functionName: "receiveTokens",
      args: [L1, fakeRemote, fakeModule, payload],
      value: parseEther("10"),
    });
    console.log("  ✔ receiver accepts the delivery (simulated)");
  } catch (e) {
    console.log("  ✖ receiver simulation reverted:", (e as Error).message.split(String.fromCharCode(10)).slice(0, 4).join(" | "));
  }
  await wait(
    await home.write.deliver([
      L1,
      fakeRemote,
      fakeModule,
      {
        destinationBlockchainID: preset.cChainBlockchainId,
        destinationTokenTransferrerAddress: home.address,
        recipientContract: receiver.address,
        recipientPayload: payload,
        requiredGasLimit: 2_500_000n,
        recipientGasLimit: 2_000_000n,
        multiHopFallback: "0x0000000000000000000000000000000000000000",
        fallbackRecipient: treasury,
        primaryFeeTokenAddress: "0x0000000000000000000000000000000000000000",
        primaryFee: 0n,
        secondaryFee: 0n,
      },
      parseEther("10"),
    ]),
  );
  const stats = await registry.read.stats([L1]);
  const burned = (await publicClient.getBalance({ address: BLACKHOLE })) - blackholeBefore;
  const shares = await stakeEx.read.totalShares();
  const ok = stats.lifetimeAvax === parseEther("10") && stats.lifetimeUsd > 0n && burned === parseEther("4") && shares > 0n;
  console.log(`  ${ok ? "✔" : "✖"} 10 AVAX contribution → burned ${formatEther(burned)} · sAVAX shares ${formatEther(shares)} · USD $${Number(formatEther(stats.lifetimeUsd)).toFixed(2)} (live Chainlink)`);
  if (!ok) throw new Error("Smoke test failed");
  console.log("Rehearsal: executing hand-off as the multisig");
  await networkHelpers.impersonateAccount(multisig);
  await networkHelpers.setBalance(multisig, parseEther("10"));
  const safe = await viem.getWalletClient(multisig);
  await wait(await safe.sendTransaction({ to: timelock.address, data: scheduleData, chain: null }));
  await networkHelpers.time.increase(notBefore + 1);
  await wait(await safe.sendTransaction({ to: timelock.address, data: executeData, chain: null }));
  for (const c of owned) {
    const admin = (await c.read.defaultAdmin()) as Address;
    if (admin.toLowerCase() !== timelock.address.toLowerCase()) throw new Error(`hand-off failed on ${c.address}`);
  }
  for (const c of owned) {
    if (await c.read.hasRole([zeroHash, me])) throw new Error(`deployer still admin on ${c.address}`);
  }
  console.log("  ✔ every contract is administered by the timelock; deployer holds no roles");

  console.log("\nRehearsal passed. The same script deploys to mainnet with CLVAP_MULTISIG and AVAX_TOKEN_HOMES set.");
}

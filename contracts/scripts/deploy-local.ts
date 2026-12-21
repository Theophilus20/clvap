/**
 * Deploys the full CLVAP system (C-Chain core + three demo L1s) and simulates N days of
 * cross-L1 contributions through the real ICTT → Receiver → Router → Registry path.
 *
 *   npx hardhat node                                   # terminal 1
 *   npx hardhat run scripts/deploy-local.ts --network localhost   # terminal 2
 *
 * Writes ../app/public/deployment.local.json, which the app picks up in Live mode.
 */
import { network } from "hardhat";
import { keccak256, toHex, parseEther, formatEther } from "viem";
import { writeFileSync } from "node:fs";

const DAYS = Number(process.env.SIM_DAYS ?? 45);

const { viem, networkHelpers } = await network.create();
const publicClient = await viem.getPublicClient();
const [deployer] = await viem.getWalletClients();
const admin = deployer.account.address;
const id = (s: string) => keccak256(toHex(s));
const C_CHAIN = id("avalanche:c-chain");

// deterministic pseudo-random for reproducible demo data
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

console.log("Deploying shared infrastructure…");
const teleporter = await viem.deployContract("MockTeleporterMessenger");
const home = await viem.deployContract("MockNativeTokenHome");
// AVAX collateral held by the C-Chain NativeTokenHome (backs the remotes minted on the L1s)
await networkHelpers.setBalance(home.address, parseEther("50000000"));
const feed = await viem.deployContract("MockPriceFeed", [35n * 10n ** 8n, 8]);
const staking = await viem.deployContract("MockLiquidStaking");
const wgas = await viem.deployContract("MockWrappedNative");

console.log("Deploying C-Chain core…");
const registry = await viem.deployContract("ContributionRegistry", [admin, feed.address, 400 * 86400]);
const router = await viem.deployContract("StrategyRouter", [admin]);
const receiver = await viem.deployContract("CLVAPReceiver", [admin, registry.address, router.address, teleporter.address]);
const burnEx = await viem.deployContract("BurnExecutor", [router.address, admin]);
const stakeEx = await viem.deployContract("StakeExecutor", [router.address, admin, staking.address]);
const lockEx = await viem.deployContract("TimelockExecutor", [router.address, admin, admin]);
const treasuryEx = await viem.deployContract("TreasuryExecutor", [router.address, admin, admin]);

await router.write.setExecutors([burnEx.address, stakeEx.address, lockEx.address, treasuryEx.address]);
await router.write.grantRole([await router.read.CALLER_ROLE(), receiver.address]);
await registry.write.grantRole([await registry.read.WRITER_ROLE(), receiver.address]);
await receiver.write.setTokenHome([home.address, true]);

const L1S = [
  { name: "Helix", rate: 1000, split: [10000, 0, 0, 0], tier: 0, daily: 900 },
  { name: "Orbit", rate: 1500, split: [5000, 3000, 2000, 0], tier: 1, daily: 600 },
  { name: "Lumen", rate: 500, split: [0, 10000, 0, 0], tier: 0, daily: 1400 },
] as const;

const deployed: { name: string; blockchainId: `0x${string}`; module: `0x${string}`; avaxRemote: `0x${string}` }[] = [];
const modules: any[] = [];
const remotes: any[] = [];

for (const l1 of L1S) {
  const blockchainId = id(`avalanche:l1:${l1.name.toLowerCase()}`);
  const avax = await viem.deployContract("MockAvaxTokenRemote", [blockchainId]);
  const module = await viem.deployContract("AccrualModule", [
    {
      avax: avax.address,
      wrappedNative: wgas.address,
      teleporter: teleporter.address,
      cChainBlockchainId: C_CHAIN,
      cChainTokenHome: home.address,
      minRateBps: 100,
      maxRateBps: 2000,
      configDelay: 7 * 86400,
    },
    admin,
    admin,
    l1.rate,
    { burnBps: l1.split[0], stakeBps: l1.split[1], lockBps: l1.split[2], treasuryBps: l1.split[3] },
    l1.tier,
    {
      receiver: receiver.address,
      fallbackRecipient: admin,
      requiredGasLimit: 2_500_000n,
      recipientGasLimit: 2_000_000n,
      flushThreshold: parseEther("1"),
      maxFlushInterval: 86400,
      relayerFee: 0n,
    },
  ]);
  await registry.write.registerL1([blockchainId, module.address, avax.address, l1.name]);
  await teleporter.write.setChainOf([module.address, blockchainId]);
  await module.write.announceConfig();
  await teleporter.write.relay([(await teleporter.read.queued()) - 1n]);
  deployed.push({ name: l1.name, blockchainId, module: module.address, avaxRemote: avax.address });
  modules.push(module);
  remotes.push(avax);
  console.log(`  ${l1.name.padEnd(6)} module ${module.address}  rate ${l1.rate / 100}%`);
}

console.log(`Simulating ${DAYS} days of contributions…`);
const queued = remotes.map(() => 0n);
for (let day = 0; day < DAYS; day++) {
  for (let i = 0; i < L1S.length; i++) {
    const growth = 1 + day / DAYS; // activity grows over the window
    const revenue = L1S[i].daily * growth * (0.6 + rand() * 0.8);
    await remotes[i].write.mint([modules[i].address, parseEther(revenue.toFixed(4))]);
    await modules[i].write.sync([remotes[i].address]);
    await modules[i].write.flush();
    await remotes[i].write.relay([queued[i]++]);
  }
  await networkHelpers.time.increase(86400);
}

const eco = await registry.read.ecosystemStats();
console.log(`Ecosystem lifetime: ${formatEther(eco.lifetimeAvax)} AVAX across ${eco.contributions} contributions`);

const chainId = await publicClient.getChainId();
const out = {
  chainId,
  rpcUrl: "http://127.0.0.1:8545",
  deployedAt: new Date().toISOString(),
  contracts: {
    registry: registry.address,
    receiver: receiver.address,
    router: router.address,
    burnExecutor: burnEx.address,
    stakeExecutor: stakeEx.address,
    timelockExecutor: lockEx.address,
    treasuryExecutor: treasuryEx.address,
    teleporter: teleporter.address,
    nativeTokenHome: home.address,
  },
  l1s: deployed,
};
const path = new URL("../../app/public/deployment.local.json", import.meta.url);
writeFileSync(path, JSON.stringify(out, null, 2));
console.log(`Wrote ${path.pathname}`);

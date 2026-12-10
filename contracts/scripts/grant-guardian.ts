/**
 * Testnet repair: gives the receiver's pause (guardian) role to the multisig wallet recorded in
 * deployments/<network>.json. Needed once for Fuji deployments made before the deploy script
 * handled "multisig = deployer". Works while the deployer is still the admin (before the hand-off
 * completes).
 *
 *   npx hardhat run scripts/grant-guardian.ts --network fuji
 */
import { network } from "hardhat";
import { readFileSync } from "node:fs";
import { HardhatPluginError } from "@nomicfoundation/hardhat-errors";
import { PRESETS } from "./lib/presets.js";

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const chainId = await publicClient.getChainId();
const preset = PRESETS[chainId];
if (!preset || chainId === 43114) throw new HardhatPluginError("clvap", "Testnet repair only.");
const deployment = JSON.parse(readFileSync(new URL(`../deployments/${preset.name}.json`, import.meta.url), "utf8")) as { multisig: `0x${string}`; contracts: Record<string, `0x${string}`> };
const receiver = await viem.getContractAt("CLVAPReceiver", deployment.contracts.CLVAPReceiver);
const GUARDIAN = await receiver.read.GUARDIAN_ROLE();
if (await receiver.read.hasRole([GUARDIAN, deployment.multisig])) {
  console.log(`\n${deployment.multisig} already has the guardian role. Nothing to do.\n`);
} else {
  const hash = await receiver.write.grantRole([GUARDIAN, deployment.multisig]);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new HardhatPluginError("clvap", `Transaction reverted: ${hash}`);
  console.log(`\n✔ Guardian role granted to ${deployment.multisig}\n  ${preset.explorer}/tx/${hash}\n`);
}

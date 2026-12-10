/**
 * Read-only check: which address the stored DEPLOYER_KEY belongs to, and its balance.
 * Sends nothing.
 *
 *   npx hardhat run scripts/whoami.ts --network fuji
 */
import { network } from "hardhat";
import { formatEther } from "viem";

const { viem, networkName } = await network.create();
const publicClient = await viem.getPublicClient();
const [wallet] = await viem.getWalletClients();
const [chainId, balance] = await Promise.all([publicClient.getChainId(), publicClient.getBalance({ address: wallet.account.address })]);

console.log(`\nNetwork  ${networkName} (chain ${chainId})`);
console.log(`Address  ${wallet.account.address}`);
console.log(`Balance  ${formatEther(balance)} AVAX\n`);
if (balance === 0n) console.log("This address has no AVAX yet: check it matches your testnet wallet, or use the faucet.\n");

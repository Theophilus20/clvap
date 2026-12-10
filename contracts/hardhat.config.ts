import { configVariable, type HardhatUserConfig } from "hardhat/config";
import hardhatToolboxViemPlugin from "@nomicfoundation/hardhat-toolbox-viem";

// Avalanche C-Chain runs every EVM upgrade through Cancun (no blobs) from genesis for our
// purposes; EDR needs this to execute calls against a fork of chain 43114 / 43113.
const avalancheForks = {
  london: { blockNumber: 0 },
  merge: { blockNumber: 0 },
  shanghai: { blockNumber: 0 },
  cancun: { blockNumber: 0 },
};

// Deployer key for real networks. Store it encrypted with `npx hardhat keystore set DEPLOYER_KEY`
// (prompted for, never echoed or written in plain text); a DEPLOYER_KEY environment variable also works.
// Resolved only when a command actually uses one of these networks.
const deployer = [configVariable("DEPLOYER_KEY")];

const config: HardhatUserConfig = {
  plugins: [hardhatToolboxViemPlugin],
  chainDescriptors: {
    43114: {
      name: "Avalanche C-Chain",
      chainType: "l1",
      hardforkHistory: avalancheForks,
      blockExplorers: {
        etherscan: { name: "Snowtrace", url: "https://snowtrace.io", apiUrl: "https://api.routescan.io/v2/network/mainnet/evm/43114/etherscan" },
      },
    },
    43113: {
      name: "Avalanche Fuji C-Chain",
      chainType: "l1",
      hardforkHistory: avalancheForks,
      blockExplorers: {
        etherscan: { name: "Snowtrace Testnet", url: "https://testnet.snowtrace.io", apiUrl: "https://api.routescan.io/v2/network/testnet/evm/43113/etherscan" },
      },
    },
  },
  solidity: {
    profiles: {
      default: {
        version: "0.8.28",
        preferWasm: true,
        settings: { optimizer: { enabled: true, runs: 800 }, evmVersion: "cancun", viaIR: true },
      },
      production: {
        version: "0.8.28",
        preferWasm: true,
        settings: { optimizer: { enabled: true, runs: 800 }, evmVersion: "cancun", viaIR: true },
      },
    },
  },
  paths: { tests: { solidity: "./test" } },
  test: {
    solidity: {
      // Stress profile: FUZZ_RUNS=5000 INVARIANT_RUNS=256 INVARIANT_DEPTH=120 npm test
      fuzz: { runs: Number(process.env.FUZZ_RUNS ?? 256) },
      invariant: { runs: Number(process.env.INVARIANT_RUNS ?? 64), depth: Number(process.env.INVARIANT_DEPTH ?? 40) },
    },
  },
  networks: {
    localhost: { type: "http", chainType: "l1", url: "http://127.0.0.1:8545" },
    // Mainnet-fork rehearsal: deploy + hand-off + smoke test against live C-Chain state.
    avalancheFork: {
      type: "edr-simulated",
      chainType: "l1",
      chainId: 43114,
      forking: { url: process.env.AVALANCHE_RPC_URL ?? "https://api.avax.network/ext/bc/C/rpc" },
    },
    // Fuji-fork rehearsal: the same deploy against live Fuji state (no keys, no test AVAX needed).
    fujiFork: {
      type: "edr-simulated",
      chainType: "l1",
      chainId: 43113,
      forking: { url: process.env.FUJI_RPC_URL ?? "https://api.avax-test.network/ext/bc/C/rpc" },
    },
    avalanche: {
      type: "http",
      chainType: "l1",
      url: process.env.AVALANCHE_RPC_URL ?? "https://api.avax.network/ext/bc/C/rpc",
      accounts: deployer,
    },
    // Any EVM L1 (Subnet-EVM): set L1_RPC_URL and deploy the Accrual Module with deploy-l1.ts.
    l1: {
      type: "http",
      chainType: "l1",
      url: process.env.L1_RPC_URL ?? "http://127.0.0.1:9650",
      accounts: deployer,
    },
    fuji: {
      type: "http",
      chainType: "l1",
      url: process.env.FUJI_RPC_URL ?? "https://api.avax-test.network/ext/bc/C/rpc",
      accounts: deployer,
    },
  },
};

export default config;

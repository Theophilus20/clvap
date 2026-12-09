/**
 * Canonical Avalanche addresses. Every value here was read from the live chains and is
 * re-verified on-chain by the preflight before any deployment (see preflight.ts).
 */
export interface Preset {
  name: string;
  chainId: number;
  cChainBlockchainId: `0x${string}`;
  teleporter: `0x${string}`; // TeleporterMessenger v1, same address on every chain
  avaxUsdFeed: `0x${string}`; // Chainlink AVAX / USD
  liquidStaking?: `0x${string}`; // sAVAX (BENQI)
  explorer: string;
}

export const PRESETS: Record<number, Preset> = {
  43114: {
    name: "avalanche",
    chainId: 43114,
    cChainBlockchainId: "0x0427d4b22a2a78bcddd456742caf91b56badbff985ee19aef14573e7343fd652",
    teleporter: "0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf",
    avaxUsdFeed: "0x0A77230d17318075983913bC2145DB16C7366156",
    liquidStaking: "0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE",
    explorer: "https://snowtrace.io",
  },
  43113: {
    name: "fuji",
    chainId: 43113,
    cChainBlockchainId: "0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5",
    teleporter: "0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf",
    avaxUsdFeed: "0x5498BB86BC934c8D34FDA08E81D444153d0D06aD",
    explorer: "https://testnet.snowtrace.io",
  },
};

export const WARP_PRECOMPILE = "0x0200000000000000000000000000000000000005" as const;
export const BLACKHOLE = "0x0100000000000000000000000000000000000000" as const;

---
title: Integration guide
order: 5
---
# Integration guide

This guide is for L1 teams. CLVAP never asks you to change your gas token or give up sovereignty: you choose the share of revenue to route and where it goes.

## Prerequisites

- An EVM L1 (Subnet-EVM) with **Teleporter** deployed. It lives at the same address on every chain.
- An **ICTT AVAX remote** on your L1 (`ERC20TokenRemote`) paired with an AVAX **NativeTokenHome** on the C-Chain.
- A wrapped version of your gas token (WETH9-style).
- A governance contract to act as admin, ideally a `TimelockController` behind a Safe.

## 1. Deploy the Accrual Module

Use the [Integrate builder](/integrate) to choose a rate and strategy, then deploy with the production script:

```bash
L1_RPC_URL=https://your-l1/rpc DEPLOYER_KEY=0x… \
L1_NAME=MyL1 L1_ADMIN=0xTimelock L1_TREASURY=0xTreasury KEEPER=0xKeeper \
AVAX_REMOTE=0x… WRAPPED_NATIVE=0x… C_CHAIN_TOKEN_HOME=0x… \
CLVAP_RECEIVER=0x… CLVAP_FALLBACK=0x… RATE_BPS=1000 SPLIT=10000,0,0,0 \
npx hardhat run scripts/deploy-l1.ts --network l1
```

The preflight reads your Avalanche blockchain ID from the Warp precompile and checks that every dependency exists. Then it starts the two-step admin transfer to your timelock.

## 2. Route revenue

Point block fees at the module with the Subnet-EVM **RewardManager** precompile:

```solidity
IRewardManager(0x0200000000000000000000000000000000000004).setRewardAddress(accrualModule);
```

Application revenue can be pushed with `deposit()` or transferred directly and accounted with `sync()`.

## 3. Register on the C-Chain

CLVAP governance registers your blockchain ID, module and AVAX remote through its timelock. `deploy-l1.ts` writes a ready-to-sign bundle to `deployments/l1-<name>.json`. Once you're registered, call `announceConfig()` so your current rate appears in the registry's authenticated log.

## 4. Operate

- **Keepers** convert accrued tokens through allow-listed adapters, or open Dutch auctions for illiquid tokens.
- **Anyone** can call `flush()` once ≥ `flushThreshold` AVAX has accrued or `maxFlushInterval` has passed.
- **Relayer fees**, if your relayer needs them, are paid from each flush through `relayerFee` (the ICTT `primaryFee`) and are never credited as contribution.

## Choosing a rate and strategy

| Goal | Suggested strategy |
|---|---|
| Maximum AVAX scarcity | `BURN` 100% |
| Network security and yield | `STAKE` 100% (protocol-owned sAVAX) |
| Scarcity with optionality | `TIMELOCK` with a 2y or 4y tier |
| Balanced | `HYBRID` 60 / 20 / 20 / 0 |

Rates must sit between 1% and 20%. Changes wait at least seven days before they apply, so your community and the ecosystem can see them coming.

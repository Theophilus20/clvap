---
title: Contract reference
order: 4
---
# Contract reference

Solidity 0.8.28, OpenZeppelin 5, compiled via IR. Every contract with an admin uses `AccessControlDefaultAdminRules`, so admin transfers take two steps with a two-day delay.

## L1 contracts

### AccrualModule

| Function | Access | Purpose |
|---|---|---|
| `deposit(token, amount)` | anyone | Push ERC20 revenue (fee-on-transfer safe) |
| `depositNative()` | anyone | Push native revenue (wrapped) |
| `harvestNative()` | anyone | Account fees credited by `RewardManager` |
| `sync(token)` | anyone | Account tokens transferred directly |
| `proposeConfig(rate, split, tier)` | admin | Queue a change; takes effect after `configDelay` (≥ 7 days) |
| `executeConfig()` | anyone | Apply a matured change and announce it over Teleporter |
| `convert(token, amountIn, adapter, minOut, deadline, data)` | keeper | Swap through an allow-listed adapter |
| `openAuction(token, amountIn, startOut, endOut, duration)` | keeper | Escrow tokens in a Dutch auction |
| `fill(id, amountIn, maxAvaxIn)` | anyone | Solver fill, partial fills allowed |
| `closeAuction(id)` | keeper / anyone after expiry | Return unfilled escrow |
| `flush()` | anyone | Send accrued AVAX to the C-Chain once a threshold or interval is met |
| `pause()` / `unpause()` | guardian / admin | Emergency stop for conversions and flushes |

### UniswapV2Adapter

A stateless adapter for any V2-style AMM. `data = abi.encode(address[] path, uint256 deadline)`.

## C-Chain contracts

### CLVAPReceiver

Implements `INativeSendAndCallReceiver.receiveTokens` (ICTT) and `ITeleporterReceiver.receiveTeleporterMessage` (ICM). If authentication fails it reverts, and ICTT then routes the AVAX to the flush's `fallbackRecipient`.

### StrategyRouter

`execute(sourceChainId, packedSplit, lockTier)` can only be called by holders of `CALLER_ROLE`, which is the receiver. It returns the exact amount sent to each destination.

### Executors

| Contract | Behaviour |
|---|---|
| `BurnExecutor` | Moves AVAX into `0x0100000000000000000000000000000000000000`, the C-Chain blackhole, through a self-destructing incinerator. If that path ever fails, it burns to the keyless `0x…dEaD` address instead of reverting |
| `StakeExecutor` | `submit()` into liquid staking (sAVAX on mainnet). It has no withdrawal path, so the stake is permanently protocol-owned. If staking is paused, the AVAX is held as `pendingStake` (tracked per L1) and anyone can call `stakePending(sourceChainId)` later |
| `TimelockExecutor` | Per-contribution locks of 1, 2 or 4 years. `release(id)` is permissionless after maturity |
| `TreasuryExecutor` | Forwards to the governed treasury |

### ContributionRegistry

The protocol's on-chain record of every contribution. `recordContribution` and `recordConfig` are restricted to `WRITER_ROLE`, which is the receiver. Receivers can rotate without losing history.

## Wire format

```solidity
struct Contribution {
    uint64 nonce; uint64 timestamp; uint64 split; uint8 lockTier;
    uint32 conversions; bytes32 conversionDigest;
}
// payload = abi.encode(uint8 version = 1, uint8 kind = 1, Contribution)
```

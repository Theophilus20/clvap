---
title: Architecture
order: 3
---
# Architecture

CLVAP has two halves joined by Avalanche's native interoperability layer.

```text
 AVALANCHE L1                                         AVALANCHE C-CHAIN
 ┌───────────────────────────────────────┐            ┌────────────────────────────────────────┐
 │ revenue ─▶ AccrualModule               │            │ NativeTokenHome                         │
 │   gas fees │ rateBps ─▶ CLVAP           │            │   └─receiveTokens{value}─▶ Receiver    │
 │   app rev  │ rest    ─▶ L1 treasury     │            │        └─▶ StrategyRouter ─┬─▶ Burn    │
 │   MEV      ▼                            │            │                            ├─▶ Stake   │
 │   convert: adapter │ Dutch auction     │            │                            ├─▶ Lock    │
 │   flush() ── ICTT sendAndCall ────────────────────────▶ (AVAX + payload)          └─▶ Treasury│
 │   config  ── Teleporter ──────────────────────────────▶ rate log ─▶ Registry               │
 └───────────────────────────────────────┘            └────────────────────────────────────────┘
```

## Contribution lifecycle

1. **Capture.** Revenue arrives as native fees (Subnet-EVM `RewardManager` pointed at the module), as pushed or synced ERC20s, or as an MEV share. The module keeps `rateBps` and forwards the remainder to the L1 treasury in the same transaction.
2. **Convert.** Keepers swap through allow-listed adapters behind a slippage guard on the module's own balance delta. Alternatively, a Dutch-auction intent decays linearly and any solver may fill it, partially or fully.
3. **Commit.** Every conversion extends a hash chain: `digest = keccak(prev, chainid, tokenIn, amountIn, avaxOut, venue, block)`.
4. **Transport.** `flush()` is permissionless once a threshold or interval is met. It calls ICTT `sendAndCall`, which burns the AVAX remote on the L1. The C-Chain `NativeTokenHome` then releases native AVAX to the receiver together with the payload.
5. **Authenticate.** The receiver checks four things: a trusted token home, a registered and active `sourceBlockchainID`, the registered module as `originSenderAddress`, and the registered AVAX remote as `originTokenTransferrerAddress`.
6. **Execute.** The router splits by the allocation vector. Burn sends to the coreth blackhole `0x0100…0000`, stake mints protocol-owned sAVAX, lock holds AVAX for 1, 2 or 4 years, and treasury forwards to governance.
7. **Record.** The registry stores a nonce nullifier, lifetime AVAX and USD, per-destination totals, daily ring-buffer windows, and an ICM-authenticated rate log.

## Strategies are allocation vectors

Every strategy is a `(burn, stake, lock, treasury)` vector in basis points summing to 10,000, packed into a `uint64` alongside the rate. `BURN`, `STAKE`, `TIMELOCK` and `TREASURY` are pure vectors, and `HYBRID` is any mix. The router gives any rounding remainder to the largest share, so `burned + staked + locked + treasury == msg.value` always holds. Fuzz and invariant tests check this property.

## Data layer

The registry keeps a 384-slot daily ring buffer per L1, plus one for the whole ecosystem. That gives O(1) writes and views that any contract can read:

| View | Returns |
|---|---|
| `stats(id)` | lifetime AVAX / USD, per-destination totals, contribution count |
| `windowTotals(id, days)` | rolling 1–365 day totals |
| `dailySeries(id, days)` | chart-ready daily series |
| `leaderboard(days, limit)` | ranked standings, with `days = 0` for lifetime |
| `configHistory(id)` | ICM-authenticated rate and strategy log |
| `standings(days, offset, count)` | unsorted standings in pages, for very large registries |

---
title: Security
order: 7
---
# Security

> CLVAP is implementation-grade and extensively tested, but it **has not yet been independently audited**. Do not route significant value until an audit is complete.

## Internal audit

An internal review in December 2026 combined static analysis, a manual line-by-line review, long fuzz and invariant runs, load tests and a mainnet-fork rehearsal. Every finding was fixed and covered by a regression test. The full report is in the repository at `docs/audits/2026-12-internal-review.md`.

| ID | Finding | Severity | Status |
|---|---|---|---|
| CLV-01 | C-Chain blackhole rejects plain transfers, so burns would fail on mainnet | High | Fixed |
| CLV-02 | Burns depend on SELFDESTRUCT; a future EVM change could break them | Medium | Fixed (`0x…dEaD` fallback) |
| CLV-03 | A paused staking protocol bounced whole contributions to the treasury | Low | Fixed (`pendingStake`) |
| CLV-04 | Interval flushes could be forced when the relayer fee ate most of the value | Low | Fixed (fee ≤ 10%) |
| CLV-05 | Support API rate limit could be bypassed with a spoofed `X-Forwarded-For` | Medium | Fixed (`TRUST_PROXY`) |
| CLV-06 | Missing zero-address checks on governance setters | Low | Fixed |
| CLV-07 | Webhook mention injection and missing security headers | Low | Fixed |
| CLV-08 | Support rate limit not enforced under concurrent requests; missing timing data skipped the bot check | Medium | Fixed |
| CLV-09 | Registry leaderboards exceeded public RPC gas limits at about 100 L1s | Medium | Fixed |
| CLV-10 | Deferred stake lost its per-L1 share attribution | Low | Fixed |
| CLV-11 | Invalid deploy inputs could leave a partial deployment | Low | Fixed |
| CLV-12 | Production Content Security Policy blocked the theme script and inlined fonts | Low | Fixed |
| CLV-13 | Lazy-loaded pages had no recovery from a failed download | Low | Fixed |
| CLV-14 | Production server hardening: compression, caching and error responses | Info | Fixed |
| CLV-15 | Accessibility: text contrast, heading anchors in every script, layout at 320 px | Info | Fixed |
| CLV-16 | On serverless hosting, replay protection and rate limits held only within one instance | Medium | Fixed |
| CLV-17 | Default bridge gas limits made every flush fail on the real ICTT bridge | Medium | Fixed |

## Threat model

| Threat | Mitigation | Status |
|---|---|---|
| Fake contribution reporting | Amounts are the `msg.value` delivered by the trusted ICTT home, attested by ICM, from the registered module and remote | Eliminated |
| Message replay | Teleporter delivers each message once, and the registry also nullifies `(blockchainId, nonce)` permanently | Mitigated |
| Conversion MEV / sandwich | Keeper-only adapters with a balance-delta `minOut`; Dutch auctions with solver competition | Mitigated |
| Malicious rate change | Immutable 1–20% bounds, a ≥ 7-day timelock, and Teleporter announcement | Mitigated |
| Oracle failure | USD is used for accounting only. A stale feed records $0 and never blocks value | Contained |
| Out-of-order relaying | Config applies only if its nonce is strictly newer; contributions are order-independent | Mitigated |
| Burn target rejects transfers | Burns use a self-destructing incinerator that credits the blackhole without running its code. Verified against live mainnet state | Mitigated |
| Admin key compromise | Two-step admin transfer with a 2-day delay, timelock governance, and a guardian that can only pause | Mitigated |
| Receiver bug | Receivers rotate without losing history; a paused receiver makes ICTT fall back to the treasury | Contained |

## Invariants under test

The invariant suite drives random sequences of deposits, conversions, flushes, relays and time jumps, and checks after every step that:

1. Every AVAX credited in the registry reached exactly one destination.
2. Burned AVAX equals the blackhole's balance increase.
3. AVAX bridged from the L1 equals AVAX credited on the C-Chain.
4. The module's AVAX accounting equals its real token balance.
5. The per-destination breakdown always sums to the lifetime total.

## Found by the mainnet-fork rehearsal

The C-Chain blackhole `0x0100…0000` holds legacy bytecode that **reverts on plain AVAX transfers**. On an empty local chain a burn looks fine. On mainnet every burn would have failed and fallen back to the treasury. `BurnExecutor` now burns through a one-shot `Incinerator` that `selfdestruct`s into the blackhole. That credits the address without executing its code. A regression test etches reverting code at the blackhole to prove burns still land.

## Static analysis

Slither ran across all 52 contracts during the internal audit. All 49 results were triaged: real issues were fixed, and the rest are documented false positives (ring-buffer indexing flagged as weak randomness, and deliberate balance-delta measurement). Slither also runs in CI on every pull request.

## Reporting a vulnerability

Disclose privately to the maintainers. Do not open public issues for security reports. Include reproduction steps and the affected commit.

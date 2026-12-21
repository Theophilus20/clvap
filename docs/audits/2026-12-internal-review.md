# CLVAP internal security review: December 2026

| | |
|---|---|
| **Type** | Internal review by the development team. **This is not an independent audit.** |
| **Version reviewed** | 1.1.0, fixes released in 1.2.0 |
| **Dates** | 8–9 December 2026; CLV-17 found during the Fuji/Echo testnet integration, 14 December 2026 |
| **Scope** | 18 Solidity files (1,848 lines, excluding mocks), deploy scripts, production server and support API, web app |
| **Result** | 17 findings: 1 high, 6 medium, 8 low, 2 informational. All fixed, each with a regression test or automated check. |

An independent audit by a specialised firm is still required before CLVAP handles meaningful value. This report exists so auditors and integrators can see what was already examined, what changed and how it is tested.

## Contents

1. [Scope](#1-scope)
2. [Methodology](#2-methodology)
3. [Summary of findings](#3-summary-of-findings)
4. [Findings](#4-findings)
5. [Static analysis triage](#5-static-analysis-triage)
6. [Test and verification results](#6-test-and-verification-results)
7. [Limitations and recommendations](#7-limitations-and-recommendations)

## 1. Scope

| Area | Files |
|---|---|
| L1 contracts | `l1/AccrualModule.sol`, `l1/UniswapV2Adapter.sol` |
| C-Chain contracts | `cchain/CLVAPReceiver.sol`, `cchain/StrategyRouter.sol`, `cchain/ContributionRegistry.sol`, `cchain/executors/{Burn,Stake,Timelock,Treasury}Executor.sol`, `cchain/executors/ExecutorBase.sol` |
| Governance and libraries | `governance/CLVAPTimelock.sol`, `libraries/{Allocation,AccrualCodec,ProtocolConstants}.sol`, `interfaces/*` |
| Scripts | `scripts/deploy-cchain.ts`, `scripts/deploy-l1.ts`, `scripts/lib/{preflight,presets}.ts` |
| Off-chain | `app/server/serve.ts`, `app/server/support.ts`, the web app in `app/src/` |

Out of scope: the Avalanche ICM/Teleporter/ICTT contracts, Chainlink, and the liquid staking protocol, except for how CLVAP calls them.

## 2. Methodology

1. **Manual review** of every in-scope contract and script, line by line, against the threat model in [docs/security.md](../security.md).
2. **Static analysis** with Slither 0.11.6 (all 102 detectors) on a flattened entry point (`contracts/audit/All.sol`).
3. **Property testing.** Fuzz tests at 5,000 runs and the invariant suite at 256 runs × 100 calls per campaign.
4. **Mainnet-fork rehearsal.** The production deploy script was run against live Avalanche C-Chain state, with the real Chainlink feed, sAVAX and blackhole.
5. **External integration run.** `deploy-l1.ts` was run against a live local chain as an outside L1 team would: preflight, deploy, governance registration, deposit, flush, relay and registry credit, plus a forged delivery.
6. **Load tests.** Registry read paths were measured with 100 and 250 registered L1s.
7. **Server abuse testing.** 41 automated checks against the built production server: forged, tampered and replayed challenges, oversized bodies, concurrent bursts, spoofed proxy headers, path traversal and load.
8. **Browser verification** of the production build: Content Security Policy violations, WCAG AA contrast, heading structure and 320 px reflow on every route in both themes.
9. **Code review** of all changes made during the review.

## 3. Summary of findings

| ID | Title | Severity | Status |
|---|---|---|---|
| CLV-01 | C-Chain blackhole rejects plain transfers; every burn would fail on mainnet | High | Fixed |
| CLV-02 | Burns depend on SELFDESTRUCT semantics | Medium | Fixed |
| CLV-05 | Support rate limit bypassable with a forged `X-Forwarded-For` | Medium | Fixed |
| CLV-08 | Support rate limit not enforced under concurrent requests; missing timing data skipped the bot check | Medium | Fixed |
| CLV-09 | Registry leaderboards exceed public RPC `eth_call` gas limits at about 100 L1s | Medium | Fixed |
| CLV-16 | On serverless hosting, replay protection and rate limits held only within one instance | Medium | Fixed |
| CLV-17 | Default bridge gas limits made every flush fail on the real ICTT bridge | Medium | Fixed |
| CLV-03 | Paused liquid staking bounced whole contributions to the treasury | Low | Fixed |
| CLV-04 | Interval flushes could be forced when the relayer fee consumed most of the value | Low | Fixed |
| CLV-06 | Missing zero-address checks on governance setters | Low | Fixed |
| CLV-07 | Webhook mention injection and missing security headers | Low | Fixed |
| CLV-10 | Deferred stake lost its per-L1 share attribution | Low | Fixed |
| CLV-11 | Invalid deploy inputs could leave a partial deployment | Low | Fixed |
| CLV-12 | Production CSP blocked the theme bootstrap script and inlined fonts | Low | Fixed |
| CLV-13 | Lazy-loaded routes had no recovery from a failed chunk load | Low | Fixed |
| CLV-14 | Production server: no compression, cached failures, asset cache headers decided on the raw URL | Info | Fixed |
| CLV-15 | Accessibility: text contrast below WCAG AA, broken heading anchors in non-Latin languages, overflow at 320 px | Info | Fixed |

## 4. Findings

### CLV-01 · C-Chain blackhole rejects plain transfers · High

**Where:** `BurnExecutor._execute`

**Description.** Burns sent AVAX to coreth's blackhole `0x0100…0000` with a plain value transfer. On a fresh local chain that address is empty and the transfer succeeds. On mainnet it holds legacy bytecode that reverts on plain transfers, so every burn would have reverted and the contribution would have fallen back to the treasury. The mainnet-fork rehearsal found this; no local test could have.

**Fix.** Burns create a one-shot `Incinerator` that `selfdestruct`s to the blackhole. That credits the address without executing its code.

**Test.** `EndToEnd.t.sol::test_BurnSucceedsWhenBlackholeRejectsTransfers` places reverting code at the blackhole with `vm.etch`. The fork rehearsal burns through the real address.

### CLV-02 · Burns depend on SELFDESTRUCT semantics · Medium

**Where:** `BurnExecutor._incinerate`

**Description.** A future EVM change could alter or remove SELFDESTRUCT's ability to move value. The burn would then revert and contributions would stop burning.

**Fix.** `_incinerate` verifies the blackhole balance actually increased by the amount. If not, the AVAX is sent to the keyless `0x…dEaD` address instead of reverting. The `Burned` event records which sink was used.

**Test.** `AuditFixes.t.sol::test_BurnFallsBackToDeadSink`.

### CLV-16 · Serverless hosting weakened the bot defences · Medium

**Where:** `app/server/support.ts` (now `app/api/_lib/support.ts`)

**Description.** Found while preparing the Vercel deployment. Used challenges and per-IP counters were kept in process memory. Serverless platforms run many short-lived instances, so a bot could solve one proof of work and replay it against other instances for its full 10-minute lifetime, and the 5-per-hour limit applied per instance. The JSONL ticket inbox could not be written at all on a read-only file system, and it kept personal data on disk.

**Fix.** The support logic moved into a platform-neutral core used by both the self-hosted server and Vercel functions. Single-use challenges and rate limits use Upstash Redis (`SET … NX PX` and an atomic `INCR` with a window expiry) when configured, falling back to memory only if the store is unreachable. Tickets are delivered by email to an address that exists only in server settings; the file inbox is opt-in. A production deployment without any delivery channel returns an error instead of dropping tickets.

**Test.** An end-to-end harness runs two server instances against a shared store and a fake SMTP server: a challenge issued by one instance is accepted by the other and its replay rejected; 5 tickets per hour hold across instances; each accepted ticket produces exactly one correctly addressed email with header injection neutralised; a store outage falls back without breaking the form; the bundled Vercel functions answer 413, 400 and 502 as designed.

### CLV-17 · Default bridge gas limits made every flush fail · Medium

**Where:** `contracts/l1/AccrualModule.sol` (`_setBridge`), `scripts/deploy-l1.ts`, `scripts/deploy-cchain.ts`, `scripts/deploy-local.ts`

**Description.** Found during the first real cross-chain test, from the Echo test L1 to the Fuji C-Chain. The deploy scripts set `requiredGasLimit` (gas for the whole ICM message on the C-Chain) to 300,000 and `recipientGasLimit` (gas for the call into `CLVAPReceiver`) to 2,000,000. ICTT's `TokenRemote` requires `0 < recipientGasLimit < requiredGasLimit`, because the receiver call runs inside the message's gas budget, so every `flush()` reverted with `TokenRemote: invalid recipient gas limit`. No value was at risk: the accrued AVAX stayed in the module until an admin changed the parameters. The unit and end-to-end tests did not catch it because the ICTT mock skipped this validation.

**Fix.** `_setBridge`, used by the constructor and `setBridgeParams`, now rejects `recipientGasLimit == 0` or `recipientGasLimit >= requiredGasLimit` with `InvalidGasLimits`. The defaults are now 2,500,000 for the message and 2,000,000 for the receiver, which keeps the receiver's measured worst case (about 907k gas) more than 2× inside its limit. `deploy-l1.ts` reads both from `REQUIRED_GAS_LIMIT` and `RECIPIENT_GAS_LIMIT` and checks them in its preflight. The ICTT mock now applies the same input validation as `TokenRemote._validateSendAndCallInput`.

**Test.** `AuditFixes.t.sol::GasLimitsTest`: invalid parameters are rejected by `setBridgeParams` and by the constructor, the mock rejects what the real bridge rejects, and a flush with the new defaults is delivered and credited. Confirmed on testnet: the same flush that failed on Echo succeeded after the parameters were corrected.

### CLV-03 · Paused liquid staking bounced whole contributions · Low

**Where:** `StakeExecutor._execute`

**Description.** If the staking protocol rejected deposits (paused or capped), `submit` reverted, the router reverted, and the entire contribution, including its burn and lock shares, returned to the treasury uncredited.

**Fix.** `submit` is wrapped in `try/catch`. On failure the AVAX is held as `pendingStake` and `StakeDeferred` is emitted. A permissionless `stakePending` stakes it later.

**Test.** `AuditFixes.t.sol::test_StakingPausedDefersInsteadOfReverting`, `test_RevertWhen_NothingPendingToStake`.

### CLV-04 · Interval flushes could be forced at a loss · Low

**Where:** `AccrualModule.flushDue`

**Description.** After `maxFlushInterval`, anyone could flush any non-zero balance. With a relayer fee set, a griefer could repeatedly force flushes where the fee consumed nearly all of the value.

**Fix.** Interval-triggered flushes require `pending ≥ 10 × relayerFee`. Threshold-triggered flushes are unchanged.

**Test.** `AuditFixes.t.sol::test_IntervalFlushRequiresTenTimesRelayerFee`.

### CLV-05 · Rate limit bypass with a forged `X-Forwarded-For` · Medium

**Where:** `app/server/support.ts`, `clientIp`

**Description.** The support API took the client IP from `X-Forwarded-For` unconditionally, so a bot could send a new value with each request and never hit the per-IP limit. Behind a proxy, reading the leftmost entry has the same problem, because proxies append the real address on the right.

**Fix.** The header is only read when `TRUST_PROXY=1`, and then from the right: the entry `TRUST_PROXY_HOPS` positions from the end.

**Test.** Server abuse suite: "spoofed X-Forwarded-For does not reset the limit".

### CLV-06 · Missing zero-address checks · Low

**Where:** `ExecutorBase`, `TreasuryExecutor`, `TimelockExecutor`, `CLVAPReceiver` constructors and setters.

**Description.** A zero address set by mistake through governance would send AVAX to an unrecoverable address or brick a component until the next timelocked change.

**Fix.** `ZeroAddress()` checks on every constructor argument and setter that takes an address. Key addresses in events are now indexed for monitoring.

**Test.** `AuditFixes.t.sol::test_RevertWhen_ZeroAddressSetters`.

### CLV-07 · Webhook injection and missing headers · Low

**Where:** `app/server/support.ts`, `app/server/serve.ts`

**Description.** Ticket text was forwarded to Slack or Discord verbatim, so a user could ping `@everyone` or inject markup. The production server sent no security headers.

**Fix.** Text is HTML-escaped, mention keywords are broken and `allowed_mentions` is empty. The server sends a strict CSP, COOP, `X-Frame-Options: DENY`, `nosniff`, a referrer policy, a permissions policy and optional HSTS. Webhook and Turnstile calls have timeouts.

### CLV-08 · Rate limit not enforced under concurrency; timing check skippable · Medium

**Where:** `app/server/support.ts`, `handleSupport`

**Description.** Two problems:

- The limit was checked before two `await`s (reading the body, Turnstile) and recorded after them. Parallel requests all passed the check, so a burst could deliver far more than 5 tickets per hour.
- The minimum fill time used `Number(body.elapsedMs) < 3000`, which is `false` for `NaN`. A client that omitted the field skipped the check.

**Fix.** The limit is checked again and recorded in one synchronous step after all awaits. Non-finite timing values are treated as a bot (decoy success). Oversized bodies are drained up to 1 MB to return a proper 413, and abusive streams beyond that are cut off.

**Test.** Server abuse suite: "rate limit holds under a concurrent burst" (12 parallel valid tickets: exactly 4 accepted, 8 limited), "missing elapsedMs gets a decoy", "100 KB body is 413", "2 MB body is cut off".

### CLV-09 · Leaderboards exceed RPC gas limits · Medium

**Where:** `ContributionRegistry.windowTotals`, `leaderboard`

**Description.** `windowTotals` read one storage slot per day (365 for a year) and `leaderboard` sorted with insertion sort (O(n²)). With 100 registered L1s, `leaderboard(365, …)` cost about **114M gas**, beyond what public RPCs accept for `eth_call`. Dashboards and integrators would have broken as adoption grew.

**Fix.**

- A weekly ring buffer alongside the daily one. Full weeks are read from weekly buckets and partial weeks at either edge from daily ones: at most 64 reads for a year, and the totals stay exact.
- An in-place quicksort with a deterministic tie-break (blockchain ID).
- A paginated `standings(days, offset, count)` view for very large registries.

| Measurement | Before | After |
|---|---|---|
| `leaderboard(365)`, 100 L1s | 113.9M gas | 14.9M gas |
| `leaderboard(30)`, 100 L1s | 10.3M gas | 1.8M gas |
| `leaderboard(0)`, 250 L1s | 16.3M gas | 1.5M gas |
| `standings(365)`, page of 100 | n/a | 14.7M gas |

**Test.** `Load.t.sol` asserts every measurement stays under 25M gas. `testFuzz_WindowTotalsMatchDailySeries` proves the weekly path equals the naive daily sum for random histories. `testFuzz_LeaderboardSorted` proves ordering, including ties.

### CLV-10 · Deferred stake lost per-L1 attribution · Low

**Where:** `StakeExecutor`

**Description.** Deferred AVAX was pooled, and `stakePending()` added the resulting shares to `totalShares` but not `sharesFrom[l1]`, so per-L1 staking statistics undercounted. A relayer delivering with tight gas can trigger the deferral path deliberately (63/64 rule), so this is reachable without a paused staking protocol.

**Fix.** Deferred AVAX is tracked per source chain in `pendingStakeFrom`. `stakePending(sourceChainId)` attributes the shares to that L1.

**Test.** `AuditFixes.t.sol::test_StakingPausedDefersInsteadOfReverting` now asserts `sharesFrom(HELIX) == totalShares()` after the retry.

### CLV-11 · Partial deployments from invalid inputs · Low

**Where:** `deploy-l1.ts`, `deploy-cchain.ts`

**Description.** Found during the external integration run. An address with a wrong EIP-55 checksum passed preflight; the module was deployed and the script only failed at the next transaction. `CLVAP_TREASURY` was read after the timelock was deployed. Chains without the Warp precompile could not be deployed to at all.

**Fix.** Every address is validated with `addressEnv`/`parseAddress` before the first transaction (lowercase accepted, mixed case must carry a valid checksum). Preflight failures end with a clear message instead of a stack trace. `L1_BLOCKCHAIN_ID` and `TELEPORTER` overrides allow chains without Warp, and the override must match Warp when Warp exists.

**Verification.** Bad checksum → "Invalid L1_ADMIN … Nothing was deployed". Malformed blockchain ID → preflight failure. Valid override → module deployed, registered and credited.

### CLV-12 · Production CSP blocked the app's own resources · Low

**Where:** `app/index.html`, `app/server/serve.ts`

**Description.** Found by loading the production build in a browser. The theme bootstrap was an inline script, which `script-src 'self'` blocks, so the page could flash the wrong theme. Vite inlines the smallest font subsets as `data:` URLs, which `font-src 'self'` blocks.

**Fix.** The bootstrap moved to `/theme-init.js`, a blocking same-origin script cached by the service worker. `font-src` allows `data:`.

**Verification.** No CSP violations in the console on any route.

### CLV-13 · No recovery from failed route chunks · Low

**Where:** `app/src/App.tsx`

**Description.** After routes were code-split, a chunk that failed to load (old hashed files removed by a new deploy, or offline) would unmount the whole app, leaving a blank page.

**Fix.** An error boundary reloads once to pick up the current build, and otherwise shows a translated retry message.

### CLV-14 · Production server hardening · Informational

Compression (brotli and gzip, cached and computed off the main thread), with failures never cached; `HEAD` support; 404 for missing assets instead of the HTML shell; 400 for malformed URLs; 405 for unsupported methods; immutable cache headers decided on the resolved path.

### CLV-15 · Accessibility · Informational

- Tertiary text measured 2.4–3.7:1 against its backgrounds, and light-theme success green 3.2–4.1:1. Tokens were adjusted to meet 4.5:1 on every surface in both themes.
- Footer column titles skipped heading levels and are now `h2`.
- Heading anchors were empty for Chinese, Japanese, Korean and Russian docs because the slug function dropped non-Latin letters. It is now Unicode-aware.
- Four pages overflowed horizontally at 320 px and now reflow.

## 5. Static analysis triage

Slither 0.11.6 with all 102 detectors reported 49 results on 1.1.0 and 40 after the fixes. The remaining 40 are false positives by design:

| Detector | Count | Why it does not apply |
|---|---|---|
| `timestamp` | 15 | Timestamps define day buckets, deadlines and timelocks; validator skew of seconds is irrelevant at those granularities. |
| `incorrect-equality` | 6 | Equality checks match ring-buffer slots to their day or week, or test for zero balances; neither can be manipulated. |
| `reentrancy-events`, `reentrancy-benign` | 11 | Calls go to the router, executors, staking and ICTT contracts set by governance; state that matters is written first, and value-moving entry points are `nonReentrant`. |
| `weak-prng` | 3 | `day % RING` indexes a ring buffer; nothing uses randomness. |
| `reentrancy-balance`, `reentrancy-no-eth`, `unused-return` (`AccrualModule.convert`) | 3 | Keeper-only, approved adapters, `nonReentrant`. Output is measured by the module's own balance delta on purpose, so the adapter's return value is unused. Annotated in the source. |
| `unused-return` (`ContributionRegistry.quoteUsd`) | 1 | Round IDs and `startedAt` are not needed. Annotated in the source. |
| `low-level-calls` | 1 | `ExecutorBase._send` checks the result and reverts on failure. |

CI runs Slither on every pull request and fails on any new medium or high result. Reproduce locally from `contracts/`:

```bash
SOLC_VERSION=0.8.28 slither audit/All.sol --compile-force-framework solc \
  --solc-remaps "@openzeppelin/=node_modules/@openzeppelin/" \
  --solc-args "--via-ir --optimize --evm-version cancun" \
  --filter-paths "node_modules|mocks" --exclude-dependencies
```

## 6. Test and verification results

| Check | Result |
|---|---|
| Contract suite (default profile) | 57 passing |
| Heavy campaign: 5,000 fuzz runs; invariants at 256 runs × 100 depth | all passing (13 min) |
| Invariants | every credited AVAX reached exactly one destination; burns equal the blackhole increase; bridged equals credited; module accounting equals balances; destination breakdown sums to the total |
| Receiver worst-case gas | about 907k (828k before the weekly buckets of CLV-09), asserted below 1,000,000 against a 2,000,000 recipient gas limit |
| Mainnet-fork rehearsal | passed: real Chainlink feed (80 s old), sAVAX shares minted, 4 AVAX burned through the real blackhole, deployer left with no roles |
| External L1 integration | 100 AVAX revenue at 15% → 15 AVAX credited, split 7.5 / 4.5 / 3; blackhole +7.5; forged delivery through another L1's remote credited 0 |
| Server abuse and load suite | 41 / 41 passing; 500 concurrent page loads all 200 |
| Accessibility (production build, both themes, all routes) | AA contrast, labels, names, heading order and 320 px reflow passing |
| i18n | 460 UI strings and 13 docs pages in each of 9 languages; code blocks byte-identical to English |

## 7. Limitations and recommendations

- **This review was performed by the team that wrote the code.** It cannot replace an independent audit, which remains a launch requirement.
- Interop components were tested with mocks locally and only partly on the fork (ICM and ICTT need real validator sets). A Fuji end-to-end run with real Teleporter relayers is recommended before mainnet.
- The leaderboard view still grows linearly with the number of L1s. Beyond roughly 150 L1s, use `standings` pages or an indexer for year-long windows.
- `StakeExecutor` deferral can be triggered by a relayer that supplies tight gas. Value is never lost, but monitoring `StakeDeferred` and calling `stakePending` should be part of operations.
- The accessibility check covered the most common WCAG failures automatically; a manual screen-reader pass is recommended.
- The legal texts in `docs/legal/` are templates and need review by counsel.

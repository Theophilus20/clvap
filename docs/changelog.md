---
title: Changelog
order: 10
---
# Changelog

## v1.2.0: internal audit

- **Fixed:** burns fall back to the keyless `0x…dEaD` address if the incinerator path ever fails. Stake is held as `pendingStake` while liquid staking is paused. Interval flushes require the relayer fee to stay at or below 10%. Added zero-address guards and indexed event parameters.
- **Support API:** `X-Forwarded-For` is only trusted behind a proxy (`TRUST_PROXY=1`), webhook mentions are neutralised, rate-limit memory is bounded, and a Content Security Policy is set.
- **Scale and access:** registry windows read weekly buckets (a year costs about 64 reads instead of 365), leaderboards sort in O(n log n), and `standings` pages very large registries. Deferred stake is tracked per L1: `stakePending` now takes the source chain ID. The app loads pages and doc languages on demand and meets WCAG AA contrast.
- **Docs:** full documentation in all 9 languages, GitHub community files, CI with tests, i18n checks and Slither.

## v1.1.0

- **Mainnet finding:** the fork rehearsal showed the real C-Chain blackhole rejects plain transfers. Burns now go through a self-destructing `Incinerator`, with a regression test.
- **App:** 9 languages (English, 简体中文, 日本語, 한국어, Français, Español, Deutsch, Português, Русский) with a build-time completeness check. Bot-protected support desk, mobile navigation, and an installable app (PWA) for phones and desktops.

- **Contracts:** two-step admin transfer with a delay on every contract (`AccessControlDefaultAdminRules`), relayer fee support in `flush()`, zero-address guards on executor setters, and a `CLVAPTimelock` governance contract.
- **Testing:** invariant suite (conservation across destinations, blackhole, bridge and module accounting), worst-case receiver gas test, relayer-fee and admin-transfer tests.
- **Deployment:** production C-Chain and L1 scripts with on-chain preflight, Safe Transaction Builder hand-off bundles, and a mainnet-fork rehearsal with a live smoke test.
- **App:** new design system with light and dark themes, the Compound identity, pixel and dot-matrix motion system, Unicode loader, docs, status and legal pages.

## v1.0.0

- Initial implementation of specification v1.1: Accrual Module, ICTT transport, receiver, router, four executors and the Contribution Registry.

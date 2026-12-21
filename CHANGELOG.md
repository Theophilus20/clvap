# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- The site now shows live data from the Fuji testnet by default: the Contribution Registry's totals and configs over RPC, and its contribution history from the Routescan logs API (Fuji's RPC caps log queries at 100 blocks). If the chain can't be reached, the site falls back to the simulation; `?source=simulation` opts out. Small amounts keep two significant digits instead of rounding to 0.
- Support tickets are emailed privately to the team inbox through [Resend](https://resend.com) from a verified domain (any SMTP server, such as Gmail, also works). The addresses live in server settings only and are never published, so they cannot be scraped. Slack/Discord webhooks remain optional.
- The ticket file inbox is now opt-in (`SUPPORT_INBOX`) and off by default: it stored personal data on disk and cannot work on serverless hosting.
- Contact email addresses are no longer shown on the site; the bot-protected support form is the contact channel.
- Plain-language pass over the site, docs and README in all 9 languages: buzzwords such as "sovereign", "scarcity", "composable", "canonical" and "sink" are replaced with concrete descriptions, and the docs introduction is rewritten to say what CLVAP is, how it works and which rules apply.

### Fixed

- Bridge gas limits (CLV-17, found on testnet): the deploy defaults gave the receiver call more gas than the whole ICM message, which ICTT rejects, so every flush reverted. Defaults are now 2,500,000 / 2,000,000, the Accrual Module rejects invalid limits when they are set, and the ICTT mock enforces the same rule as the real bridge.
- Mobile menu: the close button is no longer covered by the open menu; Escape closes it and the page behind it no longer scrolls.
- Switching language on a phone could make the page wider than the screen (long words in Cyrillic and CJK headlines); text now scales to fit and the page never pans sideways.
- Content no longer shows through the gap above the floating navigation bar while scrolling.
- Name, email and project fields are single-line: line breaks are collapsed.

### Added

- `scripts/relay.ts` delivers an ICM message yourself through Avalanche's public signature aggregator, without waiting for a relayer, and `scripts/contribute.ts` runs an end-to-end contribution test from an L1 to the C-Chain registry.
- Every public page is prerendered at build time with its own title, description, canonical URL, Open Graph card and structured data (Organization, WebSite, TechArticle, FAQPage), so search engines and AI assistants can read the site without running JavaScript.
- `sitemap.xml`, `robots.txt` (search engines and AI crawlers welcome; `/api/` excluded), `llms.txt`, `llms-full.txt` and a Markdown copy of each doc at `/docs/<page>.md`.
- Branded HTML emails with plain-text versions. The team gets a clear ticket card (security reports flagged, one-click reply); the sender gets an automatic confirmation in their own language with the ticket number, topic and expected response time. The confirmation never repeats the sender's message and is limited to 3 per address per day, so the form cannot be abused to send spam, and it is marked as an auto-reply (RFC 3834).
- Phones show the leaderboard, top contributors and contribution history as cards with every field, plus sort controls, instead of hiding columns.
- Vercel deployment: `app/vercel.json` (build, SPA routing, caching, security headers) and serverless functions in `app/api/support/` sharing one platform-neutral core with the self-hosted server.
- Optional Upstash Redis store so single-use challenges and rate limits hold across serverless instances (CLV-16), with a memory fallback if the store is unreachable.
- Production deployments with no delivery channel answer with an error instead of silently dropping tickets.

## [1.2.0] - 2026-12-09

Internal audit release. Every finding is described in [docs/audits/2026-12-internal-review.md](docs/audits/2026-12-internal-review.md).

### Security

- Burns fall back to the keyless `0x…dEaD` address if the incinerator path ever fails, instead of returning the AVAX to the treasury (CLV-02).
- Interval-triggered flushes require the relayer fee to be at most 10% of the amount (CLV-04).
- Zero-address checks on every governance setter and constructor; key addresses in events are indexed (CLV-06).
- Support API: `X-Forwarded-For` is only trusted behind `TRUST_PROXY` and read from the right (`TRUST_PROXY_HOPS`); the rate limit is enforced atomically under concurrent requests; missing timing data is treated as a bot; oversized uploads are cut off with 413 (CLV-05, CLV-08).
- Webhook text is escaped and mentions are disabled (CLV-07).
- Production server sends a strict Content Security Policy, COOP, `X-Frame-Options`, `nosniff`, a referrer policy and optional HSTS. The theme bootstrap moved out of an inline script so the CSP needs no `unsafe-inline`.
- Deploy scripts validate every address (including EIP-55 checksums) before the first transaction.

### Changed

- `StakeExecutor` holds AVAX as `pendingStake` (tracked per L1) while liquid staking is paused, and `stakePending(sourceChainId)` stakes it later with shares attributed to that L1 (CLV-03). **Breaking:** `stakePending()` now takes the source chain ID.
- `ContributionRegistry.windowTotals` reads weekly buckets for full weeks: a 365-day window costs about 64 storage reads instead of 365 and stays exact.
- `ContributionRegistry.leaderboard` sorts with an O(n log n) quicksort with a deterministic tie-break (blockchain ID). At 250 L1s the lifetime leaderboard went from 16.3M to 1.5M gas.
- The app loads each route and each documentation language on demand: the main bundle went from 1.18 MB to 496 KB (162 KB gzip).
- Text colours meet WCAG AA contrast in both themes, all pages reflow at 320 px, and heading anchors work in every script.

### Added

- `ContributionRegistry.standings(days, offset, count)`: paginated standings for very large registries.
- `L1_BLOCKCHAIN_ID` and `TELEPORTER` overrides in `deploy-l1.ts` for chains without the Warp precompile; the override must match Warp when Warp is present.
- Full documentation and legal texts in all 9 languages.
- Production server: brotli and gzip compression, `HEAD` support, 404 for missing assets, 400 for malformed URLs, 405 for unsupported methods.
- Load tests for the registry, a fuzz test proving the weekly fast path is exact, and a fuzz test for leaderboard ordering.
- GitHub community files, issue and pull request templates, CI workflow and Dependabot configuration.

## [1.1.0] - 2026-12-08

### Fixed

- The mainnet-fork rehearsal showed the real C-Chain blackhole rejects plain transfers. Burns now go through a self-destructing `Incinerator`, with a regression test (CLV-01).

### Added

- Two-step, delayed admin transfer on every contract (`AccessControlDefaultAdminRules`) and a `CLVAPTimelock` governance contract.
- Relayer fee support in `flush()`; invariant suite; worst-case receiver gas test.
- Production deploy scripts for the C-Chain and L1s with on-chain preflight, Safe Transaction Builder hand-off bundles and a mainnet-fork rehearsal.
- App: 9 languages, light and dark themes, bot-protected support desk, mobile navigation and an installable PWA.

## [1.0.0]

### Added

- First implementation of specification v1.1: Accrual Module, ICTT transport, receiver, router, four executors and the Contribution Registry.

[Unreleased]: ../../compare/v1.2.0...HEAD
[1.2.0]: ../../compare/v1.1.0...v1.2.0
[1.1.0]: ../../compare/v1.0.0...v1.1.0
[1.0.0]: ../../releases/tag/v1.0.0

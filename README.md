<p align="center">
  <img src="brand/clvap-app-icon.svg" width="88" alt="CLVAP logo" />
</p>

<h1 align="center">CLVAP</h1>

<p align="center">
  <b>Cross-L1 Value Accrual Protocol</b><br/>
  Every Avalanche L1's growth, compounding into AVAX.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-0e0e10" /></a>
  <img alt="Solidity 0.8.28" src="https://img.shields.io/badge/solidity-0.8.28-0e0e10" />
  <img alt="Node.js 22+" src="https://img.shields.io/badge/node-%E2%89%A522-0e0e10" />
  <img alt="Tests: 57" src="https://img.shields.io/badge/tests-57%20passing-0a8f20" />
  <img alt="Languages: 9" src="https://img.shields.io/badge/i18n-9%20languages-0e0e10" />
  <a href="docs/audits/2026-12-internal-review.md"><img alt="Audit: internal review only" src="https://img.shields.io/badge/audit-internal%20only-f2453d" /></a>
</p>

<p align="center">
  <a href="docs/quickstart.md">Quickstart</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/integration.md">Integrate an L1</a> ·
  <a href="docs/deployment.md">Deploy</a> ·
  <a href="docs/security.md">Security</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

**CLVAP** (Cross-L1 Value Accrual Protocol) is a set of smart contracts that sends a share of an Avalanche L1's revenue to AVAX. Each L1 can use its own gas token, so people can use an L1 without ever holding AVAX. With CLVAP, the L1's governance picks a share of revenue (1–20%) to send to the C-Chain, where the AVAX is burned, staked, locked or sent to a treasury. Joining is optional, and the protocol uses only Avalanche's native interoperability (ICM, Teleporter, ICTT).

> [!IMPORTANT]
> CLVAP has a full test suite and a completed internal review, but it has **not yet had an independent security audit**. Do not route meaningful value through it until one is complete. See [Security](#security).

## Contents

- [How it works](#how-it-works)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Testing and quality](#testing-and-quality)
- [Deploying](#deploying)
- [Security](#security)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

## How it works

```mermaid
flowchart LR
  subgraph L1["Avalanche L1"]
    R[Revenue<br/>gas fees · app revenue · MEV] --> M[AccrualModule<br/>keeps rateBps]
    M -->|rest| T1[L1 treasury]
    M -->|convert| C[DEX adapter / Dutch auction]
    C --> M
  end
  M -- "ICTT sendAndCall<br/>(AVAX + payload)" --> H
  M -. "Teleporter: rate changes" .-> REG
  subgraph CC["Avalanche C-Chain"]
    H[NativeTokenHome] --> RX[CLVAPReceiver<br/>4-way authentication]
    RX --> RT[StrategyRouter]
    RT --> B[Burn] & S[Stake · sAVAX] & L[Lock 1–4y] & TR[Treasury]
    RX --> REG[(ContributionRegistry)]
  end
```

1. **Amounts.** AVAX and its routing instructions travel together in one ICTT `sendAndCall`. The receiver counts the `msg.value` released by the trusted token home and never trusts an amount written in a message.
2. **Sender checks.** The token home must be trusted, the source chain registered and active (ICM attests it with BLS signatures), the origin sender a registered module, and the transferrer a registered AVAX remote. If a check fails, the AVAX goes to the treasury and isn't counted.
3. **Allocation.** Every strategy is a `(burn, stake, lock, treasury)` vector, split in one transaction, with any rounding remainder going to the largest share. Invariant tests check that each counted AVAX reached exactly one destination.
4. **Rate changes.** Rates must stay within 1–20%. A change waits at least 7 days in an on-chain timelock and is announced over Teleporter. Admin transfers take two steps with a 2-day delay.
5. **Price feed.** USD values come from Chainlink and are for accounting only. If the feed is stale, the registry records $0 and the AVAX still reaches its destinations.

The full design is in [docs/architecture.md](docs/architecture.md).

## Repository layout

| Path | Contents |
|---|---|
| [`contracts/`](contracts) | Solidity 0.8.28, OpenZeppelin 5, Hardhat 3. L1 Accrual Module and adapters; C-Chain receiver, router, four executors, Contribution Registry, governance timelock. Tests, deploy scripts with on-chain preflight, mainnet-fork rehearsal, Slither report. |
| [`app/`](app) | React 19 + Vite dashboard: live analytics, simulator, integration builder, docs, status page and a bot-protected support desk. Light and dark themes, 9 languages, installable PWA. `server/` is the production web server and support API. |
| [`docs/`](docs) | Protocol documentation (rendered inside the app and readable here), translated into 8 languages under [`docs/i18n/`](docs/i18n), plus legal texts and audit reports. |
| [`brand/`](brand) | The *Compound* identity: three pixel blocks growing 1 → 2 → 3, L1 value compounding into AVAX. |

## Getting started

**Prerequisites:** Node.js 22 or newer and Git. Python 3 is only needed for the optional i18n tooling and Slither.

```bash
# contracts: install and run the test suite
cd contracts
npm install
npm test

# app: start the dashboard (simulation mode)
cd ../app
npm install
npm run dev            # http://localhost:5180
```

**Live on-chain data.** Run a local chain, deploy the protocol with 45 days of contributions, and the app switches to reading the real `ContributionRegistry`:

```bash
cd contracts
npx hardhat node                                              # terminal 1
npx hardhat run scripts/deploy-local.ts --network localhost   # terminal 2
```

**Self-hosted production server.** Serves the built site with compression and security headers, plus the support API. Tickets are emailed privately to the team inbox:

```bash
cd app
npm run build
SUPPORT_SECRET=<32 random bytes, hex> SUPPORT_EMAIL_TO=<team inbox> SUPPORT_EMAIL_FROM=<support@your-domain> RESEND_API_KEY=<key> npm start   # :8080
```

For Vercel, see [Deploying the app on Vercel](#deploying-the-app-on-vercel).

## Configuration

Copy the examples and fill in what you need. Every variable is optional unless marked required.

- [`app/.env.example`](app/.env.example): build-time links and the production server.
- [`contracts/.env.example`](contracts/.env.example): RPC endpoints, deployer key, deployment parameters.

<details>
<summary><b>App and server variables</b></summary>

| Variable | Used by | Purpose |
|---|---|---|
| `VITE_LINK_GITHUB`, `VITE_LINK_X`, `VITE_LINK_DISCORD` | build | Footer links. Empty values are hidden. |
| `VITE_CONTACT_EMAIL`, `VITE_SECURITY_EMAIL` | build | Optional contact addresses shown on the site. Empty by default: published addresses attract spam, so the bot-protected support form is the contact channel. |
| `VITE_TURNSTILE_SITE_KEY` | build | Enables the optional Cloudflare Turnstile widget. |
| `SUPPORT_SECRET` | server | **Required in production.** HMAC key for proof-of-work challenges; must be shared by all instances. |
| `SUPPORT_EMAIL_TO` | server | Inbox that receives tickets. Kept in server settings only; never shown on the site. |
| `RESEND_API_KEY` | server | [Resend](https://resend.com) API key. The recommended way to send ticket emails: a plain HTTPS call, reliable from serverless functions. |
| `SUPPORT_EMAIL_FROM` | server | Sender, on a domain verified in Resend, for example `CLVAP Support <support@your-domain>`. |
| `SUPPORT_CONFIRMATION` | server | The sender gets a branded confirmation in their language (ticket number, topic, expected response time). Set `off` to disable. It never repeats their message and is limited to 3 per address per day, so the form cannot be used to send spam. |
| `SUPPORT_REPLY_TO` | server | Where replies to a confirmation go (defaults to `SUPPORT_EMAIL_TO`). |
| `SITE_URL` | server | Public site address, for example `https://your-domain`; adds a documentation button to the confirmation. |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_HOST`, `SMTP_PORT` | server | Alternative to Resend: send through any SMTP server (default `smtp.gmail.com:465`; for Gmail, `SMTP_PASS` is an app password). Used only when `RESEND_API_KEY` is not set. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | server | Shared store so single-use challenges and rate limits hold across serverless instances. **Recommended on Vercel.** `KV_REST_API_URL` / `KV_REST_API_TOKEN` also work. |
| `SUPPORT_WEBHOOK_URL` | server | Optional Slack or Discord webhook that also receives tickets. |
| `SUPPORT_INBOX` | server | Optional append-only ticket file, for self-hosted servers with a persistent disk only. Off by default. |
| `SUPPORT_POW_DIFFICULTY` | server | Proof-of-work difficulty in bits (default 17). |
| `TURNSTILE_SECRET` | server | Server-side Turnstile verification. |
| `TRUST_PROXY`, `TRUST_PROXY_HOPS` | server | Read the client IP from `X-Forwarded-For` behind *N* trusted proxies. Leave unset when exposed directly. |
| `RPC_ORIGIN` | server | Origins allowed in the CSP `connect-src` for Live mode. Defaults to Fuji's RPC and the Routescan logs API, which the published `public/deployment.json` uses. |
| `HSTS` | server | Set to `1` behind HTTPS to send `Strict-Transport-Security`. |
| `PORT` | server | Listen port (default 8080). |

</details>

<details>
<summary><b>Contract and deployment variables</b></summary>

| Variable | Purpose |
|---|---|
| `AVALANCHE_RPC_URL`, `FUJI_RPC_URL`, `L1_RPC_URL` | RPC endpoints for the `avalanche`, `fuji` and `l1` networks. |
| `DEPLOYER_KEY` | Deployer private key. Use a fresh key; it holds no roles after the hand-off. |
| `CLVAP_MULTISIG` | **Required on mainnet.** Safe that proposes and executes through the timelock. |
| `AVAX_TOKEN_HOMES` | Comma-separated trusted ICTT `NativeTokenHome` addresses. |
| `TIMELOCK_MIN_DELAY`, `PRICE_FEED_MAX_AGE`, `CLVAP_TREASURY` | Governance and oracle parameters. |
| `L1_*`, `AVAX_REMOTE`, `WRAPPED_NATIVE`, `RATE_BPS`, `SPLIT`, … | L1 module deployment; see [docs/integration.md](docs/integration.md). |
| `FUZZ_RUNS`, `INVARIANT_RUNS`, `INVARIANT_DEPTH` | Test campaign sizes (defaults 256 / 64 / 40). |

</details>

## Scripts

| Where | Command | What it does |
|---|---|---|
| `contracts/` | `npm test` | Unit, end-to-end, adversarial, fuzz, invariant, gas and load tests. |
| `contracts/` | `npm run typecheck` | Type-checks the deploy scripts. |
| `contracts/` | `npx hardhat run scripts/deploy-cchain.ts --network avalancheFork` | Mainnet-fork rehearsal of the production deploy. |
| `contracts/` | `npx hardhat run scripts/deploy-l1.ts --network l1` | Deploys an L1 Accrual Module. |
| `app/` | `npm run dev` | Dev server with the support API mounted. |
| `app/` | `npm run build` | i18n completeness check, type-check (app and server) and production build. |
| `app/` | `npm run i18n:check` | Fails if any UI string or docs page is missing in any language. |
| `app/` | `npm start` | Production server for `dist/`. |

## Testing and quality

| Check | Result |
|---|---|
| Contract test suite | 63 tests: unit, end-to-end, adversarial, fuzz (256 runs), invariant (6 properties), gas, load |
| Heavy campaign | 5,000 fuzz runs and 256 × 100-step invariant campaigns, all passing |
| Mainnet-fork rehearsal | Full production deploy against live C-Chain state: real Chainlink feed, real sAVAX, real blackhole |
| External integration | `deploy-l1.ts` run as an outside L1 team would, then register → deposit → flush → relay → credited; forged deliveries credited 0 |
| Load | Registry views measured at 100 and 250 registered L1s; all within public RPC `eth_call` limits |
| Static analysis | Slither: 40 results, all triaged (no open issues). See the audit report. |
| Support API | 41 abuse and load checks (forged, tampered and replayed challenges, oversized bodies, races on the rate limit, spoofed proxy headers, path traversal) plus 17 end-to-end checks: two instances sharing a store, email delivery and header injection, store outage, the bundled Vercel functions |
| Accessibility | WCAG AA text contrast in both themes, heading order, labels and names on all routes; reflows at 320 px |
| i18n | 460 UI strings and 13 docs pages in each of 9 languages, enforced at build time |

The mainnet-fork rehearsal caught a real bug that no local test could: the C-Chain blackhole holds legacy bytecode that rejects plain AVAX transfers, so every burn would have failed on mainnet. Burns now go through a self-destructing `Incinerator`, with a regression test.

## Deploying

### Deploying the app on Vercel

The dashboard deploys to Vercel as a static site, with the support form running as two serverless functions in [`app/api/support/`](app/api/support). [`app/vercel.json`](app/vercel.json) sets the build, SPA routing, caching and the same security headers as the self-hosted server.

1. Import the repository in Vercel and set **Root Directory** to `app`. The framework (Vite), build command and output directory are read from `vercel.json`. Keep **Include files outside the root directory in the Build Step** enabled (the default): the site renders the documentation from the repository's `docs/` folder.
2. In **Settings → Environment Variables**, add:

   | Variable | Value |
   |---|---|
   | `SUPPORT_SECRET` | 32 random bytes as hex: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `SUPPORT_EMAIL_TO` | the inbox that should receive tickets |
   | `RESEND_API_KEY` | an API key from Resend (**API Keys → Create**, permission *Sending access*) |
   | `SUPPORT_EMAIL_FROM` | a sender on your verified Resend domain, for example `CLVAP Support <support@your-domain>` |
   | `SITE_URL` | optional: your site's address, which adds a documentation button to the sender's confirmation |
   | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | from a free Upstash Redis database (Vercel Marketplace → Upstash). Without it, replay protection and rate limits only hold within one function instance. |

3. Deploy. If no delivery channel is configured the form answers with an error instead of silently dropping tickets.

### Deploying the contracts

The production scripts fail **before** anything is deployed if a check does not pass, and leave the deployer with **no** power afterwards. Step-by-step instructions, verified mainnet addresses and the launch checklist are in [docs/deployment.md](docs/deployment.md).

Before real value flows:

- [ ] Independent security audit completed and findings resolved
- [ ] AVAX `NativeTokenHome` addresses confirmed with each L1 team
- [ ] Multisig signers set, contracts verified on Snowtrace, monitoring live
- [ ] Legal review of [`docs/legal/`](docs/legal) (the texts are templates)

## Security

- **Report a vulnerability privately** through GitHub's private advisories or the app's Support page (details in [SECURITY.md](SECURITY.md)). Do not open a public issue.
- **Internal review:** [docs/audits/2026-12-internal-review.md](docs/audits/2026-12-internal-review.md) lists every finding, its fix and its regression test. It is an internal review, not an independent audit.
- **Threat model and invariants:** [docs/security.md](docs/security.md).

## Documentation

| Topic | Read |
|---|---|
| Overview | [docs/index.md](docs/index.md) |
| Run it locally | [docs/quickstart.md](docs/quickstart.md) |
| Design | [docs/architecture.md](docs/architecture.md) |
| Every contract and function | [docs/contracts.md](docs/contracts.md) |
| Integrate an L1 | [docs/integration.md](docs/integration.md) |
| Deploy to mainnet | [docs/deployment.md](docs/deployment.md) |
| Roles and timelock | [docs/governance.md](docs/governance.md) |
| Questions | [docs/faq.md](docs/faq.md) |
| Release notes | [CHANGELOG.md](CHANGELOG.md) |

Translations: 简体中文, 日本語, 한국어, Français, Español, Deutsch, Português and Русский, under [`docs/i18n/`](docs/i18n).

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow, coding standards and how to add a language, and follow the [Code of Conduct](CODE_OF_CONDUCT.md). For help, see [SUPPORT.md](SUPPORT.md).

## License

[MIT](LICENSE). CLVAP is an independent ecosystem project. It is not affiliated with, endorsed by or operated by Ava Labs, Inc. or the Avalanche Foundation. The L1s shown in simulation mode are fictional.

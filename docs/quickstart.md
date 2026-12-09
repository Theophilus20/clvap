---
title: Quickstart
order: 2
---
# Quickstart

Run the full protocol locally in about five minutes: contracts, tests, a simulated multi-L1 economy, and this dashboard reading live on-chain data.

## Requirements

- Node.js 22 or newer
- Git

## 1. Install and test

```bash
cd contracts
npm install
npm test
```

The suite runs 57 tests: unit, end-to-end, adversarial, fuzz and invariant tests, plus a gas test that pins the receiver's worst-case cost at about 907k gas.

## 2. Run the dashboard

```bash
cd app
npm install
npm run dev        # http://localhost:5180
```

The dashboard opens in **Simulation** mode: a deterministic model of 12 fictional L1s running CLVAP.

## 3. Go live against a local chain

```bash
cd contracts
npx hardhat node                                              # terminal 1
npx hardhat run scripts/deploy-local.ts --network localhost   # terminal 2
```

The script deploys the C-Chain core and three L1 Accrual Modules on one local EVM, then streams 45 days of contributions through the real **ICTT → Receiver → Router → Registry** path. It writes `app/public/deployment.local.json`, and the header badge switches to **Chain 31337**.

> The ICM and ICTT endpoints are mocks locally, because Teleporter and ICTT need real validator sets. The fork rehearsal in [Mainnet deployment](/docs/deployment) exercises the real Chainlink feed, sAVAX and C-Chain state.

## 4. Support desk in production

```bash
cd app
npm run build
SUPPORT_SECRET=<random-32-bytes> SUPPORT_EMAIL_TO=<team inbox> SUPPORT_EMAIL_FROM=<support@your-domain> RESEND_API_KEY=<key> npm start   # :8080
```

`server/serve.ts` serves the site and the bot-protected `/api/support` endpoint. Tickets are emailed to the team inbox (through Resend from your own domain, or any SMTP server such as Gmail) and can also go to a Slack or Discord webhook. The team address stays in server settings and is never shown on the site. On Vercel the same endpoint runs as serverless functions (see the README). Set `TURNSTILE_SECRET` and `VITE_TURNSTILE_SITE_KEY` to add Cloudflare Turnstile on top of the built-in proof of work.

## 5. Rehearse a mainnet deployment

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

This forks live Avalanche mainnet and runs the production deploy end to end: preflight checks against real contracts, timelock hand-off, and a smoke test that burns, stakes and prices AVAX through live integrations.

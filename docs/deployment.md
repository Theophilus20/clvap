---
title: Mainnet deployment
order: 6
---
# Mainnet deployment

The production scripts are built so that a mistake fails **before** anything is deployed, and the deployer keeps no power **after** deployment.

## Verified mainnet dependencies

Each of these was read from the live chains and is re-verified on-chain by the preflight:

| Dependency | Avalanche C-Chain | Check performed |
|---|---|---|
| C-Chain blockchain ID | `0x0427d4b2…3fd652` | Warp precompile `getBlockchainID()` |
| TeleporterMessenger | `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` | bytecode present |
| Chainlink AVAX / USD | `0x0A77230d17318075983913bC2145DB16C7366156` | `description() == "AVAX / USD"`, fresh round |
| sAVAX (liquid staking) | `0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE` | `symbol() == "sAVAX"` |
| AVAX NativeTokenHome(s) | supplied per L1 | bytecode present |

On Fuji, the preflight checks the blockchain ID `0x7fc93d85…ac10d5`, the same Teleporter address, and the AVAX / USD feed `0x5498BB86BC934c8D34FDA08E81D444153d0D06aD`.

## 1. Rehearse on a mainnet fork

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

The rehearsal deploys everything against forked mainnet state and pushes a 10 AVAX hybrid contribution through the **real** Chainlink feed, **real** sAVAX and the **real** blackhole. It then performs the full timelock hand-off by impersonating the multisig, and fails loudly if any step deviates. A passing run looks like this:

```text
✔ Chainlink feed description         "AVAX / USD"
✔ Liquid staking token               0x2b2C…a4bE symbol "sAVAX"
✔ 10 AVAX contribution → burned 4 · sAVAX shares 2.309 · USD $56.82 (live Chainlink)
✔ every contract is administered by the timelock; deployer holds no roles
Rehearsal passed.
```

## 2. Deploy

```bash
AVALANCHE_RPC_URL=https://… DEPLOYER_KEY=0x… \
CLVAP_MULTISIG=0xYourSafe AVAX_TOKEN_HOMES=0xHome1,0xHome2 \
npx hardhat run scripts/deploy-cchain.ts --network avalanche
```

| Variable | Default | Meaning |
|---|---|---|
| `CLVAP_MULTISIG` | required | Safe that proposes and executes through the timelock |
| `AVAX_TOKEN_HOMES` | none | Comma-separated trusted ICTT homes |
| `TIMELOCK_MIN_DELAY` | `172800` on mainnet | Timelock delay in seconds; the preflight requires at least one day on mainnet |
| `PRICE_FEED_MAX_AGE` | `90000` | Oracle staleness bound |
| `CLVAP_TREASURY` | the timelock | Treasury and lock beneficiary |

## 3. Hand off admin

The script starts `beginDefaultAdminTransfer(timelock)` on every contract and writes two Safe Transaction Builder files:

- `deployments/avalanche-handoff-1-schedule.safe.json`: schedule `acceptDefaultAdminTransfer()` for every contract
- `deployments/avalanche-handoff-2-execute.safe.json`: execute it after the delay

Once they run, the timelock administers everything, the multisig holds only the guardian role (pause), and the deployer holds nothing.

## Launch checklist

- [ ] Independent security audit completed and findings resolved
- [ ] Fork rehearsal passes on the exact commit being deployed
- [ ] Multisig signers and threshold confirmed; the multisig is a contract
- [ ] AVAX NativeTokenHome addresses confirmed with each L1 team
- [ ] Contracts verified on Snowtrace
- [ ] Monitoring is live for `ContributionReceived`, `PriceUnavailable`, `Paused` and failed ICTT calls
- [ ] Incident runbook agreed: who can pause, and how fallback funds are reconciled

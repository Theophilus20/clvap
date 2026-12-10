---
title: Introduction
order: 1
---
# Introduction

CLVAP (Cross-L1 Value Accrual Protocol) is a set of smart contracts that sends a share of an Avalanche L1's revenue to AVAX.

Each Avalanche L1 can use its own gas token, so people can use an L1 without ever holding AVAX. CLVAP gives an L1 a way to pass part of its revenue to AVAX instead. The L1's governance picks the share, from 1% to 20%, and where the AVAX goes:

- **Burn:** removed from supply permanently.
- **Stake:** staked through liquid staking, which helps secure the Primary Network.
- **Lock:** held in a timelock for 1, 2 or 4 years.
- **Treasury:** sent to a treasury controlled by governance.

Joining is optional. CLVAP uses only Avalanche's native interoperability: ICM, Teleporter and ICTT.

## How it works

A CLVAP integration has three parts:

- **Accrual Module (on the L1):** keeps the agreed share of each revenue payment and sends the rest to the L1's treasury.
- **CLVAP Receiver (on the C-Chain):** checks each delivery and splits the AVAX across burn, stake, lock and treasury.
- **Contribution Registry (on the C-Chain):** records every contribution. Other contracts and apps can read it.

A payment goes through four steps:

1. The Accrual Module keeps `rateBps` of each revenue payment.
2. It converts the tokens it keeps into AVAX, through an approved DEX adapter or a Dutch auction that solvers fill.
3. Anyone can call `flush()`, which sends the AVAX and its routing instructions to the C-Chain in one ICTT `sendAndCall`.
4. The receiver checks the delivery and splits the AVAX in one transaction, and the registry records it.

## Security model

- **Amounts:** The receiver counts the AVAX it actually receives (`msg.value` from the trusted ICTT token home). It never trusts an amount written in a message.
- **Sender checks:** The source chain, the sending module and the token transferrer must all be registered. ICM proves where a message came from with BLS signatures from the L1's validators.
- **Rate changes:** Rates must stay between 1% and 20%. A change waits seven days in an on-chain timelock and is announced to the C-Chain over Teleporter.
- **Rejected deliveries:** If the receiver rejects a delivery, the AVAX goes to the CLVAP treasury and isn't counted as a contribution.

## Where to go next

| You are… | Start here |
|---|---|
| Evaluating the protocol | [Architecture](/docs/architecture) · [Security](/docs/security) |
| An L1 team | [Integration guide](/docs/integration) · [Integrate builder](/integrate) |
| A developer | [Quickstart](/docs/quickstart) · [Contract reference](/docs/contracts) |
| Deploying | [Mainnet deployment](/docs/deployment) · [Governance](/docs/governance) |

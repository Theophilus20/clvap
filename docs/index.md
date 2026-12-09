---
title: Introduction
order: 1
---
# Introduction

CLVAP, the **Cross-L1 Value Accrual Protocol**, lets any sovereign Avalanche L1 route a governance-set share of its revenue into AVAX sinks on the Primary Network: **burn**, **stake**, **lock** or **treasury**.

Avalanche scales horizontally. Every L1 can run its own gas token, so economic activity can grow enormously on an L1 while generating almost no demand for AVAX. CLVAP closes that gap with one opt-in protocol built from native Avalanche primitives.

> L1 growth becomes AVAX scarcity: measurable, on-chain, and composable.

## How it works in one paragraph

An **Accrual Module** on the L1 keeps `rateBps` of every revenue stream and forwards the rest to the L1 treasury. Accrued tokens are converted to AVAX, through allow-listed DEX adapters or Dutch-auction intents that solvers fill. Then a permissionless `flush()` sends that AVAX **and** its routing payload to the C-Chain in a single ICTT `sendAndCall`. The **CLVAP Receiver** authenticates the delivery and splits it atomically across sinks, and the **Contribution Registry** records it with replay protection and rolling windows.

## Why the design is trust-minimised

- **Amounts are delivered, not reported.** The receiver credits the `msg.value` released by the trusted ICTT token home, never a number inside a message.
- **Authentication comes from native primitives.** Source chain, origin module and token transferrer are all checked against the registry. ICM attests them with BLS signatures from the L1's validators.
- **Changes are credible.** Accrual rates sit inside immutable bounds (1–20%), changes wait behind a seven-day on-chain timelock, and every change is announced to the C-Chain over Teleporter.
- **Value is never lost.** A rejected delivery falls back to the CLVAP treasury, uncredited.

## Where to go next

| You are… | Start here |
|---|---|
| Evaluating the protocol | [Architecture](/docs/architecture) · [Security](/docs/security) |
| An L1 team | [Integration guide](/docs/integration) · [Integrate builder](/integrate) |
| A developer | [Quickstart](/docs/quickstart) · [Contract reference](/docs/contracts) |
| Deploying | [Mainnet deployment](/docs/deployment) · [Governance](/docs/governance) |

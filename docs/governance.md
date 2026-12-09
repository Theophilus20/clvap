---
title: Governance
order: 8
---
# Governance

## Roles

| Role | Holder | Can |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | CLVAPTimelock | Grant roles, set executors, set the price feed |
| `GOVERNOR_ROLE` (registry) | CLVAPTimelock | Register, update and suspend L1s |
| `GUARDIAN_ROLE` (receiver) | CLVAP multisig | Pause only. Unpausing requires the timelock |
| `WRITER_ROLE` (registry) | CLVAPReceiver | Record contributions and configs |
| `CALLER_ROLE` (router) | CLVAPReceiver | Execute allocation splits |

On each L1, the L1's own governance holds the Accrual Module's admin role. CLVAP has **no** power over an L1's module.

## Process

1. The multisig proposes an action to the timelock with `schedule` / `scheduleBatch`.
2. The action becomes executable after `minDelay` (two days on mainnet).
3. The multisig executes it. Anyone can watch the timelock's `CallScheduled` events and react during the delay.

## Progressive decentralisation

Registry data, meaning contribution scores, can feed future governance weight or incentive programs. Contribution-weighted governance is on the roadmap (spec §9, phase 4).

# Security Policy

CLVAP moves value between chains, so we treat security reports as our highest priority.

## Status

The protocol has passed an [internal review](docs/audits/2026-12-internal-review.md) and an extensive test campaign, but it has **not yet had an independent audit**. Do not route meaningful value through it until one is complete.

## Supported versions

| Version | Supported |
|---|---|
| 1.2.x | Yes |
| < 1.2 | No. Upgrade: 1.2.0 fixes the findings in the internal review. |

## Reporting a vulnerability

**Do not open a public issue, discussion or pull request.**

Report privately through one of these:

1. GitHub: **Security → Report a vulnerability** on this repository (private advisory).
2. The **Support** page of the CLVAP app, choosing the **Security report** category. It reaches the team's private channel and is protected against bots.

Please include:

- the affected component (contract, script, app or server) and commit or version,
- the impact you believe it has,
- steps or a proof of concept to reproduce it (a Hardhat/forge-std test is ideal),
- any suggested fix.

## What to expect

| Step | Target |
|---|---|
| Acknowledgement | within 2 business days |
| Initial assessment and severity | within 5 business days |
| Fix or mitigation for critical issues | as fast as possible, coordinated with you |
| Public disclosure | after a fix is deployed, credited to you unless you prefer otherwise |

We will keep you informed throughout and will not take legal action against good-faith research that follows this policy.

## Scope

In scope:

- Smart contracts in `contracts/contracts/` (excluding `mocks/`)
- Deployment scripts in `contracts/scripts/`
- The production server and support API in `app/server/`
- The web app in `app/src/`

Out of scope:

- Third-party protocols CLVAP integrates with (Avalanche ICM/Teleporter/ICTT, Chainlink, liquid staking), unless CLVAP uses them incorrectly
- Denial of service through volumetric traffic
- Findings that need a compromised admin key or multisig, beyond what the timelock and guardian design already state
- Reports from automated scanners without a demonstrated impact

## Safe harbour

Test only against local nodes, forks or testnets. Never against mainnet deployments or other users' funds, and never access or modify data that is not yours.

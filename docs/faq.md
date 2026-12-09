---
title: FAQ
order: 9
---
# FAQ

### Does my L1 have to use AVAX as gas?
No. CLVAP is designed for L1s with their own gas token. You route a share of revenue, and your users never touch AVAX.

### Can CLVAP take more than my configured rate?
No. The module keeps exactly `rateBps` and forwards the rest to your treasury in the same transaction. Rates are bounded at 1–20% by immutable constructor parameters.

### What if the C-Chain receiver is down or paused?
ICTT delivers the AVAX to the flush's fallback recipient, the CLVAP treasury, and nothing is credited. Funds are never stuck on a bridge.

### Who pays relayers?
Optionally your module does, through `relayerFee`, deducted from each flush. Fees are never counted as contributions.

### How is USD value computed?
With Chainlink AVAX / USD on the C-Chain at the time of receipt. If the feed is stale, the registry records $0 for that contribution and the AVAX still flows.

### Is the dashboard's data real?
In **Simulation** mode it shows a deterministic model with fictional L1s. Pointed at a chain, it reads the canonical `ContributionRegistry` directly.

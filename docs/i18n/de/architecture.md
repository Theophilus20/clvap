---
title: Architektur
order: 3
---
# Architektur

CLVAP besteht aus zwei Hälften, die über die native Interoperabilitätsschicht von Avalanche verbunden sind.

```text
 AVALANCHE L1                                         AVALANCHE C-CHAIN
 ┌───────────────────────────────────────┐            ┌────────────────────────────────────────┐
 │ revenue ─▶ AccrualModule               │            │ NativeTokenHome                         │
 │   gas fees │ rateBps ─▶ CLVAP           │            │   └─receiveTokens{value}─▶ Receiver    │
 │   app rev  │ rest    ─▶ L1 treasury     │            │        └─▶ StrategyRouter ─┬─▶ Burn    │
 │   MEV      ▼                            │            │                            ├─▶ Stake   │
 │   convert: adapter │ Dutch auction     │            │                            ├─▶ Lock    │
 │   flush() ── ICTT sendAndCall ────────────────────────▶ (AVAX + payload)          └─▶ Treasury│
 │   config  ── Teleporter ──────────────────────────────▶ rate log ─▶ Registry               │
 └───────────────────────────────────────┘            └────────────────────────────────────────┘
```

## Lebenszyklus eines Beitrags

1. **Erfassen.** Einnahmen kommen als native Gebühren (der `RewardManager` von Subnet-EVM zeigt auf das Modul), als gepushte oder synchronisierte ERC20s oder als MEV-Anteil an. Das Modul behält `rateBps` und leitet den Rest in derselben Transaktion an die Treasury der L1 weiter.
2. **Konvertieren.** Keeper swappen über freigegebene Adapter, abgesichert durch einen Slippage-Schutz auf das eigene Guthabendelta des Moduls. Alternativ fällt der Preis eines Dutch-Auction-Intents linear, und jeder Solver kann ihn ganz oder teilweise ausführen.
3. **Festschreiben.** Jede Konvertierung verlängert eine Hash-Kette: `digest = keccak(prev, chainid, tokenIn, amountIn, avaxOut, venue, block)`.
4. **Übertragen.** `flush()` ist erlaubnisfrei, sobald eine Schwelle oder ein Intervall erreicht ist. Es ruft ICTT `sendAndCall` auf, das den AVAX-Remote auf der L1 verbrennt. Danach gibt das `NativeTokenHome` der C-Chain natives AVAX zusammen mit der Payload an den Receiver frei.
5. **Authentifizieren.** Der Receiver prüft vier Dinge: ein vertrauenswürdiges Token-Home, eine registrierte und aktive `sourceBlockchainID`, das registrierte Modul als `originSenderAddress` und den registrierten AVAX-Remote als `originTokenTransferrerAddress`.
6. **Ausführen.** Der Router teilt nach dem Allokationsvektor auf. Burn sendet an das coreth-Blackhole `0x0100…0000`, Stake prägt protokolleigenes sAVAX, Lock hält AVAX 1, 2 oder 4 Jahre, und Treasury leitet an die Governance weiter.
7. **Erfassen im Register.** Das Register speichert einen Nonce-Nullifier, AVAX und USD gesamt, Summen je Ziel, tägliche Ringpuffer-Fenster und ein per ICM authentifiziertes Raten-Log.

## Strategien sind Allokationsvektoren

Jede Strategie ist ein `(burn, stake, lock, treasury)`-Vektor in Basispunkten mit der Summe 10.000, zusammen mit der Rate in ein `uint64` gepackt. `BURN`, `STAKE`, `TIMELOCK` und `TREASURY` sind reine Vektoren, `HYBRID` ist jede Mischung. Der Router weist Rundungsreste dem schwersten Ziel zu, sodass `burned + staked + locked + treasury == msg.value` immer gilt. Fuzz- und Invariantentests prüfen diese Eigenschaft.

## Datenschicht

Das Register hält pro L1 einen täglichen Ringpuffer mit 384 Plätzen, dazu einen für das gesamte Ökosystem. Das ergibt O(1)-Schreibvorgänge und Ansichten, die jeder Vertrag lesen kann:

| Ansicht | Liefert |
|---|---|
| `stats(id)` | AVAX / USD gesamt, Summen je Ziel, Anzahl der Beiträge |
| `windowTotals(id, days)` | gleitende Summen über 1–365 Tage |
| `dailySeries(id, days)` | diagrammfertige Tagesreihen |
| `leaderboard(days, limit)` | Rangliste, `days = 0` für den Gesamtzeitraum |
| `configHistory(id)` | per ICM authentifiziertes Raten- und Strategie-Log |
| `standings(days, offset, count)` | unsortierte Platzierungen seitenweise, für sehr große Register |

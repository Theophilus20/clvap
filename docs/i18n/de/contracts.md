---
title: Contract-Referenz
order: 4
---
# Contract-Referenz

Solidity 0.8.28, OpenZeppelin 5, kompiliert via IR. Jeder Contract mit Admin nutzt `AccessControlDefaultAdminRules`, sodass Admin-Übergaben in zwei Schritten mit zwei Tagen Verzögerung erfolgen.

## L1-Contracts

### AccrualModule

| Funktion | Zugriff | Zweck |
|---|---|---|
| `deposit(token, amount)` | jeder | ERC20-Einnahmen pushen (sicher bei Token mit Transfergebühr) |
| `depositNative()` | jeder | Native Einnahmen pushen (werden gewrappt) |
| `harvestNative()` | jeder | Vom `RewardManager` gutgeschriebene Gebühren verbuchen |
| `sync(token)` | jeder | Direkt überwiesene Token verbuchen |
| `proposeConfig(rate, split, tier)` | Admin | Änderung einplanen; gilt nach `configDelay` (≥ 7 Tage) |
| `executeConfig()` | jeder | Fällige Änderung anwenden und per Teleporter melden |
| `convert(token, amountIn, adapter, minOut, deadline, data)` | Keeper | Über einen freigegebenen Adapter swappen |
| `openAuction(token, amountIn, startOut, endOut, duration)` | Keeper | Token in einer Dutch Auction hinterlegen |
| `fill(id, amountIn, maxAvaxIn)` | jeder | Ausführung durch einen Solver, auch teilweise |
| `closeAuction(id)` | Keeper / jeder nach Ablauf | Nicht ausgeführte Hinterlegung zurückgeben |
| `flush()` | jeder | Akkumuliertes AVAX an die C-Chain senden, sobald eine Schwelle oder ein Intervall erreicht ist |
| `pause()` / `unpause()` | Guardian / Admin | Notstopp für Konvertierungen und Sendungen |

### UniswapV2Adapter

Ein zustandsloser Adapter für jeden AMM im V2-Stil. `data = abi.encode(address[] path, uint256 deadline)`.

## C-Chain-Contracts

### CLVAPReceiver

Implementiert `INativeSendAndCallReceiver.receiveTokens` (ICTT) und `ITeleporterReceiver.receiveTeleporterMessage` (ICM). Scheitert die Authentifizierung, bricht er ab, und ICTT leitet das AVAX an den `fallbackRecipient` des Flush weiter.

### StrategyRouter

`execute(sourceChainId, packedSplit, lockTier)` kann nur von Inhabern der `CALLER_ROLE` aufgerufen werden, also dem Receiver. Die Funktion liefert die exakten Beträge je Ziel.

### Executoren

| Contract | Verhalten |
|---|---|
| `BurnExecutor` | Bewegt AVAX über einen sich selbst zerstörenden Incinerator nach `0x0100000000000000000000000000000000000000`, dem Blackhole der C-Chain. Falls dieser Pfad je versagt, verbrennt er an die schlüssellose Adresse `0x…dEaD`, statt abzubrechen |
| `StakeExecutor` | `submit()` in Liquid Staking (sAVAX im Mainnet). Es gibt keinen Auszahlungsweg, der Stake gehört dauerhaft dem Protokoll. Ist Staking pausiert, wird das AVAX als `pendingStake` gehalten, und jeder kann später `stakePending(sourceChainId)` aufrufen |
| `TimelockExecutor` | Sperren von 1, 2 oder 4 Jahren pro Beitrag. `release(id)` ist nach Fälligkeit erlaubnisfrei |
| `TreasuryExecutor` | Leitet an die verwaltete Treasury weiter |

### ContributionRegistry

Der On-Chain-Nachweis aller Beiträge. `recordContribution` und `recordConfig` sind auf `WRITER_ROLE` beschränkt, also den Receiver. Receiver lassen sich austauschen, ohne den Verlauf zu verlieren.

## Nachrichtenformat

```solidity
struct Contribution {
    uint64 nonce; uint64 timestamp; uint64 split; uint8 lockTier;
    uint32 conversions; bytes32 conversionDigest;
}
// payload = abi.encode(uint8 version = 1, uint8 kind = 1, Contribution)
```

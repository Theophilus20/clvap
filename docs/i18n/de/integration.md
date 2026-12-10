---
title: Integrationsleitfaden
order: 5
---
# Integrationsleitfaden

Dieser Leitfaden richtet sich an L1-Teams. Sie behalten Ihren Gas-Token und Ihre Governance. Sie bestimmen, welcher Anteil der Einnahmen wohin fließt.

## Voraussetzungen

- Eine EVM-L1 (Subnet-EVM) mit deploytem **Teleporter**. Er liegt auf jeder Chain an derselben Adresse.
- Ein **ICTT-AVAX-Remote** auf Ihrer L1 (`ERC20TokenRemote`), gekoppelt mit einem AVAX-**NativeTokenHome** auf der C-Chain.
- Eine gewrappte Version Ihres Gas-Tokens (im Stil von WETH9).
- Ein Governance-Contract als Admin, idealerweise ein `TimelockController` hinter einem Safe.

## 1. Accrual-Modul deployen

Wählen Sie im [Integrations-Builder](/integrate) eine Rate und Strategie und deployen Sie dann mit dem Produktivskript:

```bash
L1_RPC_URL=https://your-l1/rpc DEPLOYER_KEY=0x… \
L1_NAME=MyL1 L1_ADMIN=0xTimelock L1_TREASURY=0xTreasury KEEPER=0xKeeper \
AVAX_REMOTE=0x… WRAPPED_NATIVE=0x… C_CHAIN_TOKEN_HOME=0x… \
CLVAP_RECEIVER=0x… CLVAP_FALLBACK=0x… RATE_BPS=1000 SPLIT=10000,0,0,0 \
npx hardhat run scripts/deploy-l1.ts --network l1
```

Die Vorabprüfung liest Ihre Avalanche-Blockchain-ID aus dem Warp-Precompile und prüft, ob alle Abhängigkeiten existieren. Anschließend startet sie die zweistufige Admin-Übergabe an Ihren Timelock.

## 2. Einnahmen leiten

Leiten Sie Blockgebühren mit dem **RewardManager**-Precompile von Subnet-EVM an das Modul:

```solidity
IRewardManager(0x0200000000000000000000000000000000000004).setRewardAddress(accrualModule);
```

Anwendungseinnahmen lassen sich mit `deposit()` pushen oder direkt überweisen und mit `sync()` verbuchen.

## 3. Auf der C-Chain registrieren

Die CLVAP-Governance registriert über ihren Timelock Ihre Blockchain-ID, Ihr Modul und Ihren AVAX-Remote. `deploy-l1.ts` schreibt ein signierfertiges Paket nach `deployments/l1-<name>.json`. Rufen Sie nach der Registrierung `announceConfig()` auf, damit Ihre aktuelle Rate im authentifizierten Log des Registers erscheint.

## 4. Betrieb

- **Keeper** konvertieren akkumulierte Token über freigegebene Adapter oder eröffnen Dutch Auctions für illiquide Token.
- **Jeder** kann `flush()` aufrufen, sobald ≥ `flushThreshold` AVAX akkumuliert sind oder `maxFlushInterval` verstrichen ist.
- **Relayer-Gebühren**, falls Ihr Relayer sie benötigt, werden über `relayerFee` (den ICTT-`primaryFee`) aus jeder Sendung bezahlt und nie als Beitrag verbucht.

## Rate und Strategie wählen

| Ziel | Empfohlene Strategie |
|---|---|
| AVAX-Angebot dauerhaft verringern | `BURN` 100 % |
| Netzwerksicherheit und Rendite | `STAKE` 100 % (protokolleigenes sAVAX) |
| AVAX für eine feste Laufzeit aus dem Umlauf nehmen | `TIMELOCK` mit 2 oder 4 Jahren |
| Ausgewogen | `HYBRID` 60 / 20 / 20 / 0 |

Raten müssen zwischen 1 % und 20 % liegen. Änderungen warten mindestens sieben Tage, bevor sie gelten, damit Ihre Community und das Ökosystem sie kommen sehen.

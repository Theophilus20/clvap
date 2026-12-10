---
title: Einführung
order: 1
---
# Einführung

CLVAP (Cross-L1 Value Accrual Protocol) ist eine Reihe von Smart Contracts, die einen Teil der Einnahmen einer Avalanche-L1 an AVAX weiterleitet.

Jede Avalanche-L1 kann ihren eigenen Gas-Token verwenden, sodass man eine L1 nutzen kann, ohne je AVAX zu halten. CLVAP gibt einer L1 die Möglichkeit, stattdessen einen Teil ihrer Einnahmen an AVAX weiterzugeben. Die Governance der L1 legt den Anteil fest, zwischen 1 % und 20 %, und bestimmt, wohin das AVAX geht:

- **Burn:** dauerhaft aus dem Angebot entfernt.
- **Stake:** über Liquid Staking gestakt, was das Primary Network mit absichert.
- **Lock:** für 1, 2 oder 4 Jahre in einem Timelock gehalten.
- **Treasury:** an eine Treasury gesendet, die von der Governance verwaltet wird.

Die Teilnahme ist freiwillig. CLVAP nutzt nur die native Interoperabilität von Avalanche: ICM, Teleporter und ICTT.

## So funktioniert es

Eine CLVAP-Integration besteht aus drei Teilen:

- **Accrual Module (auf der L1):** behält den vereinbarten Anteil jeder Einnahme und sendet den Rest an die Treasury der L1.
- **CLVAP Receiver (auf der C-Chain):** prüft jede Lieferung und teilt das AVAX auf Burn, Stake, Lock und Treasury auf.
- **Contribution Registry (auf der C-Chain):** erfasst jeden Beitrag. Andere Verträge und Apps können es lesen.

Eine Zahlung durchläuft vier Schritte:

1. Das Accrual Module behält `rateBps` jeder Einnahme ein.
2. Es tauscht die einbehaltenen Token in AVAX, über einen freigegebenen DEX-Adapter oder eine Dutch Auction, die Solver ausführen.
3. Jeder kann `flush()` aufrufen. Das sendet das AVAX und seine Routing-Anweisungen in einem einzigen ICTT `sendAndCall` an die C-Chain.
4. Der Receiver prüft die Lieferung und teilt das AVAX in einer Transaktion auf, und das Register erfasst sie.

## Sicherheitsmodell

- **Beträge:** Der Receiver zählt das AVAX, das tatsächlich ankommt (`msg.value` vom vertrauenswürdigen ICTT-Token-Home). Einem Betrag, der in einer Nachricht steht, vertraut er nie.
- **Absenderprüfung:** Quell-Chain, sendendes Modul und Token-Transferrer müssen registriert sein. ICM belegt die Herkunft einer Nachricht mit BLS-Signaturen der Validatoren der L1.
- **Ratenänderungen:** Raten müssen zwischen 1 % und 20 % liegen. Eine Änderung wartet sieben Tage in einem On-Chain-Timelock und wird per Teleporter an die C-Chain gemeldet.
- **Abgelehnte Lieferungen:** Lehnt der Receiver eine Lieferung ab, geht das AVAX an die CLVAP-Treasury und zählt nicht als Beitrag.

## Nächste Schritte

| Sie sind… | Hier starten |
|---|---|
| Dabei, das Protokoll zu bewerten | [Architektur](/docs/architecture) · [Sicherheit](/docs/security) |
| Ein L1-Team | [Integrationsleitfaden](/docs/integration) · [Integrations-Builder](/integrate) |
| Entwickler | [Schnellstart](/docs/quickstart) · [Contract-Referenz](/docs/contracts) |
| Für das Deployment zuständig | [Mainnet-Deployment](/docs/deployment) · [Governance](/docs/governance) |

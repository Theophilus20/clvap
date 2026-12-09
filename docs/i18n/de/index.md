---
title: Einführung
order: 1
---
# Einführung

CLVAP, das **Cross-L1 Value Accrual Protocol** (Protokoll zur L1-übergreifenden Wertakkumulation), ermöglicht jeder souveränen Avalanche-L1, einen per Governance festgelegten Anteil ihrer Einnahmen an AVAX-Ziele im Primary Network zu leiten: **Burn**, **Stake**, **Lock** oder **Treasury**.

Avalanche skaliert horizontal. Jede L1 kann ihren eigenen Gas-Token verwenden, sodass die wirtschaftliche Aktivität auf einer L1 enorm wachsen kann, ohne nennenswerte Nachfrage nach AVAX zu erzeugen. CLVAP schließt diese Lücke mit einem einzigen, freiwilligen Protokoll aus nativen Avalanche-Bausteinen.

> L1-Wachstum wird zu AVAX-Knappheit: messbar, on-chain und komponierbar.

## So funktioniert es in einem Absatz

Ein **Accrual-Modul** auf der L1 behält `rateBps` jedes Einnahmenstroms ein und leitet den Rest an die Treasury der L1 weiter. Akkumulierte Token werden über freigegebene DEX-Adapter oder über Dutch-Auction-Intents, die Solver ausführen, in AVAX konvertiert. Anschließend sendet ein erlaubnisfreies `flush()` dieses AVAX **zusammen mit** seiner Routing-Payload in einem einzigen ICTT `sendAndCall` an die C-Chain. Der **CLVAP-Receiver** authentifiziert die Lieferung und teilt sie atomar auf die Ziele auf, und das **Beitragsregister** erfasst sie mit Replay-Schutz und gleitenden Zeitfenstern.

## Warum das Design Vertrauen minimiert

- **Beträge werden geliefert, nicht gemeldet.** Der Receiver verbucht den `msg.value`, den das vertrauenswürdige ICTT-Token-Home freigibt, niemals eine Zahl in einer Nachricht.
- **Die Authentifizierung stammt aus nativen Bausteinen.** Quell-Chain, Ursprungsmodul und Token-Transferrer werden gegen das Register geprüft, und ICM bestätigt sie mit BLS-Signaturen der Validatoren der L1.
- **Änderungen sind glaubwürdig.** Accrual-Raten bleiben innerhalb unveränderlicher Grenzen (1–20 %), Änderungen warten einen siebentägigen On-Chain-Timelock ab, und jede Änderung wird per Teleporter an die C-Chain gemeldet.
- **Wert geht nie verloren.** Eine abgelehnte Lieferung fällt an die CLVAP-Treasury zurück, ohne verbucht zu werden.

## Nächste Schritte

| Sie sind… | Hier starten |
|---|---|
| Dabei, das Protokoll zu bewerten | [Architektur](/docs/architecture) · [Sicherheit](/docs/security) |
| Ein L1-Team | [Integrationsleitfaden](/docs/integration) · [Integrations-Builder](/integrate) |
| Entwickler | [Schnellstart](/docs/quickstart) · [Contract-Referenz](/docs/contracts) |
| Für das Deployment zuständig | [Mainnet-Deployment](/docs/deployment) · [Governance](/docs/governance) |

---
title: Governance
order: 8
---
# Governance

## Rollen

| Rolle | Inhaber | Darf |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | CLVAPTimelock | Rollen vergeben, Executoren setzen, den Preis-Feed setzen |
| `GOVERNOR_ROLE` (Register) | CLVAPTimelock | L1s registrieren, aktualisieren und aussetzen |
| `GUARDIAN_ROLE` (Receiver) | CLVAP-Multisig | Nur pausieren. Fortsetzen erfordert den Timelock |
| `WRITER_ROLE` (Register) | CLVAPReceiver | Beiträge und Konfigurationen erfassen |
| `CALLER_ROLE` (Router) | CLVAPReceiver | Allokationsaufteilungen ausführen |

Auf jeder L1 hält die Governance der L1 selbst die Admin-Rolle des Accrual-Moduls. CLVAP hat **keinerlei** Macht über das Modul einer L1.

## Ablauf

1. Der Multisig schlägt dem Timelock mit `schedule` / `scheduleBatch` eine Aktion vor.
2. Die Aktion wird nach `minDelay` ausführbar (zwei Tage im Mainnet).
3. Der Multisig führt sie aus. Jeder kann die `CallScheduled`-Events des Timelocks beobachten und während der Verzögerung reagieren.

## Schrittweise Dezentralisierung

Registerdaten, also Beitragswerte, können künftig Governance-Gewicht oder Anreizprogramme speisen. Beitragsgewichtete Governance steht auf der Roadmap (Spezifikation §9, Phase 4).

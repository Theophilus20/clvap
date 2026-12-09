---
title: Gouvernance
order: 8
---
# Gouvernance

## Rôles

| Rôle | Détenteur | Peut |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | CLVAPTimelock | Attribuer des rôles, définir les exécuteurs, définir le flux de prix |
| `GOVERNOR_ROLE` (registre) | CLVAPTimelock | Enregistrer, mettre à jour et suspendre des L1 |
| `GUARDIAN_ROLE` (récepteur) | Multisig CLVAP | Uniquement mettre en pause. La reprise exige le timelock |
| `WRITER_ROLE` (registre) | CLVAPReceiver | Enregistrer contributions et configurations |
| `CALLER_ROLE` (routeur) | CLVAPReceiver | Exécuter les répartitions |

Sur chaque L1, la gouvernance du L1 détient le rôle d’administrateur du module d’accumulation. CLVAP n’a **aucun** pouvoir sur le module d’un L1.

## Processus

1. Le multisig propose une action au timelock avec `schedule` / `scheduleBatch`.
2. L’action devient exécutable après `minDelay` (deux jours sur le mainnet).
3. Le multisig l’exécute. N’importe qui peut surveiller les événements `CallScheduled` du timelock et réagir pendant le délai.

## Décentralisation progressive

Les données du registre, c’est-à-dire les scores de contribution, pourront alimenter un futur poids de gouvernance ou des programmes d’incitation. Une gouvernance pondérée par les contributions figure sur la feuille de route (spécification §9, phase 4).

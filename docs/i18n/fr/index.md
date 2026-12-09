---
title: Introduction
order: 1
---
# Introduction

CLVAP, le **Cross-L1 Value Accrual Protocol** (protocole d’accumulation de valeur inter-L1), permet à tout L1 souverain d’Avalanche d’envoyer une part de ses revenus, fixée par sa gouvernance, vers des destinations AVAX sur le réseau principal : **burn**, **staking**, **verrouillage** ou **trésorerie**.

Avalanche se déploie horizontalement. Chaque L1 peut utiliser son propre jeton de gas : l’activité économique d’un L1 peut donc croître énormément sans presque rien demander à l’AVAX. CLVAP comble cet écart avec un seul protocole volontaire, construit sur les briques natives d’Avalanche.

> La croissance des L1 devient la rareté de l’AVAX : mesurable, on-chain et composable.

## Le fonctionnement en un paragraphe

Un **module d’accumulation** sur le L1 conserve `rateBps` de chaque flux de revenus et envoie le reste à la trésorerie du L1. Les jetons accumulés sont convertis en AVAX via des adaptateurs DEX autorisés ou des intentions en enchère hollandaise exécutées par des solveurs. Ensuite, un `flush()` sans permission envoie cet AVAX **avec** sa charge utile de routage vers la C-Chain, dans un seul ICTT `sendAndCall`. Le **récepteur CLVAP** authentifie la livraison et la répartit de façon atomique entre les destinations, et le **registre des contributions** l’enregistre avec une protection contre le rejeu et des fenêtres glissantes.

## Pourquoi la conception minimise la confiance

- **Les montants sont livrés, pas déclarés.** Le récepteur crédite le `msg.value` libéré par la home de jeton ICTT de confiance, jamais un chiffre contenu dans un message.
- **L’authentification repose sur des briques natives.** La chaîne source, le module d’origine et l’émetteur du jeton sont vérifiés auprès du registre, et ICM les atteste avec les signatures BLS des validateurs du L1.
- **Les changements sont crédibles.** Les taux d’accumulation restent dans des limites immuables (1–20 %), les changements attendent un timelock on-chain de sept jours, et chacun est annoncé à la C-Chain via Teleporter.
- **La valeur n’est jamais perdue.** Une livraison rejetée repart vers la trésorerie CLVAP, sans être créditée.

## Pour aller plus loin

| Vous êtes… | Commencez ici |
|---|---|
| En train d’évaluer le protocole | [Architecture](/docs/architecture) · [Sécurité](/docs/security) |
| Une équipe L1 | [Guide d’intégration](/docs/integration) · [Assistant d’intégration](/integrate) |
| Développeur | [Démarrage rapide](/docs/quickstart) · [Référence des contrats](/docs/contracts) |
| Chargé du déploiement | [Déploiement sur le mainnet](/docs/deployment) · [Gouvernance](/docs/governance) |

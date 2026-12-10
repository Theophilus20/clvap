---
title: Introduction
order: 1
---
# Introduction

CLVAP (Cross-L1 Value Accrual Protocol) est un ensemble de contrats intelligents qui envoie une part des revenus d’un L1 Avalanche vers l’AVAX.

Chaque L1 Avalanche peut utiliser son propre jeton de gas : on peut donc utiliser un L1 sans jamais détenir d’AVAX. CLVAP permet à un L1 de reverser une partie de ses revenus à l’AVAX. La gouvernance du L1 choisit la part, de 1 % à 20 %, et la destination de l’AVAX :

- **Burn :** retiré définitivement de l’offre.
- **Staking :** staké via le staking liquide, ce qui contribue à sécuriser le réseau principal.
- **Verrouillage :** conservé dans un timelock pendant 1, 2 ou 4 ans.
- **Trésorerie :** envoyé à une trésorerie contrôlée par la gouvernance.

L’adhésion est facultative. CLVAP n’utilise que l’interopérabilité native d’Avalanche : ICM, Teleporter et ICTT.

## Fonctionnement

Une intégration CLVAP comporte trois parties :

- **Accrual Module (sur le L1) :** conserve la part convenue de chaque revenu et envoie le reste à la trésorerie du L1.
- **CLVAP Receiver (sur la C-Chain) :** vérifie chaque livraison et répartit l’AVAX entre burn, staking, verrouillage et trésorerie.
- **Contribution Registry (sur la C-Chain) :** enregistre chaque contribution. D’autres contrats et applications peuvent le lire.

Un paiement passe par quatre étapes :

1. L’Accrual Module conserve `rateBps` de chaque revenu.
2. Il convertit les jetons conservés en AVAX, via un adaptateur DEX autorisé ou une enchère hollandaise exécutée par des solveurs.
3. N’importe qui peut appeler `flush()`, qui envoie l’AVAX et ses instructions de routage vers la C-Chain en un seul ICTT `sendAndCall`.
4. Le récepteur vérifie la livraison et répartit l’AVAX en une seule transaction, puis le registre l’enregistre.

## Modèle de sécurité

- **Montants :** Le récepteur compte l’AVAX qu’il reçoit réellement (`msg.value` libéré par la home de jeton ICTT de confiance). Il ne se fie jamais à un montant écrit dans un message.
- **Vérification de l’expéditeur :** La chaîne source, le module émetteur et l’émetteur du jeton doivent être enregistrés. ICM prouve l’origine d’un message grâce aux signatures BLS des validateurs du L1.
- **Changements de taux :** Les taux doivent rester entre 1 % et 20 %. Un changement attend sept jours dans un timelock on-chain et est annoncé à la C-Chain via Teleporter.
- **Livraisons refusées :** Si le récepteur refuse une livraison, l’AVAX va à la trésorerie CLVAP et n’est pas compté comme contribution.

## Pour aller plus loin

| Vous êtes… | Commencez ici |
|---|---|
| En train d’évaluer le protocole | [Architecture](/docs/architecture) · [Sécurité](/docs/security) |
| Une équipe L1 | [Guide d’intégration](/docs/integration) · [Assistant d’intégration](/integrate) |
| Développeur | [Démarrage rapide](/docs/quickstart) · [Référence des contrats](/docs/contracts) |
| Chargé du déploiement | [Déploiement sur le mainnet](/docs/deployment) · [Gouvernance](/docs/governance) |

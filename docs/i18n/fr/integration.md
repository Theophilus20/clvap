---
title: Guide d’intégration
order: 5
---
# Guide d’intégration

Ce guide s’adresse aux équipes L1. CLVAP ne vous demande jamais de changer de jeton de gas ni de renoncer à votre souveraineté : vous choisissez la part de revenus à envoyer et sa destination.

## Prérequis

- Un L1 EVM (Subnet-EVM) sur lequel **Teleporter** est déployé. Il se trouve à la même adresse sur toutes les chaînes.
- Un **remote AVAX ICTT** sur votre L1 (`ERC20TokenRemote`) associé à un **NativeTokenHome** AVAX sur la C-Chain.
- Une version wrappée de votre jeton de gas (style WETH9).
- Un contrat de gouvernance comme administrateur, idéalement un `TimelockController` derrière un Safe.

## 1. Déployer le module d’accumulation

Utilisez l’[assistant d’intégration](/integrate) pour choisir un taux et une stratégie, puis déployez avec le script de production :

```bash
L1_RPC_URL=https://your-l1/rpc DEPLOYER_KEY=0x… \
L1_NAME=MyL1 L1_ADMIN=0xTimelock L1_TREASURY=0xTreasury KEEPER=0xKeeper \
AVAX_REMOTE=0x… WRAPPED_NATIVE=0x… C_CHAIN_TOKEN_HOME=0x… \
CLVAP_RECEIVER=0x… CLVAP_FALLBACK=0x… RATE_BPS=1000 SPLIT=10000,0,0,0 \
npx hardhat run scripts/deploy-l1.ts --network l1
```

La vérification préalable lit l’ID de blockchain Avalanche depuis le précompilé Warp et contrôle que chaque dépendance existe. Elle lance ensuite le transfert d’administration en deux étapes vers votre timelock.

## 2. Diriger les revenus

Faites pointer les frais de bloc vers le module avec le précompilé **RewardManager** de Subnet-EVM :

```solidity
IRewardManager(0x0200000000000000000000000000000000000004).setRewardAddress(accrualModule);
```

Les revenus applicatifs peuvent être poussés avec `deposit()` ou transférés directement puis comptabilisés avec `sync()`.

## 3. S’enregistrer sur la C-Chain

La gouvernance CLVAP enregistre votre ID de blockchain, votre module et votre remote AVAX via son timelock. `deploy-l1.ts` écrit un lot prêt à signer dans `deployments/l1-<name>.json`. Une fois enregistré, appelez `announceConfig()` pour que votre taux actuel figure dans le journal authentifié du registre.

## 4. Exploiter

- Les **keepers** convertissent les jetons accumulés via des adaptateurs autorisés, ou ouvrent des enchères hollandaises pour les jetons peu liquides.
- **N’importe qui** peut appeler `flush()` dès que ≥ `flushThreshold` AVAX sont accumulés ou que `maxFlushInterval` est écoulé.
- Les **frais de relais**, si votre relais en demande, sont payés sur chaque envoi via `relayerFee` (le `primaryFee` d’ICTT) et ne sont jamais crédités comme contribution.

## Choisir un taux et une stratégie

| Objectif | Stratégie conseillée |
|---|---|
| Rareté maximale de l’AVAX | `BURN` 100 % |
| Sécurité du réseau et rendement | `STAKE` 100 % (sAVAX détenu par le protocole) |
| Rareté avec option de sortie | `TIMELOCK` sur 2 ou 4 ans |
| Équilibré | `HYBRID` 60 / 20 / 20 / 0 |

Les taux doivent être compris entre 1 % et 20 %. Les changements attendent au moins sept jours avant de s’appliquer, afin que votre communauté et l’écosystème puissent les voir venir.

---
title: Référence des contrats
order: 4
---
# Référence des contrats

Solidity 0.8.28, OpenZeppelin 5, compilé via IR. Chaque contrat doté d’un administrateur utilise `AccessControlDefaultAdminRules` : le transfert d’administration se fait en deux étapes avec un délai de deux jours.

## Contrats L1

### AccrualModule

| Fonction | Accès | Rôle |
|---|---|---|
| `deposit(token, amount)` | tout le monde | Pousser des revenus ERC20 (compatible avec les jetons à frais de transfert) |
| `depositNative()` | tout le monde | Pousser des revenus natifs (wrappés) |
| `harvestNative()` | tout le monde | Comptabiliser les frais crédités par `RewardManager` |
| `sync(token)` | tout le monde | Comptabiliser les jetons transférés directement |
| `proposeConfig(rate, split, tier)` | admin | Programmer un changement ; effectif après `configDelay` (≥ 7 jours) |
| `executeConfig()` | tout le monde | Appliquer un changement arrivé à échéance et l’annoncer via Teleporter |
| `convert(token, amountIn, adapter, minOut, deadline, data)` | keeper | Swapper via un adaptateur autorisé |
| `openAuction(token, amountIn, startOut, endOut, duration)` | keeper | Placer des jetons sous séquestre dans une enchère hollandaise |
| `fill(id, amountIn, maxAvaxIn)` | tout le monde | Exécution par un solveur, partielle possible |
| `closeAuction(id)` | keeper / tout le monde après expiration | Restituer le séquestre non exécuté |
| `flush()` | tout le monde | Envoyer l’AVAX accumulé à la C-Chain dès qu’un seuil ou un intervalle est atteint |
| `pause()` / `unpause()` | gardien / admin | Arrêt d’urgence des conversions et des envois |

### UniswapV2Adapter

Un adaptateur sans état pour tout AMM de type V2. `data = abi.encode(address[] path, uint256 deadline)`.

## Contrats C-Chain

### CLVAPReceiver

Implémente `INativeSendAndCallReceiver.receiveTokens` (ICTT) et `ITeleporterReceiver.receiveTeleporterMessage` (ICM). Si l’authentification échoue, il annule, et ICTT envoie alors l’AVAX au `fallbackRecipient` du flush.

### StrategyRouter

`execute(sourceChainId, packedSplit, lockTier)` ne peut être appelée que par les détenteurs de `CALLER_ROLE`, c’est-à-dire le récepteur. Elle renvoie les montants exacts par destination.

### Exécuteurs

| Contrat | Comportement |
|---|---|
| `BurnExecutor` | Transfère l’AVAX vers `0x0100000000000000000000000000000000000000`, le trou noir de la C-Chain, via un incinérateur autodestructeur. Si ce chemin échoue un jour, il brûle vers l’adresse sans clé `0x…dEaD` au lieu d’annuler |
| `StakeExecutor` | `submit()` vers le staking liquide (sAVAX sur le mainnet). Il n’existe aucun chemin de retrait : le stake appartient définitivement au protocole. Si le staking est en pause, l’AVAX est conservé en `pendingStake` et n’importe qui peut appeler `stakePending(sourceChainId)` plus tard |
| `TimelockExecutor` | Verrous de 1, 2 ou 4 ans par contribution. `release(id)` est sans permission après échéance |
| `TreasuryExecutor` | Transfère vers la trésorerie gouvernée |

### ContributionRegistry

Le registre on-chain de toutes les contributions. `recordContribution` et `recordConfig` sont réservées à `WRITER_ROLE`, c’est-à-dire le récepteur. Les récepteurs peuvent être remplacés sans perte d’historique.

## Format des messages

```solidity
struct Contribution {
    uint64 nonce; uint64 timestamp; uint64 split; uint8 lockTier;
    uint32 conversions; bytes32 conversionDigest;
}
// payload = abi.encode(uint8 version = 1, uint8 kind = 1, Contribution)
```

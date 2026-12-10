---
title: Architecture
order: 3
---
# Architecture

CLVAP se compose de deux parties reliées par la couche d’interopérabilité native d’Avalanche.

```text
 AVALANCHE L1                                         AVALANCHE C-CHAIN
 ┌───────────────────────────────────────┐            ┌────────────────────────────────────────┐
 │ revenue ─▶ AccrualModule               │            │ NativeTokenHome                         │
 │   gas fees │ rateBps ─▶ CLVAP           │            │   └─receiveTokens{value}─▶ Receiver    │
 │   app rev  │ rest    ─▶ L1 treasury     │            │        └─▶ StrategyRouter ─┬─▶ Burn    │
 │   MEV      ▼                            │            │                            ├─▶ Stake   │
 │   convert: adapter │ Dutch auction     │            │                            ├─▶ Lock    │
 │   flush() ── ICTT sendAndCall ────────────────────────▶ (AVAX + payload)          └─▶ Treasury│
 │   config  ── Teleporter ──────────────────────────────▶ rate log ─▶ Registry               │
 └───────────────────────────────────────┘            └────────────────────────────────────────┘
```

## Cycle de vie d’une contribution

1. **Capter.** Les revenus arrivent sous forme de frais natifs (le `RewardManager` de Subnet-EVM pointant vers le module), d’ERC20 poussés ou synchronisés, ou d’une part de MEV. Le module conserve `rateBps` et envoie le reste à la trésorerie du L1 dans la même transaction.
2. **Convertir.** Les keepers swappent via des adaptateurs autorisés, protégés contre le slippage par la variation de solde du module. Sinon, une intention en enchère hollandaise voit son prix baisser linéairement, et n’importe quel solveur peut l’exécuter, en partie ou en totalité.
3. **S’engager.** Chaque conversion prolonge une chaîne de hachage : `digest = keccak(prev, chainid, tokenIn, amountIn, avaxOut, venue, block)`.
4. **Transporter.** `flush()` est sans permission dès qu’un seuil ou un intervalle est atteint. Il appelle ICTT `sendAndCall`, qui brûle le remote AVAX sur le L1. Le `NativeTokenHome` de la C-Chain libère ensuite l’AVAX natif vers le récepteur avec la charge utile.
5. **Authentifier.** Le récepteur vérifie quatre points : une home de jeton de confiance, un `sourceBlockchainID` enregistré et actif, le module enregistré comme `originSenderAddress`, et le remote AVAX enregistré comme `originTokenTransferrerAddress`.
6. **Exécuter.** Le routeur répartit selon le vecteur d’allocation. Le burn part vers le trou noir coreth `0x0100…0000`, le staking émet du sAVAX détenu par le protocole, le verrouillage conserve l’AVAX 1, 2 ou 4 ans, et la trésorerie transfère à la gouvernance.
7. **Enregistrer.** Le registre stocke un nullifier de nonce, l’AVAX et l’USD cumulés, les totaux par destination, des fenêtres quotidiennes en tampon circulaire et un journal des taux authentifié par ICM.

## Les stratégies sont des vecteurs d’allocation

Chaque stratégie est un vecteur `(burn, stake, lock, treasury)` en points de base dont la somme vaut 10 000, empaqueté dans un `uint64` avec le taux. `BURN`, `STAKE`, `TIMELOCK` et `TREASURY` sont des vecteurs purs, et `HYBRID` désigne n’importe quel mélange. Le routeur attribue le reliquat d’arrondi à la destination la plus lourde, si bien que `burned + staked + locked + treasury == msg.value` est toujours vrai. Les tests de fuzz et d’invariants vérifient cette propriété.

## Couche de données

Le registre conserve un tampon circulaire quotidien de 384 emplacements par L1, plus un pour tout l’écosystème. Cela permet des écritures en O(1) et des vues lisibles par n’importe quel contrat :

| Vue | Renvoie |
|---|---|
| `stats(id)` | AVAX / USD cumulés, totaux par destination, nombre de contributions |
| `windowTotals(id, days)` | totaux glissants sur 1 à 365 jours |
| `dailySeries(id, days)` | séries quotidiennes prêtes pour les graphiques |
| `leaderboard(days, limit)` | classement, `days = 0` pour le cumul |
| `configHistory(id)` | journal des taux et stratégies authentifié par ICM |
| `standings(days, offset, count)` | classement non trié par pages, pour les très grands registres |

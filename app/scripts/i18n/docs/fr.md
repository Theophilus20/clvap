=== index.md ===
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

=== quickstart.md ===
---
title: Démarrage rapide
order: 2
---
# Démarrage rapide

Faites tourner l’ensemble du protocole en local en cinq minutes environ : contrats, tests, une économie multi-L1 simulée, et ce tableau de bord lisant des données on-chain en direct.

## Prérequis

- Node.js 22 ou plus récent
- Git

## 1. Installer et tester

```bash
cd contracts
npm install
npm test
```

La suite comprend 63 tests : unitaires, de bout en bout, adverses, fuzz et d’invariants, plus un test de gas qui fixe le coût maximal du récepteur à environ 907k de gas.

## 2. Lancer le tableau de bord

```bash
cd app
npm install
npm run dev        # http://localhost:5180
```

Le tableau de bord s’ouvre en mode **Simulation** : un modèle déterministe de 12 L1 fictifs utilisant CLVAP.

## 3. Passer en direct sur une chaîne locale

```bash
cd contracts
npx hardhat node                                              # terminal 1
npx hardhat run scripts/deploy-local.ts --network localhost   # terminal 2
```

Le script déploie le cœur C-Chain et trois modules d’accumulation L1 sur une même EVM locale, puis fait circuler 45 jours de contributions par le vrai chemin **ICTT → récepteur → routeur → registre**. Il écrit `app/public/deployment.local.json`, et le badge de l’en-tête passe à **Chain 31337**.

> En local, les points d’accès ICM et ICTT sont simulés, car Teleporter et ICTT exigent de vrais ensembles de validateurs. La répétition sur fork décrite dans [Déploiement sur le mainnet](/docs/deployment) utilise le vrai flux Chainlink, le vrai sAVAX et l’état réel de la C-Chain.

## 4. Support en production

```bash
cd app
npm run build
SUPPORT_SECRET=<random-32-bytes> SUPPORT_EMAIL_TO=<team inbox> SUPPORT_EMAIL_FROM=<support@your-domain> RESEND_API_KEY=<key> npm start   # :8080
```

`server/serve.ts` sert le site et le point d’accès `/api/support` protégé contre les bots. Les tickets sont envoyés par e-mail à la boîte de l’équipe (via Resend depuis votre propre domaine, ou tout serveur SMTP comme Gmail) et peuvent aussi partir vers un webhook Slack ou Discord. L’adresse de l’équipe reste dans la configuration du serveur et n’apparaît jamais sur le site. Sur Vercel, le même point d’accès tourne en fonctions serverless (voir le README). Définissez `TURNSTILE_SECRET` et `VITE_TURNSTILE_SITE_KEY` pour ajouter Cloudflare Turnstile à la preuve de travail intégrée.

## 5. Répéter un déploiement sur le mainnet

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

Cette commande forke le mainnet Avalanche en direct et exécute le déploiement de production de bout en bout : vérifications préalables sur les vrais contrats, transfert au timelock, et un test de fumée qui brûle, stake et valorise de l’AVAX via les intégrations réelles.

=== architecture.md ===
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

=== contracts.md ===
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

=== integration.md ===
---
title: Guide d’intégration
order: 5
---
# Guide d’intégration

Ce guide s’adresse aux équipes L1. Vous gardez votre jeton de gas et votre gouvernance. Vous choisissez la part de revenus à envoyer et sa destination.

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
| Réduire durablement l’offre d’AVAX | `BURN` 100 % |
| Sécurité du réseau et rendement | `STAKE` 100 % (sAVAX détenu par le protocole) |
| Retirer de l’AVAX de la circulation pour une durée fixe | `TIMELOCK` sur 2 ou 4 ans |
| Équilibré | `HYBRID` 60 / 20 / 20 / 0 |

Les taux doivent être compris entre 1 % et 20 %. Les changements attendent au moins sept jours avant de s’appliquer, afin que votre communauté et l’écosystème puissent les voir venir.

=== deployment.md ===
---
title: Déploiement sur le mainnet
order: 6
---
# Déploiement sur le mainnet

Les scripts de production sont conçus pour qu’une erreur échoue **avant** tout déploiement, et pour que le déployeur ne conserve aucun pouvoir **après**.

## Dépendances mainnet vérifiées

Chacune a été lue sur les chaînes en direct et est revérifiée on-chain par la vérification préalable :

| Dépendance | C-Chain Avalanche | Vérification effectuée |
|---|---|---|
| ID de blockchain de la C-Chain | `0x0427d4b2…3fd652` | précompilé Warp `getBlockchainID()` |
| TeleporterMessenger | `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` | bytecode présent |
| Chainlink AVAX / USD | `0x0A77230d17318075983913bC2145DB16C7366156` | `description() == "AVAX / USD"`, cycle récent |
| sAVAX (staking liquide) | `0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE` | `symbol() == "sAVAX"` |
| NativeTokenHome AVAX | fourni par chaque L1 | bytecode présent |

Sur Fuji, la vérification préalable contrôle l’ID de blockchain `0x7fc93d85…ac10d5`, la même adresse Teleporter et le flux AVAX / USD `0x5498BB86BC934c8D34FDA08E81D444153d0D06aD`.

## 1. Répéter sur un fork du mainnet

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

La répétition déploie tout sur un état forké du mainnet et fait passer une contribution hybride de 10 AVAX par le **vrai** flux Chainlink, le **vrai** sAVAX et le **vrai** trou noir. Elle effectue ensuite le transfert complet au timelock en se faisant passer pour le multisig, et échoue bruyamment si une étape dévie. Une exécution réussie ressemble à ceci :

```text
✔ Chainlink feed description         "AVAX / USD"
✔ Liquid staking token               0x2b2C…a4bE symbol "sAVAX"
✔ 10 AVAX contribution → burned 4 · sAVAX shares 2.309 · USD $56.82 (live Chainlink)
✔ every contract is administered by the timelock; deployer holds no roles
Rehearsal passed.
```

## 2. Déployer

```bash
AVALANCHE_RPC_URL=https://… DEPLOYER_KEY=0x… \
CLVAP_MULTISIG=0xYourSafe AVAX_TOKEN_HOMES=0xHome1,0xHome2 \
npx hardhat run scripts/deploy-cchain.ts --network avalanche
```

| Variable | Défaut | Signification |
|---|---|---|
| `CLVAP_MULTISIG` | obligatoire | Safe qui propose et exécute via le timelock |
| `AVAX_TOKEN_HOMES` | aucune | Homes ICTT de confiance, séparées par des virgules |
| `TIMELOCK_MIN_DELAY` | `172800` sur le mainnet | Délai du timelock en secondes ; sur le mainnet, la vérification préalable exige au moins un jour |
| `PRICE_FEED_MAX_AGE` | `90000` | Âge maximal accepté pour l’oracle |
| `CLVAP_TREASURY` | le timelock | Trésorerie et bénéficiaire des verrous |

## 3. Transférer l’administration

Le script lance `beginDefaultAdminTransfer(timelock)` sur chaque contrat et écrit deux fichiers Safe Transaction Builder :

- `deployments/avalanche-handoff-1-schedule.safe.json` : programmer `acceptDefaultAdminTransfer()` pour chaque contrat
- `deployments/avalanche-handoff-2-execute.safe.json` : l’exécuter après le délai

Une fois exécutés, le timelock administre tout, le multisig ne détient que le rôle de gardien (pause) et le déployeur ne détient plus rien.

## Liste de contrôle avant lancement

- [ ] Audit de sécurité indépendant terminé et constats résolus
- [ ] Répétition sur fork réussie sur le commit exact à déployer
- [ ] Signataires et seuil du multisig confirmés ; le multisig est un contrat
- [ ] Adresses NativeTokenHome AVAX confirmées avec chaque équipe L1
- [ ] Contrats vérifiés sur Snowtrace
- [ ] Surveillance active pour `ContributionReceived`, `PriceUnavailable`, `Paused` et les appels ICTT échoués
- [ ] Procédure d’incident validée : qui peut mettre en pause, et comment rapprocher les fonds de repli

=== security.md ===
---
title: Sécurité
order: 7
---
# Sécurité

> CLVAP a un niveau d’implémentation et a été largement testé, mais il **n’a pas encore fait l’objet d’un audit indépendant**. N’y faites pas transiter de montants importants avant la fin d’un audit.

## Audit interne

Une revue interne réalisée en décembre 2026 a combiné analyse statique, revue manuelle ligne par ligne, longues campagnes de fuzz et d’invariants, tests de charge et une répétition sur fork du mainnet. Chaque constat a été corrigé et couvert par un test de régression. Le rapport complet se trouve dans le dépôt, à `docs/audits/2026-12-internal-review.md`.

| ID | Constat | Gravité | Statut |
|---|---|---|---|
| CLV-01 | Le trou noir de la C-Chain rejette les transferts simples : les burns échoueraient sur le mainnet | Élevée | Corrigé |
| CLV-02 | Les burns dépendent de SELFDESTRUCT ; une future évolution de l’EVM pourrait les casser | Moyenne | Corrigé (repli `0x…dEaD`) |
| CLV-03 | Un protocole de staking en pause renvoyait des contributions entières à la trésorerie | Faible | Corrigé (`pendingStake`) |
| CLV-04 | On pouvait forcer des envois par intervalle même quand les frais de relais absorbaient l’essentiel | Faible | Corrigé (frais ≤ 10 %) |
| CLV-05 | La limite de débit de l’API de support pouvait être contournée avec un `X-Forwarded-For` falsifié | Moyenne | Corrigé (`TRUST_PROXY`) |
| CLV-06 | Absence de contrôle d’adresse nulle sur les setters de gouvernance | Faible | Corrigé |
| CLV-07 | Injection de mentions dans le webhook et en-têtes de sécurité manquants | Faible | Corrigé |
| CLV-08 | Limite de requêtes du support non appliquée en cas de requêtes simultanées ; l’absence de mesure de temps contournait le contrôle anti-bot | Moyenne | Corrigé |
| CLV-09 | Les classements du registre dépassaient les limites de gas des RPC publics vers 100 L1 | Moyenne | Corrigé |
| CLV-10 | Le staking différé perdait l’attribution des parts par L1 | Faible | Corrigé |
| CLV-11 | Des paramètres de déploiement invalides pouvaient laisser un déploiement partiel | Faible | Corrigé |
| CLV-12 | La Content Security Policy de production bloquait le script de thème et les polices intégrées | Faible | Corrigé |
| CLV-13 | Les pages chargées à la demande ne se rétablissaient pas après un échec de téléchargement | Faible | Corrigé |
| CLV-14 | Renforcement du serveur de production : compression, cache et réponses d’erreur | Info | Corrigé |
| CLV-15 | Accessibilité : contraste du texte, ancres de titres dans toutes les écritures, mise en page à 320 px | Info | Corrigé |
| CLV-16 | En hébergement serverless, la protection anti-rejeu et la limite de requêtes ne valaient que pour une seule instance | Moyenne | Corrigé |
| CLV-17 | Les limites de gas par défaut du pont faisaient échouer chaque flush sur le vrai pont ICTT | Moyenne | Corrigé |

## Modèle de menaces

| Menace | Atténuation | Statut |
|---|---|---|
| Fausse déclaration de contribution | Les montants sont le `msg.value` livré par la home ICTT de confiance, attesté par ICM, depuis le module et le remote enregistrés | Éliminé |
| Rejeu de messages | Teleporter ne livre chaque message qu’une fois, et le registre invalide en plus `(blockchainId, nonce)` de façon permanente | Atténué |
| MEV / sandwich à la conversion | Adaptateurs réservés aux keepers avec `minOut` vérifié sur la variation de solde ; enchères hollandaises avec concurrence entre solveurs | Atténué |
| Changement de taux malveillant | Limites immuables de 1–20 %, timelock d’au moins 7 jours et annonce via Teleporter | Atténué |
| Panne d’oracle | L’USD ne sert qu’à la comptabilité. Un flux obsolète enregistre 0 $ et ne bloque jamais la valeur | Contenu |
| Relais dans le désordre | La configuration ne s’applique que si son nonce est strictement plus récent ; les contributions ne dépendent pas de l’ordre | Atténué |
| La cible de burn refuse les transferts | Les burns passent par un incinérateur autodestructeur qui crédite le trou noir sans exécuter son code. Vérifié sur l’état réel du mainnet | Atténué |
| Compromission de la clé admin | Transfert d’administration en deux étapes avec délai de 2 jours, gouvernance par timelock et gardien limité à la pause | Atténué |
| Bug du récepteur | Les récepteurs se remplacent sans perte d’historique ; un récepteur en pause fait repartir les fonds vers la trésorerie via ICTT | Contenu |

## Invariants testés

La suite d’invariants enchaîne au hasard dépôts, conversions, envois, relais et sauts dans le temps, et vérifie après chaque étape que :

1. Chaque AVAX crédité dans le registre a atteint exactement une destination.
2. L’AVAX brûlé est égal à l’augmentation du solde du trou noir.
3. L’AVAX envoyé depuis le L1 est égal à l’AVAX crédité sur la C-Chain.
4. La comptabilité AVAX du module est égale à son solde réel de jetons.
5. La ventilation par destination est toujours égale au total cumulé.

## Découvert lors de la répétition sur fork du mainnet

Le trou noir de la C-Chain `0x0100…0000` contient un ancien bytecode qui **annule les transferts d’AVAX simples**. Sur une chaîne locale vide, un burn semble fonctionner. Sur le mainnet, chaque burn aurait échoué et serait reparti vers la trésorerie. `BurnExecutor` brûle désormais via un `Incinerator` à usage unique qui `selfdestruct` vers le trou noir. Cela crédite l’adresse sans exécuter son code. Un test de régression implante du code qui annule à l’adresse du trou noir pour prouver que les burns arrivent toujours.

## Analyse statique

Slither a analysé les 52 contrats pendant l’audit interne. Les 49 résultats ont tous été triés : les vrais problèmes ont été corrigés, les autres sont des faux positifs documentés (indexation du tampon circulaire signalée comme aléa faible, et mesure volontaire de variation de solde). Slither tourne aussi en CI sur chaque pull request.

## Signaler une vulnérabilité

Signalez-la en privé aux mainteneurs. N’ouvrez pas d’issue publique pour un problème de sécurité. Joignez les étapes de reproduction et le commit concerné.

=== governance.md ===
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

=== faq.md ===
---
title: FAQ
order: 9
---
# FAQ

### Mon L1 doit-il utiliser l’AVAX comme gas ?
Non. CLVAP est conçu pour les L1 qui ont leur propre jeton de gas. Vous envoyez une part de vos revenus, et vos utilisateurs ne touchent jamais à l’AVAX.

### CLVAP peut-il prendre plus que le taux configuré ?
Non. Le module conserve exactement `rateBps` et envoie le reste à votre trésorerie dans la même transaction. Les taux sont limités à 1–20 % par des paramètres de constructeur immuables.

### Et si le récepteur de la C-Chain est en panne ou en pause ?
ICTT livre l’AVAX au destinataire de repli du flush, la trésorerie CLVAP, et rien n’est crédité. Les fonds ne restent jamais bloqués sur un pont.

### Qui paie les relais ?
Votre module, si vous le souhaitez, via `relayerFee`, déduit de chaque envoi. Les frais ne sont jamais comptés comme contribution.

### Comment la valeur en USD est-elle calculée ?
Avec le flux Chainlink AVAX / USD de la C-Chain au moment de la réception. Si le flux est obsolète, le registre enregistre 0 $ pour cette contribution et l’AVAX continue de circuler.

### Les données du tableau de bord sont-elles réelles ?
En mode **Simulation**, il affiche un modèle déterministe avec des L1 fictifs. Connecté à une chaîne, il lit directement le `ContributionRegistry` déployé.

=== changelog.md ===
---
title: Journal des modifications
order: 10
---
# Journal des modifications

## v1.2.0 : audit interne

- **Corrigé :** les burns se replient vers l’adresse sans clé `0x…dEaD` si le chemin de l’incinérateur échoue un jour. Le stake est conservé en `pendingStake` tant que le staking liquide est en pause. Les envois par intervalle exigent des frais de relais inférieurs ou égaux à 10 %. Ajout de contrôles d’adresse nulle et de paramètres d’événement indexés.
- **API de support :** `X-Forwarded-For` n’est accepté que derrière un proxy (`TRUST_PROXY=1`), les mentions du webhook sont neutralisées, la mémoire de limitation de débit est bornée et une Content Security Policy est définie.
- **Échelle et accessibilité :** les fenêtres du registre lisent des compartiments hebdomadaires (une année coûte environ 64 lectures au lieu de 365), les classements trient en O(n log n) et `standings` pagine les très grands registres. Le staking différé est suivi par L1 : `stakePending` prend désormais l’identifiant de la chaîne source. L’application charge les pages et les langues de la documentation à la demande et respecte le contraste WCAG AA.
- **Documentation :** documentation complète dans les 9 langues, fichiers communautaires GitHub, CI avec tests, contrôles i18n et Slither.

## v1.1.0

- **Découverte sur le mainnet :** la répétition sur fork a montré que le vrai trou noir de la C-Chain rejette les transferts simples. Les burns passent désormais par un `Incinerator` autodestructeur, avec un test de régression.
- **Application :** 9 langues (English, 简体中文, 日本語, 한국어, Français, Español, Deutsch, Português, Русский) avec contrôle de complétude à la compilation. Support protégé contre les robots, navigation mobile et application installable (PWA) sur téléphone et ordinateur.
- **Contrats :** transfert d’administration en deux étapes avec délai sur chaque contrat (`AccessControlDefaultAdminRules`), prise en charge des frais de relais dans `flush()`, contrôles d’adresse nulle sur les setters des exécuteurs et contrat de gouvernance `CLVAPTimelock`.
- **Tests :** suite d’invariants (conservation entre destinations, trou noir, pont et comptabilité du module), test de gas du pire cas du récepteur, tests des frais de relais et du transfert d’administration.
- **Déploiement :** scripts de production C-Chain et L1 avec vérification préalable on-chain, lots de transfert Safe Transaction Builder et répétition sur fork du mainnet avec test de fumée en direct.
- **Application :** nouveau design system clair et sombre, identité Compound, système d’animation pixel et matrice de points, chargeur Unicode, pages docs, statut et mentions légales.

## v1.0.0

- Première implémentation de la spécification v1.1 : module d’accumulation, transport ICTT, récepteur, routeur, quatre exécuteurs et registre des contributions.

=== legal/terms.md ===
---
title: Conditions d’utilisation
---
# Conditions d’utilisation

_Dernière mise à jour : 8 décembre 2026_

Les présentes conditions régissent votre utilisation du site et du tableau de bord CLVAP (l’« Interface »). En utilisant l’Interface, vous les acceptez.

## 1. Ce qu’est l’Interface

L’Interface est une fenêtre en lecture seule sur les données publiques de blockchain et les smart contracts open source qui constituent le Cross-L1 Value Accrual Protocol (le « Protocole »). L’Interface ne détient aucun actif, n’exécute aucune transaction pour votre compte et ne vous donne le contrôle d’aucun contrat.

## 2. Aucun conseil

Rien sur l’Interface ne constitue un conseil financier, d’investissement, juridique ou fiscal. Les chiffres du mode Simulation proviennent d’un modèle utilisant des réseaux fictifs et ne sont donnés qu’à titre illustratif.

## 3. Logiciel open source

Les smart contracts du Protocole sont fournis sous licence MIT, « en l’état », sans garantie d’aucune sorte. Les smart contracts peuvent contenir des bugs, et vous interagissez avec eux à vos propres risques.

## 4. Vos responsabilités

Vous êtes responsable du respect des lois qui vous sont applicables, de la sécurité de vos propres clés et de la vérification de toute transaction avant de la signer.

## 5. Absence de garantie ; limitation de responsabilité

Dans toute la mesure permise par la loi, l’Interface et le Protocole sont fournis sans garantie, et les contributeurs ne sont responsables d’aucune perte découlant de leur utilisation.

## 6. Indépendance

CLVAP est un projet indépendant de l’écosystème. Il n’est ni affilié à Ava Labs, Inc. ou à l’Avalanche Foundation, ni approuvé ou exploité par elles. « Avalanche » et « AVAX » sont employés à titre descriptif.

## 7. Modifications

Nous pouvons mettre à jour ces conditions. Continuer à utiliser l’Interface après une mise à jour vaut acceptation des nouvelles conditions.

=== legal/privacy.md ===
---
title: Politique de confidentialité
---
# Politique de confidentialité

_Dernière mise à jour : 9 décembre 2026_

L’Interface CLVAP est conçue pour collecter le moins possible.

## Ce que nous ne collectons pas

- Aucun compte ni aucune signature de portefeuille
- Aucun cookie d’analyse, de publicité ou de pistage
- Aucune prise d’empreinte du navigateur

## Ce qui reste sur votre appareil

- La **préférence de thème** (`clvap-theme`) et la **préférence de langue** (`clvap-lang`) dans le stockage local de votre navigateur, utilisées uniquement pour mémoriser vos choix.

## Demandes de support

Si vous nous contactez via le formulaire de support, nous recevons le nom, l’adresse e-mail, le projet et le message que vous saisissez, ainsi que votre adresse IP pour la limitation de débit. Nous les utilisons uniquement pour répondre à votre demande et protéger le formulaire contre les abus. Les tickets sont envoyés sur le canal de support privé de l’équipe et conservés dans une boîte de réception dédiée.

## Requêtes réseau

Pour afficher les données, votre navigateur interroge un point d’accès RPC afin d’obtenir des données publiques de blockchain (en mode local, le nœud que vous exécutez). Ces fournisseurs peuvent journaliser les requêtes selon leurs propres règles. Les polices et le code sont servis avec l’Interface elle-même, sans CDN tiers.

## Modifications

Si cette politique change, nous mettrons à jour la date ci-dessus.

=== legal/risk.md ===
---
title: Avertissement sur les risques
---
# Avertissement sur les risques

_Dernière mise à jour : 8 décembre 2026_

Participer à CLVAP ou s’y fier comporte des risques. Lisez attentivement ce qui suit.

- **Risque lié aux smart contracts.** Les contrats peuvent contenir des vulnérabilités non découvertes. Tant qu’un audit indépendant n’est pas terminé, considérez le Protocole comme expérimental.
- **Risque d’interopérabilité.** CLVAP dépend d’Avalanche ICM, de Teleporter et d’ICTT. Une défaillance de ces systèmes ou des relais peut retarder ou réorienter les livraisons. Les livraisons rejetées repartent vers la trésorerie.
- **Risque lié à l’oracle.** Les chiffres en USD dépendent de Chainlink. Les données obsolètes sont enregistrées à 0 $ et n’affectent pas les flux de valeur.
- **Risque lié au staking liquide.** L’AVAX staké est détenu sous forme d’un jeton de staking liquide tiers (sAVAX sur le mainnet) et porte les risques de ce protocole.
- **Risque de gouvernance.** Un multisig compromis pourrait programmer des actions nuisibles. Le délai du timelock existe pour laisser à la communauté le temps de réagir.
- **Les burns sont irréversibles.** L’AVAX envoyé au trou noir de la C-Chain ne peut être récupéré par personne.
- **Risque réglementaire.** Le traitement juridique des transferts de valeur inter-chaînes varie selon les juridictions et peut évoluer.

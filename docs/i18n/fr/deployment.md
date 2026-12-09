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

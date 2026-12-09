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

La suite comprend 57 tests : unitaires, de bout en bout, adverses, fuzz et d’invariants, plus un test de gas qui fixe le coût maximal du récepteur à environ 907k de gas.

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

---
title: Schnellstart
order: 2
---
# Schnellstart

Betreiben Sie das komplette Protokoll in etwa fünf Minuten lokal: Contracts, Tests, eine simulierte Multi-L1-Wirtschaft und dieses Dashboard, das Live-On-Chain-Daten liest.

## Voraussetzungen

- Node.js 22 oder neuer
- Git

## 1. Installieren und testen

```bash
cd contracts
npm install
npm test
```

Die Suite umfasst 57 Tests: Unit-, End-to-End-, Angriffs-, Fuzz- und Invariantentests sowie einen Gas-Test, der die Worst-Case-Kosten des Receivers auf etwa 907k Gas festschreibt.

## 2. Dashboard starten

```bash
cd app
npm install
npm run dev        # http://localhost:5180
```

Das Dashboard startet im Modus **Simulation**: ein deterministisches Modell aus 12 fiktiven L1s, die CLVAP nutzen.

## 3. Live mit einer lokalen Chain

```bash
cd contracts
npx hardhat node                                              # terminal 1
npx hardhat run scripts/deploy-local.ts --network localhost   # terminal 2
```

Das Skript deployt den C-Chain-Kern und drei L1-Accrual-Module auf einer gemeinsamen lokalen EVM und leitet dann 45 Tage Beiträge über den echten Pfad **ICTT → Receiver → Router → Register**. Es schreibt `app/public/deployment.local.json`, und das Badge im Header wechselt zu **Chain 31337**.

> Lokal sind die ICM- und ICTT-Endpunkte Mocks, weil Teleporter und ICTT echte Validator-Sets benötigen. Die Fork-Generalprobe unter [Mainnet-Deployment](/docs/deployment) nutzt den echten Chainlink-Feed, echtes sAVAX und den echten C-Chain-Zustand.

## 4. Support im Produktivbetrieb

```bash
cd app
npm run build
SUPPORT_SECRET=<random-32-bytes> SUPPORT_EMAIL_TO=<team inbox> SUPPORT_EMAIL_FROM=<support@your-domain> RESEND_API_KEY=<key> npm start   # :8080
```

`server/serve.ts` liefert die Website und den gegen Bots geschützten Endpunkt `/api/support` aus. Tickets gehen per E-Mail an das Team-Postfach (über Resend von Ihrer eigenen Domain oder über einen beliebigen SMTP-Server wie Gmail) und können zusätzlich an einen Slack- oder Discord-Webhook gehen. Die Team-Adresse steht nur in der Serverkonfiguration und wird nie auf der Website angezeigt. Auf Vercel läuft derselbe Endpunkt als Serverless-Funktion (siehe README). Setzen Sie `TURNSTILE_SECRET` und `VITE_TURNSTILE_SITE_KEY`, um zusätzlich zum eingebauten Proof of Work Cloudflare Turnstile zu nutzen.

## 5. Ein Mainnet-Deployment proben

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

Damit wird das Live-Avalanche-Mainnet geforkt und das Produktiv-Deployment komplett durchgespielt: Vorabprüfungen gegen echte Contracts, Übergabe an den Timelock und ein Smoke-Test, der AVAX über die echten Integrationen verbrennt, stakt und bepreist.

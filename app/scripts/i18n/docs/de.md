=== index.md ===
---
title: Einführung
order: 1
---
# Einführung

CLVAP (Cross-L1 Value Accrual Protocol) ist eine Reihe von Smart Contracts, die einen Teil der Einnahmen einer Avalanche-L1 an AVAX weiterleitet.

Jede Avalanche-L1 kann ihren eigenen Gas-Token verwenden, sodass man eine L1 nutzen kann, ohne je AVAX zu halten. CLVAP gibt einer L1 die Möglichkeit, stattdessen einen Teil ihrer Einnahmen an AVAX weiterzugeben. Die Governance der L1 legt den Anteil fest, zwischen 1 % und 20 %, und bestimmt, wohin das AVAX geht:

- **Burn:** dauerhaft aus dem Angebot entfernt.
- **Stake:** über Liquid Staking gestakt, was das Primary Network mit absichert.
- **Lock:** für 1, 2 oder 4 Jahre in einem Timelock gehalten.
- **Treasury:** an eine Treasury gesendet, die von der Governance verwaltet wird.

Die Teilnahme ist freiwillig. CLVAP nutzt nur die native Interoperabilität von Avalanche: ICM, Teleporter und ICTT.

## So funktioniert es

Eine CLVAP-Integration besteht aus drei Teilen:

- **Accrual Module (auf der L1):** behält den vereinbarten Anteil jeder Einnahme und sendet den Rest an die Treasury der L1.
- **CLVAP Receiver (auf der C-Chain):** prüft jede Lieferung und teilt das AVAX auf Burn, Stake, Lock und Treasury auf.
- **Contribution Registry (auf der C-Chain):** erfasst jeden Beitrag. Andere Verträge und Apps können es lesen.

Eine Zahlung durchläuft vier Schritte:

1. Das Accrual Module behält `rateBps` jeder Einnahme ein.
2. Es tauscht die einbehaltenen Token in AVAX, über einen freigegebenen DEX-Adapter oder eine Dutch Auction, die Solver ausführen.
3. Jeder kann `flush()` aufrufen. Das sendet das AVAX und seine Routing-Anweisungen in einem einzigen ICTT `sendAndCall` an die C-Chain.
4. Der Receiver prüft die Lieferung und teilt das AVAX in einer Transaktion auf, und das Register erfasst sie.

## Sicherheitsmodell

- **Beträge:** Der Receiver zählt das AVAX, das tatsächlich ankommt (`msg.value` vom vertrauenswürdigen ICTT-Token-Home). Einem Betrag, der in einer Nachricht steht, vertraut er nie.
- **Absenderprüfung:** Quell-Chain, sendendes Modul und Token-Transferrer müssen registriert sein. ICM belegt die Herkunft einer Nachricht mit BLS-Signaturen der Validatoren der L1.
- **Ratenänderungen:** Raten müssen zwischen 1 % und 20 % liegen. Eine Änderung wartet sieben Tage in einem On-Chain-Timelock und wird per Teleporter an die C-Chain gemeldet.
- **Abgelehnte Lieferungen:** Lehnt der Receiver eine Lieferung ab, geht das AVAX an die CLVAP-Treasury und zählt nicht als Beitrag.

## Nächste Schritte

| Sie sind… | Hier starten |
|---|---|
| Dabei, das Protokoll zu bewerten | [Architektur](/docs/architecture) · [Sicherheit](/docs/security) |
| Ein L1-Team | [Integrationsleitfaden](/docs/integration) · [Integrations-Builder](/integrate) |
| Entwickler | [Schnellstart](/docs/quickstart) · [Contract-Referenz](/docs/contracts) |
| Für das Deployment zuständig | [Mainnet-Deployment](/docs/deployment) · [Governance](/docs/governance) |

=== quickstart.md ===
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

Die Suite umfasst 63 Tests: Unit-, End-to-End-, Angriffs-, Fuzz- und Invariantentests sowie einen Gas-Test, der die Worst-Case-Kosten des Receivers auf etwa 907k Gas festschreibt.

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

=== architecture.md ===
---
title: Architektur
order: 3
---
# Architektur

CLVAP besteht aus zwei Hälften, die über die native Interoperabilitätsschicht von Avalanche verbunden sind.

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

## Lebenszyklus eines Beitrags

1. **Erfassen.** Einnahmen kommen als native Gebühren (der `RewardManager` von Subnet-EVM zeigt auf das Modul), als gepushte oder synchronisierte ERC20s oder als MEV-Anteil an. Das Modul behält `rateBps` und leitet den Rest in derselben Transaktion an die Treasury der L1 weiter.
2. **Konvertieren.** Keeper swappen über freigegebene Adapter, abgesichert durch einen Slippage-Schutz auf das eigene Guthabendelta des Moduls. Alternativ fällt der Preis eines Dutch-Auction-Intents linear, und jeder Solver kann ihn ganz oder teilweise ausführen.
3. **Festschreiben.** Jede Konvertierung verlängert eine Hash-Kette: `digest = keccak(prev, chainid, tokenIn, amountIn, avaxOut, venue, block)`.
4. **Übertragen.** `flush()` ist erlaubnisfrei, sobald eine Schwelle oder ein Intervall erreicht ist. Es ruft ICTT `sendAndCall` auf, das den AVAX-Remote auf der L1 verbrennt. Danach gibt das `NativeTokenHome` der C-Chain natives AVAX zusammen mit der Payload an den Receiver frei.
5. **Authentifizieren.** Der Receiver prüft vier Dinge: ein vertrauenswürdiges Token-Home, eine registrierte und aktive `sourceBlockchainID`, das registrierte Modul als `originSenderAddress` und den registrierten AVAX-Remote als `originTokenTransferrerAddress`.
6. **Ausführen.** Der Router teilt nach dem Allokationsvektor auf. Burn sendet an das coreth-Blackhole `0x0100…0000`, Stake prägt protokolleigenes sAVAX, Lock hält AVAX 1, 2 oder 4 Jahre, und Treasury leitet an die Governance weiter.
7. **Erfassen im Register.** Das Register speichert einen Nonce-Nullifier, AVAX und USD gesamt, Summen je Ziel, tägliche Ringpuffer-Fenster und ein per ICM authentifiziertes Raten-Log.

## Strategien sind Allokationsvektoren

Jede Strategie ist ein `(burn, stake, lock, treasury)`-Vektor in Basispunkten mit der Summe 10.000, zusammen mit der Rate in ein `uint64` gepackt. `BURN`, `STAKE`, `TIMELOCK` und `TREASURY` sind reine Vektoren, `HYBRID` ist jede Mischung. Der Router weist Rundungsreste dem schwersten Ziel zu, sodass `burned + staked + locked + treasury == msg.value` immer gilt. Fuzz- und Invariantentests prüfen diese Eigenschaft.

## Datenschicht

Das Register hält pro L1 einen täglichen Ringpuffer mit 384 Plätzen, dazu einen für das gesamte Ökosystem. Das ergibt O(1)-Schreibvorgänge und Ansichten, die jeder Vertrag lesen kann:

| Ansicht | Liefert |
|---|---|
| `stats(id)` | AVAX / USD gesamt, Summen je Ziel, Anzahl der Beiträge |
| `windowTotals(id, days)` | gleitende Summen über 1–365 Tage |
| `dailySeries(id, days)` | diagrammfertige Tagesreihen |
| `leaderboard(days, limit)` | Rangliste, `days = 0` für den Gesamtzeitraum |
| `configHistory(id)` | per ICM authentifiziertes Raten- und Strategie-Log |
| `standings(days, offset, count)` | unsortierte Platzierungen seitenweise, für sehr große Register |

=== contracts.md ===
---
title: Contract-Referenz
order: 4
---
# Contract-Referenz

Solidity 0.8.28, OpenZeppelin 5, kompiliert via IR. Jeder Contract mit Admin nutzt `AccessControlDefaultAdminRules`, sodass Admin-Übergaben in zwei Schritten mit zwei Tagen Verzögerung erfolgen.

## L1-Contracts

### AccrualModule

| Funktion | Zugriff | Zweck |
|---|---|---|
| `deposit(token, amount)` | jeder | ERC20-Einnahmen pushen (sicher bei Token mit Transfergebühr) |
| `depositNative()` | jeder | Native Einnahmen pushen (werden gewrappt) |
| `harvestNative()` | jeder | Vom `RewardManager` gutgeschriebene Gebühren verbuchen |
| `sync(token)` | jeder | Direkt überwiesene Token verbuchen |
| `proposeConfig(rate, split, tier)` | Admin | Änderung einplanen; gilt nach `configDelay` (≥ 7 Tage) |
| `executeConfig()` | jeder | Fällige Änderung anwenden und per Teleporter melden |
| `convert(token, amountIn, adapter, minOut, deadline, data)` | Keeper | Über einen freigegebenen Adapter swappen |
| `openAuction(token, amountIn, startOut, endOut, duration)` | Keeper | Token in einer Dutch Auction hinterlegen |
| `fill(id, amountIn, maxAvaxIn)` | jeder | Ausführung durch einen Solver, auch teilweise |
| `closeAuction(id)` | Keeper / jeder nach Ablauf | Nicht ausgeführte Hinterlegung zurückgeben |
| `flush()` | jeder | Akkumuliertes AVAX an die C-Chain senden, sobald eine Schwelle oder ein Intervall erreicht ist |
| `pause()` / `unpause()` | Guardian / Admin | Notstopp für Konvertierungen und Sendungen |

### UniswapV2Adapter

Ein zustandsloser Adapter für jeden AMM im V2-Stil. `data = abi.encode(address[] path, uint256 deadline)`.

## C-Chain-Contracts

### CLVAPReceiver

Implementiert `INativeSendAndCallReceiver.receiveTokens` (ICTT) und `ITeleporterReceiver.receiveTeleporterMessage` (ICM). Scheitert die Authentifizierung, bricht er ab, und ICTT leitet das AVAX an den `fallbackRecipient` des Flush weiter.

### StrategyRouter

`execute(sourceChainId, packedSplit, lockTier)` kann nur von Inhabern der `CALLER_ROLE` aufgerufen werden, also dem Receiver. Die Funktion liefert die exakten Beträge je Ziel.

### Executoren

| Contract | Verhalten |
|---|---|
| `BurnExecutor` | Bewegt AVAX über einen sich selbst zerstörenden Incinerator nach `0x0100000000000000000000000000000000000000`, dem Blackhole der C-Chain. Falls dieser Pfad je versagt, verbrennt er an die schlüssellose Adresse `0x…dEaD`, statt abzubrechen |
| `StakeExecutor` | `submit()` in Liquid Staking (sAVAX im Mainnet). Es gibt keinen Auszahlungsweg, der Stake gehört dauerhaft dem Protokoll. Ist Staking pausiert, wird das AVAX als `pendingStake` gehalten, und jeder kann später `stakePending(sourceChainId)` aufrufen |
| `TimelockExecutor` | Sperren von 1, 2 oder 4 Jahren pro Beitrag. `release(id)` ist nach Fälligkeit erlaubnisfrei |
| `TreasuryExecutor` | Leitet an die verwaltete Treasury weiter |

### ContributionRegistry

Der On-Chain-Nachweis aller Beiträge. `recordContribution` und `recordConfig` sind auf `WRITER_ROLE` beschränkt, also den Receiver. Receiver lassen sich austauschen, ohne den Verlauf zu verlieren.

## Nachrichtenformat

```solidity
struct Contribution {
    uint64 nonce; uint64 timestamp; uint64 split; uint8 lockTier;
    uint32 conversions; bytes32 conversionDigest;
}
// payload = abi.encode(uint8 version = 1, uint8 kind = 1, Contribution)
```

=== integration.md ===
---
title: Integrationsleitfaden
order: 5
---
# Integrationsleitfaden

Dieser Leitfaden richtet sich an L1-Teams. Sie behalten Ihren Gas-Token und Ihre Governance. Sie bestimmen, welcher Anteil der Einnahmen wohin fließt.

## Voraussetzungen

- Eine EVM-L1 (Subnet-EVM) mit deploytem **Teleporter**. Er liegt auf jeder Chain an derselben Adresse.
- Ein **ICTT-AVAX-Remote** auf Ihrer L1 (`ERC20TokenRemote`), gekoppelt mit einem AVAX-**NativeTokenHome** auf der C-Chain.
- Eine gewrappte Version Ihres Gas-Tokens (im Stil von WETH9).
- Ein Governance-Contract als Admin, idealerweise ein `TimelockController` hinter einem Safe.

## 1. Accrual-Modul deployen

Wählen Sie im [Integrations-Builder](/integrate) eine Rate und Strategie und deployen Sie dann mit dem Produktivskript:

```bash
L1_RPC_URL=https://your-l1/rpc DEPLOYER_KEY=0x… \
L1_NAME=MyL1 L1_ADMIN=0xTimelock L1_TREASURY=0xTreasury KEEPER=0xKeeper \
AVAX_REMOTE=0x… WRAPPED_NATIVE=0x… C_CHAIN_TOKEN_HOME=0x… \
CLVAP_RECEIVER=0x… CLVAP_FALLBACK=0x… RATE_BPS=1000 SPLIT=10000,0,0,0 \
npx hardhat run scripts/deploy-l1.ts --network l1
```

Die Vorabprüfung liest Ihre Avalanche-Blockchain-ID aus dem Warp-Precompile und prüft, ob alle Abhängigkeiten existieren. Anschließend startet sie die zweistufige Admin-Übergabe an Ihren Timelock.

## 2. Einnahmen leiten

Leiten Sie Blockgebühren mit dem **RewardManager**-Precompile von Subnet-EVM an das Modul:

```solidity
IRewardManager(0x0200000000000000000000000000000000000004).setRewardAddress(accrualModule);
```

Anwendungseinnahmen lassen sich mit `deposit()` pushen oder direkt überweisen und mit `sync()` verbuchen.

## 3. Auf der C-Chain registrieren

Die CLVAP-Governance registriert über ihren Timelock Ihre Blockchain-ID, Ihr Modul und Ihren AVAX-Remote. `deploy-l1.ts` schreibt ein signierfertiges Paket nach `deployments/l1-<name>.json`. Rufen Sie nach der Registrierung `announceConfig()` auf, damit Ihre aktuelle Rate im authentifizierten Log des Registers erscheint.

## 4. Betrieb

- **Keeper** konvertieren akkumulierte Token über freigegebene Adapter oder eröffnen Dutch Auctions für illiquide Token.
- **Jeder** kann `flush()` aufrufen, sobald ≥ `flushThreshold` AVAX akkumuliert sind oder `maxFlushInterval` verstrichen ist.
- **Relayer-Gebühren**, falls Ihr Relayer sie benötigt, werden über `relayerFee` (den ICTT-`primaryFee`) aus jeder Sendung bezahlt und nie als Beitrag verbucht.

## Rate und Strategie wählen

| Ziel | Empfohlene Strategie |
|---|---|
| AVAX-Angebot dauerhaft verringern | `BURN` 100 % |
| Netzwerksicherheit und Rendite | `STAKE` 100 % (protokolleigenes sAVAX) |
| AVAX für eine feste Laufzeit aus dem Umlauf nehmen | `TIMELOCK` mit 2 oder 4 Jahren |
| Ausgewogen | `HYBRID` 60 / 20 / 20 / 0 |

Raten müssen zwischen 1 % und 20 % liegen. Änderungen warten mindestens sieben Tage, bevor sie gelten, damit Ihre Community und das Ökosystem sie kommen sehen.

=== deployment.md ===
---
title: Mainnet-Deployment
order: 6
---
# Mainnet-Deployment

Die Produktivskripte sind so gebaut, dass ein Fehler **vor** jedem Deployment scheitert und der Deployer **danach** keinerlei Macht behält.

## Geprüfte Mainnet-Abhängigkeiten

Jede davon wurde von den Live-Chains gelesen und wird von der Vorabprüfung on-chain erneut verifiziert:

| Abhängigkeit | Avalanche C-Chain | Durchgeführte Prüfung |
|---|---|---|
| Blockchain-ID der C-Chain | `0x0427d4b2…3fd652` | Warp-Precompile `getBlockchainID()` |
| TeleporterMessenger | `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` | Bytecode vorhanden |
| Chainlink AVAX / USD | `0x0A77230d17318075983913bC2145DB16C7366156` | `description() == "AVAX / USD"`, aktuelle Runde |
| sAVAX (Liquid Staking) | `0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE` | `symbol() == "sAVAX"` |
| AVAX-NativeTokenHome | je L1 bereitgestellt | Bytecode vorhanden |

Auf Fuji prüft die Vorabprüfung die Blockchain-ID `0x7fc93d85…ac10d5`, dieselbe Teleporter-Adresse und den AVAX-/USD-Feed `0x5498BB86BC934c8D34FDA08E81D444153d0D06aD`.

## 1. Generalprobe auf einem Mainnet-Fork

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

Die Generalprobe deployt alles auf einem geforkten Mainnet-Zustand und schickt einen hybriden Beitrag von 10 AVAX durch den **echten** Chainlink-Feed, **echtes** sAVAX und das **echte** Blackhole. Danach führt sie die vollständige Timelock-Übergabe durch, indem sie sich als Multisig ausgibt, und scheitert deutlich, sobald ein Schritt abweicht. Ein erfolgreicher Lauf sieht so aus:

```text
✔ Chainlink feed description         "AVAX / USD"
✔ Liquid staking token               0x2b2C…a4bE symbol "sAVAX"
✔ 10 AVAX contribution → burned 4 · sAVAX shares 2.309 · USD $56.82 (live Chainlink)
✔ every contract is administered by the timelock; deployer holds no roles
Rehearsal passed.
```

## 2. Deployen

```bash
AVALANCHE_RPC_URL=https://… DEPLOYER_KEY=0x… \
CLVAP_MULTISIG=0xYourSafe AVAX_TOKEN_HOMES=0xHome1,0xHome2 \
npx hardhat run scripts/deploy-cchain.ts --network avalanche
```

| Variable | Standard | Bedeutung |
|---|---|---|
| `CLVAP_MULTISIG` | erforderlich | Safe, der über den Timelock vorschlägt und ausführt |
| `AVAX_TOKEN_HOMES` | keine | Kommagetrennte vertrauenswürdige ICTT-Homes |
| `TIMELOCK_MIN_DELAY` | `172800` im Mainnet | Timelock-Verzögerung in Sekunden; im Mainnet verlangt die Vorabprüfung mindestens einen Tag |
| `PRICE_FEED_MAX_AGE` | `90000` | Maximales Alter des Oracles |
| `CLVAP_TREASURY` | der Timelock | Treasury und Begünstigter der Sperren |

## 3. Admin übergeben

Das Skript startet auf jedem Contract `beginDefaultAdminTransfer(timelock)` und schreibt zwei Safe-Transaction-Builder-Dateien:

- `deployments/avalanche-handoff-1-schedule.safe.json`: `acceptDefaultAdminTransfer()` für jeden Contract einplanen
- `deployments/avalanche-handoff-2-execute.safe.json`: nach der Verzögerung ausführen

Danach verwaltet der Timelock alles, der Multisig hält nur noch die Guardian-Rolle (Pause), und der Deployer hält nichts mehr.

## Checkliste für den Start

- [ ] Unabhängiges Sicherheitsaudit abgeschlossen und Befunde behoben
- [ ] Fork-Generalprobe auf genau dem Commit bestanden, der deployt wird
- [ ] Multisig-Unterzeichner und Schwelle bestätigt; der Multisig ist ein Contract
- [ ] AVAX-NativeTokenHome-Adressen mit jedem L1-Team bestätigt
- [ ] Contracts auf Snowtrace verifiziert
- [ ] Monitoring für `ContributionReceived`, `PriceUnavailable`, `Paused` und fehlgeschlagene ICTT-Aufrufe ist aktiv
- [ ] Notfallablauf vereinbart: wer pausieren darf und wie Fallback-Mittel abgeglichen werden

=== security.md ===
---
title: Sicherheit
order: 7
---
# Sicherheit

> CLVAP ist auf Implementierungsniveau und umfassend getestet, wurde aber **noch nicht unabhängig auditiert**. Leiten Sie keine nennenswerten Werte darüber, bevor ein Audit abgeschlossen ist.

## Internes Audit

Eine interne Prüfung im Dezember 2026 kombinierte statische Analyse, eine manuelle Zeile-für-Zeile-Prüfung, lange Fuzz- und Invariantenläufe, Lasttests und eine Mainnet-Fork-Generalprobe. Jeder Befund wurde behoben und durch einen Regressionstest abgesichert. Der vollständige Bericht liegt im Repository unter `docs/audits/2026-12-internal-review.md`.

| ID | Befund | Schweregrad | Status |
|---|---|---|---|
| CLV-01 | Das C-Chain-Blackhole lehnt einfache Überweisungen ab, Burns würden im Mainnet scheitern | Hoch | Behoben |
| CLV-02 | Burns hängen von SELFDESTRUCT ab; eine künftige EVM-Änderung könnte sie brechen | Mittel | Behoben (Fallback `0x…dEaD`) |
| CLV-03 | Ein pausiertes Staking-Protokoll schickte ganze Beiträge an die Treasury zurück | Niedrig | Behoben (`pendingStake`) |
| CLV-04 | Intervall-Sendungen ließen sich erzwingen, obwohl die Relayer-Gebühr den Großteil fraß | Niedrig | Behoben (Gebühr ≤ 10 %) |
| CLV-05 | Das Rate-Limit der Support-API ließ sich mit einem gefälschten `X-Forwarded-For` umgehen | Mittel | Behoben (`TRUST_PROXY`) |
| CLV-06 | Fehlende Null-Adress-Prüfungen bei Governance-Settern | Niedrig | Behoben |
| CLV-07 | Mention-Injection im Webhook und fehlende Sicherheits-Header | Niedrig | Behoben |
| CLV-08 | Rate-Limit des Supports griff bei gleichzeitigen Anfragen nicht; fehlende Zeitangaben umgingen die Bot-Prüfung | Mittel | Behoben |
| CLV-09 | Ranglisten des Registers überschritten bei etwa 100 L1s die Gas-Grenzen öffentlicher RPCs | Mittel | Behoben |
| CLV-10 | Aufgeschobener Stake verlor die Zuordnung der Anteile zur jeweiligen L1 | Niedrig | Behoben |
| CLV-11 | Ungültige Deploy-Eingaben konnten ein unvollständiges Deployment hinterlassen | Niedrig | Behoben |
| CLV-12 | Die Content Security Policy in Produktion blockierte das Theme-Skript und eingebettete Schriften | Niedrig | Behoben |
| CLV-13 | Bei Bedarf geladene Seiten erholten sich nicht von einem fehlgeschlagenen Download | Niedrig | Behoben |
| CLV-14 | Härtung des Produktivservers: Kompression, Caching und Fehlerantworten | Info | Behoben |
| CLV-15 | Barrierefreiheit: Textkontrast, Überschriften-Anker in jeder Schrift, Layout bei 320 px | Info | Behoben |
| CLV-16 | Auf Serverless-Hosting galten Replay-Schutz und Rate-Limit nur innerhalb einer Instanz | Mittel | Behoben |
| CLV-17 | Die Standard-Gaslimits der Bridge ließen jeden Flush an der echten ICTT-Bridge scheitern | Mittel | Behoben |

## Bedrohungsmodell

| Bedrohung | Gegenmaßnahme | Status |
|---|---|---|
| Gefälschte Beitragsmeldungen | Beträge sind der `msg.value`, den das vertrauenswürdige ICTT-Home liefert, per ICM als vom registrierten Modul und Remote stammend bestätigt | Beseitigt |
| Replay von Nachrichten | Teleporter liefert jede Nachricht nur einmal, zusätzlich entwertet das Register `(blockchainId, nonce)` dauerhaft | Abgeschwächt |
| Konvertierungs-MEV / Sandwich | Adapter nur für Keeper mit `minOut` per Guthabendelta; Dutch Auctions mit Solver-Wettbewerb | Abgeschwächt |
| Böswillige Ratenänderung | Unveränderliche Grenzen von 1–20 %, Timelock von mindestens 7 Tagen und Meldung per Teleporter | Abgeschwächt |
| Oracle-Ausfall | USD dient nur der Buchhaltung. Ein veralteter Feed verbucht 0 $ und blockiert nie den Wert | Eingedämmt |
| Relaying außer der Reihe | Konfiguration gilt nur, wenn ihre Nonce strikt neuer ist; Beiträge sind reihenfolgeunabhängig | Abgeschwächt |
| Burn-Ziel lehnt Überweisungen ab | Burns laufen über einen sich selbst zerstörenden Incinerator, der das Blackhole gutschreibt, ohne dessen Code auszuführen. Geprüft gegen den echten Mainnet-Zustand | Abgeschwächt |
| Kompromittierter Admin-Schlüssel | Zweistufige Admin-Übergabe mit 2 Tagen Verzögerung, Timelock-Governance und ein Guardian, der nur pausieren kann | Abgeschwächt |
| Fehler im Receiver | Receiver lassen sich ohne Verlust des Verlaufs austauschen; ein pausierter Receiver lässt ICTT auf die Treasury zurückfallen | Eingedämmt |

## Getestete Invarianten

Die Invariantensuite führt zufällige Folgen von Einzahlungen, Konvertierungen, Sendungen, Relays und Zeitsprüngen aus und prüft nach jedem Schritt:

1. Jedes im Register verbuchte AVAX hat genau ein Ziel erreicht.
2. Verbranntes AVAX entspricht dem Guthabenzuwachs des Blackholes.
3. Von der L1 gebridgtes AVAX entspricht dem auf der C-Chain verbuchten AVAX.
4. Die AVAX-Buchhaltung des Moduls entspricht seinem tatsächlichen Token-Guthaben.
5. Die Aufschlüsselung nach Zielen ergibt immer die Gesamtsumme.

## Durch die Mainnet-Fork-Generalprobe gefunden

Das C-Chain-Blackhole `0x0100…0000` enthält Legacy-Bytecode, der **einfache AVAX-Überweisungen abbricht**. Auf einer leeren lokalen Chain wirkt ein Burn in Ordnung. Im Mainnet wäre jeder Burn gescheitert und an die Treasury zurückgefallen. `BurnExecutor` verbrennt jetzt über einen einmaligen `Incinerator`, der per `selfdestruct` an das Blackhole geht. Das schreibt der Adresse gut, ohne ihren Code auszuführen. Ein Regressionstest platziert abbrechenden Code am Blackhole, um zu beweisen, dass Burns trotzdem ankommen.

## Statische Analyse

Slither hat während des internen Audits alle 52 Contracts analysiert. Alle 49 Ergebnisse wurden bewertet: Echte Probleme wurden behoben, der Rest sind dokumentierte Fehlalarme (Ringpuffer-Indizierung als schwache Zufallsquelle gemeldet und bewusste Messung des Guthabendeltas). Slither läuft außerdem in der CI bei jedem Pull Request.

## Eine Schwachstelle melden

Melden Sie sie vertraulich an die Maintainer. Eröffnen Sie für Sicherheitsmeldungen keine öffentlichen Issues. Fügen Sie Schritte zur Reproduktion und den betroffenen Commit bei.

=== governance.md ===
---
title: Governance
order: 8
---
# Governance

## Rollen

| Rolle | Inhaber | Darf |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | CLVAPTimelock | Rollen vergeben, Executoren setzen, den Preis-Feed setzen |
| `GOVERNOR_ROLE` (Register) | CLVAPTimelock | L1s registrieren, aktualisieren und aussetzen |
| `GUARDIAN_ROLE` (Receiver) | CLVAP-Multisig | Nur pausieren. Fortsetzen erfordert den Timelock |
| `WRITER_ROLE` (Register) | CLVAPReceiver | Beiträge und Konfigurationen erfassen |
| `CALLER_ROLE` (Router) | CLVAPReceiver | Allokationsaufteilungen ausführen |

Auf jeder L1 hält die Governance der L1 selbst die Admin-Rolle des Accrual-Moduls. CLVAP hat **keinerlei** Macht über das Modul einer L1.

## Ablauf

1. Der Multisig schlägt dem Timelock mit `schedule` / `scheduleBatch` eine Aktion vor.
2. Die Aktion wird nach `minDelay` ausführbar (zwei Tage im Mainnet).
3. Der Multisig führt sie aus. Jeder kann die `CallScheduled`-Events des Timelocks beobachten und während der Verzögerung reagieren.

## Schrittweise Dezentralisierung

Registerdaten, also Beitragswerte, können künftig Governance-Gewicht oder Anreizprogramme speisen. Beitragsgewichtete Governance steht auf der Roadmap (Spezifikation §9, Phase 4).

=== faq.md ===
---
title: FAQ
order: 9
---
# FAQ

### Muss meine L1 AVAX als Gas verwenden?
Nein. CLVAP ist für L1s mit eigenem Gas-Token gedacht. Sie leiten einen Anteil der Einnahmen weiter, und Ihre Nutzer kommen nie mit AVAX in Berührung.

### Kann CLVAP mehr als die eingestellte Rate nehmen?
Nein. Das Modul behält genau `rateBps` und leitet den Rest in derselben Transaktion an Ihre Treasury weiter. Die Raten sind durch unveränderliche Konstruktorparameter auf 1–20 % begrenzt.

### Was passiert, wenn der C-Chain-Receiver ausfällt oder pausiert ist?
ICTT liefert das AVAX an den Fallback-Empfänger des Flush, die CLVAP-Treasury, und nichts wird verbucht. Mittel bleiben nie auf einer Bridge hängen.

### Wer bezahlt die Relayer?
Optional Ihr Modul, über `relayerFee`, das von jeder Sendung abgezogen wird. Gebühren werden nie als Beiträge gezählt.

### Wie wird der USD-Wert berechnet?
Mit dem Chainlink-Feed AVAX / USD auf der C-Chain zum Zeitpunkt des Eingangs. Ist der Feed veraltet, verbucht das Register für diesen Beitrag 0 $, und das AVAX fließt trotzdem.

### Sind die Daten im Dashboard echt?
Im Modus **Simulation** zeigt es ein deterministisches Modell mit fiktiven L1s. Mit einer Chain verbunden, liest es direkt die bereitgestellte `ContributionRegistry`.

=== changelog.md ===
---
title: Änderungsprotokoll
order: 10
---
# Änderungsprotokoll

## v1.2.0: internes Audit

- **Behoben:** Burns fallen auf die schlüssellose Adresse `0x…dEaD` zurück, falls der Incinerator-Pfad je versagt. Stake wird als `pendingStake` gehalten, solange Liquid Staking pausiert ist. Intervall-Sendungen verlangen, dass die Relayer-Gebühr höchstens 10 % beträgt. Null-Adress-Prüfungen und indizierte Event-Parameter ergänzt.
- **Support-API:** `X-Forwarded-For` wird nur hinter einem Proxy akzeptiert (`TRUST_PROXY=1`), Webhook-Mentions werden neutralisiert, der Speicher für das Rate-Limit ist begrenzt, und eine Content Security Policy ist gesetzt.
- **Skalierung und Barrierefreiheit:** Zeitfenster des Registers lesen Wochen-Buckets (ein Jahr kostet etwa 64 statt 365 Lesezugriffe), Ranglisten sortieren in O(n log n), und `standings` liest sehr große Register seitenweise. Aufgeschobener Stake wird je L1 erfasst: `stakePending` erwartet jetzt die ID der Quell-Chain. Die App lädt Seiten und Dokumentationssprachen bei Bedarf und erfüllt den WCAG-AA-Kontrast.
- **Dokumentation:** vollständige Dokumentation in allen 9 Sprachen, GitHub-Community-Dateien und CI mit Tests, i18n-Prüfungen und Slither.

## v1.1.0

- **Mainnet-Befund:** Die Fork-Generalprobe zeigte, dass das echte C-Chain-Blackhole einfache Überweisungen ablehnt. Burns laufen jetzt über einen sich selbst zerstörenden `Incinerator`, abgesichert durch einen Regressionstest.
- **App:** 9 Sprachen (English, 简体中文, 日本語, 한국어, Français, Español, Deutsch, Português, Русский) mit Vollständigkeitsprüfung beim Build. Gegen Bots geschützter Support, mobile Navigation und eine installierbare App (PWA) für Smartphones und Desktops.
- **Contracts:** zweistufige Admin-Übergabe mit Verzögerung auf jedem Contract (`AccessControlDefaultAdminRules`), Unterstützung von Relayer-Gebühren in `flush()`, Null-Adress-Prüfungen bei Executor-Settern und ein `CLVAPTimelock`-Governance-Contract.
- **Tests:** Invariantensuite (Erhaltung über Ziele, Blackhole, Bridge und Modulbuchhaltung), Worst-Case-Gas-Test des Receivers, Tests für Relayer-Gebühr und Admin-Übergabe.
- **Deployment:** Produktivskripte für C-Chain und L1 mit On-Chain-Vorabprüfung, Übergabepakete für den Safe Transaction Builder und eine Mainnet-Fork-Generalprobe mit Live-Smoke-Test.
- **App:** neues Designsystem mit hellem und dunklem Modus, die Compound-Identität, Pixel- und Punktmatrix-Animationen, Unicode-Loader sowie Seiten für Docs, Status und Rechtliches.

## v1.0.0

- Erste Implementierung der Spezifikation v1.1: Accrual-Modul, ICTT-Transport, Receiver, Router, vier Executoren und das Beitragsregister.

=== legal/terms.md ===
---
title: Nutzungsbedingungen
---
# Nutzungsbedingungen

_Zuletzt aktualisiert: 8. Dezember 2026_

Diese Bedingungen regeln Ihre Nutzung der CLVAP-Website und des Dashboards (die „Oberfläche“). Mit der Nutzung der Oberfläche stimmen Sie ihnen zu.

## 1. Was die Oberfläche ist

Die Oberfläche ist ein schreibgeschütztes Fenster auf öffentliche Blockchain-Daten und quelloffene Smart Contracts, die das Cross-L1 Value Accrual Protocol (das „Protokoll“) bilden. Die Oberfläche verwahrt keine Vermögenswerte, führt keine Transaktionen in Ihrem Namen aus und verschafft Ihnen keine Kontrolle über einen Contract.

## 2. Keine Beratung

Nichts auf der Oberfläche stellt eine Finanz-, Anlage-, Rechts- oder Steuerberatung dar. Zahlen im Modus Simulation stammen aus einem Modell mit fiktiven Netzwerken und dienen nur der Veranschaulichung.

## 3. Open-Source-Software

Die Smart Contracts des Protokolls werden unter der MIT-Lizenz „wie besehen“ und ohne jegliche Gewährleistung bereitgestellt. Smart Contracts können Fehler enthalten, und Sie interagieren mit ihnen auf eigenes Risiko.

## 4. Ihre Verantwortung

Sie sind dafür verantwortlich, die für Sie geltenden Gesetze einzuhalten, Ihre eigenen Schlüssel zu sichern und jede Transaktion vor der Signatur zu prüfen.

## 5. Keine Gewährleistung; Haftungsbeschränkung

Soweit gesetzlich zulässig, werden die Oberfläche und das Protokoll ohne Gewährleistung bereitgestellt, und die Mitwirkenden haften nicht für Verluste aus ihrer Nutzung.

## 6. Unabhängigkeit

CLVAP ist ein unabhängiges Ökosystemprojekt. Es ist weder mit Ava Labs, Inc. noch mit der Avalanche Foundation verbunden, wird von ihnen weder unterstützt noch betrieben. „Avalanche“ und „AVAX“ werden beschreibend verwendet.

## 7. Änderungen

Wir können diese Bedingungen aktualisieren. Wer die Oberfläche nach einer Aktualisierung weiter nutzt, akzeptiert die neuen Bedingungen.

=== legal/privacy.md ===
---
title: Datenschutzerklärung
---
# Datenschutzerklärung

_Zuletzt aktualisiert: 9. Dezember 2026_

Die CLVAP-Oberfläche ist darauf ausgelegt, so wenig wie möglich zu erfassen.

## Was wir nicht erfassen

- Keine Konten und keine Wallet-Signaturen
- Keine Analyse-, Werbe- oder Tracking-Cookies
- Kein Fingerprinting

## Was auf Ihrem Gerät bleibt

- **Theme-Einstellung** (`clvap-theme`) und **Spracheinstellung** (`clvap-lang`) im lokalen Speicher Ihres Browsers, ausschließlich um sich Ihre Auswahl zu merken.

## Support-Anfragen

Wenn Sie uns über das Support-Formular kontaktieren, erhalten wir den eingegebenen Namen, die E-Mail-Adresse, das Projekt und die Nachricht sowie Ihre IP-Adresse für das Rate-Limiting. Wir verwenden diese Daten nur, um Ihre Anfrage zu beantworten und das Formular vor Missbrauch zu schützen. Tickets gehen an den privaten Support-Kanal des Teams und werden in einem Support-Postfach aufbewahrt.

## Netzwerkanfragen

Um Daten anzuzeigen, fragt Ihr Browser öffentliche Blockchain-Daten bei einem RPC-Endpunkt ab (im lokalen Modus bei dem Knoten, den Sie selbst betreiben). Diese Anbieter können Anfragen nach ihren eigenen Richtlinien protokollieren. Schriften und Code werden mit der Oberfläche selbst ausgeliefert, ohne CDNs von Drittanbietern.

## Änderungen

Wenn sich diese Erklärung ändert, aktualisieren wir das obige Datum.

=== legal/risk.md ===
---
title: Risikohinweis
---
# Risikohinweis

_Zuletzt aktualisiert: 8. Dezember 2026_

Die Teilnahme an CLVAP oder das Vertrauen darauf ist mit Risiken verbunden. Lesen Sie dies sorgfältig.

- **Smart-Contract-Risiko.** Die Contracts können unentdeckte Schwachstellen enthalten. Behandeln Sie das Protokoll als experimentell, bis ein unabhängiges Audit abgeschlossen ist.
- **Interoperabilitätsrisiko.** CLVAP hängt von Avalanche ICM, Teleporter und ICTT ab. Ein Ausfall dieser Systeme oder der Relayer kann Lieferungen verzögern oder umleiten. Abgelehnte Lieferungen fallen an die Treasury zurück.
- **Oracle-Risiko.** USD-Werte hängen von Chainlink ab. Veraltete Daten werden als 0 $ verbucht und beeinflussen die Wertflüsse nicht.
- **Liquid-Staking-Risiko.** Gestaktes AVAX wird als Liquid-Staking-Token eines Drittanbieters gehalten (sAVAX im Mainnet) und trägt dessen Risiken.
- **Governance-Risiko.** Ein kompromittierter Multisig könnte schädliche Aktionen einplanen. Die Timelock-Verzögerung gibt der Community Zeit zu reagieren.
- **Burns sind unumkehrbar.** An das C-Chain-Blackhole gesendetes AVAX kann niemand zurückholen.
- **Regulatorisches Risiko.** Die rechtliche Einordnung von Wertübertragungen zwischen Chains unterscheidet sich je nach Rechtsordnung und kann sich ändern.

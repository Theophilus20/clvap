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

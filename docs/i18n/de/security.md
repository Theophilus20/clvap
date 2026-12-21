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

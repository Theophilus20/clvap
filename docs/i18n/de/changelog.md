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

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

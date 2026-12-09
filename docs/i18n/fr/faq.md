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
En mode **Simulation**, il affiche un modèle déterministe avec des L1 fictifs. Connecté à une chaîne, il lit directement le `ContributionRegistry` canonique.

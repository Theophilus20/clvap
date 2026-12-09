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

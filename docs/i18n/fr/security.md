---
title: Sécurité
order: 7
---
# Sécurité

> CLVAP a un niveau d’implémentation et a été largement testé, mais il **n’a pas encore fait l’objet d’un audit indépendant**. N’y faites pas transiter de montants importants avant la fin d’un audit.

## Audit interne

Une revue interne réalisée en décembre 2026 a combiné analyse statique, revue manuelle ligne par ligne, longues campagnes de fuzz et d’invariants, tests de charge et une répétition sur fork du mainnet. Chaque constat a été corrigé et couvert par un test de régression. Le rapport complet se trouve dans le dépôt, à `docs/audits/2026-12-internal-review.md`.

| ID | Constat | Gravité | Statut |
|---|---|---|---|
| CLV-01 | Le trou noir de la C-Chain rejette les transferts simples : les burns échoueraient sur le mainnet | Élevée | Corrigé |
| CLV-02 | Les burns dépendent de SELFDESTRUCT ; une future évolution de l’EVM pourrait les casser | Moyenne | Corrigé (repli `0x…dEaD`) |
| CLV-03 | Un protocole de staking en pause renvoyait des contributions entières à la trésorerie | Faible | Corrigé (`pendingStake`) |
| CLV-04 | On pouvait forcer des envois par intervalle même quand les frais de relais absorbaient l’essentiel | Faible | Corrigé (frais ≤ 10 %) |
| CLV-05 | La limite de débit de l’API de support pouvait être contournée avec un `X-Forwarded-For` falsifié | Moyenne | Corrigé (`TRUST_PROXY`) |
| CLV-06 | Absence de contrôle d’adresse nulle sur les setters de gouvernance | Faible | Corrigé |
| CLV-07 | Injection de mentions dans le webhook et en-têtes de sécurité manquants | Faible | Corrigé |
| CLV-08 | Limite de requêtes du support non appliquée en cas de requêtes simultanées ; l’absence de mesure de temps contournait le contrôle anti-bot | Moyenne | Corrigé |
| CLV-09 | Les classements du registre dépassaient les limites de gas des RPC publics vers 100 L1 | Moyenne | Corrigé |
| CLV-10 | Le staking différé perdait l’attribution des parts par L1 | Faible | Corrigé |
| CLV-11 | Des paramètres de déploiement invalides pouvaient laisser un déploiement partiel | Faible | Corrigé |
| CLV-12 | La Content Security Policy de production bloquait le script de thème et les polices intégrées | Faible | Corrigé |
| CLV-13 | Les pages chargées à la demande ne se rétablissaient pas après un échec de téléchargement | Faible | Corrigé |
| CLV-14 | Renforcement du serveur de production : compression, cache et réponses d’erreur | Info | Corrigé |
| CLV-15 | Accessibilité : contraste du texte, ancres de titres dans toutes les écritures, mise en page à 320 px | Info | Corrigé |
| CLV-16 | En hébergement serverless, la protection anti-rejeu et la limite de requêtes ne valaient que pour une seule instance | Moyenne | Corrigé |
| CLV-17 | Les limites de gas par défaut du pont faisaient échouer chaque flush sur le vrai pont ICTT | Moyenne | Corrigé |

## Modèle de menaces

| Menace | Atténuation | Statut |
|---|---|---|
| Fausse déclaration de contribution | Les montants sont le `msg.value` livré par la home ICTT de confiance, attesté par ICM, depuis le module et le remote enregistrés | Éliminé |
| Rejeu de messages | Teleporter ne livre chaque message qu’une fois, et le registre invalide en plus `(blockchainId, nonce)` de façon permanente | Atténué |
| MEV / sandwich à la conversion | Adaptateurs réservés aux keepers avec `minOut` vérifié sur la variation de solde ; enchères hollandaises avec concurrence entre solveurs | Atténué |
| Changement de taux malveillant | Limites immuables de 1–20 %, timelock d’au moins 7 jours et annonce via Teleporter | Atténué |
| Panne d’oracle | L’USD ne sert qu’à la comptabilité. Un flux obsolète enregistre 0 $ et ne bloque jamais la valeur | Contenu |
| Relais dans le désordre | La configuration ne s’applique que si son nonce est strictement plus récent ; les contributions ne dépendent pas de l’ordre | Atténué |
| La cible de burn refuse les transferts | Les burns passent par un incinérateur autodestructeur qui crédite le trou noir sans exécuter son code. Vérifié sur l’état réel du mainnet | Atténué |
| Compromission de la clé admin | Transfert d’administration en deux étapes avec délai de 2 jours, gouvernance par timelock et gardien limité à la pause | Atténué |
| Bug du récepteur | Les récepteurs se remplacent sans perte d’historique ; un récepteur en pause fait repartir les fonds vers la trésorerie via ICTT | Contenu |

## Invariants testés

La suite d’invariants enchaîne au hasard dépôts, conversions, envois, relais et sauts dans le temps, et vérifie après chaque étape que :

1. Chaque AVAX crédité dans le registre a atteint exactement une destination.
2. L’AVAX brûlé est égal à l’augmentation du solde du trou noir.
3. L’AVAX envoyé depuis le L1 est égal à l’AVAX crédité sur la C-Chain.
4. La comptabilité AVAX du module est égale à son solde réel de jetons.
5. La ventilation par destination est toujours égale au total cumulé.

## Découvert lors de la répétition sur fork du mainnet

Le trou noir de la C-Chain `0x0100…0000` contient un ancien bytecode qui **annule les transferts d’AVAX simples**. Sur une chaîne locale vide, un burn semble fonctionner. Sur le mainnet, chaque burn aurait échoué et serait reparti vers la trésorerie. `BurnExecutor` brûle désormais via un `Incinerator` à usage unique qui `selfdestruct` vers le trou noir. Cela crédite l’adresse sans exécuter son code. Un test de régression implante du code qui annule à l’adresse du trou noir pour prouver que les burns arrivent toujours.

## Analyse statique

Slither a analysé les 52 contrats pendant l’audit interne. Les 49 résultats ont tous été triés : les vrais problèmes ont été corrigés, les autres sont des faux positifs documentés (indexation du tampon circulaire signalée comme aléa faible, et mesure volontaire de variation de solde). Slither tourne aussi en CI sur chaque pull request.

## Signaler une vulnérabilité

Signalez-la en privé aux mainteneurs. N’ouvrez pas d’issue publique pour un problème de sécurité. Joignez les étapes de reproduction et le commit concerné.

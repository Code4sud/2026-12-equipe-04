# Données du sujet STOCK-IA (hors dépôt)

Ce dossier reçoit les **5 CSV réels** du sujet, remis par l'organisation :

- `stocks_magasins.csv`
- `mouvements_stocks.csv`
- `referentiel_equivalences.csv`
- `catalogue_fournisseurs.csv`
- `referentiel_magasins.csv`

Format attendu : UTF-8, séparateur `;` (cf. §6.1 de la spécification).

**Ces données ne vont jamais dans le dépôt GitHub, qui est public.**
Seul ce README est versionné : `.gitignore` exclut le reste de `data/`.

## Sans ces fichiers

Rien ne bloque : `npm run db:samples` génère le jeu de démonstration
**fictif** (§6.2) ici même, et l'API l'utilise en repli automatique. Ce jeu est
identifié comme tel, jamais présenté comme donnée du sujet.

## Avec Docker

`backend/data` est monté dans le conteneur API en lecture seule
(`/app/data`). Déposez les CSV ici avant `make up`, ou pendant l'exécution :
l'API les reconnaît au prochain démarrage.

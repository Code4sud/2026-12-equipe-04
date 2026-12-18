# Jeu de données FICTIF

Les 5 CSV de ce dossier sont **entièrement inventés** par
`backend/scripts/generate-faux-csv.ts` (`npm run db:fake`). Ils respectent
les schémas, patrons et énumérations du §4 de
`Jay/documents/structure-des-csv.md`, et passent le contrôle `npm run db:check`
(0 bloquant, 0 rejet).

Aucune valeur ne provient des CSV du sujet : identifiants, désignations, prix,
quantités, dates et fournisseurs sont générés (graine fixe 20261217, donc
reproductibles).

| Fichier | Lignes | Rôle |
|---|---|---|
| `referentiel_magasins.csv` | 4 | magasins fictifs `MAG_21` à `MAG_24` |
| `stocks_magasins.csv` | 2 661 | instantané au 2026-12-10 |
| `mouvements_stocks.csv` | 18 612 | du 2024-12-11 au 2026-12-09 ; 15 468 SORTIE, 3 131 ENTREE, 13 TRANSFERT |
| `referentiel_equivalences.csv` | 1 213 | groupes `EQ_0001`… ; 313 variantes `-EQ1` |
| `catalogue_fournisseurs.csv` | 3 028 | fournisseurs `FOUR_31` à `FOUR_36` |

Sur ce jeu, les moteurs produisent 885 alertes (159 critiques) et 185 lignes
de stock dormant pour 253 263 € immobilisés.

Ce dossier peut être versionné (ce ne sont pas les données du sujet) ; les
CSV réels, eux, restent dans `backend/data/` et sont exclus par
`backend/.gitignore`.

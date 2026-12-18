# base de données PostgreSQL — STOCK-IA

## Création et application du schéma

```bash
# Créer la base (une fois)
createdb stockia   # ou : docker compose up -d db

# Appliquer le schéma
npm run db:migrate

# Charger le jeu de test SQL fictif (facultatif, pour tester sans CSV)
psql "$DATABASE_URL" -f db/seed.sql
```

## Import des CSV du sujet

Les 5 CSV réels (`stocks_magasins.csv`, `mouvements_stocks.csv`, `referentiel_equivalences.csv`, `catalogue_fournisseurs.csv`, `referentiel_magasins.csv`) se placent dans `data/` (ignoré par git), puis :

```bash
npm run db:import
```

L'import détecte les anomalies et alimente la table `anomalies_qualite` (voir `GET /api/qualite`). Aucune ligne n'est nettoyée silencieusement : les lignes invalides partent en quarantaine avec leur motif.

## Jeu de démonstration de secours

Avant la remise des CSV réels (ou si l'import échoue pendant la démo) :

```bash
npm run db:samples
```

Ce jeu est **fictif**, identifié comme tel dans `import_meta`, et n'est pas commité. Même schéma que les CSV réels : le basculement ne demande aucune refonte.

## Repli CSV

Si PostgreSQL n'est pas disponible, l'API lit directement les CSV dans `CSV_DIR` (variable `DATA_SOURCE=auto`). Les formules de calcul sont partout les mêmes (`src/domain/rules.ts`).

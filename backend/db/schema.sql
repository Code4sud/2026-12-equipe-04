-- STOCK-IA — schéma PostgreSQL (§9.6 de la spécification)
-- Toutes les formules de calcul vivent dans src/domain/rules.ts (hors SQL),
-- pour rester unitaires et reproductibles quel que soit le stockage.
--
-- IMPORTANT : le schéma est IDEMPOTENT et NON DESTRUCTIF (CREATE ... IF NOT
-- EXISTS). Relancer `npm run db:migrate` ou reconstruire l'image Docker ne
-- perd donc JAMAIS les données déjà importées. Pour repartir de zéro :
-- `make clean` (docker compose down -v) puis `make up`.

BEGIN;

-- ─────────────────────────────────────────────────────────────
-- 1. Référentiels
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS magasins (
  id_magasin             TEXT PRIMARY KEY,
  zone_anon              TEXT,
  delai_transfert_jours  INTEGER NOT NULL DEFAULT 1,
  cout_expedition        NUMERIC(10,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS fournisseurs (
  id_fournisseur         TEXT PRIMARY KEY,
  libelle                TEXT
);

CREATE TABLE IF NOT EXISTS pieces (
  id_piece               TEXT PRIMARY KEY,
  designation            TEXT NOT NULL,
  designation_normalisee TEXT NOT NULL,
  categorie              TEXT NOT NULL CHECK (categorie IN ('AUTO','MOTO')),
  famille                TEXT
);

CREATE TABLE IF NOT EXISTS equivalences (
  id_piece               TEXT NOT NULL REFERENCES pieces(id_piece),
  id_equivalence         TEXT NOT NULL,
  fabricant_anon         TEXT,
  type_fabricant         TEXT CHECK (type_fabricant IN ('OEM','EQUIPEMENTIER')),
  ref_fabricant          TEXT,
  PRIMARY KEY (id_piece, id_equivalence)
);

CREATE TABLE IF NOT EXISTS compatibilites (
  id_piece               TEXT NOT NULL REFERENCES pieces(id_piece),
  id_vehicule            TEXT NOT NULL,
  PRIMARY KEY (id_piece, id_vehicule)
);

-- ─────────────────────────────────────────────────────────────
-- 2. Stock et mouvements
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS stocks (
  id_magasin      TEXT NOT NULL REFERENCES magasins(id_magasin),
  id_piece        TEXT NOT NULL REFERENCES pieces(id_piece),
  stock_physique  INTEGER NOT NULL,
  stock_reserve   INTEGER NOT NULL DEFAULT 0,
  seuil_min       INTEGER NOT NULL DEFAULT 0,
  pmp_euro        NUMERIC(10,2) NOT NULL DEFAULT 0,
  date_extraction DATE NOT NULL,
  PRIMARY KEY (id_magasin, id_piece)
);

CREATE TABLE IF NOT EXISTS mouvements (
  id_mouvement TEXT PRIMARY KEY,
  id_magasin   TEXT NOT NULL REFERENCES magasins(id_magasin),
  id_piece     TEXT NOT NULL REFERENCES pieces(id_piece),
  type_mvt     TEXT NOT NULL CHECK (type_mvt IN ('ENTREE','SORTIE','TRANSFERT')),
  quantite     INTEGER NOT NULL,
  date_mvt     DATE NOT NULL
);

-- ─────────────────────────────────────────────────────────────
-- 3. Offres fournisseurs (niveau 3 de la cascade)
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS catalogue_four (
  id_fournisseur       TEXT NOT NULL REFERENCES fournisseurs(id_fournisseur),
  id_piece             TEXT NOT NULL REFERENCES pieces(id_piece),
  prix_unitaire_ht     NUMERIC(10,2) NOT NULL,
  delai_livraison_jours INTEGER NOT NULL,
  quantite_min         INTEGER NOT NULL DEFAULT 1,
  disponibilite        TEXT NOT NULL DEFAULT 'disponible',
  PRIMARY KEY (id_fournisseur, id_piece)
);

-- ─────────────────────────────────────────────────────────────
-- 4. Workflow de validation humaine (F7) et traçabilité
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS validations (
  id                   SERIAL PRIMARY KEY,
  type                 TEXT NOT NULL CHECK (type IN ('transfert','achat','redistribution','autre')),
  cible                TEXT NOT NULL,               -- id magasin cédant / destinataire ou id fournisseur
  id_piece             TEXT,
  quantite             INTEGER NOT NULL,
  statut               TEXT NOT NULL CHECK (statut IN ('proposee','validee','refusee')) DEFAULT 'proposee',
  utilisateur          TEXT NOT NULL,
  date_creation        TIMESTAMPTZ NOT NULL DEFAULT now(),
  date_decision        TIMESTAMPTZ,
  commentaire          TEXT,
  recommandation_ref   JSONB,                        -- trace complète de la recommandation d'origine
  cout_estime          NUMERIC(10,2),
  delai_jours          INTEGER
);

-- ─────────────────────────────────────────────────────────────
-- 5. Qualité des données (F1) — rapport consultable
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS anomalies_qualite (
  id          SERIAL PRIMARY KEY,
  fichier     TEXT NOT NULL,
  ligne       INTEGER,
  famille     TEXT NOT NULL,     -- FORMAT | VALEUR_MANQUANTE | STOCK_NEGATIF | INCOHERENCE | DOUBLON | LIBELLE_HETEROGENE | REF_ORPHELINE
  champ       TEXT,
  valeur      TEXT,
  traitement  TEXT NOT NULL,     -- REJET_QUARANTAINE | SIGNALEMENT | REGROUPEMENT | NORMALISATION | EXCLUSION
  impact      TEXT
);

CREATE TABLE IF NOT EXISTS import_meta (
  cle       TEXT PRIMARY KEY,
  valeur    TEXT NOT NULL
);

-- ─────────────────────────────────────────────────────────────
-- 6. Index de performance (cascade < 1 s avec 20+ magasins)
-- ─────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_mouvements_piece_date ON mouvements (id_piece, date_mvt);
CREATE INDEX IF NOT EXISTS idx_mouvements_mag_piece  ON mouvements (id_magasin, id_piece, date_mvt);
CREATE INDEX IF NOT EXISTS idx_stocks_mag            ON stocks (id_magasin);
CREATE INDEX IF NOT EXISTS idx_stocks_piece          ON stocks (id_piece);
CREATE INDEX IF NOT EXISTS idx_equivalences_eq       ON equivalences (id_equivalence);
CREATE INDEX IF NOT EXISTS idx_compatibilites_vehic  ON compatibilites (id_vehicule);
CREATE INDEX IF NOT EXISTS idx_catalogue_piece       ON catalogue_four (id_piece);
CREATE INDEX IF NOT EXISTS idx_validations_statut    ON validations (statut);
CREATE INDEX IF NOT EXISTS idx_anomalies_fichier     ON anomalies_qualite (fichier);

COMMIT;

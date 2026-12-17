-- STOCK-IA — jeu de test SQL fictif (non issu des données du sujet)
-- Usage : psql "$DATABASE_URL" -f db/schema.sql -f db/seed.sql
-- Ce jeu est IDENTIFIÉ COMME FICTIF : il sert aux tests SQL manuels et à la
-- recette hors présence des CSV réels. Le jeu de démonstration complet est
-- généré par `npm run db:samples` (scripts/generate-samples.ts).

BEGIN;

INSERT INTO magasins (id_magasin, zone_anon, delai_transfert_jours, cout_expedition) VALUES
  ('MAG_01', 'Zone A', 1, 8.20),
  ('MAG_02', 'Zone B', 2, 12.50),
  ('MAG_03', 'Zone C', 1, 7.90);

INSERT INTO fournisseurs (id_fournisseur, libelle) VALUES
  ('FOUR_01', 'Fournisseur anonymisé 01'),
  ('FOUR_02', 'Fournisseur anonymisé 02'),
  ('FOUR_03', 'Fournisseur anonymisé 03');

INSERT INTO pieces (id_piece, designation, designation_normalisee, categorie, famille) VALUES
  ('PLAQ-AV-207',  'Jeu de plaquettes de frein avant', 'jeu plaquette frein avant',      'AUTO', 'freinage'),
  ('PLQ-207-EQ',   'Plaquettes frein AV équivalent',   'plaq av',                       'AUTO', 'freinage'),
  ('FILT-HUI-55',  'Filtre à huile 55',                'filtre huile 55',               'AUTO', 'filtration'),
  ('BATT-MOTO-12', 'Batterie moto 12Ah',               'batterie moto 12ah',            'MOTO', 'electricite'),
  ('PNEU-MOTO-18', 'Pneu arrière moto 180',            'pneu arriere moto 180',         'MOTO', 'pneumatique');

INSERT INTO equivalences (id_piece, id_equivalence, fabricant_anon, type_fabricant, ref_fabricant) VALUES
  ('PLAQ-AV-207', 'EQ-PLAQ-207', 'Fabricant anonymisé A', 'OEM',          'A-207'),
  ('PLQ-207-EQ',  'EQ-PLAQ-207', 'Fabricant anonymisé B', 'EQUIPEMENTIER','B-207EQ'),
  ('BATT-MOTO-12','EQ-BATT-12',  'Fabricant anonymisé A', 'OEM',          'A-B12'),
  ('BATT-MOTO-12','EQ-BATT-12C', 'Fabricant anonymisé C', 'EQUIPEMENTIER','C-B12');

INSERT INTO compatibilites (id_piece, id_vehicule) VALUES
  ('PLAQ-AV-207', 'VEH-PEU-207'),
  ('PLQ-207-EQ',  'VEH-PEU-207'),
  ('FILT-HUI-55', 'VEH-REN-MASTER'),
  ('BATT-MOTO-12','VEH-YAM-MT07'),
  ('PNEU-MOTO-18','VEH-YAM-MT07'),
  ('BATT-MOTO-12','VEH-HON-CB500');

INSERT INTO stocks (id_magasin, id_piece, stock_physique, stock_reserve, seuil_min, pmp_euro, date_extraction) VALUES
  ('MAG_01', 'PLAQ-AV-207',  0,  0, 2, 22.60, '2026-12-15'),
  ('MAG_01', 'BATT-MOTO-12', 1,  1, 2, 64.00, '2026-12-15'),
  ('MAG_01', 'FILT-HUI-55', 12,  2, 4,  6.10, '2026-12-15'),
  ('MAG_02', 'PLAQ-AV-207',  3,  0, 2, 22.60, '2026-12-15'),
  ('MAG_02', 'PNEU-MOTO-18', 2,  1, 1, 98.00, '2026-12-15'),
  ('MAG_03', 'PLQ-207-EQ',  20,  4, 2, 21.80, '2026-12-15'),
  ('MAG_03', 'BATT-MOTO-12', 8,  0, 2, 63.50, '2026-12-15'),
  ('MAG_03', 'PNEU-MOTO-18', 0,  0, 1, 98.00, '2026-12-15');

INSERT INTO mouvements (id_mouvement, id_magasin, id_piece, type_mvt, quantite, date_mvt) VALUES
  ('MVT-0001', 'MAG_01', 'PLAQ-AV-207',  'SORTIE',   2, '2026-11-03'),
  ('MVT-0002', 'MAG_01', 'PLAQ-AV-207',  'SORTIE',   1, '2026-11-27'),
  ('MVT-0003', 'MAG_03', 'PLQ-207-EQ',   'SORTIE',   3, '2026-10-12'),
  ('MVT-0004', 'MAG_03', 'PLQ-207-EQ',   'ENTREE',  20, '2026-09-05'),
  ('MVT-0005', 'MAG_01', 'BATT-MOTO-12', 'SORTIE',   3, '2026-12-01'),
  ('MVT-0006', 'MAG_01', 'BATT-MOTO-12', 'SORTIE',   2, '2026-12-08'),
  ('MVT-0007', 'MAG_02', 'PNEU-MOTO-18', 'SORTIE',   1, '2026-11-15'),
  ('MVT-0008', 'MAG_03', 'BATT-MOTO-12', 'SORTIE',   1, '2025-06-20'),
  ('MVT-0009', 'MAG_01', 'FILT-HUI-55',  'SORTIE',   2, '2026-11-10');

INSERT INTO catalogue_four (id_fournisseur, id_piece, prix_unitaire_ht, delai_livraison_jours, quantite_min, disponibilite) VALUES
  ('FOUR_01', 'PLAQ-AV-207',  21.00, 5, 4,  'disponible'),
  ('FOUR_02', 'PLAQ-AV-207',  19.50, 8, 10, 'disponible'),
  ('FOUR_03', 'PLAQ-AV-207',  22.60, 3, 2,  'sous_48h'),
  ('FOUR_01', 'PLQ-207-EQ',   20.10, 6, 4,  'disponible'),
  ('FOUR_01', 'FILT-HUI-55',   5.80, 4, 6,  'disponible'),
  ('FOUR_02', 'FILT-HUI-55',   5.20, 7, 10, 'disponible'),
  ('FOUR_01', 'BATT-MOTO-12', 61.00, 6, 2,  'disponible'),
  ('FOUR_03', 'BATT-MOTO-12', 58.90, 9, 2,  'disponible'),
  ('FOUR_02', 'PNEU-MOTO-18', 92.00, 7, 2,  'disponible');

INSERT INTO import_meta (cle, valeur) VALUES
  ('jeu',        'seed-sql-fictif'),
  ('date_donnees','2026-12-15');

COMMIT;

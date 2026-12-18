/**
 * STOCK-IA — npm run db:import : importe les 5 CSV du sujet dans PostgreSQL
 * (§6.1 / F1). Contrôle qualité appliqué en amont : anomalies tracées dans
 * `anomalies_qualite`, lignes invalides en quarantaine (jamais de nettoyage
 * silencieux).
 */

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';

import { config } from '../src/config.js';
import { lireDossierCsv } from '../src/data/csv.js';
import { construireJeu } from '../src/data/qualite.js';

function fmtDate(v: string): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

async function main(): Promise<void> {
  const url = config.databaseUrl;
  if (!url) {
    console.error('DATABASE_URL est absente (cf. .env.example).');
    process.exit(1);
  }
  const dossier = resolve(config.csvDir);
  if (!existsSync(dossier)) {
    console.error(`Dossier CSV introuvable : ${dossier}. Placez les 5 CSV du sujet dedans.`);
    process.exit(1);
  }

  const brut = lireDossierCsv(dossier);
  const fichiersTrouves = Object.entries(brut)
    .filter(([, lignes]) => (lignes?.length ?? 0) > 0)
    .map(([nom]) => nom);
  if (fichiersTrouves.length === 0) {
    // Aucun CSV nul part : ne JAMAIS écraser le rapport qualité existant en base.
    console.error(
      `Aucun CSV trouvé dans ${dossier} (attendu : les 5 fichiers du sujet, UTF-8, séparateur ';').\n` +
        `Import annulé. Pour un jeu de démonstration FICTIF : npm run db:samples.`
    );
    process.exit(1);
  }

  const { jeu, rapport } = construireJeu(brut);
  if (!jeu.dateDonnees) jeu.dateDonnees = config.fallbackDateDonnees;

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('BEGIN');
    // Référentiels (upsert idempotent)
    for (const m of jeu.magasins) {
      await client.query(
        `INSERT INTO magasins (id_magasin, zone_anon, delai_transfert_jours, cout_expedition)
         VALUES ($1,$2,$3,$4) ON CONFLICT (id_magasin) DO UPDATE
         SET zone_anon = EXCLUDED.zone_anon, delai_transfert_jours = EXCLUDED.delai_transfert_jours, cout_expedition = EXCLUDED.cout_expedition`,
        [m.idMagasin, m.zoneAnon, m.delaiTransfertJours, m.coutExpedition]
      );
    }
    for (const f of jeu.fournisseurs) {
      await client.query(
        `INSERT INTO fournisseurs (id_fournisseur, libelle) VALUES ($1,$2)
         ON CONFLICT (id_fournisseur) DO NOTHING`,
        [f.idFournisseur, f.libelle]
      );
    }
    for (const p of jeu.pieces) {
      await client.query(
        `INSERT INTO pieces (id_piece, designation, designation_normalisee, categorie, famille)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id_piece) DO UPDATE
         SET designation = EXCLUDED.designation, designation_normalisee = EXCLUDED.designation_normalisee, categorie = EXCLUDED.categorie`,
        [p.idPiece, p.designation, p.designationNormalisee, p.categorie, p.famille]
      );
    }
    for (const e of jeu.equivalences) {
      await client.query(
        `INSERT INTO equivalences (id_piece, id_equivalence, fabricant_anon, type_fabricant, ref_fabricant)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id_piece, id_equivalence) DO NOTHING`,
        [e.idPiece, e.idEquivalence, e.fabricantAnon, e.typeFabricant, e.refFabricant]
      );
    }
    for (const c of jeu.compatibilites) {
      await client.query(
        `INSERT INTO compatibilites (id_piece, id_vehicule) VALUES ($1,$2)
         ON CONFLICT (id_piece, id_vehicule) DO NOTHING`,
        [c.idPiece, c.idVehicule]
      );
    }
    // Stocks (remplacement cohérent par clé)
    for (const s of jeu.stocks) {
      await client.query(
        `INSERT INTO stocks (id_magasin, id_piece, stock_physique, stock_reserve, seuil_min, pmp_euro, date_extraction)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id_magasin, id_piece) DO UPDATE
         SET stock_physique = EXCLUDED.stock_physique, stock_reserve = EXCLUDED.stock_reserve,
             seuil_min = EXCLUDED.seuil_min, pmp_euro = EXCLUDED.pmp_euro, date_extraction = EXCLUDED.date_extraction`,
        [s.idMagasin, s.idPiece, s.stockPhysique, s.stockReserve, s.seuilMin, s.pmpEuro, fmtDate(s.dateExtraction)]
      );
    }
    for (const m of jeu.mouvements) {
      await client.query(
        `INSERT INTO mouvements (id_mouvement, id_magasin, id_piece, type_mvt, quantite, date_mvt)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id_mouvement) DO NOTHING`,
        [m.idMouvement, m.idMagasin, m.idPiece, m.typeMvt, m.quantite, fmtDate(m.dateMvt)]
      );
    }
    for (const c of jeu.catalogue) {
      await client.query(
        `INSERT INTO catalogue_four (id_fournisseur, id_piece, prix_unitaire_ht, delai_livraison_jours, quantite_min, disponibilite)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id_fournisseur, id_piece) DO UPDATE
         SET prix_unitaire_ht = EXCLUDED.prix_unitaire_ht, delai_livraison_jours = EXCLUDED.delai_livraison_jours,
             quantite_min = EXCLUDED.quantite_min, disponibilite = EXCLUDED.disponibilite`,
        [c.idFournisseur, c.idPiece, c.prixUnitaireHt, c.delaiLivraisonJours, c.quantiteMin, c.disponibilite]
      );
    }
    // Rapport qualité (traçabilité, jamais de nettoyage silencieux)
    await client.query('DELETE FROM anomalies_qualite');
    for (const a of rapport.anomalies) {
      await client.query(
        `INSERT INTO anomalies_qualite (fichier, ligne, famille, champ, valeur, traitement, impact)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [a.fichier, a.ligne, a.famille, a.champ, a.valeur, a.traitement, a.impact]
      );
    }
    await client.query(
      `INSERT INTO import_meta (cle, valeur) VALUES ('date_donnees', $1), ('jeu', 'csv-import')
       ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur`,
      [jeu.dateDonnees]
    );
    // Décomptes qualité exacts de l'import (lignes lues, quarantaine,
    // rapprochements) : les tables ne gardent que les données nettoyées, donc
    // ces statistiques sont conservées ici pour que GET /api/qualite rende le
    // même rapport qu'en repli CSV (§6.3, aucun nettoyage silencieux).
    await client.query(
      `INSERT INTO import_meta (cle, valeur) VALUES ('qualite_fichiers', $1), ('qualite_rapprochements', $2)
       ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur`,
      [JSON.stringify(rapport.fichiersTraites), JSON.stringify(rapport.rapprochementsLibelles)]
    );
    await client.query('COMMIT');

    console.log(`[STOCK-IA] import terminé : ${jeu.stocks.length} stocks, ${jeu.mouvements.length} mouvements, ${jeu.pieces.length} pièces.`);
    console.log(`[STOCK-IA] qualité : ${rapport.anomalies.length} anomalies documentées (consultable via GET /api/qualite).`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error('[STOCK-IA] échec de l\'import :', (e as Error).message);
  process.exit(1);
});

/**
 * STOCK-IA — import d'un jeu consolidé dans PostgreSQL (F1 / §9.6).
 * Extrait de scripts/import-csv.ts pour être appelé aussi bien par la ligne
 * de commande que par l'API (réinjection d'un lot corrigé).
 *
 * L'import est idempotent : upserts par clé, aucun DELETE des référentiels.
 * Le rapport qualité est REMPLACÉ (anomalies_qualite), jamais fusionné.
 *
 * Les lignes sont écrites par LOTS (INSERT multi-VALUES) : sur les 16 000
 * lignes du jeu réel, une requête par ligne dépassait le délai du reverse
 * proxy (504). Un lot = un aller-retour réseau.
 */

import pg from 'pg';

import { JeuDonnees, RapportQualite } from '../domain/types.js';

/** Lignes envoyées par requête : 500 lignes × ~6 paramètres reste loin du plafond de 65 535. */
const TAILLE_LOT = 500;

function fmtDate(v: string): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

export interface ResumeImport {
  stocks: number;
  mouvements: number;
  pieces: number;
  anomalies: number;
  jeu: string;
}

/** Découpe un tableau de lignes en lots de TAILLE_LOT. */
function* parLots<T>(lignes: T[], taille = TAILLE_LOT): Generator<T[]> {
  for (let i = 0; i < lignes.length; i += taille) yield lignes.slice(i, i + taille);
}

/**
 * Construit la requête multi-VALUES : `($1,$2,$3),($4,$5,$6)…` et le tableau
 * de paramètres à plat correspondant.
 */
function requeteLot(lignes: unknown[][], largeur: number): { valeurs: string; params: unknown[] } {
  const params: unknown[] = [];
  const blocs: string[] = [];
  let p = 1;
  for (const ligne of lignes) {
    const jetons: string[] = [];
    for (let i = 0; i < largeur; i++) {
      jetons.push(`$${p++}`);
      params.push(ligne[i] ?? null);
    }
    blocs.push(`(${jetons.join(',')})`);
  }
  return { valeurs: blocs.join(','), params };
}

/** Exécute un INSERT multi-VALUES par lot. */
async function insererParLots(
  client: pg.Client,
  entete: string,
  suffixe: string,
  largeur: number,
  lignes: unknown[][]
): Promise<void> {
  for (const lot of parLots(lignes)) {
    const { valeurs, params } = requeteLot(lot, largeur);
    await client.query(`${entete} VALUES ${valeurs} ${suffixe}`, params);
  }
}

/** Écrit le jeu et son rapport qualité dans PostgreSQL. */
export async function importerJeuEnBase(
  jeu: JeuDonnees,
  rapport: RapportQualite,
  url: string,
  jeuMarque = 'csv-import'
): Promise<ResumeImport> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('BEGIN');

    // ── Référentiels (upsert idempotent) ────────────────────────
    await insererParLots(
      client,
      `INSERT INTO magasins (id_magasin, zone_anon, delai_transfert_jours, cout_expedition)`,
      `ON CONFLICT (id_magasin) DO UPDATE
       SET zone_anon = EXCLUDED.zone_anon, delai_transfert_jours = EXCLUDED.delai_transfert_jours, cout_expedition = EXCLUDED.cout_expedition`,
      4,
      jeu.magasins.map((m) => [m.idMagasin, m.zoneAnon, m.delaiTransfertJours, m.coutExpedition])
    );

    await insererParLots(
      client,
      `INSERT INTO fournisseurs (id_fournisseur, libelle)`,
      `ON CONFLICT (id_fournisseur) DO NOTHING`,
      2,
      jeu.fournisseurs.map((f) => [f.idFournisseur, f.libelle])
    );

    await insererParLots(
      client,
      `INSERT INTO pieces (id_piece, designation, designation_normalisee, categorie, famille)`,
      `ON CONFLICT (id_piece) DO UPDATE
       SET designation = EXCLUDED.designation, designation_normalisee = EXCLUDED.designation_normalisee, categorie = EXCLUDED.categorie`,
      5,
      jeu.pieces.map((p) => [p.idPiece, p.designation, p.designationNormalisee, p.categorie, p.famille])
    );

    await insererParLots(
      client,
      `INSERT INTO equivalences (id_piece, id_equivalence, fabricant_anon, type_fabricant, ref_fabricant)`,
      `ON CONFLICT (id_piece, id_equivalence) DO NOTHING`,
      5,
      jeu.equivalences.map((e) => [e.idPiece, e.idEquivalence, e.fabricantAnon, e.typeFabricant, e.refFabricant])
    );

    await insererParLots(
      client,
      `INSERT INTO compatibilites (id_piece, id_vehicule)`,
      `ON CONFLICT (id_piece, id_vehicule) DO NOTHING`,
      2,
      jeu.compatibilites.map((c) => [c.idPiece, c.idVehicule])
    );

    // ── Stocks (remplacement cohérent par clé) ──────────────────
    await insererParLots(
      client,
      `INSERT INTO stocks (id_magasin, id_piece, stock_physique, stock_reserve, seuil_min, pmp_euro, date_extraction)`,
      `ON CONFLICT (id_magasin, id_piece) DO UPDATE
       SET stock_physique = EXCLUDED.stock_physique, stock_reserve = EXCLUDED.stock_reserve,
           seuil_min = EXCLUDED.seuil_min, pmp_euro = EXCLUDED.pmp_euro, date_extraction = EXCLUDED.date_extraction`,
      7,
      jeu.stocks.map((s) => [
        s.idMagasin,
        s.idPiece,
        s.stockPhysique,
        s.stockReserve,
        s.seuilMin,
        s.pmpEuro,
        fmtDate(s.dateExtraction),
      ])
    );

    await insererParLots(
      client,
      `INSERT INTO mouvements (id_mouvement, id_magasin, id_piece, type_mvt, quantite, date_mvt)`,
      `ON CONFLICT (id_mouvement) DO NOTHING`,
      6,
      jeu.mouvements.map((m) => [m.idMouvement, m.idMagasin, m.idPiece, m.typeMvt, m.quantite, fmtDate(m.dateMvt)])
    );

    await insererParLots(
      client,
      `INSERT INTO catalogue_four (id_fournisseur, id_piece, prix_unitaire_ht, delai_livraison_jours, quantite_min, disponibilite)`,
      `ON CONFLICT (id_fournisseur, id_piece) DO UPDATE
       SET prix_unitaire_ht = EXCLUDED.prix_unitaire_ht, delai_livraison_jours = EXCLUDED.delai_livraison_jours,
           quantite_min = EXCLUDED.quantite_min, disponibilite = EXCLUDED.disponibilite`,
      6,
      jeu.catalogue.map((c) => [
        c.idFournisseur,
        c.idPiece,
        c.prixUnitaireHt,
        c.delaiLivraisonJours,
        c.quantiteMin,
        c.disponibilite,
      ])
    );

    // ── Rapport qualité (traçabilité, jamais de nettoyage silencieux) ──
    await client.query('DELETE FROM anomalies_qualite');
    await insererParLots(
      client,
      `INSERT INTO anomalies_qualite (fichier, ligne, famille, champ, valeur, traitement, impact)`,
      ``,
      7,
      rapport.anomalies.map((a) => [a.fichier, a.ligne, a.famille, a.champ, a.valeur, a.traitement, a.impact])
    );

    await client.query(
      `INSERT INTO import_meta (cle, valeur) VALUES ('date_donnees', $1), ('jeu', $2)
       ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur`,
      [jeu.dateDonnees, jeuMarque]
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
    return {
      stocks: jeu.stocks.length,
      mouvements: jeu.mouvements.length,
      pieces: jeu.pieces.length,
      anomalies: rapport.anomalies.length,
      jeu: jeuMarque,
    };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    await client.end().catch(() => undefined);
  }
}

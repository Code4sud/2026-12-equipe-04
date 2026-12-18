/**
 * STOCK-IA — accès PostgreSQL (§9.2 / §9.6).
 * Lecture des tables vers le JeuDonnees, pour que les formules restent dans
 * domain/rules.ts quel que soit le stockage. Repli CSV si PostgreSQL est absent.
 */

import pg from 'pg';

import {
  Anomalie,
  FamilleAnomalie,
  JeuDonnees,
  RapportQualite,
  TraitementAnomalie,
} from '../domain/types.js';
import { normaliserLibelle } from '../domain/refs.js';
import { construireJeu } from '../data/qualite.js';
import { LigneCsv, NomFichier, normaliserEntete } from '../data/csv.js';

/** Teste la joignabilité de PostgreSQL sans faire échouer le démarrage. */
export async function postgresDisponible(databaseUrl?: string): Promise<boolean> {
  const url = databaseUrl ?? process.env['DATABASE_URL'];
  if (!url) return false;
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 1500 });
  try {
    await client.connect();
    await client.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

interface LigneQuery {
  [cle: string]: unknown;
}

/**
 * Lit une valeur JSON persistée dans import_meta (ex. décomptes qualité de
 * l'import). Renvoie null si la clé est absente ou illisible : l'appelant
 * retombe alors sur un calcul depuis les tables.
 */
function lireJsonMeta<T>(meta: LigneQuery[], cle: string): T | null {
  const ligne = meta.find((m) => m['cle'] === cle);
  if (!ligne) return null;
  try {
    return JSON.parse(String(ligne['valeur'])) as T;
  } catch {
    return null;
  }
}

/**
 * Charge le jeu complet depuis PostgreSQL (toutes les tables du schéma) et
 * construit le rapport de qualité en réutilisant les mêmes règles que l'import
 * CSV : un seul chemin de contrôle qualité, deux sources possibles.
 */
export async function chargerDepuisPostgres(
  databaseUrl: string
): Promise<{ jeu: JeuDonnees; rapport: RapportQualite }> {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 4 });
  try {
    const magasins = (await pool.query('SELECT * FROM magasins')).rows as LigneQuery[];
    const pieces = (await pool.query('SELECT * FROM pieces')).rows as LigneQuery[];
    const equivalences = (await pool.query('SELECT * FROM equivalences')).rows as LigneQuery[];
    const compatibilites = (await pool.query('SELECT * FROM compatibilites')).rows as LigneQuery[];
    const stocks = (await pool.query('SELECT * FROM stocks')).rows as LigneQuery[];
    const mouvements = (
      await pool.query('SELECT * FROM mouvements ORDER BY date_mvt')
    ).rows as LigneQuery[];
    const catalogue = (await pool.query('SELECT * FROM catalogue_four')).rows as LigneQuery[];
    const meta = (await pool.query('SELECT * FROM import_meta')).rows as LigneQuery[];

    // Les règles de qualité s'appliquent sur des lignes CSV normalisées :
    // on reconstruit cet intermédiaire, puis on appelle le même construireJeu.
    const depuisLignes = (
      fichier: NomFichier,
      lignes: LigneQuery[],
      champs: Record<string, string>
    ): LigneCsv[] =>
      lignes.map((row, i) => {
        const valeurs: Record<string, string> = {};
        for (const [cleCsv, cleSql] of Object.entries(champs)) {
          valeurs[normaliserEntete(cleCsv)] = String(row[cleSql] ?? '');
        }
        return { fichier, numero: i + 2, valeurs };
      });

    const brut: Partial<Record<NomFichier, LigneCsv[]>> = {
      'referentiel_magasins.csv': depuisLignes('referentiel_magasins.csv', magasins, {
        id_magasin: 'id_magasin',
        zone_anon: 'zone_anon',
        delai_transfert_interne_jours: 'delai_transfert_jours',
        cout_expedition_estime: 'cout_expedition',
      }),
      'stocks_magasins.csv': depuisLignes('stocks_magasins.csv', stocks, {
        id_magasin: 'id_magasin',
        id_piece: 'id_piece',
        stock_physique: 'stock_physique',
        stock_reserve: 'stock_reserve',
        seuil_min: 'seuil_min',
        pmp_euro: 'pmp_euro',
        date_extraction: 'date_extraction',
      }),
      'mouvements_stocks.csv': depuisLignes('mouvements_stocks.csv', mouvements, {
        id_mouvement: 'id_mouvement',
        id_magasin: 'id_magasin',
        id_piece: 'id_piece',
        type_mvt: 'type_mvt',
        quantite: 'quantite',
        date_mvt: 'date_mvt',
      }),
      'referentiel_equivalences.csv': depuisLignes('referentiel_equivalences.csv', equivalences, {
        id_piece: 'id_piece',
        id_equivalence: 'id_equivalence',
        fabricant_anon: 'fabricant_anon',
        type_fabricant: 'type_fabricant',
        ref_fabricant: 'ref_fabricant',
      }),
      'catalogue_fournisseurs.csv': depuisLignes('catalogue_fournisseurs.csv', catalogue, {
        id_fournisseur: 'id_fournisseur',
        id_piece: 'id_piece',
        prix_unitaire_ht: 'prix_unitaire_ht',
        delai_livraison_jours: 'delai_livraison_jours',
        quantite_min_commande: 'quantite_min',
        disponibilite: 'disponibilite',
      }),
    };

    const { jeu } = construireJeu(brut);

    // Désignations issues de la table pieces (normalisation F1 conservée).
    // À faire AVANT les rapprochements de libellés, qui s'appuient dessus.
    for (const p of pieces) {
      const existante = jeu.pieces.find((x) => x.idPiece === p['id_piece']);
      if (existante) {
        existante.designation = String(p['designation'] ?? existante.designation);
        existante.designationNormalisee = String(
          p['designation_normalisee'] ?? normaliserLibelle(existante.designation)
        );
        existante.famille = (p['famille'] as string | null) ?? existante.famille;
      }
    }

    // ── Rapport qualité : relu depuis la table anomalies_qualite ──────────
    // Les tables ne contiennent que des données DÉJÀ NETTOYÉES : reconstruire
    // le rapport via construireJeu donnerait une liste vide. L'import a laissé
    // la traçabilité complète dans `anomalies_qualite` : on la relit telle
    // quelle, avec le même format que le rapport CSV (aucun nettoyage
    // silencieux, chaque anomalie reste consultable via GET /api/qualite).
    const anomaliesRows = (
      await pool.query(
        `SELECT fichier, ligne, famille, champ, valeur, traitement, impact
           FROM anomalies_qualite ORDER BY id`
      )
    ).rows as LigneQuery[];

    const anomalies: Anomalie[] = anomaliesRows.map((row) => ({
      fichier: String(row['fichier']),
      ligne: row['ligne'] === null || row['ligne'] === undefined ? null : Number(row['ligne']),
      famille: String(row['famille']) as FamilleAnomalie,
      champ: (row['champ'] as string | null) ?? null,
      valeur: (row['valeur'] as string | null) ?? null,
      traitement: String(row['traitement']) as TraitementAnomalie,
      impact: String(row['impact'] ?? ''),
    }));

    // Résumé par (famille, traitement), impact concaténé — même forme qu'en CSV.
    const parFamille = new Map<
      string,
      { famille: FamilleAnomalie; traitement: TraitementAnomalie; nombreLignes: number; impacts: Set<string> }
    >();
    for (const a of anomalies) {
      const cle = `${a.famille}::${a.traitement}`;
      const entree = parFamille.get(cle) ?? {
        famille: a.famille,
        traitement: a.traitement,
        nombreLignes: 0,
        impacts: new Set<string>(),
      };
      entree.nombreLignes++;
      if (a.impact) entree.impacts.add(a.impact);
      parFamille.set(cle, entree);
    }
    const resume: RapportQualite['resume'] = [...parFamille.values()].map((r) => ({
      famille: r.famille,
      traitement: r.traitement,
      nombreLignes: r.nombreLignes,
      impact: [...r.impacts].join(' '),
    }));

    // Rapprochements de libellés : l'import les a persistés (variantes d'origine
    // regroupées sous un libellé normalisé). À défaut, on les recalcule depuis
    // la table pieces.
    const rapprochementsPersistes = lireJsonMeta<RapportQualite['rapprochementsLibelles']>(
      meta,
      'qualite_rapprochements'
    );
    let rapprochementsLibelles: RapportQualite['rapprochementsLibelles'];
    if (rapprochementsPersistes) {
      rapprochementsLibelles = rapprochementsPersistes;
    } else {
      const parDesignation = new Map<string, string[]>();
      for (const p of jeu.pieces) {
        const cle = p.designationNormalisee;
        const liste = parDesignation.get(cle) ?? [];
        if (!liste.includes(p.designation)) liste.push(p.designation);
        parDesignation.set(cle, liste);
      }
      rapprochementsLibelles = [...parDesignation.entries()]
        .filter(([, variantes]) => variantes.length > 1)
        .map(([libelleNormalise, variantes]) => ({
          libelleNormalise,
          variantes,
          justification: `Normalisation typographique (casse, accents, abréviations) et rapprochement sur le référentiel d'équivalences : ${variantes.length} libellés regroupés.`,
        }));
    }

    // Décompte par fichier : décomptes exacts de l'import s'ils existent (les
    // lignes en quarantaine ne sont plus en table), sinon estimation depuis la
    // base et les anomalies.
    const fichiersPersistes = lireJsonMeta<RapportQualite['fichiersTraites']>(
      meta,
      'qualite_fichiers'
    );
    let fichiersTraites: RapportQualite['fichiersTraites'];
    if (fichiersPersistes) {
      fichiersTraites = fichiersPersistes;
    } else {
      const quarantaineParFichier = new Map<string, number>();
      for (const a of anomalies) {
        if (a.traitement !== 'REJET_QUARANTAINE') continue;
        quarantaineParFichier.set(a.fichier, (quarantaineParFichier.get(a.fichier) ?? 0) + 1);
      }
      fichiersTraites = [
        { fichier: 'referentiel_magasins.csv', lignesLues: magasins.length },
        { fichier: 'stocks_magasins.csv', lignesLues: stocks.length },
        { fichier: 'mouvements_stocks.csv', lignesLues: mouvements.length },
        { fichier: 'referentiel_equivalences.csv', lignesLues: equivalences.length },
        { fichier: 'catalogue_fournisseurs.csv', lignesLues: catalogue.length },
      ].map((f) => ({ ...f, lignesQuarantaine: quarantaineParFichier.get(f.fichier) ?? 0 }));
    }

    const rapport: RapportQualite = {
      dateDonnees: jeu.dateDonnees,
      resume,
      anomalies,
      rapprochementsLibelles,
      fichiersTraites,
    };

    const dateMeta = meta.find((m) => m['cle'] === 'date_donnees');
    if (dateMeta) jeu.dateDonnees = String(dateMeta['valeur']);
    if (!jeu.dateDonnees) {
      const d = (await pool.query('SELECT MAX(date_extraction) AS d FROM stocks'))
        .rows[0] as { d: string | Date | null };
      jeu.dateDonnees = d.d ? String(d.d).slice(0, 10) : '';
    }
    // Les magasins sans lignes dans les autres fichiers restent visibles
    for (const m of magasins) {
      const id = String(m['id_magasin']);
      if (!jeu.magasins.some((x) => x.idMagasin === id)) {
        jeu.magasins.push({
          idMagasin: id,
          zoneAnon: (m['zone_anon'] as string | null) ?? null,
          delaiTransfertJours: Number(m['delai_transfert_jours'] ?? 1),
          coutExpedition: Number(m['cout_expedition'] ?? 0),
        });
      }
    }
    rapport.dateDonnees = jeu.dateDonnees;
    void compatibilites;
    return { jeu, rapport };
  } finally {
    await pool.end().catch(() => undefined);
  }
}

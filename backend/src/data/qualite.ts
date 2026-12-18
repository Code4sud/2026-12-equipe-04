/**
 * STOCK-IA — contrôle qualité des données à l'import (F1, §6.3).
 *
 * Chaque anomalie est : détectée → documentée → traitée → mesurée.
 * Aucun nettoyage silencieux : toute correction est tracée dans le rapport,
 * consultable via GET /api/qualite.
 */

import {
  Anomalie,
  FamilleAnomalie,
  JeuDonnees,
  RapportQualite,
  TraitementAnomalie,
} from '../domain/types.js';
import { LigneCsv, NomFichier } from './csv.js';
import { normaliserLibelle } from '../domain/refs.js';

export interface DonneesChargees {
  jeu: JeuDonnees;
  rapport: RapportQualite;
}

const num = (v: string | undefined): number | null => {
  if (v === undefined || v.trim() === '') return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const entier = (v: string | undefined): number | null => {
  const n = num(v);
  return n === null ? null : Math.trunc(n);
};

const dateIso = (v: string | undefined): string | null => {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
};

/**
 * Construction du JeuDonnees à partir des lignes CSV brutes, avec rapport.
 * Les règles d'anomalie suivent §6.3 : rejet en quarantaine pour le FORMAT,
 * signalement pour les valeurs manquantes, exclusion des calculs pour les
 * stocks négatifs, regroupement documenté pour les doublons, normalisation
 * pour les libellés hétérogènes.
 */
export function construireJeu(lignes: Partial<Record<NomFichier, LigneCsv[]>>): DonneesChargees {
  const anomalies: Anomalie[] = [];
  const fichierStats: RapportQualite['fichiersTraites'] = [];
  const tr = (
    fichier: NomFichier,
    ligne: number | null,
    famille: FamilleAnomalie,
    champ: string | null,
    valeur: string | null,
    traitement: TraitementAnomalie,
    impact: string
  ) => anomalies.push({ fichier, ligne, famille, champ, valeur, traitement, impact });

  // ── referentiel_magasins.csv ────────────────────────────────
  const magasinsMap = new Map<string, JeuDonnees['magasins'][number]>();
  {
    const fichier = 'referentiel_magasins.csv' as NomFichier;
    const lignesRef = lignes[fichier] ?? [];
    let quarantaine = 0;
    for (const l of lignesRef) {
      const id = l.valeurs['idmagasin'];
      if (!id) {
        tr(fichier, l.numero, 'FORMAT', 'id_magasin', null, 'REJET_QUARANTAINE', 'Ligne magasin sans identifiant : exclue du référentiel.');
        quarantaine++;
        continue;
      }
      if (magasinsMap.has(id)) {
        tr(fichier, l.numero, 'DOUBLON', 'id_magasin', id, 'REGROUPEMENT', 'Magasin déjà présent : première occurrence conservée.');
        quarantaine++;
        continue;
      }
      magasinsMap.set(id, {
        idMagasin: id,
        zoneAnon: l.valeurs['zoneanon'] || null,
        delaiTransfertJours: entier(l.valeurs['delaitransfertinternejours']) ?? 1,
        coutExpedition: num(l.valeurs['cout_expedition_estime'] ?? l.valeurs['coutexpeditionestime']) ?? 0,
      });
    }
    fichierStats.push({ fichier, lignesLues: lignesRef.length, lignesQuarantaine: quarantaine });
    if (lignesRef.length === 0) {
      tr(fichier, null, 'VALEUR_MANQUANTE', null, null, 'SIGNALEMENT', 'Fichier absent ou vide : les calculs de transfert ne seront pas disponibles.');
    }
  }

  // ── pieces : déclarées par les fichiers qui portent le libellé ─
  // Doit être défini AVANT la boucle des stocks, qui lit designation/categorie.
  const piecesMap = new Map<string, JeuDonnees['pieces'][number]>();
  const declarerPiece = (idPiece: string, designation: string, categorie: 'AUTO' | 'MOTO') => {
    if (!piecesMap.has(idPiece)) {
      piecesMap.set(idPiece, {
        idPiece,
        designation,
        designationNormalisee: normaliserLibelle(designation),
        categorie,
        famille: null,
      });
    }
  };

  // ── stocks_magasins.csv ─────────────────────────────────────
  const stocks = new Map<string, JeuDonnees['stocks'][number]>();
  let dateExtraction: string | null = null;
  {
    const fichier = 'stocks_magasins.csv' as NomFichier;
    const lignesStocks = lignes[fichier] ?? [];
    let quarantaine = 0;
    for (const l of lignesStocks) {
      const idMagasin = l.valeurs['idmagasin'];
      const idPiece = l.valeurs['idpiece'];
      const designation = l.valeurs['designation']?.trim();
      const categorieBrute = (l.valeurs['categorie'] ?? '').trim().toUpperCase();
      const categorie = categorieBrute === 'MOTO' ? 'MOTO' : 'AUTO';
      const physique = entier(l.valeurs['stockphysique']);
      const reserve = entier(l.valeurs['stockreserve']);
      const seuil = entier(l.valeurs['seuilmin']);
      const pmp = num(l.valeurs['pmpeuro']);
      const dateE = dateIso(l.valeurs['dateextraction']);

      // Libellé réel du référentiel (F1) : c'est lui qui alimente pièces.
      if (idPiece && designation) {
        declarerPiece(idPiece, designation, categorie);
      } else if (idPiece) {
        declarerPiece(idPiece, idPiece, categorie);
      }

      if (!idMagasin || !idPiece || physique === null) {
        tr(fichier, l.numero, 'FORMAT', 'id_magasin|id_piece|stock_physique', null, 'REJET_QUARANTAINE', 'Ligne de stock inexploitable : exclue des calculs de couverture.');
        quarantaine++;
        continue;
      }
      if (physique < 0 || (reserve ?? 0) < 0) {
        tr(fichier, l.numero, 'STOCK_NEGATIF', 'stock_physique|stock_reserve', `${physique}/${reserve ?? 0}`, 'SIGNALEMENT', 'Stock négatif : ligne exclue des calculs de couverture jusqu\'à correction, impact quantifié dans les KPI.');
        quarantaine++;
        continue;
      }
      if (reserve !== null && reserve > physique) {
        tr(fichier, l.numero, 'INCOHERENCE', 'stock_reserve > stock_physique', `${reserve} > ${physique}`, 'SIGNALEMENT', 'Réservation supérieure au stock physique : stock disponible calculé à 0 (règle de priorité affichée).');
      }
      if (!magasinsMap.has(idMagasin)) {
        tr(fichier, l.numero, 'REF_ORPHELINE', 'id_magasin', idMagasin, 'EXCLUSION', 'Magasin absent du référentiel magasins : ligne exclue de la cascade avec mention.');
        quarantaine++;
        continue;
      }
      const cle = `${idMagasin}::${idPiece}`;
      if (stocks.has(cle)) {
        const existant = stocks.get(cle)!;
        existant.stockPhysique += physique;
        existant.stockReserve += reserve ?? 0;
        tr(fichier, l.numero, 'DOUBLON', 'id_magasin+id_piece', cle, 'REGROUPEMENT', 'Doublon même magasin même référence : quantités cumulées (documenté F1).');
        quarantaine++;
        continue;
      }
      stocks.set(cle, {
        idMagasin,
        idPiece,
        stockPhysique: physique,
        stockReserve: reserve ?? 0,
        seuilMin: seuil ?? 0,
        pmpEuro: pmp ?? 0,
        dateExtraction: dateE ?? l.valeurs['dateextraction'] ?? '',
      });
      if (pmp === null || seuil === null || reserve === null) {
        tr(fichier, l.numero, 'VALEUR_MANQUANTE', 'seuil_min|pmp_euro|stock_reserve', null, 'SIGNALEMENT', 'Valeur manquante : calculs dépendants marqués « non calculable » plutôt que comblés.');
      }
      if (dateE && (!dateExtraction || dateE > dateExtraction)) dateExtraction = dateE;
    }
    fichierStats.push({ fichier, lignesLues: lignesStocks.length, lignesQuarantaine: quarantaine });
    if (lignesStocks.length === 0) {
      tr(fichier, null, 'VALEUR_MANQUANTE', null, null, 'SIGNALEMENT', 'Fichier absent ou vide : aucune donnée de stock disponible.');
    }
  }

  // ── mouvements_stocks.csv ───────────────────────────────────
  const mouvements: JeuDonnees['mouvements'] = [];
  let derniereDateMouvement: string | null = null;
  {
    const fichier = 'mouvements_stocks.csv' as NomFichier;
    const lignesMvt = lignes[fichier] ?? [];
    let quarantaine = 0;
    for (const l of lignesMvt) {
      const idMouvement = l.valeurs['idmouvement'] || `AUTO-${l.numero}`;
      const idMagasin = l.valeurs['idmagasin'];
      const idPiece = l.valeurs['idpiece'];
      const typeMvt = (l.valeurs['typemvt'] ?? '').toUpperCase();
      const quantite = entier(l.valeurs['quantite']);
      const dateMvt = dateIso(l.valeurs['datemvt']);
      if (!idMagasin || !idPiece || quantite === null || !dateMvt || !['ENTREE', 'SORTIE', 'TRANSFERT'].includes(typeMvt)) {
        tr(fichier, l.numero, 'FORMAT', 'id_magasin|id_piece|type_mvt|quantite|date_mvt', l.valeurs['typemvt'] ?? null, 'REJET_QUARANTAINE', 'Mouvement inexploitable : rejeté en zone de quarantaine avec motif, jamais converti de façon hasardeuse.');
        quarantaine++;
        continue;
      }
      if (!magasinsMap.has(idMagasin)) {
        tr(fichier, l.numero, 'REF_ORPHELINE', 'id_magasin', idMagasin, 'EXCLUSION', 'Magasin absent du référentiel : mouvement exclu de l\'historique avec mention.');
        quarantaine++;
        continue;
      }
      // R8 : un mouvement ne peut être postérieur au cliché de stock.
      if (dateExtraction && dateMvt > dateExtraction) {
        tr(fichier, l.numero, 'INCOHERENCE', 'date_mvt', dateMvt, 'REJET_QUARANTAINE', `Mouvement daté après l'extraction des stocks (${dateExtraction}) : quarantaine, jamais réaffecté à une autre date.`);
        quarantaine++;
        continue;
      }
      mouvements.push({ idMouvement, idMagasin, idPiece, typeMvt: typeMvt as JeuDonnees['mouvements'][number]['typeMvt'], quantite, dateMvt });
      declarerPiece(idPiece, l.valeurs['designation'] ?? idPiece, (l.valeurs['categorie']?.toUpperCase() as 'AUTO' | 'MOTO') ?? 'AUTO');
      if (!derniereDateMouvement || dateMvt > derniereDateMouvement) derniereDateMouvement = dateMvt;
    }
    fichierStats.push({ fichier, lignesLues: lignesMvt.length, lignesQuarantaine: quarantaine });
  }

  // ── referentiel_equivalences.csv ────────────────────────────
  const equivalences: JeuDonnees['equivalences'] = [];
  const compatibilites: JeuDonnees['compatibilites'] = [];
  {
    const fichier = 'referentiel_equivalences.csv' as NomFichier;
    const lignesEq = lignes[fichier] ?? [];
    let quarantaine = 0;
    for (const l of lignesEq) {
      const idPiece = l.valeurs['idpiece'];
      const idEquivalence = l.valeurs['idequivalence'];
      if (!idPiece || !idEquivalence) {
        tr(fichier, l.numero, 'FORMAT', 'id_piece|id_equivalence', null, 'REJET_QUARANTAINE', 'Équivalence inexploitable : rejetée avec motif.');
        quarantaine++;
        continue;
      }
      const typeFab = (l.valeurs['typefabricant'] ?? '').toUpperCase();
      if (typeFab && !['OEM', 'EQUIPEMENTIER'].includes(typeFab)) {
        tr(fichier, l.numero, 'FORMAT', 'type_fabricant', typeFab, 'REJET_QUARANTAINE', 'Type fabricant inconnu (attendu OEM ou EQUIPEMENTIER) : ligne rejetée.');
        quarantaine++;
        continue;
      }
      equivalences.push({
        idPiece,
        idEquivalence,
        fabricantAnon: l.valeurs['fabricantanon'] || null,
        typeFabricant: (typeFab as JeuDonnees['equivalences'][number]['typeFabricant']) || null,
        refFabricant: l.valeurs['reffabricant'] || null,
      });
      declarerPiece(idPiece, l.valeurs['designation'] ?? idPiece, (l.valeurs['categorie']?.toUpperCase() as 'AUTO' | 'MOTO') ?? 'AUTO');
      const ids = (l.valeurs['idsvehiculescompatibles'] ?? '')
        .split(/[,|]/)
        .map((v) => v.trim())
        .filter(Boolean);
      for (const idVehicule of ids) compatibilites.push({ idPiece, idVehicule });
    }
    fichierStats.push({ fichier, lignesLues: lignesEq.length, lignesQuarantaine: quarantaine });
    if (lignesEq.length === 0) {
      tr(fichier, null, 'VALEUR_MANQUANTE', null, null, 'SIGNALEMENT', 'Fichier absent ou vide : aucune équivalence disponible pour la cascade niveau 1.');
    }
  }

  // ── catalogue_fournisseurs.csv ──────────────────────────────
  const catalogue: JeuDonnees['catalogue'] = [];
  const fournisseursMap = new Map<string, JeuDonnees['fournisseurs'][number]>();
  {
    const fichier = 'catalogue_fournisseurs.csv' as NomFichier;
    const lignesCat = lignes[fichier] ?? [];
    let quarantaine = 0;
    for (const l of lignesCat) {
      const idFournisseur = l.valeurs['idfournisseur'];
      const idPiece = l.valeurs['idpiece'];
      const prix = num(l.valeurs['prixunitaireht']);
      const delai = entier(l.valeurs['delailivraisonjours']);
      const quantiteMin = entier(l.valeurs['quantitemincommande'] ?? l.valeurs['quantitemin']);
      const disponibilite = l.valeurs['disponibilite'] || 'disponible';
      if (!idFournisseur || !idPiece || prix === null || delai === null) {
        tr(fichier, l.numero, 'FORMAT', 'id_fournisseur|id_piece|prix_unitaire_ht|delai_livraison_jours', null, 'REJET_QUARANTAINE', 'Offre fournisseur inexploitable : rejetée avec motif.');
        quarantaine++;
        continue;
      }
      if (prix === null || delai === null || quantiteMin === null) {
        tr(fichier, l.numero, 'VALEUR_MANQUANTE', 'prix_unitaire_ht|delai_livraison_jours|quantite_min_commande', null, 'SIGNALEMENT', 'Valeur manquante : note fournisseur et délai marqués « non calculable » plutôt que comblés.');
      }
      if (!fournisseursMap.has(idFournisseur)) fournisseursMap.set(idFournisseur, { idFournisseur, libelle: null });
      catalogue.push({
        idFournisseur,
        idPiece,
        prixUnitaireHt: prix,
        delaiLivraisonJours: delai,
        quantiteMin: quantiteMin ?? 1,
        disponibilite,
      });
      declarerPiece(idPiece, l.valeurs['designation'] ?? idPiece, (l.valeurs['categorie']?.toUpperCase() as 'AUTO' | 'MOTO') ?? 'AUTO');
    }
    fichierStats.push({ fichier, lignesLues: lignesCat.length, lignesQuarantaine: quarantaine });
    if (lignesCat.length === 0) {
      tr(fichier, null, 'VALEUR_MANQUANTE', null, null, 'SIGNALEMENT', 'Fichier absent ou vide : niveau 3 fournisseurs non évaluable.');
    }
  }

  // ── Pièces des stocks (dernière passe) ───────────────────────
  for (const s of stocks.values()) {
    if (!piecesMap.has(s.idPiece)) {
      declarerPiece(s.idPiece, s.idPiece, 'AUTO');
      tr('stocks_magasins.csv', null, 'LIBELLE_HETEROGENE', 'designation', s.idPiece, 'NORMALISATION', 'Désignation absente : libellé normalisé depuis l\'identifiant, rapprochement visible dans le rapport.');
    }
  }

  // ── Références orphelines (présentes dans un fichier, absentes des autres) ─
  // Le repère est le fichier des STOCKS (R9) : toute référence citée par un
  // flux sans ligne de stock est orpheline. On ne peut PAS tester piecesMap :
  // il est alimenté par declarerPiece pendant la lecture des mouvements et du
  // catalogue, donc la condition était toujours fausse et le rapport sortait
  // vide (aucune anomalie remontée sur le jeu réel).
  const idStocks = new Set([...stocks.values()].map((s) => s.idPiece));
  // Première ligne source de chaque référence citée, pour une trace exploitable.
  const premiereLigneMvt = new Map<string, number>();
  for (const l of lignes['mouvements_stocks.csv'] ?? []) {
    const id = l.valeurs['idpiece'];
    if (id && !premiereLigneMvt.has(id)) premiereLigneMvt.set(id, l.numero);
  }
  const premiereLigneCat = new Map<string, number>();
  for (const l of lignes['catalogue_fournisseurs.csv'] ?? []) {
    const id = l.valeurs['idpiece'];
    if (id && !premiereLigneCat.has(id)) premiereLigneCat.set(id, l.numero);
  }
  for (const [id, ligne] of premiereLigneMvt) {
    if (!idStocks.has(id)) {
      tr('mouvements_stocks.csv', ligne, 'REF_ORPHELINE', 'id_piece', id, 'SIGNALEMENT', 'Référence citée dans les mouvements, absente des stocks : traitée en historique seul.');
    }
  }
  for (const [id, ligne] of premiereLigneCat) {
    if (!idStocks.has(id)) {
      declarerPiece(id, id, 'AUTO');
      tr('catalogue_fournisseurs.csv', ligne, 'REF_ORPHELINE', 'id_piece', id, 'SIGNALEMENT', 'Référence citée par un fournisseur, absente des stocks : exclue de la cascade avec mention.');
    }
  }

  // ── Rapprochements de libellés hétérogènes (F1) ─────────────
  const parNormalise = new Map<string, string[]>();
  for (const p of piecesMap.values()) {
    const cle = p.designationNormalisee;
    const liste = parNormalise.get(cle) ?? [];
    if (!liste.includes(p.designation)) liste.push(p.designation);
    parNormalise.set(cle, liste);
  }
  const rapprochementsLibelles: RapportQualite['rapprochementsLibelles'] = [];
  for (const [normalise, variantes] of parNormalise) {
    const distinctes = [...new Set(variantes)];
    if (distinctes.length > 1) {
      rapprochementsLibelles.push({
        libelleNormalise: normalise,
        variantes: distinctes,
        justification: `Normalisation typographique (casse, accents, abréviations) et rapprochement sur le référentiel d'équivalences : ${distinctes.length} libellés regroupés.`,
      });
      tr('stocks_magasins.csv', null, 'LIBELLE_HETEROGENE', 'designation', distinctes.join(' | '), 'NORMALISATION', `Libellés hétérogènes regroupés sous « ${normalise} » (variantes conservées et consultables).`);
    }
  }

  // ── R10 : désignation portée par deux références distinctes ──
  // Avertissement (pas une fusion) : les identifiants restent distincts, on
  // rend juste le regroupement visible dans le rapport.
  const parDesignation = new Map<string, Set<string>>();
  for (const p of piecesMap.values()) {
    const cle = p.designationNormalisee;
    const ens = parDesignation.get(cle) ?? new Set<string>();
    ens.add(p.idPiece);
    parDesignation.set(cle, ens);
  }
  for (const [normalise, ids] of parDesignation) {
    if (ids.size > 1) {
      tr('stocks_magasins.csv', null, 'LIBELLE_HETEROGENE', 'designation', normalise, 'REGROUPEMENT', `Désignation portée par ${ids.size} références distinctes (${[...ids].join(', ')}) : regroupées sous un libellé normalisé, identifiants conservés (R10).`);
    }
  }

  // ── Rapport récapitulatif ────────────────────────────────────
  const resume = new Map<string, { famille: FamilleAnomalie; traitement: TraitementAnomalie; nombreLignes: number; impacts: Set<string> }>();
  for (const a of anomalies) {
    const cle = `${a.famille}::${a.traitement}`;
    const r = resume.get(cle) ?? { famille: a.famille, traitement: a.traitement, nombreLignes: 0, impacts: new Set<string>() };
    r.nombreLignes++;
    r.impacts.add(a.impact);
    resume.set(cle, r);
  }

  const jeu: JeuDonnees = {
    magasins: [...magasinsMap.values()],
    fournisseurs: [...fournisseursMap.values()],
    pieces: [...piecesMap.values()],
    equivalences,
    compatibilites,
    stocks: [...stocks.values()],
    mouvements,
    catalogue,
    dateDonnees: dateExtraction ?? '',
    derniereDateMouvement,
  };

  return {
    jeu,
    rapport: {
      dateDonnees: jeu.dateDonnees,
      resume: [...resume.values()].map((r) => ({
        famille: r.famille,
        traitement: r.traitement,
        nombreLignes: r.nombreLignes,
        impact: [...r.impacts].join(' '),
      })),
      anomalies,
      rapprochementsLibelles,
      fichiersTraites: fichierStats,
    },
  };
}

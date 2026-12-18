/**
 * AMIA — résolution du référentiel : normalisation des libellés et graphe
 * d'équivalences (F1, §4.1). Fonctions pures sur le JeuDonnees.
 */

import { Categorie, Equivalence, JeuDonnees, Piece } from './types.js';
import { indexerJeu } from './index.js';

/**
 * Normalisation typographique d'un libellé : casse, accents, ponctuation,
 * abréviations courantes de l'atelier (« Plaq. AV » → « plaquette avant »).
 * Utilisée pour rapprocher les désignations hétérogènes à l'import (§6.3).
 */
const ABBREVIATIONS: Array<[RegExp, string]> = [
  [/\bplaq?s?\b\.?/g, 'plaquette'],
  [/\bav\b\.?/g, 'avant'],
  [/\bar\b\.?/g, 'arriere'],
  [/\bjeu\b/g, 'jeu'],
  [/\bfilt?\b\.?/g, 'filtre'],
  [/\bbatt?\b\.?/g, 'batterie'],
  [/\bpneu?s?\b\.?/g, 'pneu'],
  [/\bhuile\b/g, 'huile'],
  [/\bfrein(s|age)?\b/g, 'frein'],
];

export function normaliserLibelle(libelle: string): string {
  let s = libelle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [motif, remplacement] of ABBREVIATIONS) s = s.replace(motif, remplacement);
  return s.replace(/\s+/g, ' ').trim();
}

/** Dédoublonnage d'une chaîne normalisée : « jeu plaquette ... » contient « plaquette ... ». */
export function libellesProches(a: string, b: string): boolean {
  const na = new Set(normaliserLibelle(a).split(' '));
  const nb = new Set(normaliserLibelle(b).split(' '));
  if (na.size === 0 || nb.size === 0) return false;
  let communs = 0;
  for (const t of na) if (nb.has(t)) communs++;
  const plusPetit = Math.min(na.size, nb.size);
  return communs >= Math.max(1, Math.ceil(plusPetit * 0.6));
}

export interface ReferenceEquivalente {
  idPiece: string;
  justification: string;
}

/**
 * Ensemble des références équivalentes à une pièce demandée (§4.1) :
 * la pièce elle-même, plus toutes les pièces partageant un `id_equivalence`,
 * chaque équivalence justifiée (fabricant, type OEM/équipementier, véhicules communs).
 */
export function resoudreEquivalences(jeu: JeuDonnees, idPiece: string): ReferenceEquivalente[] {
  const idx = indexerJeu(jeu);
  const pieceDemandee = idx.piece(idPiece);
  const resultats = new Map<string, ReferenceEquivalente>();

  // Graphe d'équivalences : accès indexé O(1) (groupes → pièces).
  for (const id of idx.piecesDuGroupe(idPiece)) {
    const equivalences = idx.equivalencesDePiece(id);
    for (const e of equivalences) {
      if (resultats.has(e.idPiece)) continue;
      resultats.set(e.idPiece, {
        idPiece: e.idPiece,
        justification: justifierEquivalence(jeu, e, pieceDemandee ?? null),
      });
    }
  }

  // Repli : rapprochement typographique si aucun graphe ne relie les pièces.
  if (resultats.size <= 1 && pieceDemandee) {
    for (const p of jeu.pieces) {
      if (p.idPiece === idPiece || resultats.has(p.idPiece)) continue;
      if (p.categorie !== pieceDemandee.categorie) continue;
      if (libellesProches(p.designation, pieceDemandee.designation)) {
        resultats.set(p.idPiece, {
          idPiece: p.idPiece,
          justification: `Rapprochement typographique de libellés : « ${p.designation} » ≈ « ${pieceDemandee.designation} » (même catégorie ${p.categorie}).`,
        });
      }
    }
  }

  return [...resultats.values()].sort((a, b) =>
    a.idPiece === idPiece ? -1 : b.idPiece === idPiece ? 1 : a.idPiece.localeCompare(b.idPiece)
  );
}

function justifierEquivalence(
  jeu: JeuDonnees,
  e: Equivalence,
  pieceDemandee: Piece | null
): string {
  const idx = indexerJeu(jeu);
  const vehiculesDemandeur = new Set(idx.vehiculesDePiece(e.idPiece));
  const communs = idx
    .vehiculesDePiece(pieceDemandee?.idPiece ?? '')
    .filter((v) => vehiculesDemandeur.has(v));
  const fabricant = e.fabricantAnon ?? 'fabricant anonymisé';
  const type = e.typeFabricant ?? 'NON_PRÉCISÉ';
  const base = `Graphe d'équivalence ${e.idEquivalence} : ${fabricant} (${type})${
    e.refFabricant ? `, réf. ${e.refFabricant}` : ''
  }.`;
  return communs.length > 0
    ? `${base} Véhicules communs : ${communs.join(', ')}.`
    : `${base} Aucun véhicule commun listé dans le référentiel.`;
}

/** Recherche large (F5.1) : référence, désignation, véhicule, catégorie. */
export interface OccurrenceRecherche {
  idPiece: string;
  designation: string;
  categorie: Categorie;
  score: number;
}

/**
 * Mots qui ne portent aucune information de pièce dans une question en
 * français courant (« où trouver des plaquettes de frein avant et combien en
 * reste-t-il ? »). Sans ce filtre, « et » matchait « GALET » et « de »
 * matchait « TENDEUR » : la recherche ramenait des galets tendeurs pour une
 * demande de plaquettes.
 */
const MOTS_VIDES = new Set([
  'de', 'des', 'du', 'la', 'le', 'les', 'un', 'une', 'au', 'aux', 'en', 'et', 'ou',
  'pour', 'sur', 'dans', 'par', 'avec', 'sans', 'ce', 'cet', 'cette', 'ces', 'mon', 'ma',
  'mes', 'notre', 'nos', 'votre', 'vos', 'son', 'sa', 'ses', 'que', 'qui', 'quoi', 'dont',
  'est', 'sont', 'il', 'elle', 'y', 'a', 'ne', 'pas', 'plus', 'moins', 'tres', 'au',
  'combien', 'quelle', 'quel', 'quelles', 'quels', 'ou', 'trouve', 'trouver', 'reste',
  'restent', 'reste-t', 't-il', 'ils', 'elles', 'tout', 'tous', 'toute', 'toutes',
  'actuel', 'actuellement', 'moment', 'piece', 'pieces', 'reference', 'references',
  'article', 'articles', 'stock', 'stocks', 'magasin', 'magasins', 'fournisseur',
  'fournisseurs', 'prix', 'meilleur', 'meilleure', 'propose', 'offre', 'offres',
  'rupture', 'risque', 'alerte', 'alertes', 'couverture', 'besoin', 'neces-', 'commande',
  'commandes', 'eviter', 'peuvent', 'peut', 'grace', 'transfert', 'transferts',
  'vehicule', 'vehicules', 'compatible', 'compatibles', 'equivalent', 'equivalents',
  'argent', 'dort', 'dormant', 'dormants', 'an', 'ans', 'annee', 'annees',
]);

/** Singulier naïf (plaquettes → plaquette, freins → frein) pour comparer les jetons. */
const singulariser = (mot: string): string =>
  mot.length > 3 && (mot.endsWith('s') || mot.endsWith('x')) ? mot.slice(0, -1) : mot;

/** Jetons porteurs de sens d'une question ou d'une désignation. */
export function tokensSignificatifs(texte: string): string[] {
  return normaliserLibelle(texte)
    .split(' ')
    .filter((m) => m.length > 1 && !MOTS_VIDES.has(m))
    .map(singulariser);
}

export function rechercherPieces(jeu: JeuDonnees, requete: string): OccurrenceRecherche[] {
  const q = normaliserLibelle(requete);
  if (!q) return [];
  const mots = [...new Set(tokensSignificatifs(requete))];
  if (mots.length === 0) return [];

  const idx = indexerJeu(jeu);
  const vehiculesConcernes = new Set(
    jeu.compatibilites
      .map((c) => c.idVehicule)
      .filter((v) => normaliserLibelle(v).includes(q) || mots.some((m) => normaliserLibelle(v).includes(m)))
  );

  const scores: Array<OccurrenceRecherche> = [];
  for (const p of jeu.pieces) {
    const np = normaliserLibelle(`${p.idPiece} ${p.designation} ${p.famille ?? ''} ${p.categorie}`);
    const jetonsPiece = new Set(np.split(' ').map(singulariser));
    let trouves = 0;
    for (const m of mots) {
      // jeton exact, ou radical de 4+ lettres inclus dans un mot de la désignation
      if (jetonsPiece.has(m) || (m.length >= 4 && np.includes(m))) trouves++;
    }
    if (trouves === 0) continue;

    let score = trouves * 10;
    if (trouves === mots.length) score += 50; // toutes les composantes de la demande
    if (np.includes(q)) score += 50;
    if (np === q) score += 100;
    if (
      vehiculesConcernes.size > 0 &&
      idx.vehiculesDePiece(p.idPiece).some((v) => vehiculesConcernes.has(v))
    ) {
      score += 30;
    }
    scores.push({ idPiece: p.idPiece, designation: p.designation, categorie: p.categorie, score });
  }
  return scores.sort((a, b) => b.score - a.score || a.idPiece.localeCompare(b.idPiece));
}

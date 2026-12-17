/**
 * STOCK-IA — résolution du référentiel : normalisation des libellés et graphe
 * d'équivalences (F1, §4.1). Fonctions pures sur le JeuDonnees.
 */

import { Categorie, Equivalence, JeuDonnees, Piece } from './types.js';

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
  const pieceDemandee = jeu.pieces.find((p) => p.idPiece === idPiece);
  const groupes = new Set(
    jeu.equivalences.filter((e) => e.idPiece === idPiece).map((e) => e.idEquivalence)
  );
  const resultats = new Map<string, ReferenceEquivalente>();

  const candidats = jeu.equivalences.filter(
    (e) => groupes.has(e.idEquivalence) || e.idPiece === idPiece
  );
  for (const e of candidats) {
    if (resultats.has(e.idPiece)) continue;
    resultats.set(e.idPiece, {
      idPiece: e.idPiece,
      justification: justifierEquivalence(jeu, e, pieceDemandee ?? null),
    });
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
  const vehiculesDemandeur = new Set(
    jeu.compatibilites.filter((c) => c.idPiece === e.idPiece).map((c) => c.idVehicule)
  );
  const communs = jeu.compatibilites
    .filter((c) => c.idPiece === (pieceDemandee?.idPiece ?? '') && vehiculesDemandeur.has(c.idVehicule))
    .map((c) => c.idVehicule);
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

export function rechercherPieces(jeu: JeuDonnees, requete: string): OccurrenceRecherche[] {
  const q = normaliserLibelle(requete);
  if (!q) return [];
  const mots = q.split(' ').filter(Boolean);
  const vehiculesConcernes = new Set(
    jeuxVehicules(jeu).filter((v) => normaliserLibelle(v).includes(q) || mots.some((m) => normaliserLibelle(v).includes(m)))
  );
  const scores = new Map<string, number>();
  for (const p of jeu.pieces) {
    const np = normaliserLibelle(`${p.idPiece} ${p.designation} ${p.famille ?? ''}`);
    let score = 0;
    if (np === q) score += 100;
    else if (np.includes(q)) score += 50;
    for (const m of mots) if (np.includes(m)) score += 10;
    if (vehiculesConcernes.size > 0) {
      const compat = jeu.compatibilites.some(
        (c) => c.idPiece === p.idPiece && vehiculesConcernes.has(c.idVehicule)
      );
      if (compat) score += 30;
    }
    if (score > 0) scores.set(p.idPiece, score);
  }
  return [...scores.entries()]
    .map(([idPiece, score]) => {
      const p = jeu.pieces.find((x) => x.idPiece === idPiece)!;
      return { idPiece, designation: p.designation, categorie: p.categorie, score };
    })
    .sort((a, b) => b.score - a.score || a.idPiece.localeCompare(b.idPiece));
}

function jeuxVehicules(jeu: JeuDonnees): string[] {
  return [...new Set(jeu.compatibilites.map((c) => c.idVehicule))];
}

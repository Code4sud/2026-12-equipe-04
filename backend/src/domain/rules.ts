/**
 * STOCK-IA — formules normatives (§5 et Annexe B).
 *
 * Règle stricte : chaque grandeur est calculée ICI, une seule fois, en fonctions
 * pures testées (test/rules.test.ts), et utilisée partout (cascade, alertes,
 * dormants, prévisions, exports). Aucune adaptation « locale » d'un écran.
 *
 * Aucune division par zéro ne renvoie 0 ou NaN : la valeur est « non calculable »
 * et explicitement signalée (§5.2).
 */

import {
  Grandeur,
  grandeur,
  nonCalculable,
} from './types.js';

/** Coefficient de sécurité par défaut (§5.1), paramétrable, affiché dans chaque calcul. */
export const COEFFICIENT_SECURITE_DEFAUT = 1.5;

/** Plancher pour éviter la division par zéro sur la couverture (Annexe B). */
const PLANCHER_CONSO = 0.01;

/** Arrondi monétaire : jamais avant la dernière opération (§5.2). */
export const arrondi2 = (v: number): number => Math.round(v * 100) / 100;

// ─────────────────────────────────────────────────────────────
// Grandeur de base
// ─────────────────────────────────────────────────────────────

/** stockDisponible = stockPhysique − stockReserve */
export function stockDisponible(stockPhysique: number, stockReserve: number): number {
  return stockPhysique - stockReserve;
}

// ─────────────────────────────────────────────────────────────
// Consommation
// ─────────────────────────────────────────────────────────────

export interface PlageConsommation {
  du: string; // ISO date
  au: string; // ISO date
  quantiteSorties: number;
  jours: number;
}

/**
 * Consommation moyenne par jour = sorties ÷ jours de période.
 * Un échantillon pointé (quantité, date) : seules les SORTIES comptent
 * (les ENTREE et TRANSFERT ne consomment pas — §6.1).
 */
export function consommationMoyenneJour(
  sorties: Array<{ dateMvt: string; quantite: number }>,
  du: string,
  au: string
): { valeur: Grandeur; plage: PlageConsommation } {
  const debut = new Date(du).getTime();
  const fin = new Date(au).getTime();
  if (Number.isNaN(debut) || Number.isNaN(fin) || fin < debut) {
    return {
      valeur: nonCalculable('Période de référence invalide.'),
      plage: { du, au, quantiteSorties: 0, jours: 0 },
    };
  }
  const jours = Math.max(1, Math.round((fin - debut) / 86_400_000) + 1);
  let total = 0;
  for (const s of sorties) {
    const t = new Date(s.dateMvt).getTime();
    if (!Number.isNaN(t) && t >= debut && t <= fin) total += s.quantite;
  }
  return {
    valeur: grandeur(total / jours),
    plage: { du, au, quantiteSorties: total, jours },
  };
}

// ─────────────────────────────────────────────────────────────
// Stock de sécurité, cessible, couverture
// ─────────────────────────────────────────────────────────────

/**
 * stockSecurite = consoMoyenneJour × delaiApproJours × coefficient (défaut 1,5).
 * Conso nulle → 0 de stock de sécurité (c'est juste : rien à couvrir).
 */
export function stockSecurite(
  consoMoyenneJour: number,
  delaiApproJours: number,
  coefficient: number = COEFFICIENT_SECURITE_DEFAUT
): Grandeur {
  if (consoMoyenneJour < 0 || delaiApproJours < 0 || coefficient < 0) {
    return nonCalculable('Paramètre négatif : stock de sécurité non calculable.');
  }
  return grandeur(consoMoyenneJour * delaiApproJours * coefficient);
}

/** quantiteCessible = max(0 ; stockDisponible − stockSecurite) */
export function quantiteCessible(disponible: number, securite: number): number {
  return Math.max(0, disponible - securite);
}

/**
 * couvertureJours = stockDisponible / max(0,01 ; consoMoyenneJour).
 * Conso strictement nulle → non calculable (jamais « infini » affiché).
 */
export function couvertureJours(disponible: number, consoMoyenneJour: number): Grandeur {
  if (consoMoyenneJour < 0) {
    return nonCalculable('Consommation négative : couverture non calculable.');
  }
  if (consoMoyenneJour === 0) {
    return nonCalculable(
      "Consommation nulle : couverture non calculable (historique sans sortie sur la période)."
    );
  }
  return grandeur(disponible / Math.max(PLANCHER_CONSO, consoMoyenneJour));
}

// ─────────────────────────────────────────────────────────────
// Offres fournisseurs
// ─────────────────────────────────────────────────────────────

/**
 * prixTotalHT = prixUnitaireHT × max(quantiteDemandee ; quantiteMinCommande).
 * Si le minimum s'applique, l'`avertissementQuantiteMin` le signale.
 */
export function prixTotalHt(
  prixUnitaireHt: number,
  quantiteDemandee: number,
  quantiteMinCommande: number
): { total: number; quantiteCommandee: number; avertissementQuantiteMin: boolean } {
  const quantiteCommandee = Math.max(quantiteDemandee, quantiteMinCommande);
  return {
    total: arrondi2(prixUnitaireHt * quantiteCommandee),
    quantiteCommandee,
    avertissementQuantiteMin: quantiteDemandee < quantiteMinCommande,
  };
}

/**
 * Normalisation d'une composante fournisseur à 0..100 sur l'ensemble des offres
 * comparées (§5.2) : la meilleure valeur = 100, la pire = 0.
 * Égalité parfaites ou offre unique → 100 (« aucune comparaison possible »).
 */
export function normaliser(valeur: number, valeurs: number[], sens: 'croissant' | 'decroissant'): number {
  const uniq = [...new Set(valeurs)];
  if (uniq.length <= 1) return 100;
  const min = Math.min(...uniq);
  const max = Math.max(...uniq);
  if (max === min) return 100;
  const brut = (valeur - min) / (max - min);
  const ajuste = sens === 'croissant' ? brut : 1 - brut;
  return Math.max(0, Math.min(100, ajuste * 100));
}

export const PONDERATION_NOTE = { prix: 0.6, delai: 0.3, dispo: 0.1 } as const;

export interface ComposantesNote {
  normPrix: number;
  normDelai: number;
  normDispo: number;
}

/** noteFournisseur = 100 × (0,6 × normPrix + 0,3 × normDelai + 0,10 × normDispo) */
export function noteFournisseur(c: ComposantesNote): number {
  const note =
    100 *
    (PONDERATION_NOTE.prix * (c.normPrix / 100) +
      PONDERATION_NOTE.delai * (c.normDelai / 100) +
      PONDERATION_NOTE.dispo * (c.normDispo / 100));
  return Math.round(note * 100) / 100;
}

/** Disponibilité immédiate : 100 si disponible immédiatement, 0 sinon (§5.2). */
export const disponibiliteImmediate = (disponibilite: string): number =>
  ['disponible', 'immédiat', 'immediat', 'oui', 'true'].includes(disponibilite.trim().toLowerCase())
    ? 100
    : 0;

// ─────────────────────────────────────────────────────────────
// Dormance et surstock (F4.2)
// ─────────────────────────────────────────────────────────────

/** Mois écoulés entre deux dates ISO (arrondi au dixième). */
export function moisDepuis(derniereDate: string | null, reference: string): number {
  if (!derniereDate) return Number.POSITIVE_INFINITY; // jamais de sortie connue
  const a = new Date(derniereDate).getTime();
  const b = new Date(reference).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.POSITIVE_INFINITY;
  return Math.round(((b - a) / 86_400_000 / 30.4375) * 10) / 10;
}

/**
 * Surstock : couverture supérieure à 18 mois de consommation (F4.2).
 * Conso nulle avec un stock positif : surstock par construction.
 */
export function estSurstock(disponible: number, consoMoyenneJour: number): boolean {
  if (disponible <= 0) return false;
  if (consoMoyenneJour <= 0) return true;
  return disponible / consoMoyenneJour > 18 * 30.4375;
}

/** Valeur immobilisée = pmp × quantité (2 décimales à l'affichage seulement). */
export function valeurImmobilisee(pmpEuro: number, quantite: number): number {
  return arrondi2(pmpEuro * quantite);
}

/**
 * STOCK-IA — service de validation et de réparation du dépôt CSV, exposé par
 * l'API (GET/POST /api/donnees/...).
 *
 * Tout passe par la même validation que la ligne de commande : ce que montre
 * l'API est exactement ce que `npm run db:check` dirait. Les corrections sont
 * consignées dans `corrections.json`, matérialisées dans un lot corrigé à
 * côté des fichiers sources, revalidées, puis réinjectées en base.
 */

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { lireDossierCsv, FICHIERS_ATTENDUS, NomFichier } from './csv.js';
import { construireJeu } from './qualite.js';
import {
  Constat,
  RapportValidation,
  formaterRapportValidation,
  validerDossier,
} from './validation.js';
import {
  Correction,
  ajouterCorrection,
  annulerCorrection,
  construireLotCorrige,
  lireJournal,
  lireLigne,
} from './reparations.js';

export interface EtatValidation {
  dossierSource: string;
  dossierLot: string;
  rapport: RapportValidation;
  /** Lignes NON CONFORMES (rejet) groupées par fichier puis par numéro de ligne. */
  lignesInvalides: Array<{
    fichier: string;
    ligne: number;
    colonnes: string[];
    valeurs: Record<string, string>;
    problemes: Array<{ regle: string; champ: string | null; valeur: string | null; message: string }>;
  }>;
  corrections: Correction[];
  lotPret: boolean;
  /** Vrai quand le lot corrigé (et non la source) est celui qui serait importé. */
  lotApplique: boolean;
  bloquants: Constat[];
}

/** Reconstruit l'état complet : source, corrections, lot corrigé, validation. */
export function etatValidation(dossierSource: string, dossierCorrections: string): EtatValidation {
  const source = resolve(dossierSource);
  const correctionsDir = resolve(dossierCorrections);
  const corrections = lireJournal(correctionsDir).corrections;

  // Le lot corrigé n'est matérialisé que si des corrections s'appliquent encore.
  const { dossier: dossierLot, appliquees } = construireLotCorrige(source, correctionsDir);
  const lotApplique = appliquees > 0 && resolve(dossierLot) !== source;

  // Validation des DEUX dossiers : la source dit ce qui reste à réparer,
  // le lot corrigé dit si la réparation est suffisante pour réinjecter.
  const rapportSource = validerDossierAvecQualite(source);
  const rapportLot = lotApplique ? validerDossierAvecQualite(dossierLot) : rapportSource;

  // Ce que l'API expose est l'état du LOT quand il existe (c'est lui qui sera
  // importé), sinon celui de la source.
  const rapport = lotApplique ? rapportLot : rapportSource;

  const rejets = rapport.constats.filter((c) => c.gravite === 'REJET');
  const parLigne = new Map<string, Constat[]>();
  for (const c of rejets) {
    if (c.ligne === null) continue;
    const cle = `${c.fichier}::${c.ligne}`;
    const liste = parLigne.get(cle) ?? [];
    liste.push(c);
    parLigne.set(cle, liste);
  }

  const lignesInvalides = [...parLigne.entries()].map(([cle, problemes]) => {
    const [fichier, num] = cle.split('::');
    const ligne = lireLigne(dossierLot, fichier as NomFichier, Number(num));
    return {
      fichier: fichier!,
      ligne: Number(num),
      colonnes: [...new Set(problemes.map((p) => p.champ).filter((x): x is string => Boolean(x)))],
      valeurs: ligne?.valeurs ?? {},
      problemes: problemes.map((p) => ({
        regle: p.regle,
        champ: p.champ,
        valeur: p.valeur,
        message: p.message,
      })),
    };
  });

  return {
    dossierSource: source,
    dossierLot,
    rapport,
    lignesInvalides,
    corrections,
    lotPret: lotApplique,
    lotApplique,
    bloquants: rapport.constats.filter((c) => c.gravite === 'BLOQUANT'),
  };
}

/** Validation + plafond de rejet (S2), calculé sur le rapport qualité. */
function validerDossierAvecQualite(dossier: string): RapportValidation {
  const rejetsParFichier: Record<string, number> = {};
  try {
    const { rapport } = construireJeu(lireDossierCsv(dossier));
    for (const f of rapport.fichiersTraites) rejetsParFichier[f.fichier] = f.lignesQuarantaine;
  } catch {
    // Un dossier illisible reste validé par sa seule structure.
  }
  return validerDossier(dossier, { rejetsParFichier });
}

export interface DemandeCorrectionApi {
  fichier: string;
  ligne: number;
  champ: string;
  nouvelleValeur: string | null;
  motif: string;
  auteur: string;
  regle?: string | undefined;
  action?: 'modifier' | 'supprimer' | undefined;
}

/** Enregistre une correction au journal, après contrôle du fichier et de la ligne. */
export function enregistrerCorrection(
  dossierSource: string,
  dossierCorrections: string,
  demande: DemandeCorrectionApi
): Correction {
  if (!(FICHIERS_ATTENDUS as readonly string[]).includes(demande.fichier)) {
    throw new Error(`Fichier inconnu : ${demande.fichier} (attendu : ${FICHIERS_ATTENDUS.join(', ')}).`);
  }
  const regle = demande.regle ?? regleDeLaLigne(dossierSource, demande.fichier as NomFichier, demande.ligne, demande.champ);
  return ajouterCorrection(resolve(dossierSource), resolve(dossierCorrections), {
    fichier: demande.fichier as NomFichier,
    ligne: demande.ligne,
    champ: demande.action === 'supprimer' ? '*' : demande.champ,
    nouvelleValeur: demande.action === 'supprimer' ? null : demande.nouvelleValeur,
    motif: demande.motif,
    auteur: demande.auteur,
    regle,
    ...(demande.action === 'supprimer' ? { action: 'supprimer' as const } : {}),
  });
}

/** Retrouve la règle en cause pour la ligne visée, pour la consigner au journal. */
function regleDeLaLigne(
  dossierSource: string,
  fichier: NomFichier,
  ligne: number,
  champ: string
): string {
  const rapport = validerDossier(resolve(dossierSource));
  const constat = rapport.constats.find(
    (c) => c.fichier === fichier && c.ligne === ligne && (champ === '' || c.champ === champ)
  );
  return constat?.regle ?? 'MANUEL';
}

export function retirerCorrection(dossierCorrections: string, id: string): boolean {
  return annulerCorrection(resolve(dossierCorrections), id);
}

/** Rendu texte du rapport, tel que `npm run db:check`. */
export function renduTexte(etat: EtatValidation): string {
  const entete = etat.lotApplique
    ? `Lot corrigé : ${etat.dossierLot}`
    : `Dépôt source : ${etat.dossierSource}`;
  return `${entete}\n\n${formaterRapportValidation(etat.rapport)}`;
}

/** Chemin du dossier source à importer, après application des corrections. */
export function dossierAImporter(dossierSource: string, dossierCorrections: string): string {
  const lot = construireLotCorrige(resolve(dossierSource), resolve(dossierCorrections));
  return lot.dossier;
}

export const journalPath = (dossierCorrections: string): string =>
  join(resolve(dossierCorrections), 'corrections.json');

export const dossierExiste = (chemin: string): boolean => existsSync(chemin);

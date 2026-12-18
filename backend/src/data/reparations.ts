/**
 * STOCK-IA — réparations d'un dépôt CSV (§8).
 *
 * Une ligne rejetée par la validation part en quarantaine. Ce module permet
 * de la CORRIGER sans jamais toucher aux fichiers d'origine : les corrections
 * forment un journal (`corrections.json`) et un lot corrigé est matérialisé à
 * côté, prêt à être revalidé puis réinjecté.
 *
 * Rien n'est silencieux : chaque correction porte la valeur d'avant, la valeur
 * d'après, la règle qui l'a motivée, l'auteur et la date. Une correction dont
 * la ligne ne correspond plus (valeur d'origine différente) est refusée : le
 * journal ne peut pas s'appliquer à un fichier qui a changé.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { FICHIERS_ATTENDUS, NomFichier, lireEnregistrements, normaliserEntete } from './csv.js';

export interface Correction {
  id: string;
  fichier: NomFichier;
  /** Numéro de ligne (1-based, en-tête = 1) tel que rendu par la validation. */
  ligne: number;
  /** Colonne corrigée, ou "*" pour une suppression de ligne. */
  champ: string;
  ancienneValeur: string | null;
  nouvelleValeur: string | null;
  /** 'modifier' remplace une valeur ; 'supprimer' retire la ligne du lot. */
  action: 'modifier' | 'supprimer';
  regle: string;
  motif: string;
  auteur: string;
  date: string;
}

export interface JournalCorrections {
  version: 1;
  corrections: Correction[];
}

const CHEMIN_JOURNAL = 'corrections.json';
const CHEMIN_LOT = 'lot';

/** Échappement RFC 4180 : guillemets autour des champs qui en ont besoin. */
export function serialiserChamp(valeur: string): string {
  if (/[;"\n\r]/.test(valeur)) return `"${valeur.replace(/"/g, '""')}"`;
  return valeur;
}

export const serialiserEnregistrement = (champs: string[]): string =>
  champs.map(serialiserChamp).join(';');

// ─────────────────────────────────────────────────────────────
// Journal
// ─────────────────────────────────────────────────────────────

export function lireJournal(dossierCorrections: string): JournalCorrections {
  const chemin = join(dossierCorrections, CHEMIN_JOURNAL);
  if (!existsSync(chemin)) return { version: 1, corrections: [] };
  try {
    const brut = JSON.parse(readFileSync(chemin, 'utf-8')) as JournalCorrections;
    if (!brut || !Array.isArray(brut.corrections)) return { version: 1, corrections: [] };
    return { version: 1, corrections: brut.corrections };
  } catch {
    return { version: 1, corrections: [] };
  }
}

function ecrireJournal(dossierCorrections: string, journal: JournalCorrections): void {
  mkdirSync(dossierCorrections, { recursive: true });
  writeFileSync(
    join(dossierCorrections, CHEMIN_JOURNAL),
    JSON.stringify(journal, null, 2) + '\n',
    'utf-8'
  );
}

/** Construit l'identifiant stable d'une correction à partir de sa cible. */
const identifiant = (fichier: string, ligne: number, champ: string): string =>
  `${fichier}:${ligne}:${champ}`;

// ─────────────────────────────────────────────────────────────
// Lecture du lot corrigé
// ─────────────────────────────────────────────────────────────

interface EnregistrementBrut {
  champs: string[];
  numero: number;
}

interface FichierDecoupe {
  entete: EnregistrementBrut;
  lignes: EnregistrementBrut[];
}

function decouperFichier(chemin: string): FichierDecoupe | null {
  if (!existsSync(chemin)) return null;
  const contenu = readFileSync(chemin, 'utf-8');
  const enregistrements = lireEnregistrements(contenu).filter((e) =>
    e.champs.some((c) => c.trim().length > 0)
  );
  if (enregistrements.length === 0) return null;
  return { entete: enregistrements[0]!, lignes: enregistrements.slice(1) };
}

export interface LigneBrute {
  enTetes: string[];
  valeurs: Record<string, string>;
  numero: number;
}

/** Lit une ligne précise d'un fichier CSV, colonnes normalisées. null si absente. */
export function lireLigne(dossierCsv: string, fichier: NomFichier, numero: number): LigneBrute | null {
  const decoupe = decouperFichier(join(dossierCsv, fichier));
  if (!decoupe) return null;
  const ligne = decoupe.lignes.find((l) => l.numero === numero);
  if (!ligne) return null;
  const valeurs: Record<string, string> = {};
  decoupe.entete.champs.forEach((c, i) => {
    valeurs[normaliserEntete(c)] = ligne.champs[i] ?? '';
  });
  return { enTetes: decoupe.entete.champs, valeurs, numero };
}

export interface ResultatApplication {
  applicables: Correction[];
  refusees: Array<{ correction: Correction; raison: string }>;
}

/** Vérifie qu'une correction s'applique encore à la ligne visée. */
export function verifierCorrections(
  dossierCsv: string,
  corrections: Correction[]
): ResultatApplication {
  const applicables: Correction[] = [];
  const refusees: Array<{ correction: Correction; raison: string }> = [];

  // Regroupement par fichier pour ne lire chaque fichier qu'une fois.
  const parFichier = new Map<NomFichier, Correction[]>();
  for (const c of corrections) {
    const liste = parFichier.get(c.fichier) ?? [];
    liste.push(c);
    parFichier.set(c.fichier, liste);
  }

  for (const [fichier, liste] of parFichier) {
    const decoupe = decouperFichier(join(dossierCsv, fichier));
    if (!decoupe) {
      for (const c of liste) refusees.push({ correction: c, raison: 'Fichier source introuvable.' });
      continue;
    }
    const enTetes = decoupe.entete.champs.map(normaliserEntete);
    for (const c of liste) {
      const ligne = decoupe.lignes.find((l) => l.numero === c.ligne);
      if (!ligne) {
        refusees.push({ correction: c, raison: `Ligne ${c.ligne} introuvable dans ${fichier}.` });
        continue;
      }
      if (c.action === 'supprimer') {
        applicables.push(c);
        continue;
      }
      const idx = enTetes.indexOf(normaliserEntete(c.champ));
      if (idx < 0) {
        refusees.push({ correction: c, raison: `Colonne ${c.champ} absente de ${fichier}.` });
        continue;
      }
      const actuelle = ligne.champs[idx] ?? '';
      if (c.ancienneValeur !== null && actuelle !== c.ancienneValeur) {
        refusees.push({
          correction: c,
          raison: `La valeur actuelle (« ${actuelle} ») diffère de l'ancienne valeur consignée : correction périmée.`,
        });
        continue;
      }
      applicables.push(c);
    }
  }
  return { applicables, refusees };
}

/**
 * Applique les corrections au dossier source et écrit le lot corrigé dans
 * `<dossierCorrections>/lot/`. Renvoie le dossier à valider et le bilan.
 * Sans correction applicable, renvoie le dossier source tel quel.
 */
export function construireLotCorrige(
  dossierCsv: string,
  dossierCorrections: string
): { dossier: string; appliquees: number; refusees: ResultatApplication['refusees'] } {
  const journal = lireJournal(dossierCorrections);
  const { applicables, refusees } = verifierCorrections(dossierCsv, journal.corrections);
  if (applicables.length === 0) {
    return { dossier: dossierCsv, appliquees: 0, refusees };
  }

  const lot = join(dossierCorrections, CHEMIN_LOT);
  rmSync(lot, { recursive: true, force: true });
  mkdirSync(lot, { recursive: true });

  const parFichier = new Map<NomFichier, Correction[]>();
  for (const c of applicables) {
    const liste = parFichier.get(c.fichier) ?? [];
    liste.push(c);
    parFichier.set(c.fichier, liste);
  }

  for (const fichier of FICHIERS_ATTENDUS) {
    const source = join(dossierCsv, fichier);
    if (!existsSync(source)) continue;
    const decoupe = decouperFichier(source);
    if (!decoupe) continue;
    const corrections = parFichier.get(fichier) ?? [];
    const enTetes = decoupe.entete.champs.map(normaliserEntete);
    const supprimer = new Set(
      corrections.filter((c) => c.action === 'supprimer').map((c) => c.ligne)
    );
    const modifier = new Map<string, Correction>();
    for (const c of corrections) {
      if (c.action === 'modifier') modifier.set(`${c.ligne}:${normaliserEntete(c.champ)}`, c);
    }

    const sortie: string[] = [serialiserEnregistrement(decoupe.entete.champs)];
    for (const ligne of decoupe.lignes) {
      if (supprimer.has(ligne.numero)) continue;
      const champs = [...ligne.champs];
      enTetes.forEach((cle, idx) => {
        const c = modifier.get(`${ligne.numero}:${cle}`);
        if (c && c.nouvelleValeur !== null) champs[idx] = c.nouvelleValeur;
      });
      sortie.push(serialiserEnregistrement(champs));
    }
    writeFileSync(join(lot, fichier), sortie.join('\n') + '\n', 'utf-8');
  }

  return { dossier: lot, appliquees: applicables.length, refusees };
}

// ─────────────────────────────────────────────────────────────
// Écriture du journal
// ─────────────────────────────────────────────────────────────

export interface DemandeCorrection {
  fichier: NomFichier;
  ligne: number;
  champ: string;
  nouvelleValeur: string | null;
  motif: string;
  auteur: string;
  regle: string;
  action?: 'modifier' | 'supprimer';
}

export class ErreurCorrection extends Error {}

/**
 * Ajoute (ou remplace) une correction au journal. La valeur d'origine est
 * relue dans le fichier source : l'appelant ne peut pas la falsifier.
 */
export function ajouterCorrection(
  dossierCsv: string,
  dossierCorrections: string,
  demande: DemandeCorrection
): Correction {
  const decoupe = decouperFichier(join(dossierCsv, demande.fichier));
  if (!decoupe) throw new ErreurCorrection(`Fichier source introuvable : ${demande.fichier}.`);
  const enTetes = decoupe.entete.champs.map(normaliserEntete);
  const ligne = decoupe.lignes.find((l) => l.numero === demande.ligne);
  if (!ligne) {
    throw new ErreurCorrection(`Ligne ${demande.ligne} introuvable dans ${demande.fichier}.`);
  }
  const action = demande.action ?? 'modifier';
  if (action === 'modifier' && ! demande.champ) {
    throw new ErreurCorrection('Indiquez la colonne à corriger (champ).');
  }
  let ancienneValeur: string | null = null;
  if (action === 'modifier') {
    const idx = enTetes.indexOf(normaliserEntete(demande.champ));
    if (idx < 0) throw new ErreurCorrection(`Colonne ${demande.champ} absente de ${demande.fichier}.`);
    ancienneValeur = ligne.champs[idx] ?? '';
    if (demande.nouvelleValeur === null || demande.nouvelleValeur === ancienneValeur) {
      throw new ErreurCorrection('La nouvelle valeur est vide ou identique à l’ancienne.');
    }
  }

  const journal = lireJournal(dossierCorrections);
  const correction: Correction = {
    id: identifiant(demande.fichier, demande.ligne, action === 'supprimer' ? '*' : demande.champ),
    fichier: demande.fichier,
    ligne: demande.ligne,
    champ: action === 'supprimer' ? '*' : demande.champ,
    ancienneValeur,
    nouvelleValeur: action === 'supprimer' ? null : demande.nouvelleValeur,
    action,
    regle: demande.regle,
    motif: demande.motif,
    auteur: demande.auteur,
    date: new Date().toISOString(),
  };
  journal.corrections = journal.corrections.filter((c) => c.id !== correction.id);
  journal.corrections.push(correction);
  ecrireJournal(dossierCorrections, journal);
  return correction;
}

export function annulerCorrection(dossierCorrections: string, id: string): boolean {
  const journal = lireJournal(dossierCorrections);
  const avant = journal.corrections.length;
  journal.corrections = journal.corrections.filter((c) => c.id !== id);
  if (journal.corrections.length === avant) return false;
  ecrireJournal(dossierCorrections, journal);
  return true;
}

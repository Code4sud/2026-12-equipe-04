/**
 * Lecture des CSV du sujet (UTF-8, séparateur ';', §6.1) et normalisation des
 * en-têtes. Aucune conversion hasardeuse : une valeur invalide est retournée
 * telle quelle pour être signalée par qualite.ts (jamais d'invention).
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const FICHIERS_ATTENDUS = [
  'stocks_magasins.csv',
  'mouvements_stocks.csv',
  'referentiel_equivalences.csv',
  'catalogue_fournisseurs.csv',
  'referentiel_magasins.csv',
] as const;

export type NomFichier = (typeof FICHIERS_ATTENDUS)[number];

export interface LigneCsv {
  fichier: NomFichier;
  numero: number; // 1 = première ligne de données (après en-tête)
  valeurs: Record<string, string>;
}

/** Normalisation d'un en-tête : minuscules, sans accent ni espace inutile. */
export function normaliserEntete(entete: string): string {
  return entete
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/** Découpage d'une ligne CSV avec des guillemets éventuels. */
export function decouperLigne(ligne: string, separateur = ';'): string[] {
  const champs: string[] = [];
  let courant = '';
  let dansGuillemets = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i]!;
    if (c === '"') {
      if (dansGuillemets && ligne[i + 1] === '"') {
        courant += '"';
        i++;
      } else dansGuillemets = !dansGuillemets;
    } else if (c === separateur && !dansGuillemets) {
      champs.push(courant);
      courant = '';
    } else courant += c;
  }
  champs.push(courant);
  return champs.map((c) => c.trim());
}

/**
 * Lecture complète d'un fichier CSV : lignes normalisées + numéros de ligne
 * sources (1-based dans le fichier, en comptant l'en-tête comme ligne 1) pour
 * la traçabilité (règle 4).
 */
export function lireCsv(chemin: string, fichier: NomFichier): LigneCsv[] {
  const contenu = readFileSync(chemin, 'utf-8').replace(/^\uFEFF/, '');
  const lignes = contenu.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lignes.length === 0) return [];
  const entetes = decouperLigne(lignes[0]!).map(normaliserEntete);
  const resultat: LigneCsv[] = [];
  for (let i = 1; i < lignes.length; i++) {
    const champs = decouperLigne(lignes[i]!);
    const valeurs: Record<string, string> = {};
    entetes.forEach((e, idx) => {
      valeurs[e] = champs[idx] ?? '';
    });
    resultat.push({ fichier, numero: i + 1, valeurs });
  }
  return resultat;
}

/** Tous les CSV présents dans un dossier, dans l'ordre attendu. */
export function lireDossierCsv(dossier: string): Partial<Record<NomFichier, LigneCsv[]>> {
  const cache: Partial<Record<NomFichier, LigneCsv[]>> = {};
  for (const f of FICHIERS_ATTENDUS) {
    const chemin = join(dossier, f);
    if (existsSync(chemin)) cache[f] = lireCsv(chemin, f);
  }
  return cache;
}

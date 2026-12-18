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

export interface EnregistrementCsv {
  champs: string[];
  /** Numéro de la ligne (1-based) où l'enregistrement COMMENCE. */
  numero: number;
}

/**
 * Découpage en enregistrements selon RFC 4180 : un champ entre guillemets peut
 * contenir le séparateur ET des retours à la ligne. Un découpage par ligne
 * naïve couperait en deux une désignation multiligne (constaté sur le jeu réel).
 */
export function lireEnregistrements(contenu: string, separateur = ';'): EnregistrementCsv[] {
  const texte = contenu.replace(/^\uFEFF/, '');
  const enregistrements: EnregistrementCsv[] = [];
  let champs: string[] = [];
  let courant = '';
  let dansGuillemets = false;
  let ligne = 1;
  let ligneDebut = 1;
  let enCours = false;

  const pousserEnregistrement = (): void => {
    if (!enCours && courant.length === 0 && champs.length === 0) return;
    enregistrements.push({ champs: [...champs, courant.trim()], numero: ligneDebut });
    champs = [];
    courant = '';
    enCours = false;
  };

  for (let i = 0; i < texte.length; i++) {
    const c = texte[i]!;
    if (c === '"') {
      if (dansGuillemets && texte[i + 1] === '"') {
        courant += '"';
        i++;
      } else dansGuillemets = !dansGuillemets;
      enCours = true;
      continue;
    }
    if (!dansGuillemets && c === separateur) {
      champs.push(courant.trim());
      courant = '';
      enCours = true;
      continue;
    }
    if (c === '\n' || c === '\r') {
      const saut = c === '\r' && texte[i + 1] === '\n' ? 2 : 1;
      if (dansGuillemets) {
        // Retour à la ligne INTERNE à un champ cité : conservé, la ligne compte.
        courant += '\n';
        i += saut - 1;
        ligne++;
        continue;
      }
      i += saut - 1;
      pousserEnregistrement();
      ligne++;
      ligneDebut = ligne;
      continue;
    }
    courant += c;
    enCours = true;
  }
  pousserEnregistrement();
  return enregistrements;
}

/**
 * Lecture complète d'un fichier CSV : lignes normalisées + numéros de ligne
 * sources (1-based dans le fichier, en comptant l'en-tête comme ligne 1) pour
 * la traçabilité (règle 4).
 */
export function lireCsv(chemin: string, fichier: NomFichier): LigneCsv[] {
  const contenu = readFileSync(chemin, 'utf-8').replace(/^\uFEFF/, '');
  const enregistrements = lireEnregistrements(contenu).filter((e) =>
    e.champs.some((c) => c.length > 0)
  );
  if (enregistrements.length === 0) return [];
  const entetes = enregistrements[0]!.champs.map(normaliserEntete);
  const resultat: LigneCsv[] = [];
  for (let i = 1; i < enregistrements.length; i++) {
    const enr = enregistrements[i]!;
    const valeurs: Record<string, string> = {};
    entetes.forEach((e, idx) => {
      valeurs[e] = enr.champs[idx] ?? '';
    });
    resultat.push({ fichier, numero: enr.numero, valeurs });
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

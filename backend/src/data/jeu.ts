/**
 * STOCK-IA — chargement des 5 CSV dans le modèle JeuDonnees (F1).
 * Point d'entrée unique de la couche « données » depuis les fichiers.
 */

import { join } from 'node:path';
import { DonneesChargees, construireJeu } from './qualite.js';
import { lireDossierCsv } from './csv.js';

export interface OptionsChargement {
  dossier: string;
  dateDonneesSecours?: string;
}

/**
 * Charge tout un dossier de CSV (les 5 fichiers du sujet, §6.1) et renvoie le
 * jeu consolidé + le rapport de qualité. Si aucun fichier n'est présent, le jeu
 * est vide mais le rapport explique pourquoi (aucune valeur inventée).
 */
export function chargerJeuDepuisCsv(options: OptionsChargement): DonneesChargees {
  const brut = lireDossierCsv(options.dossier);
  const { jeu, rapport } = construireJeu(brut);

  if (!jeu.dateDonnees && options.dateDonneesSecours) {
    jeu.dateDonnees = options.dateDonneesSecours;
    rapport.dateDonnees = jeu.dateDonnees;
    rapport.anomalies.push({
      fichier: 'stocks_magasins.csv',
      ligne: null,
      famille: 'VALEUR_MANQUANTE',
      champ: 'date_extraction',
      valeur: null,
      traitement: 'SIGNALEMENT',
      impact: `date_extraction absente : date de secours appliquée (${options.dateDonneesSecours}) pour l'affichage de la règle 4.`,
    });
  }
  return { jeu, rapport };
}

/** Nom de fichier attendu pour un chemin de données standard. */
export const cheminCsv = (dossier: string, nom: string): string => join(dossier, nom);

/**
 * STOCK-IA — npm run db:check : contrôle de validation d'un dépôt CSV avant
 * import (§8 de `Jay/documents/structure-des-csv.md`).
 *
 * Usage :
 *   npm run db:check                      → contrôle backend/data
 *   npm run db:check -- /chemin/vers/dir  → contrôle un autre dossier
 *
 * Code de sortie : 0 si le lot est accepté (même avec des avertissements),
 * 1 s'il existe au moins un constat bloquant. Ce script n'ÉCRIT rien.
 */

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { config } from '../src/config.js';
import { lireDossierCsv } from '../src/data/csv.js';
import { construireJeu } from '../src/data/qualite.js';
import { formaterRapportValidation, validerDossier } from '../src/data/validation.js';

function main(): void {
  const arg = process.argv[2];
  const dossier = resolve(arg ?? config.csvDir);

  if (!existsSync(dossier)) {
    console.error(`Dossier introuvable : ${dossier}`);
    process.exit(1);
  }

  // Le plafond de rejet (S2) se juge sur les lignes réellement écartées par
  // l'import : on demande donc d'abord le rapport qualité, puis on valide.
  const rejetsParFichier: Record<string, number> = {};
  try {
    const { rapport } = construireJeu(lireDossierCsv(dossier));
    for (const f of rapport.fichiersTraites) rejetsParFichier[f.fichier] = f.lignesQuarantaine;
  } catch (e) {
    console.error(`Contrôle qualité impossible : ${(e as Error).message}`);
  }

  const rapport = validerDossier(dossier, { rejetsParFichier });
  console.log(formaterRapportValidation(rapport));
  process.exit(rapport.bloquant ? 1 : 0);
}

main();

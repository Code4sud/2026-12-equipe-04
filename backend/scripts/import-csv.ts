/**
 * STOCK-IA — npm run db:import : importe les 5 CSV du sujet dans PostgreSQL
 * (§6.1 / F1). Contrôle qualité appliqué en amont : anomalies tracées dans
 * `anomalies_qualite`, lignes invalides en quarantaine (jamais de nettoyage
 * silencieux).
 */

import { existsSync } from 'node:fs';

import { config } from '../src/config.js';
import { lireDossierCsv } from '../src/data/csv.js';
import { construireJeu } from '../src/data/qualite.js';
import { validerDossier } from '../src/data/validation.js';
import { dossierAImporter } from '../src/data/serviceValidation.js';
import { importerJeuEnBase } from '../src/db/importCsv.js';

async function main(): Promise<void> {
  const url = config.databaseUrl;
  if (!url) {
    console.error('DATABASE_URL est absente (cf. .env.example).');
    process.exit(1);
  }
  const dossierSource = config.csvDir;
  if (!existsSync(dossierSource)) {
    console.error(`Dossier CSV introuvable : ${dossierSource}. Placez les 5 CSV du sujet dedans.`);
    process.exit(1);
  }
  // Les corrections consignées dans corrections.json sont appliquées dans un
  // lot à côté ; c'est ce lot-là qui est importé à la place des sources.
  const dossier = dossierAImporter(dossierSource, config.correctionsDir);

  const brut = lireDossierCsv(dossier);
  const fichiersTrouves = Object.entries(brut)
    .filter(([, lignes]) => (lignes?.length ?? 0) > 0)
    .map(([nom]) => nom);
  if (fichiersTrouves.length === 0) {
    // Aucun CSV nul part : ne JAMAIS écraser le rapport qualité existant en base.
    console.error(
      `Aucun CSV trouvé dans ${dossier} (attendu : les 5 fichiers du sujet, UTF-8, séparateur ';').\n` +
        `Import annulé. Pour un jeu de démonstration FICTIF : npm run db:samples.`
    );
    process.exit(1);
  }

  const { jeu, rapport } = construireJeu(brut);
  if (!jeu.dateDonnees) jeu.dateDonnees = config.fallbackDateDonnees;

  // Contrôle de validation du dépôt (§8) : refuse le lot avant toute écriture
  // en base s'il présente un constat bloquant (structure, types, clés,
  // cohérences, ou plafond de rejet). Les avertissements n'arrêtent rien.
  const rejetsParFichier: Record<string, number> = {};
  for (const f of rapport.fichiersTraites) rejetsParFichier[f.fichier] = f.lignesQuarantaine;
  const validation = validerDossier(dossier, { rejetsParFichier });
  if (validation.bloquant) {
    const bloquants = validation.constats.filter((c) => c.gravite === 'BLOQUANT');
    console.error(
      `[STOCK-IA] validation REFUSÉE : ${bloquants.length} constat(s) bloquant(s). Import annulé, rien n'a été écrit.`
    );
    for (const c of bloquants.slice(0, 20)) {
      console.error(`  ${c.fichier}:${c.ligne ?? '-'} ${c.regle} ${c.champ ?? ''} — ${c.message}`);
    }
    if (bloquants.length > 20) console.error(`  … et ${bloquants.length - 20} autres.`);
    console.error(`[STOCK-IA] détail complet : npm run db:check`);
    process.exit(1);
  }
  if (validation.resume.avertissements > 0) {
    console.warn(
      `[STOCK-IA] validation acceptée avec ${validation.resume.avertissements} avertissement(s) (voir npm run db:check).`
    );
  }

  const resume = await importerJeuEnBase(
    jeu,
    rapport,
    url,
    dossier === dossierSource ? 'csv-import' : 'csv-corrige'
  );

  console.log(`[STOCK-IA] import terminé : ${resume.stocks} stocks, ${resume.mouvements} mouvements, ${resume.pieces} pièces (jeu : ${resume.jeu}).`);
  console.log(`[STOCK-IA] qualité : ${resume.anomalies} anomalies documentées (consultable via GET /api/qualite).`);
}

main().catch((e) => {
  console.error('[STOCK-IA] échec de l\'import :', (e as Error).message);
  process.exit(1);
});

/**
 * STOCK-IA — npm run db:samples : génère le jeu de démonstration (§6.2) et :
 *  - l'écrit en CSV dans un dossier local (ignoré par git) pour le démo ;
 *  - l'importe dans PostgreSQL si DATABASE_URL est joignable.
 *
 * Jeu FICTIF identifié comme tel (import_meta.jeu = 'demo-fictif'), jamais
 * présenté comme donnée du sujet, jamais commité.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import pg from 'pg';

import { config } from '../src/config.js';
import { genererJeuDeDemo } from '../src/data/generateur.js';
import { lireDossierCsv } from '../src/data/csv.js';
import { construireJeu } from '../src/data/qualite.js';

async function main(): Promise<void> {
  const dateReference = config.fallbackDateDonnees;
  const fichiers = genererJeuDeDemo(dateReference);

  // 1. Écriture du jeu pour l'import CSV / le repli de l'API
  const dossier = resolve(config.csvDir);
  mkdirSync(dossier, { recursive: true });
  for (const f of fichiers) {
    writeFileSync(join(dossier, f.nom), f.contenu, 'utf-8');
  }
  console.log(`[STOCK-IA] jeu de démonstration FICTIF écrit dans ${dossier} (${fichiers.length} fichiers).`);

  // 2. Contrôle qualité du jeu généré (même chemin que les CSV réels)
  const { jeu, rapport } = construireJeu(lireDossierCsv(dossier));
  console.log(
    `[STOCK-IA] contrôle qualité : ${jeu.stocks.length} stocks, ${jeu.mouvements.length} mouvements, ${rapport.anomalies.length} anomalies documentées.`
  );

  // 3. Import PostgreSQL si possible (idempotent, via les mêmes règles)
  if (!config.databaseUrl) {
    console.log('[STOCK-IA] DATABASE_URL absente : import PostgreSQL ignoré (repli CSV prêt).');
    return;
  }
  const client = new pg.Client({ connectionString: config.databaseUrl, connectionTimeoutMillis: 2000 });
  try {
    await client.connect();
  } catch {
    console.log('[STOCK-IA] PostgreSQL injoignable : import ignoré, l\'API lira les CSV.');
    return;
  }
  try {
    await client.query(
      `INSERT INTO import_meta (cle, valeur) VALUES ('jeu', 'demo-fictif'), ('date_donnees', $1)
       ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur`,
      [jeu.dateDonnees]
    );
    console.log('[STOCK-IA] base marquée jeu = demo-fictif. Lancez npm run db:import pour charger les CSV générés dans PostgreSQL.');
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error('[STOCK-IA] échec de la génération :', (e as Error).message);
  process.exit(1);
});

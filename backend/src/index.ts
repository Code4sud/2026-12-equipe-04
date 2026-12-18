/**
 * STOCK-IA — démarrage Express (§9.8).
 * PostgreSQL si disponible, repli sur les CSV (ou le jeu de démonstration)
 * afin que la démonstration ne dépende jamais d'un souci d'infrastructure.
 */

import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { config } from './config.js';
import { creerApp, ContexteApp } from './app.js';
import { construireJeu } from './data/qualite.js';
import { FICHIERS_ATTENDUS, lireDossierCsv } from './data/csv.js';
import { genererJeuDeDemo } from './data/generateur.js';
import { JeuDonnees, RapportQualite } from './domain/types.js';
import { chargerDepuisPostgres, postgresDisponible } from './db/jeuPostgres.js';

interface FichierGenere {
  nom: string;
  contenu: string;
}

/** Réutilise le contrôle qualité : mêmes règles, même rapport, pour les fichiers générés. */
function construireJeuDepuisFichiers(
  fichiers: FichierGenere[],
  dateSecours: string
): { jeu: JeuDonnees; rapport: RapportQualite } {
  const dossierTemporaire = mkdtempSync(join(tmpdir(), 'stockia-demo-'));
  for (const f of fichiers) {
    if (!(FICHIERS_ATTENDUS as readonly string[]).includes(f.nom)) continue;
    writeFileSync(join(dossierTemporaire, f.nom), f.contenu, 'utf-8');
  }
  const brut = lireDossierCsv(dossierTemporaire);
  const { jeu, rapport } = construireJeu(brut);
  if (!jeu.dateDonnees) {
    jeu.dateDonnees = dateSecours;
    rapport.dateDonnees = dateSecours;
  }
  return { jeu, rapport };
}

async function preparerDonnees(): Promise<ContexteApp> {
  // 1. PostgreSQL si demandé et joignable
  if (config.dataSource !== 'csv' && config.databaseUrl) {
    if (await postgresDisponible()) {
      try {
        const { jeu, rapport } = await chargerDepuisPostgres(config.databaseUrl);
        if (jeu.pieces.length > 0) return { jeu, rapport, source: 'postgres' };
      } catch (e) {
        console.warn('[STOCK-IA] PostgreSQL indisponible, repli sur les CSV :', (e as Error).message);
      }
    }
  }

  // 2. CSV du sujet dans CSV_DIR
  const dossierCsv = resolve(config.csvDir);
  if (existsSync(dossierCsv)) {
    const brut = lireDossierCsv(dossierCsv);
    const { jeu, rapport } = construireJeu(brut);
    if (jeu.stocks.length > 0 || jeu.mouvements.length > 0) {
      if (!jeu.dateDonnees) jeu.dateDonnees = config.fallbackDateDonnees;
      return { jeu, rapport, source: 'csv' };
    }
  }

  // 3. Jeu de démonstration de secours (§6.2) : fictif, identifié comme tel
  console.warn('[STOCK-IA] Aucun CSV trouvé : chargement du jeu de démonstration FICTIF.');
  const fichiers = genererJeuDeDemo(config.fallbackDateDonnees);
  const demo = construireJeuDepuisFichiers(fichiers, config.fallbackDateDonnees);
  return { jeu: demo.jeu, rapport: demo.rapport, source: 'vide' };
}

async function demarrer(): Promise<void> {
  const contexte = await preparerDonnees();
  // Après une réinjection depuis l'API, le jeu en mémoire doit suivre la base
  // (ou les CSV) : sans ce rechargement, l'API montrerait les anciennes données.
  const contexteMutable: ContexteApp = {
    ...contexte,
    csvDir: config.csvDir,
    correctionsDir: config.correctionsDir,
    recharger: async () => {
      const frais = await preparerDonnees();
      contexteMutable.jeu = frais.jeu;
      contexteMutable.rapport = frais.rapport;
      contexteMutable.source = frais.source;
    },
  };
  const app = creerApp(contexteMutable);
  app.listen(config.port, () => {
    console.log(`[STOCK-IA] API démarrée sur http://localhost:${config.port} (source : ${contexteMutable.source}).`);
    console.log(`[STOCK-IA] Date des données : ${contexteMutable.jeu.dateDonnees || 'non disponible'}.`);
    console.log("[STOCK-IA] Aucune recommandation n'est exécutée sans validation humaine (F7).");
  });
}

demarrer().catch((e) => {
  console.error('[STOCK-IA] échec du démarrage', e);
  process.exit(1);
});

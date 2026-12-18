/**
 * STOCK-IA — configuration serveur (§9.7).
 * Aucun secret n'est commité : .env est ignoré, .env.example est versionné.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function chargerEnv(): void {
  const chemin = join(process.cwd(), '.env');
  if (!existsSync(chemin)) return;
  for (const ligne of readFileSync(chemin, 'utf-8').split(/\r?\n/)) {
    const propre = ligne.trim();
    if (!propre || propre.startsWith('#')) continue;
    const idx = propre.indexOf('=');
    if (idx <= 0) continue;
    const cle = propre.slice(0, idx).trim();
    const valeur = propre.slice(idx + 1).trim().replace(/^"|"$/g, '');
    if (!(cle in process.env)) process.env[cle] = valeur;
  }
}

chargerEnv();

export type SourceDonnees = 'auto' | 'csv' | 'postgres';

export interface Config {
  port: number;
  databaseUrl: string | null;
  csvDir: string;
  /** Dossier inscriptible où vivent le journal de corrections et le lot corrigé. */
  correctionsDir: string;
  corsOrigin: string;
  dataSource: SourceDonnees;
  fallbackDateDonnees: string;
}

/**
 * L'IA (§7.3) est servie par l'Oreus Inference API uniquement. Ses variables
 * (OREUS_API_KEY, OREUS_MODEL, OREUS_API_BASE, OREUS_EXTRA_AI_TOKEN) sont lues
 * en amont du démarrage de ce fichier : la clé n'est JAMAIS commitée, elle vit
 * dans .env (ignoré par git) . Sans elle, le client Oreus passe en
 * reformulation locale déterministe, sans perte de fonctionnalité.
 */
export const config: Config = {
  port: Number(process.env['PORT'] ?? 3000),
  databaseUrl: process.env['DATABASE_URL'] ?? null,
  csvDir: process.env['CSV_DIR'] ?? './data',
  // Chemin ÉCRIVABLE : en Docker, CSV_DIR (/app/data) est monté en lecture
  // seule, le journal de corrections ne peut donc pas vivre dedans.
  correctionsDir: process.env['CORRECTIONS_DIR'] ?? './corrections',
  corsOrigin: process.env['CORS_ORIGIN'] ?? 'http://localhost:5173',
  dataSource: (process.env['DATA_SOURCE'] as SourceDonnees) ?? 'auto',
  fallbackDateDonnees: process.env['FALLBACK_DATE_DONNEES'] ?? new Date().toISOString().slice(0, 10),
};

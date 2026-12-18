/**
 * STOCK-IA — pool PostgreSQL (client pg, §9.2).
 * Un seul point de création du pool, requis par scripts/ et src/db/jeuPostgres.ts.
 */

import pg from 'pg';

let pool: pg.Pool | null = null;

export function getPool(databaseUrl?: string): pg.Pool {
  const url = databaseUrl ?? process.env['DATABASE_URL'];
  if (!url) {
    throw new Error("DATABASE_URL est absente : impossible d'ouvrir le pool PostgreSQL.");
  }
  if (!pool) {
    pool = new pg.Pool({ connectionString: url, max: 5 });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end().catch(() => undefined);
    pool = null;
  }
}

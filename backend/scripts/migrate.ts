/**
 * STOCK-IA — npm run db:migrate : applique db/schema.sql sur PostgreSQL.
 * Idempotent : le schéma drop/recrée ses tables, relançable sans souci.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

async function main(): Promise<void> {
  const url = process.env['DATABASE_URL'];
  if (!url) {
    console.error('DATABASE_URL est absente (cf. .env.example).');
    process.exit(1);
  }
  const schema = readFileSync(join(process.cwd(), 'db', 'schema.sql'), 'utf-8');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(schema);
    console.log('[STOCK-IA] schéma PostgreSQL appliqué (db/schema.sql).');
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error('[STOCK-IA] échec de la migration :', (e as Error).message);
  process.exit(1);
});

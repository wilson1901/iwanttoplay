// Aplica migraciones SQL en orden, una sola vez cada una, dentro de una transacción.
// Uso: DATABASE_URL=... node src/migrate.mjs [--seed]
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Falta DATABASE_URL');
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  const files = (await readdir(join(root, 'migrations'))).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = await readFile(join(root, 'migrations', f), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
      await client.query('COMMIT');
      console.log(`✓ ${f}`);
    } catch (e) {
      await client.query('ROLLBACK');
      throw new Error(`Falló ${f}: ${e.message}`);
    }
  }
  if (process.argv.includes('--seed')) {
    if (process.env.NODE_ENV === 'production') throw new Error('No se cargan datos de prueba en producción');
    await client.query(await readFile(join(root, 'seeds', 'dev.sql'), 'utf8'));
    console.log('✓ seed de desarrollo');
  }
} finally {
  await client.end();
}

// Runs on every container start: creates the tables (first time only) and the first users.
// Needs SUPABASE_DB_URL (Postgres connection string from Supabase > Connect). If missing, it is skipped.
import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const dbUrl = (process.env.SUPABASE_DB_URL || '').trim();
if (!dbUrl || dbUrl.includes('[YOUR-DATABASE-PASSWORD]')) {
  console.log('[arranque] SUPABASE_DB_URL no está configurada: se omite la creación automática de tablas.');
  process.exit(0);
}

const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
try {
  await client.connect();
  const { rows } = await client.query("select to_regclass('public.hogares') as t");
  if (!rows[0].t) {
    console.log('[arranque] Creando tablas (primera vez)...');
    await client.query(await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
    console.log('[arranque] Tablas creadas.');
  } else {
    console.log('[arranque] Las tablas ya existen.');
  }
} catch (e) {
  console.error('[arranque] No se pudo preparar la base de datos:', e.message);
  console.error('[arranque] Revisa SUPABASE_DB_URL (usuario, contraseña y puerto).');
  process.exit(0); // the app still starts; the error is visible in the logs
} finally {
  await client.end().catch(() => {});
}

// Creates household + users only if none exist (the seed script checks that itself).
const r = spawnSync('node', ['scripts/seed.js'], { stdio: 'inherit', env: process.env });
if (r.status) console.error('[arranque] El seed terminó con error (revisa SUPABASE_SERVICE_ROLE_KEY).');

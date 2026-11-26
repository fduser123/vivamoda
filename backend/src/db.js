import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as appConfig } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const pool = new pg.Pool({
  connectionString: appConfig.databaseUrl,
  max: 10,
  idleTimeoutMillis: 30_000,
});

pool.on('error', (err) => {
  console.error('[db] error inesperado en el pool', err.message);
});

const MIGRATIONS_DIR = path.join(__dirname, '..', 'db', 'migrations');

/**
 * Aplica en orden las migraciones de db/migrations/*.sql que falten.
 *
 * Cada archivo se ejecuta una sola vez y queda registrado en
 * schema_migrations. La transacción por archivo evita dejar el esquema a
 * medias si una sentencia falla. Es lo que permite que una base vacía
 * reconstruya las tablas de IA que antes solo existían en la base de
 * desarrollo.
 */
export async function runMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return 0;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);

  const archivos = fs.readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  let aplicadas = 0;
  for (const archivo of archivos) {
    const ya = await pool.query('SELECT 1 FROM schema_migrations WHERE name = $1', [archivo]);
    if (ya.rowCount) continue;

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, archivo), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [archivo]);
      await client.query('COMMIT');
      aplicadas += 1;
      console.log(`[db] migración aplicada: ${archivo}`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`la migración ${archivo} falló: ${err.message}`);
    } finally {
      client.release();
    }
  }
  return aplicadas;
}

/** Aplica el esquema base y después las migraciones pendientes */
export async function ensureSchema() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(sql);
  await runMigrations();
}

/** Retorna true cuando la base está lista (con reintentos para esperar a docker compose up) */
export async function waitForDb({ attempts = 12, delayMs = 1500 } = {}) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await pool.query('SELECT 1');
      return true;
    } catch (err) {
      if (i === attempts) throw err;
      console.log(`[db] esperando base de datos… (intento ${i}/${attempts})`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

/** Convierte una fila de numeric → number (pg devuelve strings) */
export function money(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Ayudante: ejecuta consulta y normaliza filas (money/counts) */
export async function query(text, params) {
  const { rows } = await pool.query(text, params);
  return rows;
}

export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// =====================================================================
// Cola de trabajos de IA sobre PostgreSQL
//
// Por qué aquí y no BullMQ: el despliegue gratuito ya tiene Postgres y no
// puede pagar Redis. `FOR UPDATE SKIP LOCKED` da el mismo contrato (varios
// workers, sin repartir el mismo trabajo dos veces) sin otro servicio.
//
// Estados:
//   queued ──reclamo──▶ running ──éxito──▶ succeeded
//                          └──fallo con intentos──▶ queued (backoff)
//                          └──fallo sin intentos──▶ failed
//
// `recoverStale` devuelve a la cola los trabajos que quedaron en running
// porque el proceso murió (reinicio, despliegue, caída).
// =====================================================================
import { randomUUID } from 'node:crypto';
import { pool } from '../db.js';
import { esKindValido } from './kinds.js';

const ESTADOS = new Set(['queued', 'running', 'succeeded', 'failed', 'cancelled']);

function normalizar(fila) {
  if (!fila) return null;
  return {
    ...fila,
    // BIGSERIAL llega como string por el driver; el panel espera un número.
    id: Number(fila.id),
    attempts: Number(fila.attempts),
    max_attempts: Number(fila.max_attempts),
    priority: Number(fila.priority),
    duration_ms: fila.duration_ms === null ? null : Number(fila.duration_ms),
  };
}

/**
 * Encola un trabajo. Si `dedupeKey` ya está encolado o corriendo, devuelve el
 * existente en vez de duplicarlo (`existing: true`).
 */
export async function enqueue({
  kind,
  params = {},
  priority = 0,
  maxAttempts = 2,
  dedupeKey = null,
  createdBy = null,
  runAfter = null,
}) {
  if (!esKindValido(kind)) {
    const err = new Error(`Trabajo desconocido: ${kind}`);
    err.code = 'KIND_INVALIDO';
    throw err;
  }

  if (dedupeKey) {
    const { rows } = await pool.query(
      `SELECT * FROM ai_jobs
        WHERE dedupe_key = $1 AND status IN ('queued', 'running')
        ORDER BY id LIMIT 1`,
      [dedupeKey],
    );
    if (rows[0]) return { job: normalizar(rows[0]), existing: true };
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO ai_jobs (kind, params, priority, max_attempts, dedupe_key, created_by, run_after)
       VALUES ($1, $2::jsonb, $3, $4, $5, $6, COALESCE($7::timestamptz, now()))
       RETURNING *`,
      [kind, JSON.stringify(params || {}), Math.round(Number(priority) || 0),
        Math.max(1, Math.min(10, Math.round(Number(maxAttempts) || 2))),
        dedupeKey || null, createdBy || null, runAfter],
    );
    return { job: normalizar(rows[0]), existing: false };
  } catch (err) {
    // Carrera entre dos encolados con la misma clave: gana el primero.
    if (err.code === '23505' && dedupeKey) {
      const { rows } = await pool.query(
        `SELECT * FROM ai_jobs
          WHERE dedupe_key = $1 AND status IN ('queued', 'running')
          ORDER BY id LIMIT 1`,
        [dedupeKey],
      );
      if (rows[0]) return { job: normalizar(rows[0]), existing: true };
    }
    throw err;
  }
}

/**
 * Reclama un trabajo pendiente. Varios workers pueden llamar a la vez: el
 * SKIP LOCKED hace que cada uno reciba una fila distinta.
 */
export async function claim({ workerId = `w-${randomUUID().slice(0, 8)}` } = {}) {
  const { rows } = await pool.query(
    `UPDATE ai_jobs
        SET status = 'running',
            locked_by = $1,
            locked_at = now(),
            started_at = COALESCE(started_at, now()),
            attempts = attempts + 1,
            updated_at = now()
      WHERE id = (
        SELECT id FROM ai_jobs
         WHERE status = 'queued' AND run_after <= now()
         ORDER BY priority DESC, id
         FOR UPDATE SKIP LOCKED
         LIMIT 1
      )
      RETURNING *`,
    [workerId],
  );
  return normalizar(rows[0]);
}

/** Marca un trabajo como terminado y guarda su resultado y log. */
export async function succeed(jobId, { result = null, log = null, durationMs = null } = {}) {
  const { rows } = await pool.query(
    `UPDATE ai_jobs
        SET status = 'succeeded',
            finished_at = now(),
            updated_at = now(),
            duration_ms = COALESCE($3, EXTRACT(EPOCH FROM (now() - started_at)) * 1000)::int,
            result = $2::jsonb,
            log = $4,
            locked_by = NULL,
            locked_at = NULL,
            last_error = NULL
      WHERE id = $1 AND status = 'running'
      RETURNING *`,
    [jobId, result === null ? null : JSON.stringify(result), durationMs,
      log ? String(log).slice(-20_000) : null],
  );
  return normalizar(rows[0]);
}

/**
 * Registra el fallo. Si quedan intentos, lo devuelve a la cola con espera
 * exponencial (10 s, 30 s, 90 s…); si no, queda failed con el error.
 */
export async function fail(jobId, error, { retryDelayMs = null } = {}) {
  const { rows: actual } = await pool.query(
    `SELECT attempts, max_attempts FROM ai_jobs WHERE id = $1`, [jobId]);
  if (!actual[0]) return null;

  const { attempts, max_attempts: max } = actual[0];
  const puedeReintentar = attempts < max;
  const espera = retryDelayMs ?? Math.min(10 * 60_000, 10_000 * 3 ** Math.max(0, attempts - 1));
  const mensaje = String(error?.message || error || 'error desconocido').slice(0, 4000);

  const { rows } = await pool.query(
    `UPDATE ai_jobs
        SET status = $2,
            locked_by = NULL,
            locked_at = NULL,
            last_error = $3,
            finished_at = CASE WHEN $2 = 'failed' THEN now() ELSE NULL END,
            duration_ms = CASE WHEN $2 = 'failed'
                               THEN (EXTRACT(EPOCH FROM (now() - started_at)) * 1000)::int
                               ELSE duration_ms END,
            run_after = CASE WHEN $2 = 'queued' THEN now() + ($4 || ' milliseconds')::interval
                             ELSE run_after END,
            updated_at = now()
      WHERE id = $1
      RETURNING *`,
    [jobId, puedeReintentar ? 'queued' : 'failed', mensaje, String(espera)],
  );
  return normalizar(rows[0]);
}

/** Devuelve a la cola los trabajos colgados (proceso muerto o reinicio). */
export async function recoverStale({ minutes = 30 } = {}) {
  const { rowCount } = await pool.query(
    `UPDATE ai_jobs
        SET status = 'queued',
            locked_by = NULL,
            locked_at = NULL,
            run_after = now(),
            last_error = COALESCE(last_error || ' · ', '') || 'recuperado tras reinicio',
            updated_at = now()
      WHERE status = 'running'
        AND locked_at < now() - ($1 || ' minutes')::interval`,
    [String(Math.max(1, Number(minutes) || 30))],
  );
  return rowCount;
}

/** Estado agregado para el panel y /api/health. */
export async function stats() {
  const { rows } = await pool.query(`
    SELECT status, COUNT(*)::int AS n FROM ai_jobs GROUP BY status`);
  const porEstado = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  const { rows: extra } = await pool.query(`
    SELECT
      COUNT(*) FILTER (WHERE created_at >= now() - interval '24 hours')::int AS creados_24h,
      COUNT(*) FILTER (WHERE status = 'succeeded'
                        AND finished_at >= now() - interval '24 hours')::int AS ok_24h,
      COUNT(*) FILTER (WHERE status = 'failed'
                        AND finished_at >= now() - interval '24 hours')::int AS fallidos_24h,
      ROUND(AVG(duration_ms) FILTER (WHERE status = 'succeeded'
                                     AND finished_at >= now() - interval '24 hours'))::int AS duracion_media_ms,
      MIN(run_after) FILTER (WHERE status = 'queued') AS proximo
    FROM ai_jobs`);
  return {
    queued: porEstado.queued || 0,
    running: porEstado.running || 0,
    succeeded: porEstado.succeeded || 0,
    failed: porEstado.failed || 0,
    cancelled: porEstado.cancelled || 0,
    ...extra[0],
    proximo: extra[0].proximo || null,
  };
}

/** Lista para el panel. */
export async function list({ status = null, limit = 25 } = {}) {
  const filtro = status && ESTADOS.has(status) ? status : null;
  const n = Math.max(1, Math.min(100, Number(limit) || 25));
  const { rows } = filtro
    ? await pool.query(
      `SELECT id, kind, status, priority, attempts, max_attempts, run_after,
              started_at, finished_at, duration_ms, last_error, created_at, locked_by
         FROM ai_jobs WHERE status = $1 ORDER BY id DESC LIMIT $2`, [filtro, n])
    : await pool.query(
      `SELECT id, kind, status, priority, attempts, max_attempts, run_after,
              started_at, finished_at, duration_ms, last_error, created_at, locked_by
         FROM ai_jobs ORDER BY id DESC LIMIT $1`, [n]);
  return rows.map(normalizar);
}

/** Detalle con params, resultado y log. */
export async function get(jobId) {
  const { rows } = await pool.query(`SELECT * FROM ai_jobs WHERE id = $1`, [jobId]);
  return normalizar(rows[0]);
}

/** Reencola un trabajo fallido o cancelado conservando su historial. */
export async function retry(jobId) {
  const { rows } = await pool.query(
    `UPDATE ai_jobs
        SET status = 'queued', attempts = 0, run_after = now(),
            locked_by = NULL, locked_at = NULL, finished_at = NULL,
            duration_ms = NULL, last_error = NULL, updated_at = now()
      WHERE id = $1 AND status IN ('failed', 'cancelled')
      RETURNING *`,
    [jobId],
  );
  return normalizar(rows[0]);
}

// =====================================================================
// Worker de la cola de IA
//
// Se arranca con el servidor (JOBS_WORKER=true, por defecto) o aparte:
//
//   npm run jobs:worker
//
// Reclama trabajos con SKIP LOCKED, los ejecuta y guarda resultado, log y
// duración. Los fallos se reintentan con espera exponencial hasta agotar
// max_attempts. Un trabajo que quedó en running por un reinicio vuelve a la
// cola con recoverStale.
// =====================================================================
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { pool } from '../db.js';
import { claim, succeed, fail, recoverStale } from './queue.js';
import { HANDLERS } from './handlers.js';

const log = (...args) => console.log('[jobs]', ...args);

async function procesar(job, workerId) {
  const lineas = [];
  const anotar = (texto) => {
    if (!texto) return;
    lineas.push(String(texto));
    if (lineas.length > 300) lineas.shift();
  };

  const handler = HANDLERS[job.kind];
  if (!handler) {
    await fail(job.id, new Error(`No hay ejecutor para el trabajo ${job.kind}`));
    return;
  }

  const t0 = Date.now();
  try {
    const salida = await handler({ job, log: anotar });
    const duracion = Date.now() - t0;
    const texto = [lineas.join('\n'), salida?.log].filter(Boolean).join('\n');
    await succeed(job.id, {
      result: salida?.result ?? null,
      log: texto || null,
      durationMs: duracion,
    });
    log(`ok #${job.id} ${job.kind} · ${duracion} ms · ${workerId}`);
  } catch (err) {
    const duracion = Date.now() - t0;
    const actualizado = await fail(job.id, err);
    const estado = actualizado?.status === 'queued' ? 'reintento programado' : 'fallido';
    console.error(`[jobs] ${estado} #${job.id} ${job.kind} tras ${duracion} ms:`, err.message);
  }
}

/**
 * Arranca el bucle del worker.
 * @returns {{workerId:string, stop:()=>void}}
 */
export function startWorker({
  concurrency = config.jobsConcurrency,
  pollMs = config.jobsPollMs,
  staleMinutes = config.jobsStaleMinutes,
  workerId = `w-${randomUUID().slice(0, 8)}`,
} = {}) {
  const n = Math.max(1, Math.min(4, Number(concurrency) || 1));
  let parado = false;
  let ocupado = false;
  let timer = null;
  let ultimaRecuperacion = 0;

  async function tick() {
    if (parado || ocupado) return;
    ocupado = true;
    try {
      if (Date.now() - ultimaRecuperacion > 5 * 60_000) {
        const recuperados = await recoverStale({ minutes: staleMinutes });
        if (recuperados) log(`${recuperados} trabajo(s) colgado(s) devueltos a la cola`);
        ultimaRecuperacion = Date.now();
      }

      const lote = [];
      for (let i = 0; i < n; i += 1) {
        const job = await claim({ workerId });
        if (!job) break;
        lote.push(job);
      }
      if (lote.length) await Promise.all(lote.map((j) => procesar(j, workerId)));
    } catch (err) {
      // La cola no puede tumbar el proceso: se registra y se reintenta al
      // siguiente ciclo. Si la base está caída, waitForDb ya habrá fallado.
      console.error('[jobs] error en el ciclo:', err.message);
    } finally {
      ocupado = false;
      if (!parado) timer = setTimeout(tick, Math.max(500, Number(pollMs) || 2000));
      timer?.unref?.();
    }
  }

  log(`worker ${workerId} activo · concurrencia ${n} · sondeo ${pollMs} ms · python ${config.jobsPython ? 'sí' : 'no'}`);
  tick();

  return {
    workerId,
    stop() {
      parado = true;
      if (timer) clearTimeout(timer);
      log(`worker ${workerId} detenido (los trabajos en curso terminan)`);
    },
  };
}

const esDirecto = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (esDirecto) {
  // Un worker suelto no necesita el servidor HTTP: consume la misma base.
  const worker = startWorker({ concurrency: config.jobsConcurrency });
  const apagar = async (senal) => {
    log(`señal ${senal}; cerrando`);
    worker.stop();
    await pool.end().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', () => apagar('SIGINT'));
  process.on('SIGTERM', () => apagar('SIGTERM'));
  // Mantiene vivo el proceso aunque el timer esté unref.
  setInterval(() => {}, 1 << 30);
}

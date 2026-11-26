// =====================================================================
// Ejecutores de los trabajos de la cola.
//
// Los trabajos de Node llaman al módulo directamente (misma transacción de
// conexión que el resto del backend). Los de Python se lanzan como proceso
// hijo con el intérprete del venv: comparten la base por DATABASE_URL y su
// salida se guarda recortada en el job para poder diagnosticar sin SSH.
//
// En Render (512 MB) los trabajos de Python no caben: se desactivan con
// JOBS_PYTHON=false y se encolan desde la máquina local apuntando a la base
// en la nube. La cola es la misma; solo cambia quién la consume.
// =====================================================================
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { syncSales } from './sync-sales.js';
import { simularEventos } from './simular-eventos.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(__dirname, '..', '..');
const AI_DIR = path.join(BACKEND, 'ai');

/** Intérprete del venv si existe; si no, el que indique PYTHON_BIN o python3. */
function pythonBin() {
  const venv = path.join(AI_DIR, '.venv', 'bin', 'python');
  if (fs.existsSync(venv)) return venv;
  return process.env.PYTHON_BIN || 'python3';
}

/**
 * Lanza un script de Python y devuelve su salida. El timeout es real: al
 * vencer se envía SIGTERM y, si no muere en 5 s, SIGKILL.
 */
function runPython(script, args = [], { timeoutMs = 20 * 60_000, log = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    const ruta = path.join(AI_DIR, script);
    if (!fs.existsSync(ruta)) {
      return reject(new Error(`no existe ${path.relative(BACKEND, ruta)}`));
    }

    const child = spawn(pythonBin(), [ruta, ...args], {
      cwd: BACKEND,
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let salida = '';
    let cerrado = false;
    const agregar = (chunk) => {
      const texto = chunk.toString();
      salida = (salida + texto).slice(-40_000);
      log(texto.trimEnd());
    };
    child.stdout.on('data', agregar);
    child.stderr.on('data', agregar);

    const temporizador = setTimeout(() => {
      agregar(Buffer.from(`\n[cola] tiempo máximo (${Math.round(timeoutMs / 1000)} s) agotado; terminando…\n`));
      child.kill('SIGTERM');
      setTimeout(() => { if (!cerrado) child.kill('SIGKILL'); }, 5000).unref();
    }, timeoutMs);

    child.on('error', (err) => {
      clearTimeout(temporizador);
      reject(new Error(`no pude lanzar ${script}: ${err.message}`));
    });

    child.on('close', (code, signal) => {
      cerrado = true;
      clearTimeout(temporizador);
      if (code === 0) return resolve({ code, signal, salida });
      const motivo = signal ? `señal ${signal}` : `código ${code}`;
      const cola = salida.trim().split('\n').slice(-6).join(' | ');
      reject(new Error(`${script} terminó con ${motivo}${cola ? `: ${cola}` : ''}`));
    });
  });
}

export const HANDLERS = {
  async 'sales.sync'() {
    const r = await syncSales();
    return {
      result: r,
      log: `[ventas] ${r.filas} celdas escritas · ${r.reales} reales · ${r.sinteticas} sintéticas`,
    };
  },

  async 'events.simulate'({ job }) {
    const p = job.params || {};
    const r = await simularEventos({
      usuarios: Number(p.usuarios) || 25,
      sesiones: Number(p.sesiones) || 4,
      semilla: Number(p.semilla) || 7,
      force: Boolean(p.force),
    });
    return {
      result: r,
      log: r.saltado
        ? `[eventos] sin cambios (${r.motivo || `${r.existentes} sintéticos ya existen`})`
        : `[eventos] ${r.insertados} eventos sintéticos`,
    };
  },

  async 'sidecar.probe'() {
    const res = await fetch(`${config.embedServiceUrl}/health`, {
      signal: AbortSignal.timeout(8000),
    });
    const cuerpo = await res.text();
    if (!res.ok) throw new Error(`sidecar HTTP ${res.status}: ${cuerpo.slice(0, 300)}`);
    return { result: JSON.parse(cuerpo), log: `[sidecar] ${cuerpo.slice(0, 500)}` };
  },

  async 'embeddings.rebuild'({ job, log }) {
    exigirPython();
    const p = job.params || {};
    const args = [];
    if (Number(p.limite) > 0) args.push(String(Math.round(Number(p.limite))));
    if (p.force) args.push('--force');
    const r = await runPython('build_embeddings.py', args, { log });
    return { result: { codigo: r.code }, log: r.salida.slice(-4000) };
  },

  async 'attrs.extract'({ job, log }) {
    exigirPython();
    const p = job.params || {};
    const args = [];
    if (Number(p.limite) > 0) args.push(String(Math.round(Number(p.limite))));
    if (p.force) args.push('--force');
    const r = await runPython('extract_attrs.py', args, { log, timeoutMs: 40 * 60_000 });
    return { result: { codigo: r.code }, log: r.salida.slice(-4000) };
  },

  async 'demand.forecast'({ log }) {
    exigirPython();
    // Dos pasos en un solo trabajo: si falla el entrenamiento, el trabajo
    // completo se reintenta y las features se recalculan (son idempotentes).
    const a = await runPython('features.py', [], { log, timeoutMs: 20 * 60_000 });
    const b = await runPython('train_two_stage.py', [], { log, timeoutMs: 30 * 60_000 });
    return {
      result: { features: a.code, entrenamiento: b.code },
      log: (a.salida + '\n' + b.salida).slice(-4000),
    };
  },

  async 'drift.check'({ log }) {
    exigirPython();
    const r = await runPython('drift_y_futuro.py', [], { log, timeoutMs: 15 * 60_000 });
    return { result: { codigo: r.code }, log: r.salida.slice(-4000) };
  },
};

function exigirPython() {
  if (config.jobsPython) return;
  throw new Error(
    'Los trabajos de Python están desactivados en este proceso (JOBS_PYTHON=false). '
    + 'Encola el trabajo desde la máquina que tenga backend/ai/.venv, apuntando DATABASE_URL a esta base.',
  );
}

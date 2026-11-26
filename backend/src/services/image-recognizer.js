// =====================================================================
// RECONOCEDOR DE IMÁGENES — inferencia
//
// Modelo propio entrenado en ai/vision/entrenar_reconocedor.mjs: tres cabezas
// lineales (tipo de prenda, género y color) sobre el embedding de imagen de
// FashionCLIP. La imagen se vectoriza con el sidecar (ai/embed_server.py) y la
// predicción se hace aquí, en Node, sin llamar a ningún proveedor externo.
// =====================================================================
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(AQUI, '..', '..', 'ai', 'models', 'reconocedor-imagen');
const RUTA_PESOS = path.join(DIR, 'pesos.json');

let cache = null;
let cargado = false;
let errorCarga = null;

function cargar() {
  if (cargado) return cache;
  cargado = true;
  try {
    cache = JSON.parse(readFileSync(RUTA_PESOS, 'utf8'));
    cache._ruta = RUTA_PESOS;
  } catch (err) {
    errorCarga = `Modelo de visión no entrenado (${err.code || err.message}). Ejecuta npm run ai:vision`;
    cache = null;
  }
  return cache;
}

function softmax(logits) {
  const max = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - max));
  const suma = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / suma);
}

function predecir(cabeza, vector) {
  const logits = cabeza.labels.map((_, c) => {
    let s = cabeza.b[c];
    const fila = cabeza.W[c];
    for (let k = 0; k < vector.length; k++) s += fila[k] * vector[k];
    return s;
  });
  const probs = softmax(logits);
  const ranking = cabeza.labels
    .map((label, i) => ({ label, prob: Number(probs[i].toFixed(4)) }))
    .sort((a, b) => b.prob - a.prob);
  return { label: ranking[0].label, confidence: ranking[0].prob, top3: ranking.slice(0, 3) };
}

/** Estado del modelo para el panel o el Hub. */
export function recognizerStatus() {
  const modelo = cargar();
  if (!modelo) return { ok: false, reason: errorCarga };
  return {
    ok: true,
    modelo: modelo.version,
    fecha: modelo.fecha,
    dimension: modelo.dimension,
    clases: Object.fromEntries(Object.entries(modelo.cabezas).map(([k, v]) => [k, v.labels.length])),
    split: modelo.split,
  };
}

/**
 * Reconoce una imagen base64/data URL ya validada por image-input.js.
 * Devuelve tipo de prenda, género y color con su top-3 y confianza.
 */
export async function recognizeImage(base64, { timeoutMs = 25_000 } = {}) {
  const modelo = cargar();
  if (!modelo) {
    const err = new Error(errorCarga);
    err.status = 503;
    throw err;
  }

  const base = String(config.embedServiceUrl || '').replace(/\/+$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const inicio = Date.now();
  let vector;
  try {
    const res = await fetch(`${base}/embed/image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ images: [base64] }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const err = new Error(`El sidecar de embeddings respondió HTTP ${res.status}`);
      err.status = 503;
      throw err;
    }
    const body = await res.json();
    vector = body?.vectors?.[0];
    if (!Array.isArray(vector) || vector.length !== modelo.dimension) {
      const err = new Error('El sidecar devolvió un vector con dimensión inesperada');
      err.status = 503;
      throw err;
    }
  } catch (err) {
    if (err.name === 'AbortError') throw Object.assign(new Error('Timeout vectorizando la imagen'), { status: 504 });
    if (!err.status) err.status = 503;
    if (/fetch failed|ECONNREFUSED/i.test(err.message)) {
      throw Object.assign(new Error('Sidecar de embeddings no disponible (npm run ai:embed)'), { status: 503 });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  return {
    modelo: modelo.version,
    tipo: predecir(modelo.cabezas.tipo, vector),
    genero: predecir(modelo.cabezas.genero, vector),
    color: predecir(modelo.cabezas.color, vector),
    ms: Date.now() - inicio,
  };
}

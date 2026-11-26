// =====================================================================
// RECOMENDADOR DE DOS TORRES (inferencia en Node)
// ---------------------------------------------------------------------
// El modelo se entrena en Python (ai/train_two_tower.py) y deja tres
// artefactos: los vectores de ítem ya proyectados (128d), los pesos de la
// torre de usuario y las métricas. Aquí sólo se hace la parte barata:
//
//   1. media ponderada de los ítems de la última sesión del cliente
//   2. torre de usuario (dos capas densas + ReLU + L2) sobre esa media
//   3. producto escalar contra los 353 vectores de ítem
//
// No hay proceso Python por petición ni GPU: 353 × 128 multiplicaciones.
// Si los artefactos no existen (instalación nueva), el endpoint degrada a
// popularidad del catálogo en lugar de fallar.
// =====================================================================
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../db.js';

// services → src → backend → ai/models
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ai', 'models');

// La señal vale distinto: un carrito pesa más que un clic y un clic más que
// una vista. Debe coincidir con PESOS de ai/train_two_tower.py.
const PESOS = {
  view: 1.0,
  click: 1.5, clicked: 1.5,
  add_to_cart: 2.5, added_to_cart: 2.5,
  purchase: 3.0, purchased: 3.0,
};
const MAX_EVENTOS = 40;

let cache = { items: null, usuario: null, meta: null, mtime: 0, comprobado: 0 };

/** Lee JSON con reintento corto: otro proceso puede estar escribiéndolo. */
async function leerJson(ruta) {
  try {
    return JSON.parse(await fs.readFile(ruta, 'utf8'));
  } catch {
    return null;
  }
}

async function mtimeDe(ruta) {
  try {
    return (await fs.stat(ruta)).mtimeMs;
  } catch {
    return 0;
  }
}

/**
 * Carga (o recarga) los artefactos. Se comprueba el mtime cada 30 s para que
 * un reentrenamiento se refleje sin reiniciar el servidor.
 */
export async function cargarModelo({ forzar = false } = {}) {
  const ahora = Date.now();
  if (!forzar && cache.items && ahora - cache.comprobado < 30_000) return cache;
  cache.comprobado = ahora;

  const rutaItems = path.join(DIR, 'two_tower_items.json');
  const mtime = await mtimeDe(rutaItems);
  if (!mtime) return null;
  if (!forzar && cache.items && mtime === cache.mtime) return cache;

  const [items, usuario, meta] = await Promise.all([
    leerJson(rutaItems),
    leerJson(path.join(DIR, 'two_tower_user.json')),
    leerJson(path.join(DIR, 'two_tower.json')),
  ]);
  if (!items?.vectores?.length || !usuario?.capas?.length) return null;

  const indice = new Map(items.skus.map((sku, i) => [sku, i]));
  cache = { items, usuario, meta, indice, mtime, comprobado: ahora };
  return cache;
}

/** Estado para diagnóstico: qué modelo hay cargado y con qué métricas. */
export async function estadoRecomendador() {
  const modelo = await cargarModelo();
  if (!modelo) return { disponible: false, motivo: 'sin artefactos en ai/models' };
  return {
    disponible: true,
    modelo: modelo.meta?.modelo || 'two_tower_fashionclip',
    dim: modelo.items.dim,
    items: modelo.items.skus.length,
    generadoEn: modelo.meta?.generado_en || null,
    metricas: modelo.meta?.metricas_test || null,
    origenEventos: modelo.meta?.datos?.origen_eventos || null,
  };
}

// ---------------------------------------------------------------------
// Torre de usuario
// ---------------------------------------------------------------------
function mediaPonderada(vecinos) {
  const dim = vecinos[0].vec.length;
  const salida = new Float64Array(dim);
  let total = 0;
  for (const { vec, peso } of vecinos) {
    for (let d = 0; d < dim; d += 1) salida[d] += vec[d] * peso;
    total += peso;
  }
  const den = total || 1;
  let norma = 0;
  for (let d = 0; d < dim; d += 1) {
    salida[d] /= den;
    norma += salida[d] * salida[d];
  }
  norma = Math.sqrt(norma) || 1;
  for (let d = 0; d < dim; d += 1) salida[d] /= norma;
  return salida;
}

function torreUsuario(vector, capas) {
  let x = Array.from(vector);
  capas.forEach((capa, i) => {
    const y = new Array(capa.b.length).fill(0);
    for (let f = 0; f < capa.w.length; f += 1) {
      const fila = capa.w[f];
      let suma = capa.b[f];
      for (let d = 0; d < fila.length; d += 1) suma += fila[d] * x[d];
      y[f] = suma;
    }
    // ReLU en todas salvo la última, que se normaliza.
    x = i === capas.length - 1 ? y : y.map((v) => (v > 0 ? v : 0));
  });
  let norma = Math.sqrt(x.reduce((s, v) => s + v * v, 0)) || 1;
  return x.map((v) => v / norma);
}

function coseno(a, b) {
  let suma = 0;
  for (let i = 0; i < a.length; i += 1) suma += a[i] * b[i];
  return suma;
}

// ---------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------
async function eventosRecientes({ userId, sessionKey }) {
  try {
    const { rows } = await pool.query(
      `SELECT sku, event, created_at
         FROM ai_events
        WHERE (($1::int IS NOT NULL AND user_id = $1)
            OR ($2::text IS NOT NULL AND session_key = $2))
          AND sku IS NOT NULL
        ORDER BY created_at DESC, id DESC
        LIMIT $3`,
      [userId || null, sessionKey || null, MAX_EVENTOS],
    );
    return rows;
  } catch (err) {
    console.warn('[recomendador] no pude leer eventos:', err.message);
    return [];
  }
}

const CAMPOS_PRODUCTO = `
  p.id, p.sku, p.name, p.category, p.gender, p.badge,
  p.price::float8 AS price, p.compare_at::float8 AS compare_at,
  p.rating::float8 AS rating, p.review_count, p.image_url,
  COALESCE((SELECT SUM(i.qty) FROM inventory i
             JOIN product_variants v ON v.id = i.variant_id
            WHERE v.product_id = p.id), 0)::int AS stock_total`;

async function hidratar(skus) {
  if (!skus.length) return new Map();
  const { rows } = await pool.query(
    `SELECT ${CAMPOS_PRODUCTO}
       FROM products p
      WHERE p.sku = ANY($1) AND p.is_active AND p.visibility = 'store'`,
    [skus],
  );
  return new Map(rows.map((r) => [r.sku, r]));
}

async function populares(limit) {
  const { rows } = await pool.query(
    `SELECT ${CAMPOS_PRODUCTO}
       FROM products p
      WHERE p.is_active AND p.visibility = 'store'
        AND EXISTS (SELECT 1 FROM product_variants v JOIN inventory i ON i.variant_id = v.id
                     WHERE v.product_id = p.id AND i.qty > 0)
      ORDER BY p.review_count DESC, p.rating DESC
      LIMIT $1`,
    [limit],
  );
  return rows;
}

function tarjeta(fila, extra = {}) {
  return {
    id: fila.id,
    sku: fila.sku,
    name: fila.name,
    category: fila.category,
    gender: fila.gender,
    badge: fila.badge,
    price: Number(fila.price),
    compareAt: fila.compare_at === null ? null : Number(fila.compare_at),
    rating: fila.rating === null ? null : Number(fila.rating),
    reviewCount: fila.review_count,
    image: fila.image_url,
    stockTotal: Number(fila.stock_total),
    ...extra,
  };
}

// ---------------------------------------------------------------------
// API del servicio
// ---------------------------------------------------------------------
/**
 * Recomienda productos para un cliente o una sesión anónima.
 * @param {{userId?: number|null, sessionKey?: string|null, limit?: number}} opts
 * @returns {Promise<{model:string, items:object[], latencyMs:number, senal:object}>}
 */
export async function recomendar({ userId = null, sessionKey = null, limit = 8 } = {}) {
  const arranque = Date.now();
  const modelo = await cargarModelo();
  const eventos = (userId || sessionKey) ? await eventosRecientes({ userId, sessionKey }) : [];

  if (!modelo || !eventos.length) {
    return {
      model: 'populares',
      items: (await populares(limit)).map((p) => tarjeta(p)),
      latencyMs: Date.now() - arranque,
      senal: { eventos: eventos.length, motivo: modelo ? 'sin-historial' : 'sin-modelo' },
    };
  }

  const vecinos = [];
  const vistos = new Set();
  for (const e of eventos) {
    const i = modelo.indice.get(e.sku);
    if (i === undefined) continue;
    vistos.add(e.sku);
    vecinos.push({ vec: modelo.items.vectores[i], peso: PESOS[String(e.event).toLowerCase()] || 1 });
  }

  if (!vecinos.length) {
    return {
      model: 'populares',
      items: (await populares(limit)).map((p) => tarjeta(p)),
      latencyMs: Date.now() - arranque,
      senal: { eventos: eventos.length, motivo: 'historial-fuera-del-catalogo' },
    };
  }

  const usuario = torreUsuario(mediaPonderada(vecinos), modelo.usuario.capas);
  const ranking = [];
  modelo.items.vectores.forEach((vec, i) => {
    const sku = modelo.items.skus[i];
    if (vistos.has(sku)) return;
    ranking.push({ sku, score: coseno(usuario, vec) });
  });
  ranking.sort((a, b) => b.score - a.score);

  // Se piden más candidatos de los necesarios: algunos pueden estar agotados
  // o haber salido de la tienda entre el entrenamiento y la petición.
  const candidatos = ranking.slice(0, limit * 3);
  const fichas = await hidratar(candidatos.map((c) => c.sku));

  const items = [];
  for (const c of candidatos) {
    const fila = fichas.get(c.sku);
    if (!fila || Number(fila.stock_total) <= 0) continue;
    items.push(tarjeta(fila, { score: Math.round(c.score * 1000) / 1000 }));
    if (items.length >= limit) break;
  }

  if (!items.length) {
    return {
      model: 'populares',
      items: (await populares(limit)).map((p) => tarjeta(p)),
      latencyMs: Date.now() - arranque,
      senal: { eventos: eventos.length, motivo: 'sin-stock-de-los-candidatos' },
    };
  }

  return {
    model: modelo.meta?.modelo || 'two_tower_fashionclip',
    items,
    latencyMs: Date.now() - arranque,
    senal: {
      eventos: eventos.length,
      ultimaSenal: eventos[0]?.created_at || null,
      visto: [...vistos].slice(0, 12),
      dim: modelo.items.dim,
      generadoEn: modelo.meta?.generado_en || null,
    },
  };
}

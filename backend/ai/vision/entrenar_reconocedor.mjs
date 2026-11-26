// =====================================================================
// RECONOCEDOR DE IMÁGENES DE VIVAMODA — entrenamiento
//
// Usa los embeddings de imagen de FashionCLIP que ya están en PostgreSQL
// (product_embeddings.image_vec, 512-d) y las etiquetas reales del catálogo
// (product_ai_attrs + products.gender) para entrenar tres cabezas de
// clasificación: tipo de prenda, género y color principal.
//
// No vuelve a vectorizar nada: entrena sobre los 334 vectores existentes.
// Salida: ai/models/reconocedor-imagen/{pesos.json,metricas.json,dataset.json}
//
// Uso: npm run ai:vision
// =====================================================================
import { Pool } from 'pg';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../../src/config.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SALIDA = path.join(AQUI, '..', 'models', 'reconocedor-imagen');
const DIM = 512;
const VAL_RATIO = 0.2;
const EPOCAS = 400;
const LR = 0.5;
const LAMBDA = 1e-3;

const pool = new Pool({ connectionString: config.databaseUrl });

// Quita tildes y homogeneiza: "Marrón" y "marron" son la misma clase.
const norm = (s) => String(s ?? '').trim().toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\s+/g, ' ');
const sha = (s) => createHash('sha256').update(String(s)).digest('hex');

const { rows } = await pool.query(`
  SELECT p.sku, p.name, p.gender, p.category,
         a.garment_type, a.color_main,
         e.image_vec::text AS vec
  FROM product_embeddings e
  JOIN products p ON p.id = e.product_id
  LEFT JOIN product_ai_attrs a ON a.product_id = p.id
  WHERE e.image_vec IS NOT NULL AND p.is_active = TRUE
  ORDER BY p.sku`);

if (rows.length < 80) {
  console.error(`[vision] solo ${rows.length} vectores: ejecuta npm run ai:embeddings`);
  process.exit(1);
}

const datos = rows.map((r) => ({
  sku: r.sku,
  name: r.name,
  x: JSON.parse(r.vec),
  genero: norm(r.gender) || 'sin dato',
  tipo: norm(r.garment_type) || 'otros',
  color: norm(r.color_main) || 'otros',
}));

for (const d of datos) {
  if (d.x.length !== DIM) {
    console.error(`[vision] ${d.sku} tiene dimensión ${d.x.length}, se esperaba ${DIM}`);
    process.exit(1);
  }
}

/** Agrupa las clases con menos de `minimo` ejemplos en "otros". */
function agrupar(valores, minimo) {
  const cuenta = new Map();
  for (const v of valores) cuenta.set(v, (cuenta.get(v) || 0) + 1);
  const conservadas = new Set([...cuenta].filter(([, n]) => n >= minimo).map(([v]) => v));
  return valores.map((v) => (conservadas.has(v) ? v : 'otros'));
}

datos.forEach((d, i) => {
  d.tipo = agrupar(datos.map((x) => x.tipo), 6)[i];
  d.color = agrupar(datos.map((x) => x.color), 5)[i];
});

// ---------- Split estratificado por tipo de prenda ----------
const porTipo = new Map();
for (const d of datos) {
  if (!porTipo.has(d.tipo)) porTipo.set(d.tipo, []);
  porTipo.get(d.tipo).push(d);
}
const train = [];
const val = [];
for (const lista of porTipo.values()) {
  const orden = [...lista].sort((a, b) => sha(a.sku).localeCompare(sha(b.sku)));
  const nVal = Math.max(1, Math.round(orden.length * VAL_RATIO));
  orden.forEach((d, i) => (i < nVal ? val : train).push(d));
}

// ---------- Regresión softmax con L2 y peso por clase ----------
function softmax(logits) {
  const max = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - max));
  const suma = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / suma);
}

function entrenarCabeza(clave) {
  const labels = [...new Set(train.map((d) => d[clave]))].sort();
  const C = labels.length;
  const idx = new Map(labels.map((l, i) => [l, i]));
  const W = Array.from({ length: C }, () => new Float64Array(DIM));
  const b = new Float64Array(C);

  const cuenta = new Array(C).fill(0);
  for (const d of train) cuenta[idx.get(d[clave])] += 1;
  const N = train.length;
  const peso = train.map((d) => {
    const c = idx.get(d[clave]);
    return cuenta[c] ? Math.sqrt(N / (C * cuenta[c])) : 1;
  });
  const media = peso.reduce((a, b2) => a + b2, 0) / N;

  for (let epoca = 0; epoca < EPOCAS; epoca++) {
    const gW = Array.from({ length: C }, () => new Float64Array(DIM));
    const gb = new Float64Array(C);
    let perdida = 0;

    train.forEach((d, i) => {
      const logits = new Float64Array(C);
      for (let c = 0; c < C; c++) {
        let s = b[c];
        const wc = W[c];
        for (let k = 0; k < DIM; k++) s += wc[k] * d.x[k];
        logits[c] = s;
      }
      const p = softmax([...logits]);
      const y = idx.get(d[clave]);
      perdida -= Math.log(Math.max(p[y], 1e-12));
      const wi = peso[i] / media;
      for (let c = 0; c < C; c++) {
        const g = wi * (p[c] - (c === y ? 1 : 0));
        if (g === 0) continue;
        const gwc = gW[c];
        for (let k = 0; k < DIM; k++) gwc[k] += g * d.x[k];
        gb[c] += g;
      }
    });

    for (let c = 0; c < C; c++) {
      const gwc = gW[c];
      for (let k = 0; k < DIM; k++) {
        W[c][k] -= LR * (gwc[k] / N + LAMBDA * W[c][k]);
      }
      b[c] -= LR * (gb[c] / N);
    }
    if (epoca % 100 === 0 || epoca === EPOCAS - 1) {
      console.log(`  [${clave}] época ${epoca} · pérdida ${(perdida / N).toFixed(4)}`);
    }
  }

  const predecir = (d) => {
    const logits = labels.map((_, c) => {
      let s = b[c];
      for (let k = 0; k < DIM; k++) s += W[c][k] * d.x[k];
      return s;
    });
    const p = softmax(logits);
    return labels.map((label, i) => ({ label, prob: p[i] })).sort((a, b2) => b2.prob - a.prob);
  };

  let top1 = 0;
  let top3 = 0;
  const aciertos = new Map(labels.map((l) => [l, { total: 0, ok: 0 }]));
  for (const d of val) {
    const r = predecir(d);
    const real = d[clave];
    if (r[0].label === real) top1 += 1;
    if (r.slice(0, 3).some((x) => x.label === real)) top3 += 1;
    const acc = aciertos.get(real);
    if (acc) { acc.total += 1; if (r[0].label === real) acc.ok += 1; }
  }

  const metricas = {
    clases: labels,
    soporte_train: Object.fromEntries(labels.map((l) => [l, cuenta[idx.get(l)]])),
    top1: Number((top1 / val.length).toFixed(4)),
    top3: Number((top3 / val.length).toFixed(4)),
    val: val.length,
    recall_por_clase: Object.fromEntries([...aciertos].map(([l, v]) => [l, v.total ? Number((v.ok / v.total).toFixed(3)) : null])),
  };

  return {
    labels,
    W: W.map((fila) => [...fila].map((v) => Number(v.toFixed(6)))),
    b: [...b].map((v) => Number(v.toFixed(6))),
    metricas,
  };
}

console.log(`[vision] ${datos.length} vectores · train ${train.length} · val ${val.length}`);
console.log('[vision] entrenando cabezas…');
const cabezas = {
  tipo: entrenarCabeza('tipo'),
  color: entrenarCabeza('color'),
  genero: entrenarCabeza('genero'),
};

await mkdir(SALIDA, { recursive: true });
const modelo = {
  version: 'vivamoda-vision-v1',
  fecha: new Date().toISOString(),
  dimension: DIM,
  base_embeddings: 'Marqo/marqo-fashionCLIP (image_vec)',
  fuente: 'PostgreSQL vivamoda: product_embeddings + product_ai_attrs + products',
  split: { train: train.length, val: val.length, ratio_val: VAL_RATIO },
  cabezas,
};
await writeFile(path.join(SALIDA, 'pesos.json'), JSON.stringify(modelo), 'utf8');

const metricas = {
  version: modelo.version,
  fecha: modelo.fecha,
  split: modelo.split,
  resumen: Object.fromEntries(Object.entries(cabezas).map(([k, v]) => [k, {
    top1: v.metricas.top1, top3: v.metricas.top3, clases: v.labels.length, val: v.metricas.val,
  }])),
  detalle: Object.fromEntries(Object.entries(cabezas).map(([k, v]) => [k, v.metricas])),
  skus_train: train.map((d) => d.sku),
  skus_val: val.map((d) => d.sku),
};
await writeFile(path.join(SALIDA, 'metricas.json'), JSON.stringify(metricas, null, 2) + '\n', 'utf8');

console.log('[vision] resultados en validación:');
for (const [k, v] of Object.entries(cabezas)) {
  console.log(`  ${k.padEnd(7)} top1 ${(v.metricas.top1 * 100).toFixed(1)} % · top3 ${(v.metricas.top3 * 100).toFixed(1)} % · ${v.labels.length} clases`);
}
console.log(`[vision] modelo guardado en ${SALIDA}`);
await pool.end();

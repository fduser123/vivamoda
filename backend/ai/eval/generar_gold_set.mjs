#!/usr/bin/env node
// =====================================================================
// Genera el gold set de recuperación semántica a partir del catálogo.
//
//   node ai/eval/generar_gold_set.mjs
//
// Reglas:
//   - Cada consulta combina garment_type + color_main + occasion de
//     product_ai_attrs. No hay juicio humano: es una referencia reproducible
//     para detectar regresiones del índice y del modelo.
//   - Solo se usan productos activos y con embedding, porque un SKU sin
//     vector nunca podría recuperarse.
//   - Se seleccionan 200 combinaciones repartidas por tipo de prenda (no
//     todas las de las categorías más frecuentes).
//   - `esperados` guarda hasta 8 SKU de la combinación para que Recall@10
//     siga siendo interpretable cuando una consulta tiene muchos productos.
//
// El archivo se versiona; vuelve a ejecutarlo cuando cambie el catálogo o
// extract_attrs.py. El evaluador no lo genera solo: así una regresión de
// datos queda visible en el diff.
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../../src/db.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SALIDA = path.join(AQUI, 'gold_set.json');
const TOTAL = 200;
const MAX_ESPERADOS = 8;

const OCASION = {
  boda: 'una boda',
  fiesta: 'una fiesta',
  noche: 'la noche',
  oficina: 'la oficina',
  diario: 'el día a día',
  casual: 'un look casual',
  deporte: 'hacer deporte',
  playa: 'la playa',
  formal: 'un evento formal',
  verano: 'el verano',
  invierno: 'el invierno',
  entretiempo: 'media temporada',
};

// "en color …" evita concordar el adjetivo con cada prenda (blusa blanca,
// chaqueta negra, conjunto azul): la consulta sigue siendo natural y el
// generador no necesita un diccionario de géneros.
const PLANTILLAS = [
  (prenda, color, ocasion) => `busco ${prenda} en color ${color} para ${ocasion}`,
  (prenda, color, ocasion) => `necesito ${prenda} de color ${color} para ${ocasion}`,
  (prenda, color, ocasion) => `quiero ver ${prenda} en color ${color} para ${ocasion}`,
  (prenda, color, ocasion) => `para ${ocasion}, un look con ${prenda} de color ${color}`,
  (prenda, color, ocasion) => `recomiéndame ${prenda} en color ${color} para ${ocasion}`,
  (prenda, color, ocasion) => `${prenda} de color ${color} para ${ocasion}`,
];

const slug = (texto) => texto
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

const { rows } = await pool.query(
  `
  WITH combos AS (
    SELECT a.garment_type,
           a.color_main,
           o.occasion,
           COUNT(DISTINCT p.sku)::int AS total,
           array_agg(DISTINCT p.sku ORDER BY p.sku) AS skus
    FROM product_ai_attrs a
    JOIN products p ON p.id = a.product_id AND p.is_active = TRUE
    JOIN product_embeddings e ON e.product_id = a.product_id
    CROSS JOIN LATERAL unnest(a.occasion) AS o(occasion)
    WHERE a.garment_type IS NOT NULL
      AND a.garment_type <> 'no aplica'
      AND a.color_main IS NOT NULL
      AND a.color_main <> 'no aplica'
      AND o.occasion IS NOT NULL
    GROUP BY a.garment_type, a.color_main, o.occasion
    HAVING COUNT(DISTINCT p.sku) BETWEEN 1 AND 12
  ),
  ranked AS (
    SELECT *,
           row_number() OVER (
             PARTITION BY garment_type
             ORDER BY md5(garment_type || '|' || color_main || '|' || occasion)
           ) AS posicion
    FROM combos
  )
  SELECT garment_type, color_main, occasion, total, skus
  FROM ranked
  ORDER BY posicion, garment_type, color_main, occasion
  LIMIT $1
  `,
  [TOTAL],
);

if (rows.length < TOTAL) {
  throw new Error(`solo hay ${rows.length} combinaciones elegibles; se necesitan ${TOTAL}`);
}

const consultas = rows.map((fila, i) => {
  const ocasion = OCASION[fila.occasion] || fila.occasion;
  const plantilla = PLANTILLAS[i % PLANTILLAS.length];
  const texto = plantilla(fila.garment_type, fila.color_main, ocasion);
  const id = `g${String(i + 1).padStart(3, '0')}-${slug(`${fila.garment_type}-${fila.color_main}-${fila.occasion}`)}`;
  return {
    id,
    texto,
    esperados: fila.skus.slice(0, MAX_ESPERADOS),
    fuente: `garment_type=${fila.garment_type} · color_main=${fila.color_main} · occasion=${fila.occasion}`,
  };
});

const ids = new Set();
const textos = new Set();
for (const consulta of consultas) {
  if (ids.has(consulta.id)) throw new Error(`id repetido: ${consulta.id}`);
  if (textos.has(consulta.texto)) throw new Error(`texto repetido: ${consulta.texto}`);
  if (!consulta.esperados.length) throw new Error(`consulta sin esperados: ${consulta.id}`);
  ids.add(consulta.id);
  textos.add(consulta.texto);
}

const gold = {
  version: 2,
  descripcion:
    'Gold set de recuperación semántica generado desde product_ai_attrs. '
    + 'Cada consulta combina tipo de prenda, color y ocasión; los SKU esperados '
    + 'son una muestra determinista de hasta 8 productos activos con embedding. '
    + 'No son juicios de relevancia humana: sirven para detectar regresiones del '
    + 'índice y del modelo, no para afirmar calidad percibida.',
  generado_en: new Date().toISOString(),
  generado_por: 'ai/eval/generar_gold_set.mjs',
  k: 10,
  consultas,
};

fs.writeFileSync(SALIDA, `${JSON.stringify(gold, null, 2)}\n`);

const tipos = new Set(rows.map((f) => f.garment_type));
const ocasiones = new Set(rows.map((f) => f.occasion));
console.log(`[gold] ${consultas.length} consultas · ${tipos.size} tipos de prenda · ${ocasiones.size} ocasiones`);
console.log(`[gold] escrito en ${path.relative(process.cwd(), SALIDA)}`);

await pool.end();

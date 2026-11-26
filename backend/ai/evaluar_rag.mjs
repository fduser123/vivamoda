#!/usr/bin/env node
// =====================================================================
// Evaluación reproducible de la recuperación semántica (RAG)
//
//   node ai/evaluar_rag.mjs
//   node ai/evaluar_rag.mjs --k=5 --salida=ai/artifacts/eval-rag.json
//
// Mide Recall@k, MRR y acierto por consulta contra ai/eval/gold_set.json.
// El gold set está etiquetado con los atributos del catálogo, no con juicio
// humano: sirve para detectar regresiones (cambiar el modelo, reindexar,
// tocar los filtros), no para afirmar relevancia percibida.
//
// Si el sidecar de embeddings no responde, termina con código 2 y NO inventa
// métricas: un informe con números de un servicio caído sería peor que no
// tenerlo.
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';
import { embedText, buscarPorVector, estadoEmbeddings } from '../src/services/vector-search.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const GOLD = path.join(AQUI, 'eval', 'gold_set.json');

const arg = (nombre, def) => {
  const pref = `--${nombre}=`;
  const encontrado = process.argv.find((a) => a.startsWith(pref));
  return encontrado ? encontrado.slice(pref.length) : def;
};

const gold = JSON.parse(fs.readFileSync(GOLD, 'utf8'));
const K = Math.max(1, Math.min(50, Number(arg('k', gold.k)) || 10));
const salida = path.resolve(process.cwd(), arg('salida', 'ai/artifacts/eval-rag.json'));

const sidecar = await estadoEmbeddings();
if (!sidecar.ok) {
  console.error(`[eval] sidecar de embeddings no disponible: ${sidecar.reason || 'sin respuesta'}`);
  console.error('[eval] arráncalo con: cd backend && npm run ai:embed');
  console.error('[eval] no se generan métricas para no reportar números de un servicio caído');
  await pool.end();
  process.exit(2);
}

console.log(`[eval] modelo ${sidecar.model || 'desconocido'} · pesos ${sidecar.textWeights || 'base'} · dim ${sidecar.dim || '?'} · k=${K}`);
console.log(`[eval] ${gold.consultas.length} consultas · gold set v${gold.version}`);

const resultados = [];
for (const consulta of gold.consultas) {
  const [vector] = await embedText([consulta.texto]);
  const filas = await buscarPorVector(vector, { k: K, espacio: 'mixto' });
  const skus = filas.map((f) => f.sku);
  const rangos = consulta.esperados
    .map((sku) => skus.indexOf(sku) + 1)
    .filter((r) => r > 0);
  const recall = consulta.esperados.length ? rangos.length / consulta.esperados.length : 0;
  const rr = rangos.length ? 1 / Math.min(...rangos) : 0;
  const faltan = consulta.esperados.filter((sku) => !skus.includes(sku));

  resultados.push({
    id: consulta.id,
    texto: consulta.texto,
    esperados: consulta.esperados.length,
    encontrados: rangos.length,
    recall: Number(recall.toFixed(4)),
    rr: Number(rr.toFixed(4)),
    primero_en: rangos.length ? Math.min(...rangos) : null,
    top: skus.slice(0, 5),
    faltan,
  });

  console.log(
    `  ${consulta.id.padEnd(20)} recall ${(recall * 100).toFixed(0).padStart(3)} %`
    + ` · 1º en ${String(rangos.length ? Math.min(...rangos) : '—').padStart(2)}`
    + ` · ${rangos.length}/${consulta.esperados.length}`,
  );
}

const media = (vals) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0);
const resumen = {
  consultas: resultados.length,
  recallAtK: Number(media(resultados.map((r) => r.recall)).toFixed(4)),
  mrrAtK: Number(media(resultados.map((r) => r.rr)).toFixed(4)),
  acierto: Number((resultados.filter((r) => r.encontrados > 0).length / resultados.length).toFixed(4)),
  k: K,
};

const informe = {
  generado_en: new Date().toISOString(),
  modelo: sidecar.model || null,
  text_weights: sidecar.textWeights || 'base',
  dim: sidecar.dim || null,
  gold_set: path.relative(process.cwd(), GOLD),
  ...resumen,
  detalle: resultados,
};

fs.mkdirSync(path.dirname(salida), { recursive: true });
fs.writeFileSync(salida, JSON.stringify(informe, null, 2));

console.log('');
console.log(`[eval] Recall@${K} ${(resumen.recallAtK * 100).toFixed(1)} % · MRR ${resumen.mrrAtK.toFixed(3)} · acierto ${(resumen.acierto * 100).toFixed(1)} %`);
console.log(`[eval] informe: ${path.relative(process.cwd(), salida)}`);

await pool.end();

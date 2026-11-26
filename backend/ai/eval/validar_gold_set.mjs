#!/usr/bin/env node
// =====================================================================
// Valida la estructura del gold set sin base de datos ni sidecar.
//
//   node ai/eval/validar_gold_set.mjs
//
// Se ejecuta en CI antes de los smoke tests: si alguien edita el JSON a mano
// y rompe una consulta, el pipeline falla sin depender de FashionCLIP.
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVO = path.join(AQUI, 'gold_set.json');
const MINIMO = 200;

const errores = [];
const gold = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8'));

if (!Number.isInteger(gold.k) || gold.k < 1) errores.push('k debe ser un entero positivo');
if (!Array.isArray(gold.consultas)) errores.push('consultas debe ser un array');
else {
  if (gold.consultas.length < MINIMO) {
    errores.push(`hay ${gold.consultas.length} consultas; el mínimo es ${MINIMO}`);
  }

  const ids = new Set();
  const textos = new Set();
  for (const [i, consulta] of gold.consultas.entries()) {
    const etiqueta = consulta?.id || `consulta #${i + 1}`;
    if (typeof consulta?.id !== 'string' || !consulta.id.trim()) errores.push(`${etiqueta}: id vacío`);
    else if (ids.has(consulta.id)) errores.push(`${etiqueta}: id repetido`);
    else ids.add(consulta.id);

    if (typeof consulta?.texto !== 'string' || consulta.texto.trim().length < 8) {
      errores.push(`${etiqueta}: texto demasiado corto`);
    } else if (textos.has(consulta.texto)) {
      errores.push(`${etiqueta}: texto repetido`);
    } else textos.add(consulta.texto);

    if (!Array.isArray(consulta?.esperados) || !consulta.esperados.length) {
      errores.push(`${etiqueta}: sin SKU esperados`);
      continue;
    }
    if (new Set(consulta.esperados).size !== consulta.esperados.length) {
      errores.push(`${etiqueta}: SKU esperados repetidos`);
    }
    for (const sku of consulta.esperados) {
      if (!/^VM-[A-Z0-9-]+$/.test(String(sku))) errores.push(`${etiqueta}: SKU inválido ${sku}`);
    }
    if (consulta.esperados.length > gold.k) {
      errores.push(`${etiqueta}: ${consulta.esperados.length} esperados con k=${gold.k}`);
    }
    if (typeof consulta.fuente !== 'string' || !consulta.fuente.includes('garment_type=')) {
      errores.push(`${etiqueta}: falta la trazabilidad de atributos`);
    }
  }
}

if (errores.length) {
  console.error(`[gold] ${errores.length} error(es):`);
  for (const error of errores) console.error(`  - ${error}`);
  process.exit(1);
}

const tipos = new Set(gold.consultas.map((c) => (c.fuente.match(/garment_type=([^·]+)/) || [])[1]?.trim()));
const ocasiones = new Set(gold.consultas.map((c) => (c.fuente.match(/occasion=([^·]+)/) || [])[1]?.trim()));
console.log(`[gold] OK · ${gold.consultas.length} consultas · ${tipos.size} tipos de prenda · ${ocasiones.size} ocasiones · k=${gold.k}`);

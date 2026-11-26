#!/usr/bin/env node
/**
 * Test de la oclusión del calzado (`ocluirCalzado` de `lente.js`).
 *
 * Como `test-oclusion.mjs`, no necesita cámara ni navegador: recorta el bloque
 * real de `lente.js`, lo evalúa con un canvas falso y un mapa de profundidad
 * sintético. Así se prueba el código de producción y el original no se toca.
 *
 *   node ar-lens/test/test-oclusion-calzado.mjs
 *
 * El mapa sintético reparte la profundidad por columnas (0 lejos · 1 cerca):
 *   x < 200   → pie izquierdo, 0,40
 *   x < 400   → pie derecho, 0,80
 *   resto     → mano, 0,95
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LENTE = fileURLToPath(new URL('../lente.js', import.meta.url));

function cargarOcluirCalzado() {
  const fuente = readFileSync(LENTE, 'utf8');
  const desde = fuente.indexOf('function profundidadTramo');
  const hasta = fuente.indexOf('function pintar(');
  if (desde < 0 || hasta < desde) {
    throw new Error('no se pudo recortar el bloque de oclusión de lente.js');
  }
  const codigo = fuente.slice(desde, hasta);
  return new Function('window', `${codigo}\nreturn { ocluirCalzado };`);
}

/** Contexto de canvas que sólo anota trazos y arcos. */
function ctxFalso() {
  const ctx = {
    trazos: [],
    arcos: [],
    save() {},
    restore() {},
    beginPath() {},
    moveTo(x, y) { ctx._x = x; ctx._y = y; },
    lineTo() {},
    stroke() { ctx.trazos.push({ x: ctx._x, y: ctx._y, ancho: ctx.lineWidth }); },
    arc(x, y, r) { ctx.arcos.push({ x, y, r }); },
    fill() {},
    globalCompositeOperation: 'source-over',
    strokeStyle: '',
    fillStyle: '',
    lineCap: '',
    lineWidth: 1,
    shadowColor: '',
    shadowBlur: 0,
  };
  return ctx;
}

const profundidad = (x) => (x < 200 ? 0.4 : x < 400 ? 0.8 : 0.95);

const pie = (x, y, largo) => ({
  ok: true,
  x, y,
  a: { x: x - 20, y },
  b: { x: x + 20, y },
  largo,
  giro: 0,
});

const enc = { x: 0, y: 0, w: 960, h: 540 };

const P = {
  hombrosOk: true,
  codoA: { x: 560, y: 260 },
  munecaA: { x: 620, y: 300 },
  codoB: { x: 700, y: 260 },
  munecaB: { x: 760, y: 300 },
};

function ejecutar({ pies, torso = P, vigente = true }) {
  const crear = cargarOcluirCalzado();
  const window = {
    Profundo: {
      vigente: () => vigente,
      muestrear: (x) => profundidad(x),
    },
  };
  const { ocluirCalzado } = crear(window);
  const c = ctxFalso();
  const borrado = ocluirCalzado(c, pies, torso, enc, 960);
  return { borrado, trazos: c.trazos, arcos: c.arcos };
}

const casos = [
  {
    nombre: '1 · pie derecho delante (0,80 vs 0,40) → recorta el zapato izquierdo',
    args: { pies: { izq: pie(120, 300, 60), der: pie(320, 300, 60) }, torso: null },
    esperado: { borrado: true, trazos: 1 },
  },
  {
    nombre: '2 · pies a la misma distancia (0,40/0,40) → no toca nada',
    args: { pies: { izq: pie(120, 300, 60), der: pie(180, 300, 60) }, torso: null },
    esperado: { borrado: false, trazos: 0 },
  },
  {
    nombre: '3 · pie izquierdo delante (0,80 vs 0,40) → recorta el derecho',
    args: { pies: { izq: pie(320, 300, 60), der: pie(180, 300, 60) }, torso: null },
    esperado: { borrado: true, trazos: 1 },
  },
  {
    nombre: '4 · mano delante del pie (0,95 vs 0,40) → recorta antebrazo',
    args: { pies: { izq: pie(120, 300, 60), der: pie(180, 300, 60) } },
    esperado: { borrado: true, trazos: 2 },   // una por mano
  },
  {
    nombre: '5 · sin mano (P = null) y pies juntos → no toca nada',
    args: { pies: { izq: pie(120, 300, 60), der: pie(180, 300, 60) }, torso: null },
    esperado: { borrado: false, trazos: 0 },
  },
  {
    nombre: '6 · mapa de profundidad no vigente → no toca nada',
    args: { pies: { izq: pie(120, 300, 60), der: pie(320, 300, 60) }, vigente: false },
    esperado: { borrado: false, trazos: 0 },
  },
  {
    nombre: '7 · pie sin extremos (a/b) → no se mide y no recorta',
    args: { pies: { izq: { ok: true, x: 120, y: 300, largo: 60 }, der: pie(320, 300, 60) }, torso: null },
    esperado: { borrado: false, trazos: 0 },
  },
];

let fallos = 0;

for (const caso of casos) {
  const r = ejecutar(caso.args);
  // `trazos` y `arcos` se cuentan: lo que importa es cuántos recortes se hacen.
  const real = { borrado: r.borrado, trazos: r.trazos.length, arcos: r.arcos.length };
  const malos = Object.entries(caso.esperado)
    .filter(([clave, valor]) => real[clave] !== valor)
    .map(([clave, valor]) => `${clave}: esperado ${valor}, obtenido ${real[clave]}`);
  if (malos.length) {
    fallos += malos.length;
    console.log(`✖ ${caso.nombre} → ${malos.join(' · ')}`);
  } else {
    console.log(`✔ ${caso.nombre} → borrado=${real.borrado} trazos=${real.trazos} arcos=${real.arcos}`);
  }
}

// El borrado va espejado: la capa se compone fuera del espejo.
const reflejo = ejecutar({ pies: { izq: pie(120, 300, 60), der: pie(320, 300, 60) }, torso: null });
const espejado = reflejo.trazos.length === 1 && Math.abs(reflejo.trazos[0].x - (960 - 300)) < 1;
console.log(`${espejado ? '✔' : '✖'} 8 · el trazo cae en x espejada (${reflejo.trazos[0]?.x})`);
if (!espejado) fallos += 1;

console.log(fallos === 0 ? '\ntodo verde' : `\n${fallos} comprobación(es) fallida(s)`);
process.exit(fallos === 0 ? 0 : 1);

#!/usr/bin/env node
/**
 * Test de la decisión de oclusión de `lente.js` (casos A/B de la Fase 1).
 *
 * No necesita cámara ni navegador: extrae `profundidadTramo` y `ocluirBrazos`
 * del código real de `lente.js`, los evalúa con un contexto de canvas falso y
 * un mapa de profundidad sintético. Así se prueba el código de producción, no
 * una copia, y el original queda intacto.
 *
 *   node ar-lens/test/test-oclusion.mjs
 *
 * El mapa sintético reparte la profundidad por columnas:
 *   x < 180  → brazo izquierdo (A)
 *   x > 220  → brazo derecho (B)
 *   resto    → centro del torso
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LENTE = fileURLToPath(new URL('../lente.js', import.meta.url));

/* ------------------------------------------------------------------ */
/* andamios                                                            */
/* ------------------------------------------------------------------ */

function cargarOcluirBrazos() {
  const fuente = readFileSync(LENTE, 'utf8');
  const desde = fuente.indexOf('function profundidadTramo');
  const hasta = fuente.indexOf('function pintar(');
  if (desde < 0 || hasta < desde) {
    throw new Error('no se pudo recortar el bloque de oclusión de lente.js');
  }
  const codigo = fuente.slice(desde, hasta);
  // `window` entra como parámetro para no tocar el global del proceso.
  return new Function('window', `${codigo}\nreturn { ocluirBrazos, profundidadTramo };`);
}

/** Contexto de canvas que solo anota dónde empieza cada trazo borrado. */
function ctxFalso() {
  const trazos = [];
  let inicio = 0;
  const c = {
    trazos,
    save() {},
    restore() {},
    beginPath() {},
    moveTo(x) { inicio = x; },
    lineTo() {},
    stroke() { trazos.push(inicio); },
  };
  return c;
}

// Puntos de un cuerpo de pie, en coordenadas de canvas.
const P = {
  cuello: { x: 200, y: 120 },
  caderaMed: { x: 200, y: 320 },
  hombroA: { x: 100, y: 140 }, codoA: { x: 60, y: 220 }, munecaA: { x: 40, y: 300 },
  hombroB: { x: 300, y: 140 }, codoB: { x: 340, y: 220 }, munecaB: { x: 360, y: 300 },
  ancho: 200,
};
const enc = { x: 0, y: 0, w: 480, h: 480 };

/** Parsing falso: decide por la misma columna que el mapa de profundidad. */
function parsingFalso({ torso = true, brazoA = true, brazoB = true } = {}) {
  return {
    vigente: () => true,
    esTorso: (x) => torso && x >= 180 && x <= 220,
    esBrazo: (x) => (x < 180 ? brazoA : x > 220 ? brazoB : false),
  };
}

function ejecutar({ torso, brazoA, brazoB, vigente = true, parsing = null }) {
  const crear = cargarOcluirBrazos();
  const window = {
    Profundo: {
      vigente: () => vigente,
      muestrear: (x) => (x < 180 ? brazoA : x > 220 ? brazoB : torso),
    },
  };
  if (parsing) window.Parsing = parsing;
  const { ocluirBrazos } = crear(window);
  const c = ctxFalso();
  const resultado = ocluirBrazos(c, P, enc);
  const izq = c.trazos.filter((x) => x < 180).length;
  const der = c.trazos.filter((x) => x > 220).length;
  return { resultado, izq, der, total: c.trazos.length };
}

/* ------------------------------------------------------------------ */
/* casos                                                               */
/* ------------------------------------------------------------------ */

const casos = [
  {
    nombre: '1 · A delante (0,75) y B detrás (0,35) → oculta solo A',
    args: { torso: 0.5, brazoA: 0.75, brazoB: 0.35 },
    esperado: { resultado: true, izq: 2, der: 0 },
  },
  {
    nombre: '2 · B delante (0,75) y A detrás (0,35) → oculta solo B',
    args: { torso: 0.5, brazoA: 0.35, brazoB: 0.75 },
    esperado: { resultado: true, izq: 0, der: 2 },
  },
  {
    nombre: '3 · ambos detrás (0,35) → no oculta nada',
    args: { torso: 0.5, brazoA: 0.35, brazoB: 0.35 },
    esperado: { resultado: false, total: 0 },
  },
  {
    nombre: '4 · margen: 0,59 no oculta, 0,61 sí (MARGEN = 0,10)',
    args: { torso: 0.5, brazoA: 0.59, brazoB: 0.59 },
    esperado: { resultado: false, total: 0 },
    extra: { args: { torso: 0.5, brazoA: 0.61, brazoB: 0.61 }, esperado: { resultado: true, total: 4 } },
  },
  {
    nombre: '5 · torso más cerca (0,80) que los brazos (0,40) → no oculta',
    args: { torso: 0.8, brazoA: 0.4, brazoB: 0.4 },
    esperado: { resultado: false, total: 0 },
  },
  {
    nombre: '6 · depth dice brazo delante, pero parsing no ve brazo → no oculta',
    args: { torso: 0.5, brazoA: 0.75, brazoB: 0.35, parsing: parsingFalso({ brazoA: false }) },
    esperado: { resultado: false, total: 0 },
  },
  {
    nombre: '7 · parsing no ve torso → no oculta',
    args: { torso: 0.5, brazoA: 0.75, brazoB: 0.75, parsing: parsingFalso({ torso: false }) },
    esperado: { resultado: false, total: 0 },
  },
  {
    nombre: '8 · parsing confirma brazo y torso → oculta el brazo cercano',
    args: { torso: 0.5, brazoA: 0.75, brazoB: 0.35, parsing: parsingFalso() },
    esperado: { resultado: true, izq: 2, der: 0 },
  },
];

/* ------------------------------------------------------------------ */
/* ejecución                                                           */
/* ------------------------------------------------------------------ */

let fallos = 0;

function comprobar(etiqueta, obtenido, esperado) {
  for (const [clave, valor] of Object.entries(esperado)) {
    const real = obtenido[clave];
    if (real !== valor) {
      console.log(`   ✖ ${etiqueta}.${clave}: esperado ${valor}, obtenido ${real}`);
      fallos += 1;
      return false;
    }
  }
  return true;
}

for (const caso of casos) {
  const r = ejecutar(caso.args);
  const ok = comprobar(caso.nombre, r, caso.esperado);
  if (ok && caso.extra) {
    const r2 = ejecutar(caso.extra.args);
    const ok2 = comprobar(`${caso.nombre} (0,61)`, r2, caso.extra.esperado);
    console.log(`${ok2 ? '✔' : '✖'} ${caso.nombre} → ocluido=${r.resultado} trazos=${r.total} | ` +
      `a=0,61 ocluido=${r2.resultado} trazos=${r2.total}`);
    continue;
  }
  console.log(`${ok ? '✔' : '✖'} ${caso.nombre} → ocluido=${r.resultado} trazos=${r.total} ` +
    `(izq=${r.izq} der=${r.der})`);
}

// El caso A del sistema real: sin mapa de profundidad no debe tocarse nada.
const sinMapa = ejecutar({ torso: 0.5, brazoA: 0.9, brazoB: 0.9, vigente: false });
const okSinMapa = comprobar('9 · sin mapa vigente', sinMapa, { resultado: false, total: 0 });
console.log(`${okSinMapa ? '✔' : '✖'} 9 · sin mapa vigente (vigente()=false) → ocluido=${sinMapa.resultado} trazos=${sinMapa.total}`);

console.log(fallos === 0 ? '\ntodo verde' : `\n${fallos} comprobación(es) fallida(s)`);
process.exit(fallos === 0 ? 0 : 1);

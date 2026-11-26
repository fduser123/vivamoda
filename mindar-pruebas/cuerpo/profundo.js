/**
 * profundo · mapa de profundidad en el navegador para la malla del cuerpo.
 *
 * Es el mismo módulo de la lente (`ar-lens/profundo.js`), apuntando al ONNX que
 * está en `mindar-pruebas/modelos/`. Expone `window.Profundo`:
 *
 *   Profundo.listo()               → true cuando el modelo ya responde
 *   Profundo.vigente()             → true si el último mapa tiene menos de 900 ms
 *   Profundo.enviar(fuente, ahora)  → manda un cuadro recortado al worker
 *   Profundo.muestrear(x, y, enc)   → profundidad normalizada 0..1 en ese punto
 *   Profundo.datos()                → { listo, error, inferencias, ms }
 *
 * El mapa se normaliza por fotograma (0 = lo más lejano, 1 = lo más cercano),
 * así que sirve para comparar dos puntos entre sí, no como metros.
 */

const LADO = 192;
const CADA_MS = 320; // ~3 inferencias/s: la profundidad cambia mucho más lento que la pose
const VIGENCIA_MS = 900;

const capa = document.createElement('canvas');
capa.width = LADO;
capa.height = LADO;
const capaCtx = capa.getContext('2d', { willReadFrequently: true });

const estado = {
  worker: null,
  listo: false,
  error: null,
  mapa: null,
  ocupado: false,
  ultimoEnvio: 0,
  inferencias: 0,
  ms: 0,
};

// Media de ImageNet: la misma normalización del procesador de DA V2.
const MEDIA = [0.485, 0.456, 0.406];
const DESV = [0.229, 0.224, 0.225];

function iniciar() {
  if (estado.worker) return;
  try {
    estado.worker = new Worker(new URL('./depth-worker.js', import.meta.url), { type: 'module' });
  } catch (e) {
    estado.error = String(e);
    return;
  }

  estado.worker.onmessage = (ev) => {
    const m = ev.data;
    if (m.tipo === 'listo') {
      estado.listo = true;
      console.info('[profundo] modelo listo');
    } else if (m.tipo === 'error') {
      estado.error = m.mensaje;
      estado.ocupado = false;
      console.warn('[profundo] error:', m.mensaje);
    } else if (m.tipo === 'mapa') {
      normalizar(m.datos, m.ancho, m.alto);
      estado.mapa = { datos: m.datos, ancho: m.ancho, alto: m.alto, t: performance.now() };
      estado.ms = m.ms;
      estado.inferencias += 1;
      estado.ocupado = false;
      if (estado.inferencias === 1) console.info(`[profundo] primera inferencia en ${m.ms.toFixed(0)} ms`);
    }
  };

  estado.worker.postMessage({
    tipo: 'iniciar',
    // fp32, no la cuantizada: onnxruntime-web no implementa `ConvInteger`, que
    // es el nodo que deja la versión int8 (verificado aquí con un error de
    // sesión). Es el mismo archivo que carga la lente.
    url: new URL('../modelos/depth-dav2-192.onnx', import.meta.url).href,
  });
}

/** Lleva el mapa a 0..1 con el mínimo y el máximo del propio fotograma. */
function normalizar(datos, ancho, alto) {
  let min = Infinity;
  let max = -Infinity;
  const n = ancho * alto;
  for (let i = 0; i < n; i++) {
    const v = datos[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const rango = max - min || 1;
  for (let i = 0; i < n; i++) datos[i] = (datos[i] - min) / rango;
}

/**
 * Manda un cuadro al worker. `enc` es el rectángulo donde el vídeo se dibuja en
 * el canvas; el recorte es el fotograma completo del vídeo, así que la
 * correspondencia canvas → mapa es lineal.
 */
function enviar(fuente, ahora) {
  if (!estado.listo || estado.ocupado || ahora - estado.ultimoEnvio < CADA_MS) return;
  const vw = fuente.videoWidth || fuente.naturalWidth || fuente.width;
  const vh = fuente.videoHeight || fuente.naturalHeight || fuente.height;
  if (!vw || !vh) return;

  capaCtx.drawImage(fuente, 0, 0, vw, vh, 0, 0, LADO, LADO);
  const img = capaCtx.getImageData(0, 0, LADO, LADO).data;

  const f32 = new Float32Array(3 * LADO * LADO);
  const area = LADO * LADO;
  for (let i = 0, p = 0; i < img.length; i += 4, p++) {
    f32[p] = (img[i] / 255 - MEDIA[0]) / DESV[0];
    f32[area + p] = (img[i + 1] / 255 - MEDIA[1]) / DESV[1];
    f32[2 * area + p] = (img[i + 2] / 255 - MEDIA[2]) / DESV[2];
  }

  estado.ocupado = true;
  estado.ultimoEnvio = ahora;
  estado.worker.postMessage({ tipo: 'inferir', datos: f32, lado: LADO }, [f32.buffer]);
}

/** Profundidad normalizada (0 lejos, 1 cerca) en un punto del canvas. */
function muestrear(x, y, enc) {
  const m = estado.mapa;
  if (!m || !enc.w || !enc.h) return null;
  const u = (x - enc.x) / enc.w;
  const v = (y - enc.y) / enc.h;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  const px = Math.min(m.ancho - 1, Math.max(0, Math.round(u * (m.ancho - 1))));
  const py = Math.min(m.alto - 1, Math.max(0, Math.round(v * (m.alto - 1))));
  return m.datos[py * m.ancho + px];
}

function vigente() {
  return Boolean(estado.mapa) && performance.now() - estado.mapa.t < VIGENCIA_MS;
}

function listo() {
  return estado.listo;
}

function fallo() {
  return estado.error;
}

function datos() {
  return { listo: estado.listo, error: estado.error, inferencias: estado.inferencias, ms: estado.ms };
}

/**
 * El último mapa completo: { datos, ancho, alto, t }. `datos` son flotantes
 * 0..1 (0 lejos, 1 cerca) en orden de filas desde arriba, listos para una
 * textura. Devuelve el objeto vivo: se reemplaza en cada inferencia, así que
 * `t` sirve de versión.
 */
function crudo() {
  return estado.mapa;
}

window.Profundo = { iniciar, enviar, muestrear, vigente, listo, fallo, datos, crudo };
iniciar();

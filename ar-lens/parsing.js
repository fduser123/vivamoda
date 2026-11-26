/**
 * parsing · máscara de partes del cuerpo para la oclusión de prendas 2D.
 *
 * Expone `window.Parsing` con el mismo patrón que `window.Profundo`:
 *
 *   Parsing.listo()                → true cuando el modelo ya responde
 *   Parsing.vigente()              → true si la última máscara es reciente
 *   Parsing.iniciar()              → carga el worker (llamada por lente.js)
 *   Parsing.enviar(fuente, ahora)  → manda un cuadro, con cadencia
 *   Parsing.clase(x, y, enc)       → id LIP-20 en ese punto del canvas
 *   Parsing.esBrazo(x, y, enc)     → brazo/guante en ese punto
 *   Parsing.esTorso(x, y, enc)     → prenda que cubre el torso en ese punto
 *
 * El modelo es SCHP-LIP-20 int8. La normalización sigue su
 * preprocessor_config.json: RGB → BGR, media [0.406, 0.456, 0.485] y
 * desviación [0.225, 0.224, 0.229]. Es una capa lenta (~3 s por máscara en
 * WASM de un hilo): se ejecuta en worker y se reutiliza entre frames.
 */

const LADO = 473;
const CADA_MS = 1200;      // el worker tarda ~3 s; mientras está ocupado no se encola
const VIGENCIA_MS = 4000;  // una máscara sirve para varios frames de la cámara

// Media/desviación en orden BGR, según parsing/preprocessor_config.json.
const MEDIA = [0.406, 0.456, 0.485];
const DESV = [0.225, 0.224, 0.229];

// Ids de parsing/config.json (LIP-20).
const BRAZO = new Set([3, 14, 15]);          // Glove, Left-arm, Right-arm
const TORSO = new Set([5, 6, 7, 10]);        // Upper-clothes, Dress, Coat, Jumpsuits

const capa = document.createElement('canvas');
capa.width = LADO;
capa.height = LADO;
const capaCtx = capa.getContext('2d', { willReadFrequently: true });

const estado = {
  worker: null,
  listo: false,
  error: null,
  mascara: null,
  ocupado: false,
  ultimoEnvio: 0,
  inferencias: 0,
  ms: 0,
};

function iniciar() {
  if (estado.worker) return;
  try {
    estado.worker = new Worker(new URL('./parsing-worker.js', import.meta.url), { type: 'module' });
  } catch (e) {
    estado.error = String(e);
    return;
  }

  estado.worker.onmessage = (ev) => {
    const m = ev.data;
    if (m.tipo === 'listo') {
      estado.listo = true;
      console.info('[parsing] modelo listo');
    } else if (m.tipo === 'error') {
      estado.error = m.mensaje;
      estado.ocupado = false;
      console.warn('[parsing] error:', m.mensaje);
    } else if (m.tipo === 'mascara') {
      estado.mascara = { datos: m.datos, ancho: m.ancho, alto: m.alto, t: performance.now() };
      estado.ms = m.ms;
      estado.inferencias += 1;
      estado.ocupado = false;
      if (estado.inferencias === 1) console.info(`[parsing] primera máscara en ${m.ms.toFixed(0)} ms`);
    }
  };

  estado.worker.postMessage({
    tipo: 'iniciar',
    url: new URL('./modelos/parsing-lip20-int8.onnx', import.meta.url).href,
  });
}

/** Manda un cuadro al worker si ha pasado el tiempo y no hay otra inferencia. */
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
    f32[p] = (img[i + 2] / 255 - MEDIA[0]) / DESV[0];       // B
    f32[area + p] = (img[i + 1] / 255 - MEDIA[1]) / DESV[1]; // G
    f32[2 * area + p] = (img[i] / 255 - MEDIA[2]) / DESV[2]; // R
  }

  estado.ocupado = true;
  estado.ultimoEnvio = ahora;
  estado.worker.postMessage({ tipo: 'inferir', datos: f32, lado: LADO }, [f32.buffer]);
}

/** Id LIP-20 en un punto del canvas; null si no hay máscara vigente. */
function clase(x, y, enc) {
  const m = estado.mascara;
  if (!m || vigente() === false || !enc.w || !enc.h) return null;
  const u = (x - enc.x) / enc.w;
  const v = (y - enc.y) / enc.h;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  const px = Math.min(m.ancho - 1, Math.max(0, Math.round(u * (m.ancho - 1))));
  const py = Math.min(m.alto - 1, Math.max(0, Math.round(v * (m.alto - 1))));
  return m.datos[py * m.ancho + px];
}

/**
 * Comprueba un pequeño vecindario: el brazo tiene pocos píxeles y un solo
 * punto puede caer en el borde. Con un acierto basta para no perder la manga.
 */
function enConjunto(x, y, enc, conjunto) {
  if (!estado.mascara || !vigente()) return null;
  let aciertos = 0;
  const desplazamientos = [[0, 0], [-2, 0], [2, 0], [0, -2], [0, 2]];
  for (const [dx, dy] of desplazamientos) {
    const c = clase(x + dx, y + dy, enc);
    if (c !== null && conjunto.has(c)) aciertos += 1;
  }
  return aciertos > 0;
}

function esBrazo(x, y, enc) {
  return enConjunto(x, y, enc, BRAZO);
}

function esTorso(x, y, enc) {
  return enConjunto(x, y, enc, TORSO);
}

function vigente() {
  return Boolean(estado.mascara) && performance.now() - estado.mascara.t < VIGENCIA_MS;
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

window.Parsing = { iniciar, enviar, clase, esBrazo, esTorso, vigente, listo, fallo, datos };

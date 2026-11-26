/* ============================================================
   Calibración del calzado: saca medidas de los pies de un clip
   real para ajustar la escala con la que se pinta el zapato.

   Se carga desde la consola de la página del probador, con el
   clip ya abierto (`?modo=calzado&video=…`):

     const c = await import('./test/calibrar-calzado.js');
     await c.correr({ paso: 0.4, hasta: 40 });   // muestrea el clip
     c.analizar();                               // comparativa de escalas

   Por qué existe: la escala del zapato no puede salir del largo
   del pie en pantalla (un pie que apunta a la cámara se ve corto),
   así que la lente la estima con medidas del cuerpo. Aquí se mide
   ese estimador contra el propio clip: `worldLandmarks` da los
   huesos en metros reales, de modo que `píxeles / metros en el
   plano de la imagen` es la escala verdadera de cada fotograma.

   No entrena una red: ajusta y valida los coeficientes del modelo
   geométrico (metro → píxel) que ya usa `metricasPies()`.
   ============================================================ */

const VIDEO = () => document.querySelector('#video');

const MP_BUNDLE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
const MP_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MP_POSE = (modelo) => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${modelo}/float16/1/pose_landmarker_${modelo}.task`;

export const estado = { corriendo: false, filas: [], error: null, avance: 0, total: 0, modelo: 'lite' };

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Detector propio, para poder comparar `lite` con `full` sobre el mismo clip.
 * El `lite` pierde muchísimo en primeros planos de pies; aquí se mide cuánto.
 */
async function crearDetector(modelo) {
  const { FilesetResolver, PoseLandmarker } = await import(MP_BUNDLE);
  const vision = await FilesetResolver.forVisionTasks(MP_WASM);
  return PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MP_POSE(modelo), delegate: 'GPU' },
    runningMode: 'VIDEO',
    numPoses: 1,
    outputSegmentationMasks: false,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.45,
  });
}

/** Distancias en píxeles y en metros de un par de landmarks. */
function par(puntos, a, b, w, h) {
  const A = puntos[a];
  const B = puntos[b];
  if (!A || !B) return null;
  const dx = (B.x - A.x) * w;
  const dy = (B.y - A.y) * h;
  const mx = B.wx - A.wx;
  const my = B.wy - A.wy;
  const mz = B.wz - A.wz;
  return {
    px: Math.hypot(dx, dy),
    metro: Math.hypot(mx, my, mz),
    // Hipótesis A: el mundo de MediaPipe tiene x,y en el plano de la imagen.
    plano: Math.hypot(mx, my),
    // Hipótesis B: el plano de la imagen sería x,z.
    planoXZ: Math.hypot(mx, mz),
    dx: Math.round(dx),
    dy: Math.round(dy),
  };
}

/**
 * Muestrea el clip fotograma a fotograma y guarda, por instante, los puntos de
 * cuerpo y pies, la medida que da la lente y las escalas de referencia.
 */
export async function correr(opciones) {
  const opt = Object.assign({ paso: 0.5, desde: 0, hasta: 40, maxFilas: 400, modelo: null }, opciones || {});
  const video = VIDEO();
  const Lente = window.Lente;
  const propio = opt.modelo ? await crearDetector(opt.modelo) : null;
  const detector = propio || Lente?.estado?.detectores?.calzado || Lente?.estado?.detectores?.ropa;
  if (!video || !Lente) throw new Error('abre antes la página con ?modo=calzado&video=…');
  if (!detector) throw new Error('el detector de cuerpo aún no está listo');
  estado.modelo = opt.modelo || 'lite';

  estado.corriendo = true;
  estado.error = null;
  estado.filas = [];
  estado.avance = 0;
  estado.total = Math.ceil((Math.min(opt.hasta, video.duration) - opt.desde) / opt.paso);

  // El bucle de la página no debe llamar al detector a la vez: dos relojes
  // distintos rompen el grafo de MediaPipe. Se aparta el modo, como en
  // `diag-video.js`.
  const modoPrevio = Lente.estado.modo;
  Lente.estado.modo = 'diag';
  video.pause();
  video.loop = false;

  try {
    await detector.setOptions({ runningMode: 'VIDEO' });
    const fin = Math.min(opt.hasta, video.duration);
    for (let t = opt.desde; t < fin && estado.filas.length < opt.maxFilas; t += opt.paso) {
      await new Promise((listo) => {
        video.onseeked = () => listo();
        video.currentTime = t;
        setTimeout(listo, 800);
      });
      let res = null;
      try {
        res = detector.detectForVideo(video, performance.now());
      } catch (err) {
        estado.error = String(err);
        await espera(40);
        continue;
      }
      estado.avance += 1;
      const lm = res?.landmarks?.[0];
      const mundo = res?.worldLandmarks?.[0];
      if (!lm || !mundo) continue;

      const w = video.videoWidth;
      const h = video.videoHeight;
      const puntos = {};
      for (const i of [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) {
        puntos[i] = {
          x: lm[i].x, y: lm[i].y,
          vis: +(lm[i].visibility ?? 1).toFixed(3),
          wx: mundo[i].x, wy: mundo[i].y, wz: mundo[i].z,
        };
      }

      estado.filas.push({
        t: +t.toFixed(2),
        pies: {
          izq: par(puntos, 29, 31, w, h),
          der: par(puntos, 30, 32, w, h),
        },
        cadera: par(puntos, 23, 24, w, h),
        espinilla: par(puntos, 25, 27, w, h),
        vis: {
          hombros: +(Math.min(puntos[11].vis, puntos[12].vis)).toFixed(2),
          caderas: +(Math.min(puntos[23].vis, puntos[24].vis)).toFixed(2),
          rodillas: +(Math.min(puntos[25].vis, puntos[26].vis)).toFixed(2),
          pies: +(Math.min(puntos[29].vis, puntos[30].vis, puntos[31].vis, puntos[32].vis)).toFixed(2),
        },
        lente: Lente.metricasPiesDe(lm, mundo),
      });
      await espera(0);
    }
  } catch (err) {
    estado.error = String(err);
  } finally {
    video.pause();
    Lente.estado.modo = modoPrevio;
    estado.corriendo = false;
    propio?.close?.();
  }
  return {
    modelo: estado.modelo,
    filas: estado.filas.length,
    avance: estado.avance,
    deteccion: +(estado.filas.length / Math.max(estado.avance, 1)).toFixed(2),
    error: estado.error,
  };
}

const mediana = (lista) => {
  if (!lista.length) return null;
  const orden = [...lista].sort((a, b) => a - b);
  return orden[Math.floor(orden.length / 2)];
};

/**
 * Compara la escala que usa la lente con la escala real del clip.
 *
 * Referencia: para un hueso cualquiera, `px / metros en el plano de la imagen`.
 * La cadera sirve de control (su ancho real es estable) y el pie es la medida
 * que interesa, porque es la que está en pantalla al probarse calzado.
 */
export function analizar(filas) {
  const datos = filas || estado.filas;
  const conCuerpo = datos.filter((f) => f.lente?.pxPorMetro > 0);

  const escala = (hueso, hipotesis) => {
    if (!hueso) return null;
    const m = hipotesis === 'xz' ? hueso.planoXZ : hueso.plano;
    if (!m || m < 0.04 || hueso.px < 5) return null;
    return hueso.px / m;
  };

  // Acuerdo entre huesos: si una hipótesis de plano es la buena, la escala que
  // sale de la cadera, la espinilla y el pie debe coincidir en el mismo
  // fotograma. Se mide la dispersión (mediana de |v − mediana| / mediana).
  const spread = { xy: [], xz: [] };
  const ratiosPie = [];
  const errorActual = [];
  for (const f of conCuerpo) {
    const valores = { xy: [], xz: [] };
    for (const h of [f.cadera, f.espinilla, f.pies?.izq, f.pies?.der]) {
      const a = escala(h, 'xy');
      const b = escala(h, 'xz');
      if (a) valores.xy.push(a);
      if (b) valores.xz.push(b);
    }
    for (const clave of ['xy', 'xz']) {
      const v = valores[clave];
      if (v.length < 2) continue;
      const m = mediana(v);
      spread[clave].push(Math.abs(m - v[0]) / m);
    }
    const pie = escala(f.pies?.izq, 'xy') || escala(f.pies?.der, 'xy');
    const ref = escala(f.cadera, 'xy') || escala(f.espinilla, 'xy');
    if (pie && ref) ratiosPie.push(pie / ref);
    if (ref) errorActual.push(f.lente.pxPorMetro / ref);
  }

  const errRel = (ratios) => {
    const e = ratios.map((r) => Math.abs(r - 1)).sort((a, b) => a - b);
    if (!e.length) return null;
    return {
      n: e.length,
      mediana: +e[Math.floor(e.length / 2)].toFixed(3),
      p90: +e[Math.floor(e.length * 0.9)].toFixed(3),
    };
  };

  const piesVisibles = datos.filter((f) => f.vis?.pies >= 0.3).length;
  return {
    filas: datos.length,
    conCuerpo: conCuerpo.length,
    piesVisibles,
    cuerpos: {
      hombros: datos.filter((f) => f.vis?.hombros >= 0.5).length,
      caderas: datos.filter((f) => f.vis?.caderas >= 0.5).length,
      rodillas: datos.filter((f) => f.vis?.rodillas >= 0.5).length,
    },
    // 0 = los huesos dan la misma escala; cuanto mayor, peor es la hipótesis.
    dispersionHuesos: { xy: errRel(spread.xy.map((s) => 1 + s)), xz: errRel(spread.xz.map((s) => 1 + s)) },
    pieVsCuerpo: errRel(ratiosPie),
    errorEscalaActual: errRel(errorActual),
    ejemplo: conCuerpo.slice(0, 5).map((f) => ({
      t: f.t,
      vis: f.vis,
      lente: { pxPorMetro: +f.lente.pxPorMetro.toFixed(1), izq: f.lente.izq.ok, der: f.lente.der.ok },
      pie: f.pies.izq && { px: +f.pies.izq.px.toFixed(0), plano: +f.pies.izq.plano.toFixed(3), planoXZ: +f.pies.izq.planoXZ.toFixed(3) },
      cadera: f.cadera && { px: +f.cadera.px.toFixed(0), plano: +f.cadera.plano.toFixed(3) },
      espinilla: f.espinilla && { px: +f.espinilla.px.toFixed(0), plano: +f.espinilla.plano.toFixed(3) },
    })),
  };
}

export const datos = () => ({ filas: estado.filas, avance: estado.avance, total: estado.total, error: estado.error, corriendo: estado.corriendo });

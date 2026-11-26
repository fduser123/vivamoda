/* ============================================================
   Diagnóstico de un clip: mide, fotograma a fotograma, de qué
   lado se mueve cada manga comparado con el brazo que se mueve.

   Se carga desde la consola de la página del probador:

     const m = await import('./test/diag-video.js');
     m.correr({ maxFilas: 40 });        // reproduce el clip y mide
     m.datos()                          // filas + resumen

   No depende del bucle de dibujo: llama al detector de pose y al
   rig directamente, así se puede medir con la pestaña en segundo
   plano y sin esperar a que se pinte nada.
   ============================================================ */

const VIDEO = () => document.querySelector('#video');
const LIENZO = () => document.querySelector('#lienzo');

export const estado = { corriendo: false, filas: [], resumen: null, error: null, avance: 0, total: 0, fps: 0 };

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Grupo de cada vértice según el hueso que más lo mueve: 1 = brazo izq. de la prenda, 2 = der., 0 = tronco. */
function gruposDeManga(pieza) {
  const S = pieza.geometria.attributes.skinIndex;
  const Wg = pieza.geometria.attributes.skinWeight;
  const nombres = pieza.huesos.map((b) => b.name);
  const grupo = new Int8Array(Wg.count);
  const cadenas = new Map();
  nombres.forEach((n, i) => {
    if (/^brazo[LR]$|^antebrazo[LR]$/.test(n)) cadenas.set(i, n.endsWith('L') ? 1 : 2);
  });
  for (let i = 0; i < Wg.count; i++) {
    let mejor = 0;
    let k0 = 0;
    for (let k = 0; k < 4; k++) {
      const w = Wg.array[i * 4 + k];
      if (w > mejor) { mejor = w; k0 = k; }
    }
    grupo[i] = cadenas.get(S.array[i * 4 + k0]) || 0;
  }
  return grupo;
}

/**
 * Media y puño (extremo exterior) de cada manga en pantalla. El puño es lo que
 * de verdad hay que comprobar: si el brazo se levanta, el puño tiene que acabar
 * cerca de esa muñeca. Se muestrea 1 de cada 8 vértices.
 */
function mangasEnPantalla(pieza, grupo) {
  const acc = { 1: { x: 0, y: 0, n: 0 }, 2: { x: 0, y: 0, n: 0 } };
  const puntos = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < grupo.length; i += 8) {
    v.copy(pieza.posicionPiel(i)).applyMatrix4(pieza.malla.matrixWorld);
    const punto = { x: v.x, y: -v.y, g: grupo[i] };   // la cámara 3D tiene la y hacia arriba
    puntos.push(punto);
    if (punto.g) { acc[punto.g].x += punto.x; acc[punto.g].y += punto.y; acc[punto.g].n += 1; }
  }
  const media = (g) => (acc[g].n ? { x: acc[g].x / acc[g].n, y: acc[g].y / acc[g].n } : null);
  const centro = (() => {
    let x = 0, n = 0;
    for (const p of puntos) { if (!p.g) continue; x += p.x; n += 1; }
    return n ? x / n : 0;
  })();
  const caja = (() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of puntos) {
      if (!p.g) continue;
      if (p.x < x0) x0 = p.x;
      if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.y > y1) y1 = p.y;
    }
    return Number.isFinite(x0) ? { x0: Math.round(x0), y0: Math.round(y0), x1: Math.round(x1), y1: Math.round(y1) } : null;
  })();
  const puño = (g) => {
    let mejor = null, dist = -1;
    for (const p of puntos) {
      if (p.g !== g) continue;
      const d = Math.abs(p.x - centro);
      if (d > dist) { dist = d; mejor = p; }
    }
    return mejor && { x: Math.round(mejor.x), y: Math.round(mejor.y) };
  };
  return { L: media(1), R: media(2), puñoL: puño(1), puñoR: puño(2), centro: Math.round(centro), caja };
}

/** Encaje de la fuente en el lienzo, igual que `encaje()` de lente.js. */
function encajeDe(video, lienzo) {
  const W = lienzo.clientWidth || lienzo.width;
  const H = lienzo.clientHeight || lienzo.height;
  const s = Math.max(W / video.videoWidth, H / video.videoHeight);
  const w = video.videoWidth * s;
  const h = video.videoHeight * s;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h, W, H };
}

function medir(pieza, grupo, video, lienzo, resultado, t) {
  const world = resultado.worldLandmarks?.[0];
  const lm = resultado.landmarks?.[0];
  if (!world || !lm || world.length < 25) return null;
  if (!pieza.aplicar(world)) return null;

  const enc = encajeDe(video, lienzo);
  // El vídeo se pinta espejado: la x de pantalla es W − x del vídeo.
  const p = (i) => ({ x: enc.W - (enc.x + lm[i].x * enc.w), y: enc.y + lm[i].y * enc.h });
  const hA = p(11), hB = p(12), mA = p(15), mB = p(16);
  const ancho = Math.max(Math.hypot(hA.x - hB.x, hA.y - hB.y), 16);
  const mangas = mangasEnPantalla(pieza, grupo);
  const grados = pieza.ultimo?.brazos || { L: {}, R: {} };
  const codoA = p(13), codoB = p(14);
  return {
    t: +t.toFixed(2),
    // Cuánto sube la muñeca por encima del hombro, en anchos de hombro.
    subeA: +((hA.y - mA.y) / ancho).toFixed(2),
    subeB: +((hB.y - mB.y) / ancho).toFixed(2),
    xA: Math.round(hA.x), xB: Math.round(hB.x),
    mangaL: mangas.L && { x: Math.round(mangas.L.x), y: Math.round(mangas.L.y) },
    mangaR: mangas.R && { x: Math.round(mangas.R.x), y: Math.round(mangas.R.y) },
    puñoL: mangas.puñoL,
    puñoR: mangas.puñoR,
    centro: mangas.centro,
    caja: mangas.caja,
    // Líneas del cuerpo, para comparar encaje: hombros y caderas en pantalla.
    lineaHombro: Math.round((hA.y + hB.y) / 2),
    lineaCadera: Math.round((p(23).y + p(24).y) / 2),
    codoA: { x: Math.round(codoA.x), y: Math.round(codoA.y) },
    codoB: { x: Math.round(codoB.x), y: Math.round(codoB.y) },
    munecaA: { x: Math.round(mA.x), y: Math.round(mA.y) },
    munecaB: { x: Math.round(mB.x), y: Math.round(mB.y) },
    grados: {
      L: { brazo: grados.L.brazo || 0, codo: grados.L.codo || 0, vis: Boolean(grados.L.vis) },
      R: { brazo: grados.R.brazo || 0, codo: grados.R.codo || 0, vis: Boolean(grados.R.vis) },
    },
    yaw: Math.round(((pieza.ultimo?.yaw || 0) * 180) / Math.PI),
    ladeo: pieza.ultimo?.ladeo || 0,
    giroL: pieza.ultimo?.giroL || 0,
    giroR: pieza.ultimo?.giroR || 0,
    ancho: Math.round(ancho),
  };
}

/**
 * Veredicto por fotograma: ¿la manga que se levanta es la que está del lado
 * del brazo que se levanta? Se mide en pantalla, que es lo que ve el usuario.
 */
export function resumir(filas) {
  let aciertos = 0;
  let fallos = 0;
  let ambiguos = 0;
  const casos = [];
  for (const f of filas) {
    if (!f.mangaL || !f.mangaR) continue;
    const sube = f.subeA - f.subeB;      // > 0: el brazo del landmark 11 está más alto
    if (Math.abs(sube) < 0.25) { ambiguos += 1; continue; }
    const xBrazo = sube > 0 ? f.xA : f.xB;
    const mangaCercana = Math.abs(f.mangaL.x - xBrazo) < Math.abs(f.mangaR.x - xBrazo) ? 'L' : 'R';
    const mangaArriba = f.mangaL.y <= f.mangaR.y ? 'L' : 'R';
    const ok = mangaCercana === mangaArriba;
    if (ok) aciertos += 1; else fallos += 1;
    casos.push({ t: f.t, xBrazo, mangaCercana, mangaArriba, ok, dY: Math.round(f.mangaL.y - f.mangaR.y) });
  }
  return { aciertos, fallos, ambiguos, casos };
}

export async function correr(opciones) {
  const opt = Object.assign({ maxFilas: 40, ritmo: 4, desde: 0, hasta: null }, opciones || {});
  const video = VIDEO();
  const lienzo = LIENZO();
  const pieza = window.Lente?.estado?.prenda3d;
  const detector = window.Lente?.estado?.detectores?.ropa;
  if (!video || !lienzo || !pieza) throw new Error('abre antes la página con ?video=… y una prenda 3D');
  if (!detector) throw new Error('el detector de cuerpo aún no está listo');

  estado.corriendo = true;
  estado.error = null;
  // El bucle de la página también llama al detector con sus propios sellos de
  // tiempo; dos llamadas mezcladas rompen el grafo de MediaPipe ("Packet
  // timestamp mismatch"). Se aparta el modo para que sólo mida este módulo.
  const modoPrevio = window.Lente.estado.modo;
  window.Lente.estado.modo = 'diag';
  estado.filas = [];
  estado.resumen = null;
  estado.avance = 0;
  estado.total = opt.maxFilas;

  video.pause();
  video.loop = false;
  video.currentTime = opt.desde;
  await new Promise((listo) => {
    video.onseeked = () => listo();
    setTimeout(listo, 1500);
  });

  const grupo = gruposDeManga(pieza);
  const t0 = performance.now();
  const fin = opt.hasta ?? video.duration;
  const marcas = [];

  try {
    await detector.setOptions({ runningMode: 'VIDEO' });
    video.playbackRate = opt.ritmo || 1;
    await video.play();
    let ultimoTiempo = -1;
    while (estado.corriendo && estado.filas.length < opt.maxFilas && video.currentTime < fin) {
      if (video.readyState >= 2 && video.currentTime !== ultimoTiempo) {
        ultimoTiempo = video.currentTime;
        // MediaPipe exige sellos de tiempo crecientes: se usa el reloj de
        // arranque de esta corrida más el tiempo del clip, que nunca baja.
        let r = null;
        try {
          r = detector.detectForVideo(video, Math.round(t0 + video.currentTime * 1000));
        } catch (err) {
          estado.error = String(err);
        }
        if (r) {
          const f = medir(pieza, grupo, video, lienzo, r, video.currentTime);
          if (f) { estado.filas.push(f); estado.avance = estado.filas.length; }
        }
      }
      await espera(16);
    }
  } catch (err) {
    estado.error = String(err);
  } finally {
    video.pause();
    window.Lente.estado.modo = modoPrevio;
    estado.corriendo = false;
    estado.resumen = resumir(estado.filas);
  }
  return { filas: estado.filas.length, resumen: estado.resumen };
}

export const datos = () => ({
  filas: estado.filas,
  resumen: estado.resumen,
  avance: estado.avance,
  total: estado.total,
  corriendo: estado.corriendo,
  error: estado.error,
});

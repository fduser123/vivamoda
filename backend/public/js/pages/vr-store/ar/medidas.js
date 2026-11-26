/* ============================================================
   RA · ESPEJO DE MEDIDAS  (fase 5 del plan)
   ------------------------------------------------------------
   Cámara frontal + pose + máscara de silueta para estimar
   circunferencias (busto, cintura, cadera), ancho de hombros y un
   volumen aproximado del tronco, en centímetros.

   Cómo se obtiene la escala (lo único que hace posible medir):
     1. La persona introduce su estatura real en cm.
     2. La máscara de segmentación da su altura en píxeles
        (de la coronilla al pie, ambos visibles).
     3. px/cm = alto_px / estatura_cm.
     4. A la altura de cada línea anatómica se mide el ancho de la
        silueta y se convierte a cm con esa escala.

   Límites honestos (van escritos en la interfaz, no escondidos):
     - El ancho frontal NO es el perímetro: hay que suponer la
       profundidad del cuerpo. Se modela cada sección como una
       elipse con una relación profundidad/ancho por zona. De ahí
       sale un perímetro aproximado, no una medida de sastre.
     - Error esperado ±3–6 cm por contorno si el encuadre es bueno;
       más si hay ropa holgada o brazos pegados al cuerpo. La app
       rechaza medir si los brazos tapan la silueta.
     - Con una medida de referencia (cinta métrica en la cintura) se
       corrige la escala de todo el conjunto: es la calibración que
       más mejora el resultado.
     - La cámara no se graba ni se envía: sólo viajan los números.
   ============================================================ */
(function () {
  'use strict';

  const VRAR = (window.VRAR = window.VRAR || {});
  const VM = window.VM || {};
  if (VRAR.medidas) return;   // el script se incluye una sola vez
  const $ = (id) => document.getElementById(id);

  const MP_VERSION = '0.10.14';
  const MP_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
  const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
  // `full` en vez de `lite`: la silueta y las caderas son la base de la
  // medida, y la versión lite las desplaza varios píxeles justo donde más
  // duele. Sigue siendo un modelo pequeño (~6 MB) y va a 10-12 Hz.
  const MP_MODELO = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

  const CLAVE_ALTO = 'vivamoda.ar.alto';
  const CLAVE_MEDIDAS = 'vivamoda.ar.medidas';

  // ---- Constantes antropométricas -------------------------------------
  // Posición de cada línea, como fracción del tramo hombro→cadera (el
  // omóplato al trocánter). La cintura natural cae ~0.69 de ese tramo y el
  // contorno de cadera, justo por debajo de la referencia ósea.
  const LINEAS = { busto: 0.35, cintura: 0.69, cadera: 1.05 };
  // Relación profundidad/ancho de cada sección, para aproximar el perímetro
  // de una elipse con sólo el ancho frontal. Son los valores que mejor se
  // comportan con la silueta vestida; están aquí para poder ajustarlos.
  const FONDO = { hombros: 0.55, busto: 0.72, cintura: 0.74, cadera: 0.78 };
  const MIN_ALTO_ENCUADRE = 0.55;        // la persona debe ocupar ≥55% del alto
  const MIN_BRAZOS_CM = 8;               // separación muñeca-cadera mínima
  const HISTORIAL = 10;                  // fotogramas válidos para la mediana
  const CADA_MS = 90;                    // ~11 Hz: sobra y no funde el móvil

  const estado = {
    abierto: false, stream: null, raf: 0, detector: null, facing: 'user',
    historial: [], ultima: null, rect: null, midiendo: false,
    resultado: null, alto: 0,
  };

  /* ================= Interfaz ================= */
  function montar() {
    let caja = $('arMeasure');
    if (caja) return caja;
    caja = document.createElement('div');
    caja.id = 'arMeasure';
    caja.className = 'fixed inset-0 z-[89] hidden bg-black text-white';
    caja.innerHTML = `
      <video id="arMeasureVideo" playsinline autoplay muted
             class="absolute inset-0 w-full h-full" style="object-fit: contain; background:#000;"></video>
      <canvas id="arMeasureCanvas" class="absolute pointer-events-none"></canvas>

      <div class="absolute top-0 left-0 right-0 flex items-start gap-3 px-4 pt-4 pb-8"
           style="background:linear-gradient(to bottom,rgba(10,6,14,.78),transparent);">
        <div class="min-w-0 flex-1">
          <p class="text-[10px] font-extrabold uppercase tracking-widest text-[#ff8ab5]">Espejo de medidas</p>
          <p id="arMeasureEstado" class="text-[12px] text-white/75 leading-snug">Preparando la cámara…</p>
        </div>
        <button id="arMeasureFlip"
                class="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0"
                aria-label="Cambiar de cámara: frontal o trasera">
          <span class="material-symbols-outlined text-base">cameraswitch</span>
        </button>
        <button id="arMeasureClose"
                class="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0"
                aria-label="Cerrar el espejo de medidas">
          <span class="material-symbols-outlined text-base">close</span>
        </button>
      </div>

      <div class="absolute left-0 right-0 bottom-0 px-4 pb-5 pt-8"
           style="background:linear-gradient(to top,rgba(10,6,14,.92),rgba(10,6,14,.55),transparent);">
        <div id="arMeasureForm" class="grid grid-cols-2 gap-2">
          <label class="text-[11px] font-bold text-white/80">Tu estatura (cm)
            <input id="arMeasureHeight" type="number" inputmode="numeric" min="100" max="250" step="1"
                   class="mt-1 w-full rounded-lg bg-white/10 border border-white/20 px-2.5 py-2 text-white text-sm outline-none focus:border-[#e4006c]"/>
          </label>
          <label class="text-[11px] font-bold text-white/80">Cintura real (opcional)
            <input id="arMeasureRef" type="number" inputmode="numeric" min="50" max="200" step="1" placeholder="cm con cinta"
                   class="mt-1 w-full rounded-lg bg-white/10 border border-white/20 px-2.5 py-2 text-white text-sm outline-none focus:border-[#e4006c]"/>
          </label>
        </div>

        <button id="arMeasureGo"
                class="w-full mt-2.5 rounded-xl bg-[#e4006c] hover:bg-[#ff2d86] disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold py-3 flex items-center justify-center gap-2">
          <span class="material-symbols-outlined text-base">straighten</span>Medir ahora
        </button>

        <div id="arMeasureResult" class="hidden mt-2.5 rounded-2xl bg-white/8 border border-white/15 p-3">
          <div class="flex items-center justify-between">
            <span class="text-[10px] font-extrabold uppercase tracking-widest text-[#ff8ab5]">Tus medidas</span>
            <span id="arMeasureConf" class="text-[10px] font-bold rounded-full px-2 py-0.5 bg-white/10"></span>
          </div>
          <div class="mt-2 grid grid-cols-3 gap-2 text-center">
            <label class="text-[10px] text-white/65 font-bold">Busto
              <input id="arMeasureBust" type="number" class="mt-0.5 w-full rounded-lg bg-white/10 border border-white/20 px-1.5 py-1.5 text-white text-sm text-center"/>
            </label>
            <label class="text-[10px] text-white/65 font-bold">Cintura
              <input id="arMeasureWaist" type="number" class="mt-0.5 w-full rounded-lg bg-white/10 border border-white/20 px-1.5 py-1.5 text-white text-sm text-center"/>
            </label>
            <label class="text-[10px] text-white/65 font-bold">Cadera
              <input id="arMeasureHip" type="number" class="mt-0.5 w-full rounded-lg bg-white/10 border border-white/20 px-1.5 py-1.5 text-white text-sm text-center"/>
            </label>
          </div>
          <p id="arMeasureExtra" class="mt-2 text-[11px] text-white/60 leading-snug"></p>
          <div class="mt-2 flex gap-2">
            <button id="arMeasureSave"
                    class="flex-1 rounded-xl bg-[#4b41e1] hover:bg-[#6c63ff] text-white text-sm font-bold py-2.5 flex items-center justify-center gap-1.5">
              <span class="material-symbols-outlined text-base">save</span>Guardar
            </button>
            <button id="arMeasureAgain"
                    class="rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-sm font-bold px-3 py-2.5 flex items-center justify-center gap-1.5">
              <span class="material-symbols-outlined text-base">refresh</span>Repetir
            </button>
          </div>
          <p class="mt-2 text-[10px] text-white/45 leading-snug">
            Estimación orientativa: ±3–6 cm por contorno. No sustituye a la cinta métrica.
          </p>
        </div>

        <div id="arMeasureTips" class="mt-2 text-[10px] text-white/50 leading-snug">
          Cuerpo entero en cuadro, de pie y de frente, con los brazos separados del cuerpo (~10 cm).
          Ropa ajustada da mejor resultado. Nada de esto se graba ni se envía.
        </div>
      </div>`;
    document.body.appendChild(caja);
    return caja;
  }

  /* ================= Detector ================= */
  async function crearDetector() {
    const vision = await import(MP_BUNDLE);
    const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM);
    const opciones = (delegate) => ({
      baseOptions: { modelAssetPath: MP_MODELO, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.6,
      minPosePresenceConfidence: 0.6,
      minTrackingConfidence: 0.6,
      outputSegmentationMasks: true,
    });
    try {
      return await vision.PoseLandmarker.createFromOptions(fileset, opciones('GPU'));
    } catch (err) {
      console.warn('[AR medidas] GPU no disponible, se intenta CPU:', err && err.message);
      return vision.PoseLandmarker.createFromOptions(fileset, opciones('CPU'));
    }
  }

  /* ================= Geometría de la silueta ================= */
  const umbral = (v) => v > 0.5;

  function filaConSilueta(datos, mw, fila, paso) {
    for (let x = 0; x < mw; x += paso) if (umbral(datos[fila * mw + x])) return true;
    return false;
  }

  function extensionVertical(datos, mw, mh) {
    const paso = Math.max(1, Math.round(mh / 180));
    let arriba = -1;
    let abajo = -1;
    for (let y = 0; y < mh; y += paso) {
      if (filaConSilueta(datos, mw, y, paso)) { arriba = y; break; }
    }
    for (let y = mh - 1; y >= 0; y -= paso) {
      if (filaConSilueta(datos, mw, y, paso)) { abajo = y; break; }
    }
    return { arriba, abajo };
  }

  /** Extremos horizontales de la silueta en una fila. */
  function anchoFila(datos, mw, fila) {
    let x0 = -1;
    let x1 = -1;
    for (let x = 0; x < mw; x++) if (umbral(datos[fila * mw + x])) { x0 = x; break; }
    if (x0 < 0) return null;
    for (let x = mw - 1; x >= x0; x--) if (umbral(datos[fila * mw + x])) { x1 = x; break; }
    return x1 > x0 ? { x0, x1, ancho: x1 - x0 + 1 } : null;
  }

  /** Ancho robusto: mediana de una banda de filas (menos ruido de bordes). */
  function anchoBanda(datos, mw, mh, filaCentro, grosor) {
    const anchos = [];
    for (let i = -grosor; i <= grosor; i++) {
      const fila = Math.round(filaCentro) + i;
      if (fila < 0 || fila >= mh) continue;
      const a = anchoFila(datos, mw, fila);
      if (a) anchos.push(a.ancho);
    }
    if (!anchos.length) return null;
    anchos.sort((a, b) => a - b);
    return anchos[Math.floor(anchos.length / 2)];
  }

  /* ================= Antropometría ================= */
  /** Perímetro de una elipse (Ramanujan) a partir del ancho y su profundidad. */
  function perimetro(anchoCm, factorFondo) {
    const a = anchoCm / 2;
    const b = (anchoCm * factorFondo) / 2;
    return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  }

  const areaElipse = (anchoCm, factorFondo) => Math.PI * (anchoCm / 2) * ((anchoCm * factorFondo) / 2);

  /**
   * Convierte los anchos (cm) en contornos y volumen del tronco.
   * `escala` corrige todo el conjunto cuando hay una medida de referencia.
   */
  function estimar(anchos, altoCm, escala = 1) {
    const w = {
      hombros: anchos.hombros * escala,
      busto: anchos.busto * escala,
      cintura: anchos.cintura * escala,
      cadera: anchos.cadera * escala,
    };
    const contornos = {
      busto: perimetro(w.busto, FONDO.busto),
      cintura: perimetro(w.cintura, FONDO.cintura),
      cadera: perimetro(w.cadera, FONDO.cadera),
    };
    // Volumen del tronco: suma de troncos de cono entre las cuatro secciones.
    const secciones = [
      { y: anchos.yHombros, ancho: w.hombros, f: FONDO.hombros },
      { y: anchos.yBusto, ancho: w.busto, f: FONDO.busto },
      { y: anchos.yCintura, ancho: w.cintura, f: FONDO.cintura },
      { y: anchos.yCadera, ancho: w.cadera, f: FONDO.cadera },
    ].filter((s) => Number.isFinite(s.y) && s.ancho > 0);
    let cm3 = 0;
    for (let i = 0; i < secciones.length - 1; i++) {
      const A1 = areaElipse(secciones[i].ancho, secciones[i].f);
      const A2 = areaElipse(secciones[i + 1].ancho, secciones[i + 1].f);
      const h = Math.abs(secciones[i + 1].y - secciones[i].y) * altoCm;   // fracción de estatura → cm
      cm3 += (h / 3) * (A1 + A2 + Math.sqrt(A1 * A2));
    }
    return {
      busto: contornos.busto,
      cintura: contornos.cintura,
      cadera: contornos.cadera,
      hombros: w.hombros,
      volumen: cm3 / 1000,
      anchos: w,
    };
  }

  /**
   * Un fotograma → anchos en cm + motivos de rechazo.
   * Devuelve { ok, problemas[], datos }.
   */
  function medirFotograma(res, video, altoCm) {
    const lm = res && res.landmarks && res.landmarks[0];
    const mascara = res && res.segmentationMasks && res.segmentationMasks[0];
    const problemas = [];
    if (!lm) return { ok: false, problemas: ['sin-cuerpo'] };
    if (!mascara) return { ok: false, problemas: ['sin-silueta'] };

    const datos = mascara.getAsFloat32Array();
    const mw = mascara.width;
    const mh = mascara.height;
    const vw = video.videoWidth || mw;
    const vh = video.videoHeight || mh;
    const sx = vw / mw;
    const sy = vh / mh;

    const { arriba, abajo } = extensionVertical(datos, mw, mh);
    if (arriba < 0 || abajo < 0 || abajo - arriba < 10) {
      if (typeof mascara.close === 'function') mascara.close();
      return { ok: false, problemas: ['sin-silueta'] };
    }

    // Encuadre: cabeza y pies dentro del cuadro y la persona con tamaño útil.
    const altoNorm = (abajo - arriba) / mh;
    if (arriba < mh * 0.012) problemas.push('cabeza-cortada');
    if (abajo > mh * 0.985) problemas.push('pies-cortados');
    if (altoNorm < MIN_ALTO_ENCUADRE) problemas.push('lejos');

    const altoPx = (abajo - arriba) * sy;
    const pxCm = altoPx / altoCm;

    // Líneas anatómicas (y normalizada) a partir de hombro y cadera.
    const yHombros = (lm[11].y + lm[12].y) / 2;
    const yCadera = (lm[23].y + lm[24].y) / 2;
    const tramo = yCadera - yHombros;
    if (!(tramo > 0.04)) {
      if (typeof mascara.close === 'function') mascara.close();
      return { ok: false, problemas: ['postura'] };
    }
    const yBusto = yHombros + LINEAS.busto * tramo;
    const yCintura = yHombros + LINEAS.cintura * tramo;
    const yCaderaLinea = yHombros + LINEAS.cadera * tramo;

    // De frente: el ancho de hombros proyectado no puede ser ridículo.
    const hombrosPx = Math.hypot((lm[11].x - lm[12].x) * vw, (lm[11].y - lm[12].y) * vh);
    const ratioHombros = hombrosPx / altoPx;
    if (ratioHombros < 0.15) problemas.push('de-lado');

    // Brazos separados: si la muñeca toca la cadera, la silueta se fusiona y
    // la medida de cintura/cadera sale inflada.
    const sepIzq = Math.abs(lm[15].x - lm[23].x) * vw / pxCm;
    const sepDer = Math.abs(lm[16].x - lm[24].x) * vw / pxCm;
    const brazosOk = sepIzq >= MIN_BRAZOS_CM && sepDer >= MIN_BRAZOS_CM;
    if (!brazosOk) problemas.push('brazos-pegados');

    const grosor = Math.max(2, Math.round((abajo - arriba) * 0.012));
    const filaBusto = yBusto * mh;
    const filaCintura = yCintura * mh;
    const filaCadera = yCaderaLinea * mh;
    if (filaBusto >= mh || filaCadera >= mh) problemas.push('fuera-de-cuadro');

    const anchoHombros = anchoBanda(datos, mw, mh, yHombros * mh, grosor);
    const anchoBusto = anchoBanda(datos, mw, mh, filaBusto, grosor);
    const anchoCintura = anchoBanda(datos, mw, mh, filaCintura, grosor);
    const anchoCadera = anchoBanda(datos, mw, mh, filaCadera, grosor);
    if (typeof mascara.close === 'function') mascara.close();

    if (!anchoBusto || !anchoCintura || !anchoCadera) {
      return { ok: false, problemas: [...problemas, 'sin-silueta'] };
    }

    const aCm = (px) => (px * sx) / pxCm;
    const datosAnchos = {
      hombros: anchoHombros ? aCm(anchoHombros) : aCm(anchoBusto),
      busto: aCm(anchoBusto),
      cintura: aCm(anchoCintura),
      cadera: aCm(anchoCadera),
      yHombros,
      yBusto,
      yCintura,
      yCadera: yCaderaLinea,
      ratioHombros,
    };

    // Cordura: un torso humano no mide 15 cm ni 90 cm de ancho.
    if (datosAnchos.busto < 15 || datosAnchos.busto > 90 || datosAnchos.cadera < 15 || datosAnchos.cadera > 90) {
      problemas.push('fuera-de-rango');
    }

    return {
      ok: problemas.length === 0,
      problemas,
      datos: datosAnchos,
      pixeles: { altoPx, pxCm, sx, sy, mw, mh },
      visibilidad: Math.min(lm[11].visibility || 1, lm[12].visibility || 1, lm[23].visibility || 1, lm[24].visibility || 1),
    };
  }

  /* ================= Confianza ================= */
  const MOTIVOS = {
    'sin-cuerpo': 'Ponte entero en el cuadro',
    'sin-silueta': 'No se distingue tu silueta',
    'cabeza-cortada': 'Que se vea tu cabeza completa',
    'pies-cortados': 'Que se vean tus pies',
    lejos: 'Acércate: no llenas el cuadro',
    'de-lado': 'Ponte de frente a la cámara',
    'brazos-pegados': 'Separa los brazos del cuerpo',
    'fuera-de-cuadro': 'Ajusta el encuadre',
    'fuera-de-rango': 'Medida fuera de rango: revisa el encuadre',
    postura: 'Colócate de pie, de frente',
  };

  /** Estabilidad del histórico (dispersión de la cintura) → 0..1 */
  function estabilidad(historial) {
    if (historial.length < 3) return 0;
    const vals = historial.map((h) => h.cintura).slice().sort((a, b) => a - b);
    const mediana = vals[Math.floor(vals.length / 2)];
    const desviacion = vals.reduce((s, v) => s + Math.abs(v - mediana), 0) / vals.length;
    return Math.max(0, Math.min(1, 1 - desviacion / Math.max(3, mediana * 0.06)));
  }

  const medianaDe = (historial, clave) => {
    const vals = historial.map((h) => h[clave]).filter(Number.isFinite).sort((a, b) => a - b);
    return vals.length ? vals[Math.floor(vals.length / 2)] : NaN;
  };

  /* ================= Dibujo ================= */
  function pintar(lienzo, res, chequeo, rect) {
    const ctx = lienzo.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, lienzo.width, lienzo.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.w;
    const H = rect.h;
    const X = (nx) => (1 - nx) * W;          // el vídeo se muestra espejado
    const Y = (ny) => ny * H;

    const lm = res && res.landmarks && res.landmarks[0];
    if (!lm) return;

    const ok = chequeo.ok;
    const color = ok ? '#34d399' : '#fbbf24';
    const yH = (lm[11].y + lm[12].y) / 2;
    const yC = (lm[23].y + lm[24].y) / 2;
    const tramo = yC - yH;
    const lineas = tramo > 0
      ? [
        { y: yH, txt: 'hombros' },
        { y: yH + LINEAS.busto * tramo, txt: 'busto' },
        { y: yH + LINEAS.cintura * tramo, txt: 'cintura' },
        { y: yH + LINEAS.cadera * tramo, txt: 'cadera' },
      ]
      : [];

    ctx.lineWidth = 1.5;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (const l of lineas) {
      const y = Y(l.y);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      const anchoTxt = ctx.measureText(l.txt).width + 10;
      ctx.fillRect(8, y - 8, anchoTxt, 16);
      ctx.fillStyle = color;
      ctx.fillText(l.txt, 13, y);
    }

    // Torso entre hombros y cadera: referencia de escala visible.
    if (tramo > 0) {
      ctx.strokeStyle = ok ? 'rgba(52,211,153,.9)' : 'rgba(251,191,36,.9)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(X(lm[11].x), Y(lm[11].y + 0.06));
      ctx.lineTo(X(lm[23].x), Y(lm[23].y));
      ctx.moveTo(X(lm[12].x), Y(lm[12].y + 0.06));
      ctx.lineTo(X(lm[24].x), Y(lm[24].y));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  /* ================= Bucle ================= */
  function ajustar() {
    const caja = $('arMeasure');
    const video = $('arMeasureVideo');
    const lienzo = $('arMeasureCanvas');
    if (!caja || !video || !lienzo) return null;
    const vw = video.videoWidth || 720;
    const vh = video.videoHeight || 960;
    const cw = caja.clientWidth;
    const ch = caja.clientHeight;
    const esc = Math.min(cw / vw, ch / vh);
    const w = vw * esc;
    const h = vh * esc;
    const rect = { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
    lienzo.style.left = rect.x + 'px';
    lienzo.style.top = rect.y + 'px';
    lienzo.style.width = w + 'px';
    lienzo.style.height = h + 'px';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    lienzo.width = Math.round(w * dpr);
    lienzo.height = Math.round(h * dpr);
    estado.rect = rect;
    return rect;
  }

  function estadoTexto(txt) {
    const el = $('arMeasureEstado');
    if (el) el.textContent = txt;
  }

  function decirChequeo(chequeo) {
    if (!chequeo) return estadoTexto('Buscando tu postura…');
    if (chequeo.ok) {
      return estadoTexto(estado.historial.length
        ? `Postura correcta · ${estado.historial.length}/${HISTORIAL} lecturas`
        : 'Postura correcta: mantente así un segundo');
    }
    const primero = chequeo.problemas.find((p) => MOTIVOS[p]);
    estadoTexto(primero ? MOTIVOS[primero] : 'Colócate de pie, de frente a la cámara');
  }

  function bucle() {
    const video = $('arMeasureVideo');
    const lienzo = $('arMeasureCanvas');
    let ultima = 0;
    const paso = () => {
      if (!estado.abierto) return;
      estado.raf = requestAnimationFrame(paso);
      if (!video || !lienzo || video.readyState < 2) return;
      const ahora = performance.now();
      if (!estado.detector || ahora - ultima < CADA_MS) return;
      ultima = ahora;
      const altoCm = estado.alto || Number($('arMeasureHeight').value) || 168;
      let res = null;
      let chequeo = null;
      try {
        res = estado.detector.detectForVideo(video, ahora);
        estado.ultima = res;
        chequeo = medirFotograma(res, video, altoCm);
        if (chequeo.ok) {
          estado.historial.push(chequeo.datos);
          if (estado.historial.length > HISTORIAL) estado.historial.shift();
        }
        decirChequeo(chequeo);
      } catch (err) {
        console.warn('[AR medidas] fotograma', err && err.message);
      }
      const rect = estado.rect || ajustar();
      if (rect) pintar(lienzo, res, chequeo || { ok: false }, rect);
      const go = $('arMeasureGo');
      if (go) go.disabled = estado.historial.length < 4;
    };
    paso();
  }

  /* ================= Medir / guardar ================= */
  function pintarResultado(m, confianza, calibrado) {
    $('arMeasureBust').value = Math.round(m.busto);
    $('arMeasureWaist').value = Math.round(m.cintura);
    $('arMeasureHip').value = Math.round(m.cadera);
    const pct = Math.round(confianza * 100);
    const chip = $('arMeasureConf');
    chip.textContent = `confianza ${pct}%`;
    chip.style.background = pct >= 70 ? 'rgba(52,211,153,.18)' : pct >= 45 ? 'rgba(251,191,36,.2)' : 'rgba(248,113,113,.22)';
    chip.style.color = pct >= 70 ? '#6ee7b7' : pct >= 45 ? '#fcd34d' : '#fca5a5';
    $('arMeasureExtra').textContent =
      `Hombros ${Math.round(m.hombros)} cm · volumen de tronco ≈ ${m.volumen.toFixed(1)} L` +
      (calibrado ? ' · calibrado con tu cintura real' : ' · sin calibrar');
    $('arMeasureResult').classList.remove('hidden');
    const form = $('arMeasureForm');
    if (form) form.classList.add('hidden');
    const go = $('arMeasureGo');
    if (go) go.classList.add('hidden');
    $('arMeasureTips').classList.add('hidden');
  }

  function medir() {
    if (estado.midiendo || estado.historial.length < 4) return;
    estado.midiendo = true;
    const altoCm = Number($('arMeasureHeight').value);
    if (!(altoCm >= 100 && altoCm <= 250)) {
      estadoTexto('Escribe tu estatura en cm (100–250)');
      estado.midiendo = false;
      return;
    }
    estado.alto = altoCm;
    try { localStorage.setItem(CLAVE_ALTO, String(altoCm)); } catch (_) {}

    const anchos = {
      hombros: medianaDe(estado.historial, 'hombros'),
      busto: medianaDe(estado.historial, 'busto'),
      cintura: medianaDe(estado.historial, 'cintura'),
      cadera: medianaDe(estado.historial, 'cadera'),
      yHombros: medianaDe(estado.historial, 'yHombros'),
      yBusto: medianaDe(estado.historial, 'yBusto'),
      yCintura: medianaDe(estado.historial, 'yCintura'),
      yCadera: medianaDe(estado.historial, 'yCadera'),
    };
    let m = estimar(anchos, altoCm, 1);
    const ref = Number($('arMeasureRef').value);
    let calibrado = false;
    let escala = 1;
    if (ref >= 50 && ref <= 200 && m.cintura > 0) {
      // Una medida real de cintura corrige el error de escala de todo el
      // conjunto (la causa principal de desviación es la estimación de px/cm).
      escala = ref / m.cintura;
      calibrado = true;
      m = estimar(anchos, altoCm, escala);
    }

    let confianza = estado.ultima && estado.ultima.landmarks
      ? 0.5 + 0.15 * Math.min(estado.ultima.landmarks[0].visibility ?? 1, 0.95)
      : 0.5;
    confianza += 0.12 * estabilidad(estado.historial);
    confianza += estado.historial.length >= 8 ? 0.08 : 0;
    if (calibrado) confianza += 0.1;
    confianza = Math.max(0.2, Math.min(0.92, confianza));

    estado.resultado = { ...m, anchos, altoCm, escala, calibrado, confianza };
    pintarResultado(m, confianza, calibrado);
    VRAR.evento('ar_measure_done', {
      confianza: Number(confianza.toFixed(2)),
      calibrado,
      cintura: Math.round(m.cintura),
    });
    estado.midiendo = false;
  }

  async function guardar() {
    if (!estado.resultado) return;
    const r = estado.resultado;
    const cuerpo = {
      height: Math.round(Number($('arMeasureHeight').value) || r.altoCm),
      bust: Number($('arMeasureBust').value) || Math.round(r.busto),
      waist: Number($('arMeasureWaist').value) || Math.round(r.cintura),
      hips: Number($('arMeasureHip').value) || Math.round(r.cadera),
      shoulders: Math.round(r.hombros),
      volume: Number(r.volumen.toFixed(1)),
      confidence: Number(r.confianza.toFixed(2)),
      calibrated: r.calibrado,
    };
    try { localStorage.setItem(CLAVE_MEDIDAS, JSON.stringify({ ...cuerpo, guardadoEn: Date.now() })); } catch (_) {}

    const boton = $('arMeasureSave');
    if (boton) { boton.disabled = true; boton.textContent = 'Guardando…'; }
    let nota;
    try {
      const res = await VM.api('/vr/medidas', { method: 'POST', body: cuerpo });
      nota = res && res.guardado
        ? 'Guardado en tu cuenta ✓'
        : 'Guardado en este dispositivo · inicia sesión para conservarlo en tu cuenta';
    } catch (err) {
      nota = 'Guardado en este dispositivo (no se pudo sincronizar: ' + (err.message || 'sin conexión') + ')';
    }

    // Talla recomendada con el motor que ya usa la asesora.
    try {
      const talla = await VM.api('/ai/size', {
        method: 'POST', auth: false,
        body: { height: cuerpo.height, bust: cuerpo.bust, hips: cuerpo.hips },
      });
      if (talla && talla.size) nota += ` · talla sugerida ${talla.size}`;
    } catch (_) { /* la talla es un extra: nunca rompe el guardado */ }

    if (boton) { boton.disabled = false; boton.innerHTML = '<span class="material-symbols-outlined text-base">check_circle</span>Guardado'; }
    estadoTexto(nota);
    VRAR.evento('ar_measure_save', { guardado: Boolean(nota.includes('cuenta')), confianza: cuerpo.confidence });
  }

  function repetir() {
    estado.historial = [];
    estado.resultado = null;
    $('arMeasureResult').classList.add('hidden');
    $('arMeasureForm')?.classList.remove('hidden');
    $('arMeasureGo')?.classList.remove('hidden');
    $('arMeasureTips')?.classList.remove('hidden');
    const boton = $('arMeasureSave');
    if (boton) {
      boton.disabled = false;
      boton.innerHTML = '<span class="material-symbols-outlined text-base">save</span>Guardar';
    }
    estadoTexto('Vuelve a colocarte de frente y pulsa medir');
  }

  /* ================= Abrir / cerrar ================= */
  function preferencias() {
    let alto = 0;
    let medidas = null;
    try {
      alto = Number(localStorage.getItem(CLAVE_ALTO)) || 0;
      medidas = JSON.parse(localStorage.getItem(CLAVE_MEDIDAS) || 'null');
    } catch (_) {}
    return { alto, medidas };
  }

  async function abrir() {
    if (estado.abierto) return;
    if (!VRAR.camara.disponible()) {
      if (VM.toast) VM.toast(VRAR.camara.mensaje({ name: 'NotSupportedError' }), 'photo_camera_front');
      return;
    }
    const caja = montar();
    estado.abierto = true;
    estado.historial = [];
    estado.resultado = null;
    estado.midiendo = false;
    caja.classList.remove('hidden');
    repetir();
    estadoTexto('Preparando la cámara…');

    const pref = preferencias();
    $('arMeasureHeight').value = pref.alto || 168;
    $('arMeasureRef').value = '';
    estado.alto = Number($('arMeasureHeight').value);

    $('arMeasureGo').onclick = medir;
    $('arMeasureSave').onclick = guardar;
    $('arMeasureAgain').onclick = repetir;
    $('arMeasureClose').onclick = cerrar;
    $('arMeasureHeight').oninput = (e) => {
      const v = Number(e.target.value);
      if (v >= 100 && v <= 250) {
        estado.alto = v;
        estado.historial = [];   // cambia la escala: lo medido antes ya no vale
      }
    };
    const flip = $('arMeasureFlip');
    if (flip) flip.onclick = girarCamara;

    VRAR.evento('ar_measure_open', { pantalla: 'espejo-medidas' });
    await encender();
  }

  /**
   * Enciende la cámara sin cerrar el panel: así un permiso denegado por
   * error (o una cámara ocupada por otra app) se puede reintentar en el
   * sitio, que es donde el usuario ya está mirando.
   */
  async function encender() {
    const video = $('arMeasureVideo');
    if (!video) return;
    estadoTexto('Conectando con la cámara… (la primera vez puede tardar unos segundos)');
    try {
      const cam = await VRAR.camara.abrir({ facing: estado.facing || 'user' });
      // Si el panel se cerró mientras el navegador decidía el permiso, la
      // cámara llega tarde: se apaga en vez de quedarse encendida sin panel.
      if (!estado.abierto) { VRAR.camara.liberar(); return; }
      estado.stream = cam.stream;
      estado.facing = cam.facing;
      await VRAR.camara.conectar(video, estado.stream);
      VRAR.camara.alTerminar(estado.stream, () => {
        if (estado.abierto) errorCamara({ name: 'NotReadableError' });
      });
    } catch (err) {
      errorCamara(err);
      return;
    }
    ajustar();
    window.addEventListener('resize', ajustar);

    const boton = $('arMeasureGo');
    if (boton) {
      boton.disabled = true;
      boton.innerHTML = '<span class="material-symbols-outlined text-base">straighten</span>Medir ahora';
      boton.onclick = medir;
    }

    if (estado.detector) { reiniciarBucle(); return; }

    estadoTexto('Cargando el modelo de postura…');
    try {
      estado.detector = await crearDetector();
    } catch (err) {
      console.warn('[AR medidas] sin detector:', err && err.message);
      estadoTexto('No se pudo cargar el modelo de postura (revisa tu conexión)');
    }
    reiniciarBucle();
  }

  function reiniciarBucle() {
    if (estado.raf) cancelAnimationFrame(estado.raf);
    estado.raf = 0;
    bucle();
  }

  /** Error de cámara sin callejón sin salida: se explica y se ofrece reintentar. */
  function errorCamara(err) {
    const motivo = VRAR.camara.mensaje(err);
    estadoTexto(motivo);
    const tips = $('arMeasureTips');
    if (tips) {
      tips.textContent = 'Si el navegador ya bloqueó el acceso, ábrelo desde el candado 🔒 de la barra de direcciones y permite la cámara. Sin cámara, la calculadora de tallas del probador sigue disponible.';
    }
    const boton = $('arMeasureGo');
    if (boton) {
      boton.disabled = false;
      boton.innerHTML = '<span class="material-symbols-outlined text-base">refresh</span>Reintentar cámara';
      boton.onclick = encender;
    }
    if (VM.toast) VM.toast(motivo, 'photo_camera_front');
  }

  /** Frontal para medirte tú; trasera para que te mida otra persona. */
  async function girarCamara() {
    const video = $('arMeasureVideo');
    if (!estado.stream || !video) { await encender(); return; }
    estado.historial = [];
    estadoTexto('Cambiando de cámara…');
    try {
      const cam = await VRAR.camara.cambiar(video);
      estado.stream = cam.stream;
      estado.facing = cam.facing;
      ajustar();
      estadoTexto(cam.aviso || 'Cámara cambiada: colócate de pie, de frente');
    } catch (err) {
      errorCamara(err);
    }
  }

  function cerrar() {
    const caja = $('arMeasure');
    estado.abierto = false;
    cancelAnimationFrame(estado.raf);
    estado.raf = 0;
    VRAR.camara.liberar();
    estado.stream = null;
    const video = $('arMeasureVideo');
    if (video) video.srcObject = null;
    window.removeEventListener('resize', ajustar);
    if (caja) caja.classList.add('hidden');
  }

  VRAR.medidas = { abrir, cerrar, get abierto() { return estado.abierto; } };
})();

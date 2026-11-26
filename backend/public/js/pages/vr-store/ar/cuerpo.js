/* ============================================================
   RA · CUERPO  (identificación y orientación de la persona)
   ------------------------------------------------------------
   Convierte los 33 landmarks de MediaPipe Pose en las cuatro
   cosas que necesita un probador: dónde está el cuerpo, cuánto
   ocupa, cómo está inclinado y hacia dónde mira.

   Por qué no basta con los hombros:
     - El ancho de hombros que devuelve el modelo ya viene
       escorzado por la perspectiva (si la persona gira, se acorta),
       así que sirve de medida, pero no dice si mira de frente o
       de espaldas: ambas posiciones dan un ancho grande.
     - El signo del producto cruzado entre la línea de hombros y la
       de caderas sí cambia al darse la vuelta. Es la señal que usa
       la comunidad (p. ej. Chuyuyan/dance-trainer) y la que se
       calibra aquí en los primeros fotogramas.

   Lo que devuelve `analizar()` por fotograma:
     { hay, frente, giro, yaw, roll, escala, centro, caja }
       hay      → hay torso con hombros fiables (caderas opcionales)
     parcial  → true si las caderas no se ven y la pelvis es estimada
       frente   → true (de cara), false (de espaldas), null (perfil)
       giro     → 'frente' | 'giro' | 'perfil' | 'espalda'
       yaw      → 0 de frente, ±π de espaldas (radianes)
       roll     → inclinación de la línea de hombros (radianes)
       escala   → ancho de hombros en píxeles del vídeo
       centro   → centro del torso en coordenadas normalizadas
       caja     → rectángulo del cuerpo en coordenadas normalizadas

   `analizar()` es puro respecto a la detección: recibe los
   landmarks de un detector que ya existe (el del espejo), así que
   no carga un segundo modelo. Para páginas que no tienen detector
   propio, `iniciar(video)` crea uno y emite `vrar:cuerpo`.

   Aviso de alcance: el yaw se estima con geometría 2D, no con una
   red de reconstrucción 3D. Es suficiente para girar una prenda y
   para saber si la persona se ha dado la vuelta, no para saber el
   ángulo exacto con un grado de precisión.
   ============================================================ */
(function () {
  'use strict';

  const VRAR = (window.VRAR = window.VRAR || {});
  if (VRAR.cuerpo) return;   // el script se incluye una sola vez

  const MP_VERSION = '0.10.14';
  const MP_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
  const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
  const MP_MODELO = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

  const VIS = 0.5;          // visibilidad mínima de hombros y caderas
  const SUAVE = 0.28;       // EMA: 0 rígido, 1 congelado
  const CALIBRA_FRAMES = 20;

  const estado = {
    ultimo: null,
    lms: null,              // landmarks crudos del último fotograma (para deformar prendas)
    mundo: null,            // worldLandmarks en metros (opcional)
    refAncho: 0,            // ancho relativo máximo visto (persona de frente)
    signoFrente: 0,         // signo del producto cruzado de frente
    muestras: 0,
    escuchas: [],
    detector: null,
    video: null,
    raf: 0,
    activo: false,
    t: 0,
  };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function visible(lm, i) {
    const p = lm && lm[i];
    if (!p) return false;
    return typeof p.visibility === 'number' ? p.visibility >= VIS : true;
  }

  /**
   * @param {Array} landmarks  33 puntos normalizados (x,y ∈ [0,1])
   * @param {Array} [world]    worldLandmarks en metros (opcional)
   * @param {HTMLVideoElement} [video] para corregir la proporción del fotograma
   * @returns {object|null} lectura cruda
   */
  function analizar(landmarks, world, video) {
    if (!landmarks || landmarks.length < 25) return null;
    // Los hombros son obligatorios; las caderas ya no. Con una webcam de
    // escritorio la persona suele entrar de cintura para arriba y las caderas
    // se salen del cuadro: exigirlas dejaba el torso sin detectar nunca.
    if (!visible(landmarks, 11) || !visible(landmarks, 12)) return null;
    const conCaderas = visible(landmarks, 23) && visible(landmarks, 24);

    // Los landmarks vienen normalizados por eje: sin corregir la proporción,
    // los ángulos y las distancias dependen del aspecto del vídeo.
    const asp = video && video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 1;
    estado.lms = landmarks;
    estado.mundo = world || null;
    const P = (i) => ({ x: landmarks[i].x * asp, y: landmarks[i].y });

    const SL = P(11);           // hombro izquierdo de la persona
    const SR = P(12);
    const cuello = { x: (SL.x + SR.x) / 2, y: (SL.y + SR.y) / 2 };
    const anchoHombros = Math.hypot(SR.x - SL.x, SR.y - SL.y);

    // Sin caderas, la pelvis se estima con la proporción anatómica
    // hombro→cadera ≈ 1,1 × ancho de hombros, colgando del cuello. Es
    // aproximado, pero suficiente para colocar la prenda y para confirmar que
    // hay torso. La marca `parcial` avisa de que el alto es estimado.
    const altoEstimado = anchoHombros * 1.1;
    const HL = conCaderas ? P(23) : { x: cuello.x - anchoHombros / 2, y: cuello.y + altoEstimado };
    const HR = conCaderas ? P(24) : { x: cuello.x + anchoHombros / 2, y: cuello.y + altoEstimado };
    const pelvis = { x: (HL.x + HR.x) / 2, y: (HL.y + HR.y) / 2 };
    const anchoCaderas = Math.hypot(HR.x - HL.x, HR.y - HL.y);
    const altoTorso = Math.hypot(pelvis.x - cuello.x, pelvis.y - cuello.y);
    if (anchoHombros < 1e-3 || altoTorso < 1e-3) return null;

    // Ancho relativo: normaliza por el alto del torso, así vale a cualquier
    // distancia de la cámara y compara con la referencia de "de frente".
    const rel = anchoHombros / altoTorso;

    // Frente/espalda: de cara, el hombro izquierdo de la persona cae a la
    // derecha de la imagen; al darse la vuelta se invierte. Ojo: el producto
    // cruzado hombro-cadera se anula justo en la pose natural (las dos líneas
    // son horizontales), así que la señal buena es el orden en x.
    const orden = SL.x - SR.x;
    const signo = Math.abs(orden) < 1e-3 ? 0 : Math.sign(orden);

    // Calibración de los primeros fotogramas: la referencia de ancho es el
    // máximo observado (se está más ancho de frente que girado) y el signo
    // inicial se toma como "de frente".
    if (!estado.signoFrente) estado.signoFrente = signo;
    if (rel > estado.refAncho) estado.refAncho = rel;
    if (estado.muestras < CALIBRA_FRAMES) estado.muestras += 1;

    const frente = !signo ? null : signo === estado.signoFrente;

    // yaw: el ancho proyectado cae con el coseno del giro. De espaldas vuelve
    // a crecer, así que el hemisferio lo decide la señal de arriba.
    const ref = estado.refAncho || rel;
    const cos = clamp(rel / ref, 0, 1);
    const mag = Math.acos(cos);                    // 0 … π/2
    const lateral = (() => {
      const nariz = landmarks[0];
      if (!nariz) return 0;
      const medio = (SL.x + SR.x) / 2;
      return Math.sign((nariz.x * asp - medio) / (anchoHombros / 2));
    })();
    let yaw = frente === false ? Math.PI - mag : mag;
    yaw *= lateral || 1;

    // Refinamiento con worldLandmarks si el detector los da: el eje
    // hombro-hombro en metros ya codifica el giro respecto a la cámara.
    if (world && world.length > 24) {
      const ux = world[12].x - world[11].x;
      const uz = world[12].z - world[11].z;
      if (Math.hypot(ux, uz) > 1e-4) {
        const yawMundo = Math.atan2(-uz, ux);
        const mismoHemisferio = (Math.abs(yawMundo) < Math.PI / 2) === (frente !== false);
        if (mismoHemisferio) yaw = yawMundo;
      }
    }

    // El vector hombro va de derecha a izquierda, así que una pose recta da π.
    // Se normaliza a (−π/2, π/2] porque la línea de hombros no tiene "arriba":
    // así 0 es horizontal y el signo es la inclinación real.
    let roll = Math.atan2(SR.y - SL.y, SR.x - SL.x);
    if (roll > Math.PI / 2) roll -= Math.PI;
    if (roll < -Math.PI / 2) roll += Math.PI;

    const xs = [SL.x, SR.x, HL.x, HR.x];
    const ys = [SL.y, SR.y, HL.y, HR.y];
    const caja = {
      x0: Math.min(...xs) / asp,
      x1: Math.max(...xs) / asp,
      y0: Math.min(...ys),
      y1: Math.max(...ys),
    };

    const lectura = {
      hay: true,
      frente,
      // De espaldas el ancho proyectado vuelve a crecer (mag → 0), así que el
      // umbral se lee al revés que de frente.
      giro: frente === null ? 'perfil'
        : frente ? (mag > 0.62 ? 'giro' : 'frente')
          : (mag < 0.62 ? 'espalda' : 'giro'),
      yaw,
      roll,
      escala: anchoHombros * (video && video.videoHeight ? video.videoHeight : 1),
      rel,
      signo,
      centro: { x: (cuello.x + pelvis.x) / 2 / asp, y: (cuello.y + pelvis.y) / 2 },
      caja,
      anchoCaderas,
      altoTorso,
      parcial: !conCaderas,
      t: Date.now(),
    };
    estado.ultimo = suavizar(lectura);
    emitir(estado.ultimo);
    return estado.ultimo;
  }

  /**
   * Suavizado exponencial: el yaw geométrico tiembla varios grados entre
   * fotogramas. El roll no se suaviza en exceso para que la prenda siga la
   * inclinación sin retraso visible.
   */
  function suavizar(lectura) {
    const previo = estado.suave;
    const a = SUAVE;
    const mezcla = (n, v, alfa) => (previo ? previo[n] + (v - previo[n]) * alfa : v);
    const suave = {
      ...lectura,
      yaw: mezcla('yaw', lectura.yaw, a),
      roll: mezcla('roll', lectura.roll, 0.45),
      escala: mezcla('escala', lectura.escala, a),
      centro: {
        x: mezcla('centroX', lectura.centro.x, a),
        y: mezcla('centroY', lectura.centro.y, a),
      },
    };
    estado.suave = suave;
    return suave;
  }

  let ultimoAviso = 0;
  function emitir(lectura) {
    if (estado.escuchas.length) {
      estado.escuchas.forEach((cb) => { try { cb(lectura); } catch (_) {} });
    }
    const ahora = lectura.t;
    if (ahora - ultimoAviso < 100) return;   // ~10 Hz: sobra para UI y 3D
    ultimoAviso = ahora;
    try {
      window.dispatchEvent(new CustomEvent('vrar:cuerpo', { detail: lectura }));
    } catch (_) {}
  }

  /** Suscripción simple; devuelve la función para cancelarla. */
  function alCambiar(cb) {
    if (typeof cb !== 'function') return () => {};
    estado.escuchas.push(cb);
    return () => {
      estado.escuchas = estado.escuchas.filter((f) => f !== cb);
    };
  }

  /** Vuelve a calibrar la referencia de frente (p. ej. al cambiar de persona). */
  function calibrar() {
    estado.refAncho = 0;
    estado.signoFrente = 0;
    estado.muestras = 0;
    estado.suave = null;
  }

  /* ---------- Detector propio (para páginas sin uno) ---------- */
  async function crearDetector() {
    const vision = await import(MP_BUNDLE);
    const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM);
    return vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MP_MODELO, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  /**
   * Arranca detección propia sobre un `<video>` ya reproduciendo.
   * Emite `vrar:cuerpo` y actualiza `VRAR.cuerpo.ultimo`.
   */
  async function iniciar(video) {
    if (!video) throw new Error('Falta el vídeo');
    if (estado.activo) detener();
    estado.video = video;
    estado.detector = estado.detector || await crearDetector();
    estado.activo = true;
    let ultimo = 0;
    const paso = () => {
      if (!estado.activo) return;
      estado.raf = requestAnimationFrame(paso);
      if (video.readyState < 2) return;
      const ahora = performance.now();
      if (ahora - ultimo < 90) return;   // ~11 Hz: suficiente y barato
      ultimo = ahora;
      try {
        const res = estado.detector.detectForVideo(video, ahora);
        const lm = res && res.landmarks && res.landmarks[0];
        analizar(lm, res && res.worldLandmarks && res.worldLandmarks[0], video);
      } catch (_) { /* fotograma perdido */ }
    };
    paso();
    return { ok: true };
  }

  function detener() {
    estado.activo = false;
    if (estado.raf) cancelAnimationFrame(estado.raf);
    estado.raf = 0;
  }

  VRAR.cuerpo = {
    analizar,
    alCambiar,
    calibrar,
    iniciar,
    detener,
    get ultimo() { return estado.ultimo; },
    get landmarks() { return estado.lms; },
    get worldLandmarks() { return estado.mundo; },
    get activo() { return estado.activo; },
    get calibrado() { return estado.muestras >= CALIBRA_FRAMES; },
  };
})();

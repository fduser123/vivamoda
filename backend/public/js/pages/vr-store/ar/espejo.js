/* ============================================================
   RA · ESPEJO EN VIVO  (fase 3 del plan)
   ------------------------------------------------------------
   Cámara frontal + la foto de la prenda anclada a los hombros.
   Funciona en iPhone y Android porque NO usa WebXR: sólo
   `getUserMedia` y un canvas 2D.

   - La pose se detecta con MediaPipe Tasks Vision, cargado bajo
     demanda desde CDN (WASM aparte). Si el CDN falla, la prenda se
     queda centrada y se puede colocar a mano con los controles:
     nunca hay pantalla muerta.
   - El vídeo se muestra espejado (como un espejo real), así que el
     overlay se dibuja con la x invertida y el ángulo cambiado.
   - Capturar compone vídeo + prenda en un PNG y, si el móvil lo
     permite, lo comparte con `navigator.share`.

   Límite honesto: es una superposición 2D anclada a hombros/cadera,
   no un ajuste por píxel de la tela. Para eso haría falta un modelo
   de segmentación por prenda (fuera de alcance del plan).
   ============================================================ */
(function () {
  'use strict';

  const VRAR = (window.VRAR = window.VRAR || {});
  const VM = window.VM || {};
  const $ = (id) => document.getElementById(id);

  const MP_VERSION = '0.10.14';
  const MP_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
  const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
  const MP_MODELO = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

  // Anclaje por tipo de prenda: qué punto del cuerpo manda y cuánto ocupa.
  // Las medidas son múltiplos de la distancia entre hombros (o caderas).
  //
  // `category` del catálogo es genérica («Accesorios»), así que el tipo real
  // hay que leerlo del nombre: «Gafas de Sol Clásicas» → gafas. Sin esto,
  // todas las gafas caían en el anclaje de torso y se dibujaban sobre el pecho.
  function anclaje(prod) {
    const p = prod || {};
    const c = `${p.category || ''} ${p.name || ''} ${p.type || ''} ${p.garmentType || ''}`.toLowerCase();
    if (/pantal|jean|short|falda|chino/.test(c)) return { punto: 'cadera', factor: 1.5 };
    if (/calzado|zapat|sneaker|sandalia|bota/.test(c)) return { punto: 'tobillo', factor: 1.15 };
    if (/bolso|mochila|cartera|clutch/.test(c)) return { punto: 'hombro', factor: 0.85 };
    // Gafas: se anclan a los ojos, no a los hombros. `factor` multiplica la
    // distancia entre pupilas (≈63 mm); una montura de adulto mide ≈140 mm,
    // de ahí el 2,2. El tamaño exacto depende del margen transparente del PNG,
    // y se ajusta con el deslizador «Tamaño».
    if (/gafas|lentes|anteojos|sunglasses|ocular/.test(c)) return { punto: 'gafas', factor: 2.2 };
    if (/sombrero|gorro|gorra|cap|beanie|bucket|panama/.test(c)) return { punto: 'sombrero', factor: 1.15 };
    if (/arete|collar|joya|reloj|pulsera|pendiente/.test(c)) return { punto: 'cabeza', factor: 1.9 };
    if (/abrigo|chaqueta|blazer|bomber|outdoor|exterior/.test(c)) return { punto: 'hombro', factor: 2.1 };
    return { punto: 'hombro', factor: 1.85 };   // camisas, blusas, vestidos, tops
  }

  const estado = { abierto: false, stream: null, raf: 0, pose: null, cuerpo: null, img: null, prod: null, ajuste: 1, desplazamiento: 0, espejo: true };

  /* ---------- Modal ---------- */
  function montar() {
    let caja = $('arMirror');
    if (caja) return caja;
    caja = document.createElement('div');
    caja.id = 'arMirror';
    caja.className = 'fixed inset-0 z-[88] hidden bg-black';
    caja.innerHTML = `
      <video id="arMirrorVideo" playsinline autoplay muted
             class="absolute inset-0 w-full h-full object-cover"
             style="transform: scaleX(-1);"></video>
      <canvas id="arMirrorCanvas" class="absolute inset-0 w-full h-full pointer-events-none"></canvas>

      <div class="absolute top-0 left-0 right-0 flex items-start gap-3 px-4 pt-4 pb-8"
           style="background:linear-gradient(to bottom,rgba(10,6,14,.72),transparent);">
        <div class="min-w-0 flex-1">
          <p class="text-[10px] font-extrabold uppercase tracking-widest text-[#ff8ab5]">Probador en vivo</p>
          <p id="arMirrorTitle" class="font-extrabold text-white truncate"></p>
          <p id="arMirrorEstado" class="text-[11px] text-white/70">Conectando con la cámara… (la primera vez puede tardar unos segundos)</p>
        </div>
        <button id="arMirrorClose" class="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0"
                aria-label="Cerrar el probador en vivo">
          <span class="material-symbols-outlined text-base">close</span>
        </button>
      </div>

      <div class="absolute left-0 right-0 bottom-0 px-4 pb-5 pt-8 flex flex-col gap-2.5"
           style="background:linear-gradient(to top,rgba(10,6,14,.8),transparent);">
        <label class="flex items-center gap-2 text-[11px] font-bold text-white/80">
          <span class="w-16 shrink-0">Tamaño</span>
          <input id="arMirrorSize" type="range" min="60" max="180" value="100" class="flex-1 accent-[#e4006c]"/>
        </label>
        <label class="flex items-center gap-2 text-[11px] font-bold text-white/80">
          <span class="w-16 shrink-0">Altura</span>
          <input id="arMirrorY" type="range" min="-40" max="40" value="0" class="flex-1 accent-[#e4006c]"/>
        </label>
        <div class="flex gap-2 mt-1">
          <button id="arMirrorShot" class="flex-1 rounded-xl bg-[#e4006c] hover:bg-[#ff2d86] text-white text-sm font-extrabold py-3 flex items-center justify-center gap-1.5">
            <span class="material-symbols-outlined text-base">photo_camera</span>Capturar
          </button>
          <button id="arMirrorFlip" class="rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-sm font-bold px-3 py-3 flex items-center justify-center gap-1.5"
                  aria-label="Cambiar de cámara">
            <span class="material-symbols-outlined text-base">cameraswitch</span>
          </button>
        </div>
        <p class="text-[10px] text-white/45 leading-snug">La cámara no se graba ni se envía: todo se queda en tu dispositivo.</p>
      </div>`;
    document.body.appendChild(caja);
    return caja;
  }

  /* ---------- Carga de la foto de la prenda ---------- */
  /**
   * Caja visible del PNG, ignorando los márgenes transparentes. Sin esto el
   * tamaño de la prenda depende de cuánto aire traiga el archivo y no de la
   * persona: dos fotos de gafas con márgenes distintos se dibujaban igual.
   * Devuelve null si la imagen no tiene transparencia o es demasiado grande.
   */
  function cajaVisible(img) {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h || w * h > 4000000) return null;
    try {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, w, h).data;
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++) {
        const fila = y * w * 4;
        for (let x = 0; x < w; x++) {
          if (d[fila + x * 4 + 3] > 8) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 < x0 || y1 < y0) return null;
      if (x0 === 0 && y0 === 0 && x1 === w - 1 && y1 === h - 1) return null;
      return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    } catch (_) {
      return null;   // canvas contaminado (CORS): se usa la imagen completa
    }
  }

  function cargarImagen(url) {
    return new Promise((resolve) => {
      if (!url) return resolve(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        img.__caja = cajaVisible(img);
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  /* ---------- Pose ---------- */
  async function crearDetector() {
    const vision = await import(MP_BUNDLE);
    const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM);
    return vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MP_MODELO, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.55,
      minPosePresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    });
  }

  /* ---------- Dibujo ---------- */
  /**
   * El `<video>` se pinta con `object-cover`: escala hasta llenar y recorta.
   * Mapear los landmarks con `nx * ancho` (como si el vídeo se estirara)
   * desplaza la prenda en cuanto el lienzo no tiene la proporción del vídeo
   * —un panel de móvil vertical, por ejemplo—. Aquí se guarda la geometría
   * real de esa proyección y se usa para todo el dibujo.
   */
  function marcoDe(video, W, H) {
    const vw = (video && video.videoWidth) || W;
    const vh = (video && video.videoHeight) || H;
    const esc = Math.max(W / vw, H / vh);
    return { W, H, vw, vh, esc, ox: (W - vw * esc) / 2, oy: (H - vh * esc) / 2 };
  }

  function punto(lm, i, m) {
    const p = lm && lm[i];
    if (!p) return null;
    return {
      x: m.ox + (estado.espejo ? 1 - p.x : p.x) * m.vw * m.esc,
      y: m.oy + p.y * m.vh * m.esc,
    };
  }

  /**
   * Caja de la cabeza a partir de los landmarks 2 y 5 (centros de ojo),
   * 7 y 8 (orejas). Las gafas van sobre la línea de las pupilas; el sombrero,
   * un poco por encima; la joyería, sobre la oreja más visible.
   * Devuelve null si la cara no es aprovechable (de perfil, muy lejos).
   */
  function cajaCabeza(lm, m, regla) {
    const vis = (i) => {
      const p = lm && lm[i];
      return p && typeof p.visibility === 'number' ? p.visibility : 1;
    };
    // Sin ojos visibles no hay dónde poner las gafas: mejor no pintar nada que
    // hacer flotar la montura sobre una pose inventada (pelo, hombro, silla).
    if (vis(2) < 0.5 || vis(5) < 0.5) return null;
    const ojoA = punto(lm, 2, m);
    const ojoB = punto(lm, 5, m);
    if (!ojoA || !ojoB) return null;
    const interocular = Math.hypot(ojoB.x - ojoA.x, ojoB.y - ojoA.y);
    if (interocular < 3) return null;
    const ang = Math.atan2(ojoB.y - ojoA.y, ojoB.x - ojoA.x);
    const medio = { x: (ojoA.x + ojoB.x) / 2, y: (ojoA.y + ojoB.y) / 2 };

    if (regla.punto === 'gafas') {
      return { x: medio.x, y: medio.y, ancho: interocular * regla.factor, ang };
    }

    const orejaA = punto(lm, 7, m);
    const orejaB = punto(lm, 8, m);
    const craneo = orejaA && orejaB
      ? Math.hypot(orejaB.x - orejaA.x, orejaB.y - orejaA.y)
      : interocular * 3.2;

    if (regla.punto === 'sombrero') {
      return { x: medio.x, y: medio.y - interocular * 1.1, ancho: craneo * regla.factor, ang };
    }

    const oreja = orejaA && orejaB ? (orejaA.y >= orejaB.y ? orejaA : orejaB) : medio;
    return { x: oreja.x, y: oreja.y, ancho: interocular * regla.factor, ang };
  }

  function pintar(video, lienzo) {
    const ctx = lienzo.getContext('2d');
    const W = lienzo.width;
    const H = lienzo.height;
    ctx.clearRect(0, 0, W, H);
    const img = estado.img;
    if (!img || !img.naturalWidth) return;

    const lm = estado.pose;
    const regla = anclaje(estado.prod);
    const enCabeza = regla.punto === 'gafas' || regla.punto === 'sombrero' || regla.punto === 'cabeza';
    const marco = marcoDe(video, W, H);
    const base = { x: W / 2, y: H * 0.45, ancho: W * 0.42, ang: 0 };

    if (lm && enCabeza) {
      const caja = cajaCabeza(lm, marco, regla);
      if (!caja) {
        // La cara no es fiable: el lienzo ya está limpio y no se dibuja nada.
        estado.cara = false;
        return;
      }
      estado.cara = true;
      base.x = caja.x;
      base.y = caja.y;
      base.ancho = Math.max(caja.ancho, W * 0.05);
      base.ang = caja.ang;
    } else if (lm) {
      const hi = regla.punto === 'cadera' ? 23 : 11;
      const hd = regla.punto === 'cadera' ? 24 : 12;
      const a = punto(lm, hi, marco);
      const b = punto(lm, hd, marco);
      if (a && b) {
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        base.x = (a.x + b.x) / 2;
        base.y = (a.y + b.y) / 2;
        base.ancho = Math.max(dist * regla.factor, W * 0.14);
        base.ang = Math.atan2(b.y - a.y, b.x - a.x);
        if (regla.punto === 'hombro') base.y += dist * 0.35;
        if (regla.punto === 'cadera') base.y += dist * 0.1;
        if (regla.punto === 'tobillo') base.y = H * 0.82;
      }
    }

    // Se dibuja solo la parte visible del PNG, escalada para que esa parte
    // mida lo que marca la regla (interocular × factor, o el ancho de hombros).
    const caja = img.__caja || { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
    const anchoVisible = base.ancho * estado.ajuste;
    const escala = caja.w ? anchoVisible / caja.w : 1;
    const altoVisible = caja.h * escala;
    // En la cabeza el desplazamiento se mide en altos del producto (un 40 % de
    // la pantalla movería las gafas fuera de la cara).
    const desplazamiento = estado.desplazamiento * (enCabeza ? altoVisible : H);
    // De espaldas se ve la otra cara de la prenda: la foto se voltea y se
    // atenúa. No es la espalda real del producto (eso pediría una foto
    // trasera en el catálogo), pero evita que la prenda mire al revés.
    const deEspaldas = !enCabeza && estado.cuerpo && estado.cuerpo.frente === false;
    ctx.save();
    ctx.translate(base.x, base.y + desplazamiento);
    ctx.rotate(base.ang);
    if (deEspaldas) ctx.scale(-1, 1);
    ctx.globalAlpha = deEspaldas ? 0.78 : 0.94;
    ctx.drawImage(img, caja.x, caja.y, caja.w, caja.h, -anchoVisible / 2, -altoVisible / 2, anchoVisible, altoVisible);
    ctx.restore();
  }

  /* ---------- Bucle ---------- */
  function bucle(video, lienzo, detector) {
    let ultima = 0;
    const paso = () => {
      if (!estado.abierto) return;
      estado.raf = requestAnimationFrame(paso);
      if (video.readyState < 2) return;
      const ahora = performance.now();
      if (detector && ahora - ultima > 66) {   // ~15 Hz, suficiente y barato
        ultima = ahora;
        try {
          const res = detector.detectForVideo(video, ahora);
          estado.pose = res && res.landmarks && res.landmarks[0] ? res.landmarks[0] : null;
          // Identificación del cuerpo (hombros, caderas, giro, escala): la usa
          // el overlay para acompañar la rotación y queda disponible para los
          // modelos 3D en `VRAR.cuerpo.ultimo`.
          estado.cuerpo = estado.pose && VRAR.cuerpo
            ? VRAR.cuerpo.analizar(estado.pose, res.worldLandmarks && res.worldLandmarks[0], video)
            : null;
          const regla = anclaje(estado.prod);
          const enCabeza = regla.punto === 'gafas' || regla.punto === 'sombrero' || regla.punto === 'cabeza';
          const giro = estado.cuerpo ? estado.cuerpo.giro : null;
          if (!estado.pose) {
            fijarEstado(enCabeza ? 'Ponte de frente a la cámara: aún no te veo' : 'Buscando tu postura…');
          } else if (enCabeza && estado.cara === false) {
            fijarEstado('No veo tus ojos: ponte de frente y despeja la cara');
          } else if (!enCabeza && !giro) {
            fijarEstado('No distingo tu cuerpo: aléjate hasta que entren hombros y caderas');
          } else if (enCabeza) {
            fijarEstado('Gafas colocadas · ajusta con los controles', false);
          } else {
            fijarEstado(`Cuerpo ${giro} · ajusta con los controles`, false);
          }
        } catch (_) { /* fotograma perdido: se reintenta */ }
      }
      pintar(video, lienzo);
    };
    paso();
  }

  function fijarEstado(txt, visible) {
    const el = $('arMirrorEstado');
    if (!el) return;
    el.textContent = txt;
    el.style.opacity = visible === false ? '0' : '1';
  }

  /* ---------- Abrir / cerrar ---------- */
  /** La cámara no está: se vuelve al probador con IA, que sí funciona sin ella. */
  function caerAlProbador(prod, txt) {
    if (VM.toast) VM.toast(txt, 'photo_camera_front');
    const S = window.VRStore;
    if (S && S.openTryOn && prod && prod.sku) {
      try { S.openTryOn(prod, 'foto'); } catch (_) { /* la tienda sigue usable */ }
    }
  }

  async function abrir(prod) {
    if (estado.abierto) return;
    if (!VRAR.camara.disponible()) {
      caerAlProbador(prod, `${VRAR.camara.mensaje({ name: 'NotSupportedError' })} Prueba con una foto.`);
      return;
    }
    const caja = montar();
    estado.prod = prod || {};
    estado.pose = null;
    estado.ajuste = 1;
    estado.desplazamiento = 0;
    estado.espejo = true;
    estado.abierto = true;
    caja.classList.remove('hidden');
    $('arMirrorTitle').textContent = estado.prod.name || 'Probador en vivo';
    $('arMirrorSize').value = '100';
    $('arMirrorY').value = '0';

    const video = $('arMirrorVideo');
    const lienzo = $('arMirrorCanvas');

    try {
      const cam = await VRAR.camara.abrir({ facing: 'user' });
      if (!estado.abierto) { VRAR.camara.liberar(); return; }
      estado.stream = cam.stream;
      estado.espejo = cam.espejo;
      video.style.transform = cam.espejo ? 'scaleX(-1)' : 'none';
      await VRAR.camara.conectar(video, estado.stream);
      // Si el sistema corta la cámara a mitad (otra app, permiso revocado),
      // se avisa en el propio panel en vez de quedarse en el último fotograma.
      VRAR.camara.alTerminar(estado.stream, () => {
        if (estado.abierto) fijarEstado('La cámara se detuvo: vuelve a abrir el probador');
      });
    } catch (err) {
      cerrar();
      // Nunca dejar al usuario en un callejón sin salida: si la cámara falla
      // (permiso denegado, http sin contexto seguro, sin dispositivo), el
      // probador IA con foto sigue disponible en la misma tarjeta.
      caerAlProbador(estado.prod, `${VRAR.camara.mensaje(err)} Prueba con una foto.`);
      return;
    }

    function ajustarLienzo() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      lienzo.width = Math.round(lienzo.clientWidth * dpr);
      lienzo.height = Math.round(lienzo.clientHeight * dpr);
    }
    ajustarLienzo();
    window.addEventListener('resize', ajustarLienzo);

    estado.img = await cargarImagen(estado.prod.image);
    if (!estado.img) fijarEstado('Esta prenda no tiene foto para superponer');

    fijarEstado('Buscando tu postura…');
    let detector = null;
    try {
      detector = await crearDetector();
    } catch (err) {
      console.warn('[AR espejo] sin detección de pose:', err && err.message);
      fijarEstado('Sin detección de postura: usa los controles para colocarla');
    }

    $('arMirrorSize').oninput = (e) => { estado.ajuste = Number(e.target.value) / 100; };
    $('arMirrorY').oninput = (e) => { estado.desplazamiento = Number(e.target.value) / 100; };
    $('arMirrorFlip').onclick = async () => {
      if (!estado.stream) return;
      fijarEstado('Cambiando de cámara…');
      try {
        const cam = await VRAR.camara.cambiar(video);
        estado.stream = cam.stream;
        // La frontal se muestra en espejo y la trasera no: el overlay se
        // dibuja con la x invertida solo cuando toca.
        estado.espejo = cam.espejo;
        video.style.transform = cam.espejo ? 'scaleX(-1)' : 'none';
        fijarEstado(cam.aviso || 'Listo', cam.aviso ? true : false);
      } catch (err) {
        fijarEstado(VRAR.camara.mensaje(err));
      }
    };
    $('arMirrorClose').onclick = cerrar;
    $('arMirrorShot').onclick = () => capturar(video, lienzo);

    VRAR.evento('ar_tryon_live', { sku: estado.prod.sku || '', modo: 'espejo' });
    bucle(video, lienzo, detector);

    caja.dataset.resize = '1';
    estado.ajustarLienzo = ajustarLienzo;
  }

  function cerrar() {
    const caja = $('arMirror');
    estado.abierto = false;
    cancelAnimationFrame(estado.raf);
    estado.raf = 0;
    // La cámara la libera su dueño (`camara.js`): así no queda ninguna
    // referencia viva cuando el panel se cierra o falla la apertura.
    VRAR.camara.liberar();
    estado.stream = null;
    const video = $('arMirrorVideo');
    if (video) video.srcObject = null;
    if (estado.ajustarLienzo) window.removeEventListener('resize', estado.ajustarLienzo);
    if (caja) caja.classList.add('hidden');
  }

  /* ---------- Captura ---------- */
  async function capturar(video, lienzo) {
    if (!video || video.readyState < 2) return;
    const W = video.videoWidth || 720;
    const H = video.videoHeight || 960;
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const ctx = out.getContext('2d');
    ctx.save();
    if (estado.espejo) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    ctx.drawImage(video, 0, 0, W, H);
    ctx.restore();
    // El lienzo del overlay es la misma caja que el vídeo en `object-cover`,
    // así que se compone con la misma escala/recorte; estirarlo a W×H dejaría
    // la prenda desplazada respecto a la cara en la foto final.
    const esc = Math.max(W / lienzo.width, H / lienzo.height);
    const ow = lienzo.width * esc;
    const oh = lienzo.height * esc;
    ctx.drawImage(lienzo, (W - ow) / 2, (H - oh) / 2, ow, oh);

    const nombre = `vivamoda-ar-${(estado.prod && estado.prod.sku) || 'look'}.png`;
    try {
      const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
      if (!blob) throw new Error('sin imagen');
      const archivo = new File([blob], nombre, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
        try {
          await navigator.share({ files: [archivo], title: 'Mi look en VivaModa' });
          VRAR.evento('ar_share', { sku: estado.prod.sku || '' });
          return;
        } catch (_) { /* el usuario canceló: se descarga igual */ }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      VRAR.evento('ar_capture', { sku: estado.prod.sku || '' });
      if (VM.toast) VM.toast('Captura guardada', 'download');
    } catch (err) {
      console.warn('[AR espejo] captura', err);
      if (VM.toast) VM.toast('No se pudo guardar la captura', 'error');
    }
  }

  VRAR.espejo = { abrir, cerrar, get abierto() { return estado.abierto; } };
})();

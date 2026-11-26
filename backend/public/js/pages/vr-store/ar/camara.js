/* ============================================================
   RA · CÁMARA COMPARTIDA
   ------------------------------------------------------------
   Todo lo que rodea a `getUserMedia` estaba repetido en el espejo
   y en el espejo de medidas, y cada copia tenía su propio mensaje
   de error. Aquí vive una sola vez:

     - Permisos y contexto seguro: WebXR y `getUserMedia` exigen
       https o localhost. En una IP de red local por http el
       navegador ni expone `mediaDevices`, y el aviso tiene que
       decir eso, no «error desconocido».
     - Cadena de intentos: se pide 1280×1280 y, si la cámara no lo
       admite, se baja a 720×1280, luego solo `facingMode` y por
       último `{video:true}`. Muchos Android baratos fallan con
       `OverconstrainedError` y funcionan perfectamente en 640×480.
     - Cambio frontal/trasera: se elige por `facingMode` y se
       comprueba en `track.getSettings()`, que es lo único fiable
       (el navegador puede devolver otra cámara de la pedida).
     - Conexión al `<video>`: `playsinline`, `muted` y espera a
       `loadedmetadata` antes de `play()`. En iOS, sin
       `playsinline` el vídeo se abre a pantalla completa y el
       panel se queda sin imagen.
     - Corte externo: si el sistema corta la pista (otra app usa la
       cámara, se revoca el permiso), `alTerminar` avisa para que
       el panel lo explique en vez de quedarse congelado.

   La cámara no se graba ni se envía: los fotogramas se leen en el
   canvas del propio dispositivo y solo viajan números.
   ============================================================ */
(function () {
  'use strict';

  const VRAR = (window.VRAR = window.VRAR || {});
  if (VRAR.camara) return;   // el script se incluye una sola vez

  const MENSAJES = {
    soporte: 'Este navegador no puede abrir la cámara. Prueba con Safari, Chrome o Firefox actualizados.',
    contexto: 'La cámara necesita https o localhost. Abre la tienda desde una dirección segura.',
    permiso: 'Permiso de cámara denegado. Toca el candado 🔒 de la barra de direcciones, permite la cámara y vuelve a intentarlo.',
    ausente: 'No se encontró ninguna cámara en este dispositivo.',
    ocupada: 'Otra aplicación está usando la cámara. Ciérrala y vuelve a intentarlo.',
    seguro: 'El navegador bloqueó el acceso a la cámara por seguridad. Recarga la página y permite el acceso.',
    interrumpida: 'La cámara se interrumpió. Vuelve a intentarlo.',
    sinRespuesta: 'El navegador no respondió al pedido de cámara. Revisa el permiso en el candado 🔒 y vuelve a intentarlo.',
    generica: 'No se pudo abrir la cámara.',
  };

  // Si el navegador lanza uno de estos, reintentar con otras
  // restricciones no sirve de nada: el problema es el permiso o el
  // dispositivo, no el tamaño del vídeo.
  const FATALES = ['NotAllowedError', 'PermissionDeniedError', 'SecurityError', 'NotFoundError', 'NotReadableError', 'TimeoutError', 'TypeError'];

  // `esperaMax` existe porque `getUserMedia` no siempre falla: cuando el
  // navegador no puede decidir (sin cámara y sin prompt visible, permisos
  // gestionados por el sistema) la promesa se queda pendiente para siempre y
  // el panel se queda en «Preparando la cámara…». Con el límite, eso también
  // tiene mensaje y botón de reintento.
  // 20 s: en frío, un portátil con webcam UVC puede tardar 10–12 s en entregar
  // el primer fotograma (medido aquí), así que un límite más corto mataría una
  // cámara que sí funciona.
  const estado = { stream: null, facing: 'user', esperaMax: 20000 };

  function disponible() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  function seguro() {
    return window.isSecureContext !== false;
  }

  /** Texto en español para cualquier fallo de cámara. Nunca devuelve null. */
  function mensaje(err) {
    if (!disponible()) return MENSAJES.soporte;
    if (!seguro()) return MENSAJES.contexto;
    const nombre = (err && err.name) || '';
    if (nombre === 'NotAllowedError' || nombre === 'PermissionDeniedError') return MENSAJES.permiso;
    if (nombre === 'NotFoundError' || nombre === 'DevicesNotFoundError') return MENSAJES.ausente;
    if (nombre === 'NotReadableError' || nombre === 'TrackStartError') return MENSAJES.ocupada;
    if (nombre === 'SecurityError') return MENSAJES.seguro;
    if (nombre === 'AbortError') return MENSAJES.interrumpida;
    if (nombre === 'TimeoutError') return MENSAJES.sinRespuesta;
    return MENSAJES.generica;
  }

  /** Error con el nombre original intacto y un mensaje ya legible. */
  function normalizar(err) {
    const e = new Error(mensaje(err));
    e.name = (err && err.name) || 'Error';
    e.causa = err || null;
    return e;
  }

  /**
   * Restricciones de más a menos exigente. `facingMode` va como `ideal`
   * para que un portátil con una sola cámara no falle por pedir «environment».
   */
  function intentos(facing) {
    const modo = facing === 'environment' ? 'environment' : 'user';
    return [
      { video: { facingMode: { ideal: modo }, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false },
      { video: { facingMode: { ideal: modo }, width: { ideal: 720 }, height: { ideal: 1280 } }, audio: false },
      { video: { facingMode: { ideal: modo } }, audio: false },
      { video: { facingMode: modo }, audio: false },
      { video: true, audio: false },
    ];
  }

  /** Corta las pistas para apagar el LED de la cámara. */
  function liberar() {
    if (estado.stream) {
      estado.stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
    }
    estado.stream = null;
  }

  /**
   * Limita la espera de `getUserMedia`. Si el stream llega tarde (el usuario
   * concedió el permiso después del límite) se apaga, para no dejar la cámara
   * encendida sin panel que la muestre.
   */
  function conReloj(promesa, ms) {
    return new Promise((resolve, reject) => {
      let vencido = false;
      const reloj = setTimeout(() => { vencido = true; reject({ name: 'TimeoutError' }); }, ms);
      promesa.then(
        (stream) => {
          clearTimeout(reloj);
          if (vencido) {
            stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
            return;
          }
          resolve(stream);
        },
        (err) => { clearTimeout(reloj); reject(err); },
      );
    });
  }

  /**
   * Abre la cámara y devuelve `{ stream, facing, espejo, etiqueta }`.
   * `espejo` es true en la cámara frontal: el vídeo se muestra como un
   * espejo real, así que el overlay tiene que invertir la x.
   */
  async function abrir(opciones) {
    const opts = opciones || {};
    if (!disponible()) throw normalizar({ name: 'NotSupportedError' });
    if (!seguro()) throw normalizar({ name: 'SecurityError' });

    liberar();
    const pedida = opts.facing === 'environment' ? 'environment' : 'user';
    let ultimo = null;

    for (const restricciones of intentos(pedida)) {
      try {
        const stream = await conReloj(navigator.mediaDevices.getUserMedia(restricciones), estado.esperaMax);
        const pista = stream.getVideoTracks()[0];
        if (!pista) {
          stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
          ultimo = { name: 'NotReadableError' };
          continue;
        }
        estado.stream = stream;
        estado.facing = (pista.getSettings && pista.getSettings().facingMode) || pedida;
        return {
          stream,
          facing: estado.facing,
          espejo: estado.facing !== 'environment',
          etiqueta: pista.label || '',
        };
      } catch (err) {
        ultimo = err;
        if (FATALES.indexOf((err && err.name) || '') !== -1) break;
        // OverconstrainedError / TypeError de restricciones: se prueba la
        // siguiente combinación, que es más permisiva.
      }
    }
    throw normalizar(ultimo || { name: 'NotReadableError' });
  }

  /** Espera a que el `<video>` sepa el tamaño real del fotograma. */
  function esperarMetadatos(video, ms) {
    return new Promise((resolve) => {
      if (video.readyState >= 1 && video.videoWidth) return resolve(true);
      let cerrado = false;
      const terminar = (ok) => {
        if (cerrado) return;
        cerrado = true;
        video.removeEventListener('loadedmetadata', alCargar);
        clearTimeout(reloj);
        resolve(ok);
      };
      const alCargar = () => terminar(true);
      const reloj = setTimeout(() => terminar(false), ms || 6000);
      video.addEventListener('loadedmetadata', alCargar);
    });
  }

  /**
   * Conecta el stream al `<video>` y lo arranca. Devuelve true si hay
   * fotogramas; en iOS `play()` solo funciona dentro de un gesto, y abrir
   * los paneles siempre lo es.
   */
  async function conectar(video, stream) {
    if (!video || !stream) return false;
    video.muted = true;
    video.defaultMuted = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('autoplay', 'loop');
    video.srcObject = stream;
    await esperarMetadatos(video, 6000);
    try { await video.play(); } catch (_) { /* se reintenta en el bucle */ }
    return video.readyState >= 1;
  }

  /**
   * Cambia entre frontal y trasera sobre el mismo `<video>`.
   * Si la otra cámara falla, vuelve a la anterior: quedarse sin imagen
   * es peor que no poder girar.
   */
  async function cambiar(video) {
    const previa = estado.facing === 'environment' ? 'environment' : 'user';
    const siguiente = previa === 'environment' ? 'user' : 'environment';
    try {
      const cam = await abrir({ facing: siguiente });
      if (video) await conectar(video, cam.stream);
      return cam;
    } catch (err) {
      const cam = await abrir({ facing: previa });
      if (video) await conectar(video, cam.stream);
      cam.aviso = mensaje(err);
      return cam;
    }
  }

  /**
   * Avisa si el sistema corta la cámara (otra app, permiso revocado,
   * dispositivo desconectado). Devuelve la función para dejar de escuchar.
   */
  function alTerminar(stream, cb) {
    if (!stream) return () => {};
    const pistas = stream.getVideoTracks();
    const avisar = () => { try { cb(); } catch (_) {} };
    pistas.forEach((p) => p.addEventListener('ended', avisar));
    return () => pistas.forEach((p) => p.removeEventListener('ended', avisar));
  }

  /** `granted` | `denied` | `prompt` | `desconocido` (Safari no lo soporta). */
  async function permiso() {
    try {
      if (!navigator.permissions || !navigator.permissions.query) return 'desconocido';
      const p = await navigator.permissions.query({ name: 'camera' });
      return p.state || 'desconocido';
    } catch (_) {
      return 'desconocido';
    }
  }

  /** Cámaras disponibles. Sin permiso, las etiquetas vienen vacías. */
  async function dispositivos() {
    if (!disponible() || !navigator.mediaDevices.enumerateDevices) return [];
    try {
      const lista = await navigator.mediaDevices.enumerateDevices();
      return lista
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({ id: d.deviceId, etiqueta: d.label || `Cámara ${i + 1}` }));
    } catch (_) {
      return [];
    }
  }

  // Al salir de la página se suelta la cámara: en móvil, una pestaña en
  // segundo plano con la cámara abierta sigue gastando batería y LED.
  window.addEventListener('pagehide', liberar);

  VRAR.camara = {
    abrir,
    cambiar,
    conectar,
    liberar,
    disponible,
    seguro,
    mensaje,
    normalizar,
    permiso,
    dispositivos,
    alTerminar,
    get stream() { return estado.stream; },
    get facing() { return estado.facing; },
    get esperaMax() { return estado.esperaMax; },
    set esperaMax(ms) { estado.esperaMax = Math.max(1000, Number(ms) || 20000); },
  };
})();

/* VivaModa · voz local en español (MMS-TTS en el navegador, sin servidores externos).
 *
 * Carga Transformers.js + el modelo Xenova/mms-tts-spa servidos desde
 * /vendor/voz-local, sintetiza con ONNX Runtime en WASM y reproduce con
 * WebAudio. Nada del texto ni del audio sale del equipo del usuario.
 *
 * API pública (window.VM_VOZ):
 *   precargar()      → Promise<pipeline>
 *   hablar(texto)    → Promise<void>   sintetiza y reproduce por frases
 *   detener()        → corta la reproducción
 *   estado()         → 'inactivo' | 'cargando' | 'listo' | 'hablando' | 'error'
 *   on(fn)           → suscripción a cambios de estado (devuelve unsub)
 *   ultimo()         → métricas de la última síntesis ({ samples, sampleRate, ms })
 */
(function () {
  const BASE = '/vendor/voz-local';
  const MODELO = 'mms-tts-spa';
  const SAMPLE_RATE_DEFECTO = 16000;
  const MAX_FRASE = 190;

  let pipelinePromise = null;
  let audioCtx = null;
  let fuenteActual = null;
  let generacion = 0;
  let estadoActual = 'inactivo';
  let ultimo = null;
  const oyentes = new Set();

  function emitir(estado, detalle) {
    estadoActual = estado;
    oyentes.forEach((fn) => {
      try {
        fn(estado, detalle);
      } catch {
        /* un oyente roto no debe romper la síntesis */
      }
    });
  }

  /** Carga perezosa del runtime + modelo (una sola vez por página). */
  function precargar() {
    if (pipelinePromise) return pipelinePromise;
    emitir('cargando');
    pipelinePromise = (async () => {
      const mod = await import(`${BASE}/transformers.web.min.js`);
      const { env, pipeline } = mod;
      env.allowRemoteModels = false;
      env.allowLocalModels = true;
      env.localModelPath = `${BASE}/models/`;
      env.backends.onnx.wasm.wasmPaths = `${BASE}/ort/`;
      // Sin workers: el glue de ORT en workers queda bloqueado en varios
      // navegadores y deja el pipeline colgado.
      env.backends.onnx.wasm.numThreads = 1;
      env.backends.onnx.wasm.proxy = false;
      const pipe = await pipeline('text-to-speech', MODELO, { dtype: 'q8', device: 'wasm' });
      emitir('listo');
      return pipe;
    })().catch((err) => {
      pipelinePromise = null;
      emitir('error', err);
      throw err;
    });
    return pipelinePromise;
  }

  /** Divide el texto en frases manejables y quita el marcado de las respuestas. */
  function trocear(texto) {
    const limpio = String(texto || '')
      .replace(/\*\*|__|\*|_|`|>|#/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    if (!limpio) return [];
    const frases = limpio.match(/[^.!?…]+[.!?…]*/g) || [limpio];
    const trozos = [];
    let acumulado = '';
    for (const frase of frases) {
      const candidato = acumulado ? `${acumulado} ${frase}` : frase;
      if (candidato.trim().length > MAX_FRASE && acumulado) {
        trozos.push(acumulado.trim());
        acumulado = frase.trim();
      } else {
        acumulado = candidato;
      }
    }
    if (acumulado.trim()) trozos.push(acumulado.trim());
    return trozos;
  }

  function reproducir(audio, sampleRate) {
    if (!audioCtx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctor({ sampleRate });
    }
    const buffer = audioCtx.createBuffer(1, Math.max(audio.length, 1), sampleRate);
    buffer.copyToChannel(audio, 0);
    return new Promise((resolve) => {
      const src = audioCtx.createBufferSource();
      src.buffer = buffer;
      src.connect(audioCtx.destination);
      src.onended = () => resolve();
      fuenteActual = src;
      src.start();
    });
  }

  async function hablar(texto) {
    const trozos = trocear(texto);
    if (!trozos.length) return;
    const miGeneracion = ++generacion;
    const pipe = await precargar();
    emitir('hablando');
    for (const trozo of trozos) {
      if (miGeneracion !== generacion) break;
      const t0 = performance.now();
      const salida = await pipe(trozo);
      if (miGeneracion !== generacion) break;
      const audio =
        salida.audio instanceof Float32Array ? salida.audio : new Float32Array(salida.audio);
      const sampleRate = salida.sampling_rate || SAMPLE_RATE_DEFECTO;
      ultimo = { samples: audio.length, sampleRate, ms: Math.round(performance.now() - t0) };
      await reproducir(audio, sampleRate);
    }
    if (miGeneracion === generacion) emitir('listo');
  }

  function detener() {
    generacion += 1;
    if (fuenteActual) {
      try {
        fuenteActual.stop();
      } catch {
        /* ya había terminado */
      }
      fuenteActual = null;
    }
    if (estadoActual === 'hablando') emitir('listo');
  }

  window.VM_VOZ = {
    precargar,
    hablar,
    detener,
    estado: () => estadoActual,
    ultimo: () => ultimo,
    on(fn) {
      oyentes.add(fn);
      return () => oyentes.delete(fn);
    },
  };
})();

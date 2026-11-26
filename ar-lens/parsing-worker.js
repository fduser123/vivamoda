/**
 * parsing-worker · máscaras de partes del cuerpo en el navegador.
 *
 * Carga SCHP-LIP-20 quantizado a int8 (ONNX, 473×473) con el backend WASM de
 * onnxruntime-web. Devuelve una máscara de índices 0..19 en un Uint8Array:
 * 224 KB en vez de los 18 MB de logits float32, y transferible al hilo
 * principal sin copia. ~3 s por pasada en una CPU modesta: es una capa lenta
 * que se reutiliza, no algo que corra por frame.
 */
import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.wasm.min.mjs';

ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
// Sin COOP/COEP no hay SharedArrayBuffer, igual que en depth-worker.js.
ort.env.wasm.numThreads = 1;
ort.env.logLevel = 'error';

let sesion = null;

self.onmessage = async (ev) => {
  const m = ev.data;

  if (m.tipo === 'iniciar') {
    try {
      sesion = await ort.InferenceSession.create(m.url, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
      self.postMessage({ tipo: 'listo' });
    } catch (e) {
      self.postMessage({ tipo: 'error', mensaje: String(e) });
    }
    return;
  }

  if (m.tipo !== 'inferir' || !sesion) return;

  const t0 = performance.now();
  try {
    const tensor = new ort.Tensor('float32', m.datos, [1, 3, m.lado, m.lado]);
    const salida = await sesion.run({ pixel_values: tensor });
    const logits = salida.logits;
    const dims = logits.dims; // [1, 20, H, W]
    const clases = dims[dims.length - 3];
    const alto = dims[dims.length - 2];
    const ancho = dims[dims.length - 1];
    const area = ancho * alto;
    const datos = logits.data;
    const mascara = new Uint8Array(area);

    for (let i = 0; i < area; i++) {
      let mejor = 0;
      let valor = -Infinity;
      for (let c = 0; c < clases; c++) {
        const v = datos[c * area + i];
        if (v > valor) {
          valor = v;
          mejor = c;
        }
      }
      mascara[i] = mejor;
    }

    self.postMessage(
      { tipo: 'mascara', datos: mascara, ancho, alto, ms: performance.now() - t0 },
      [mascara.buffer],
    );
  } catch (e) {
    self.postMessage({ tipo: 'error', mensaje: String(e) });
  }
};

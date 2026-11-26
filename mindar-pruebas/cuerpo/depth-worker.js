/**
 * depth-worker · inferencia de profundidad fuera del hilo principal.
 *
 * Es el mismo worker que usa la lente (`ar-lens/depth-worker.js`): carga Depth
 * Anything V2 Small exportado a ONNX de 192 px con el backend WASM de
 * onnxruntime-web. El hilo principal sigue dibujando mientras este worker tarda
 * lo suyo.
 */

import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.wasm.min.mjs';

ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
// Sin COOP/COEP no hay SharedArrayBuffer, así que un solo hilo.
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
    const d = salida.predicted_depth;
    // La salida es (1, H, W): se leen las dos últimas dimensiones, nunca dims[3].
    const dims = d.dims;
    const alto = dims[dims.length - 2];
    const ancho = dims[dims.length - 1];
    self.postMessage(
      { tipo: 'mapa', datos: d.data, ancho, alto, ms: performance.now() - t0 },
      [d.data.buffer],
    );
  } catch (e) {
    self.postMessage({ tipo: 'error', mensaje: String(e) });
  }
};

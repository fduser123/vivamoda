// =====================================================================
// PREPARACIÓN DEL ENTRENAMIENTO — split train/val + manifiesto
//
// Lee ai/datos/aria/dataset.jsonl y escribe:
//   ai/datos/aria/train.jsonl   (~90 %, formato {messages:[...]})
//   ai/datos/aria/val.jsonl     (~10 %, mismo formato)
//   ai/datos/aria/manifiesto.json  (conteos, hash, base e hiperparámetros)
//
// El reparto es determinista (hash del mensaje del usuario) y estratificado
// por tipo, para que la validación cubra precios, tallas, políticas y
// ocasiones en la misma proporción que el entrenamiento.
// =====================================================================
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos', 'aria');
const DATASET = path.join(DATOS, 'dataset.jsonl');
const VAL_RATIO = 0.1;

const sha = (texto) => createHash('sha256').update(texto).digest('hex');
const huella = (fila) => sha(fila.messages.find((m) => m.role === 'user')?.content || '');

const crudo = await readFile(DATASET, 'utf8');
const filas = crudo.split('\n').filter(Boolean).map((l) => JSON.parse(l));
if (filas.length < 50) {
  console.error(`[aria] dataset insuficiente (${filas.length} filas). Ejecuta ai/aria/generar_dataset.mjs`);
  process.exit(1);
}

// Agrupa por tipo y ordena por huella: el split no cambia entre ejecuciones
// mientras el contenido no cambie.
const porTipo = new Map();
for (const fila of filas) {
  const tipo = fila.kind || 'general';
  if (!porTipo.has(tipo)) porTipo.set(tipo, []);
  porTipo.get(tipo).push(fila);
}

const entrenamiento = [];
const validacion = [];
for (const [tipo, lista] of porTipo) {
  const orden = [...lista].sort((a, b) => huella(a).localeCompare(huella(b)));
  const cuantasVal = orden.length >= 10 ? Math.max(1, Math.round(orden.length * VAL_RATIO)) : 0;
  orden.forEach((fila, i) => {
    if (i < cuantasVal) validacion.push({ tipo, fila });
    else entrenamiento.push({ tipo, fila });
  });
}

if (!validacion.length) {
  console.error('[aria] la validación quedó vacía: revisa el dataset');
  process.exit(1);
}

const soloMensajes = ({ fila }) => JSON.stringify({ messages: fila.messages });
const trainTexto = entrenamiento.map(soloMensajes).join('\n') + '\n';
const valTexto = validacion.map(soloMensajes).join('\n') + '\n';
await writeFile(path.join(DATOS, 'train.jsonl'), trainTexto, 'utf8');
await writeFile(path.join(DATOS, 'val.jsonl'), valTexto, 'utf8');

const cuenta = (arr) => arr.reduce((acc, x) => { acc[x.tipo] = (acc[x.tipo] || 0) + 1; return acc; }, {});
const entrenamientoUsuarios = new Set(entrenamiento.map(({ fila }) => huella(fila)));
const fuga = validacion.filter(({ fila }) => entrenamientoUsuarios.has(huella(fila)));
if (fuga.length) {
  console.error(`[aria] ${fuga.length} preguntas repetidas entre train y val`);
  process.exit(1);
}

const manifiesto = {
  generado: new Date().toISOString(),
  dataset: {
    archivo: 'ai/datos/aria/dataset.jsonl',
    filas: filas.length,
    sha256: sha(crudo),
    fuente: 'PostgreSQL vivamoda (products, product_variants, inventory, stores)',
  },
  split: {
    train: entrenamiento.length,
    val: validacion.length,
    ratio_val: VAL_RATIO,
    train_sha256: sha(trainTexto),
    val_sha256: sha(valTexto),
    por_tipo_train: cuenta(entrenamiento),
    por_tipo_val: cuenta(validacion),
    fuga_train_val: 0,
  },
  entrenamiento: {
    base_sugerida: 'Qwen/Qwen2.5-3B-Instruct',
    alternativa_misma_familia: 'meta-llama/Llama-3.2-3B-Instruct (requiere aceptar licencia en HuggingFace)',
    metodo: 'QLoRA 4-bit',
    r: 16,
    alpha: 32,
    dropout: 0.05,
    lr: 2e-4,
    epocas: 3,
    max_seq: 1024,
    batch: 1,
    acumulacion: 8,
    hardware: 'GPU con 12 GB+ o Colab T4 (16 GB)',
    script: 'ai/aria/entrenar_lora.py',
    requisitos: 'ai/aria/requirements-entrenamiento.txt',
  },
  exportacion: {
    fusion: 'ai/aria/fusionar_lora.py',
    gguf: 'ai/aria/exportar_gguf.sh',
    modelo_ollama: 'vivamoda-aria',
  },
  nota: 'Dataset sintético en su redacción sobre datos reales de la base. Sin datos personales de clientes.',
};
await writeFile(path.join(DATOS, 'manifiesto.json'), JSON.stringify(manifiesto, null, 2) + '\n', 'utf8');

console.log(`[aria] train ${entrenamiento.length} · val ${validacion.length}`);
console.log('[aria] tipos en train:', cuenta(entrenamiento));
console.log('[aria] manifiesto: ai/datos/aria/manifiesto.json');

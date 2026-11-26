/**
 * plantilla-prenda.mjs · genera la plantilla de prenda del probador AR
 *
 * Escribe, sin dependencias (sólo `node:fs`, `node:zlib`):
 *
 *   ar-lens/modelos/plantilla-camiseta.glb   rejilla 24×30, alto 1, base y=0,
 *                                            frente +Z, UV = parche (u,v),
 *                                            anclas en `extras`, textura
 *                                            embebida con alphaMode MASK
 *   ar-lens/modelos/plantilla-camiseta.png   la misma textura suelta, 1024²,
 *                                            para pintar encima en cualquier
 *                                            editor
 *
 * Convenciones (las que exige `ar-lens/prenda3d.js`):
 *   - alto 1, base en y = 0, centrada en X y Z
 *   - frente hacia +Z (la cámara de Three mira desde +Z)
 *   - una sola malla, un solo material
 *   - parche (u,v): u de 0 a 1 en ancho, v de 0 (bajo) a 1 (arriba)
 *   - la sisa cae en x = ±0,20 e y = 0,585, y los hombros en y = 0,845, que es
 *     donde `prenda3d.js` pone `hombroL/R` (±0,19, 0,76) y `brazoL/R`: así los
 *     pesos por distancia mandan la manga al brazo y no al pecho
 *   - columnas y filas no uniformes: se apiñan en la sisa (u ≈ 0,19 y 0,81),
 *     en la axila (v ≈ 0,585) y en el bajo
 *
 * Uso:  node tools/plantilla-prenda.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { Buffer } from 'node:buffer';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SALIDA = join(AQUI, '..', 'ar-lens', 'modelos');

/* ------------------------------------------------------------------ */
/* Parámetros del parche                                              */
/* ------------------------------------------------------------------ */
const ANCHO = 0.64;          // ancho del parche en unidades (alto = 1)
const ALTO = 1;
const CURVA = 0.035;         // abombado frontal en Z, sólo función de u
const COLUMNAS = 24;         // quads (25 vértices por fila)
const FILAS = 30;            // quads (31 vértices por columna)
const PX = 1024;             // lado de la textura

const uDeX = (x) => x / ANCHO + 0.5;

/* Densidad de columnas: más loops donde el torso deja de ser un plano (sisa) */
const densidadU = (u) =>
  1 +
  2.8 * Math.exp(-(((u - 0.1875) / 0.05) ** 2)) +
  2.8 * Math.exp(-(((u - 0.8125) / 0.05) ** 2));

/* Densidad de filas: bajo, axila y línea de hombros */
const densidadV = (v) =>
  1 +
  1.3 * Math.exp(-((v / 0.05) ** 2)) +
  1.8 * Math.exp(-(((v - 0.585) / 0.045) ** 2)) +
  2.4 * Math.exp(-(((v - 0.845) / 0.06) ** 2));

/** Reparte n+1 valores entre 0 y 1 siguiendo una densidad (CDF invertida). */
function repartir(n, dens) {
  const M = 4000;
  const xs = new Float64Array(M + 1);
  const cdf = new Float64Array(M + 1);
  for (let i = 0; i <= M; i++) {
    xs[i] = i / M;
    if (i > 0) {
      const w0 = dens(xs[i - 1]);
      const w1 = dens(xs[i]);
      cdf[i] = cdf[i - 1] + ((w0 + w1) / 2) * (1 / M);
    }
  }
  const total = cdf[M];
  const salida = [];
  for (let k = 0; k <= n; k++) {
    const objetivo = (total * k) / n;
    let lo = 0;
    let hi = M;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < objetivo) lo = mid;
      else hi = mid;
    }
    const t = (objetivo - cdf[lo]) / Math.max(cdf[hi] - cdf[lo], 1e-12);
    salida.push(xs[lo] + (xs[hi] - xs[lo]) * Math.min(1, Math.max(0, t)));
  }
  salida[0] = 0;
  salida[n] = 1;
  return salida;
}

const US = repartir(COLUMNAS, densidadU);
const VS = repartir(FILAS, densidadV);

/* Silueta de la prenda en coordenadas de la malla (x en unidades, y 0..1). */
const SILUETA = [
  [0.0, 0.8],       // centro del escote
  [0.03, 0.81],
  [0.055, 0.83],
  [0.085, 0.855],   // borde del escote
  [0.175, 0.845],   // costura del hombro
  [0.285, 0.8],     // punta de la manga
  [0.315, 0.615],   // bajo de la manga
  [0.2, 0.585],     // axila derecha
  [0.19, 0.0],      // bajo derecho
  [-0.19, 0.0],     // bajo izquierdo
  [-0.2, 0.585],    // axila izquierda
  [-0.315, 0.615],  // bajo de la manga izquierda
  [-0.285, 0.8],    // punta de la manga izquierda
  [-0.175, 0.845],  // costura del hombro izquierdo
  [-0.085, 0.855],
  [-0.055, 0.83],
  [-0.03, 0.81],
];

/* Anclas que consume el runtime: parche (u,v) y malla (x,y). */
const ANCLAS = {
  cuello: { u: 0.5, v: 0.855, x: 0, y: 0.855 },
  escote: { u: 0.5, v: 0.8, x: 0, y: 0.8 },
  hombroIzq: { u: uDeX(-0.175), v: 0.845, x: -0.175, y: 0.845 },
  hombroDer: { u: uDeX(0.175), v: 0.845, x: 0.175, y: 0.845 },
  sisaIzq: { u: uDeX(-0.2), v: 0.585, x: -0.2, y: 0.585 },
  sisaDer: { u: uDeX(0.2), v: 0.585, x: 0.2, y: 0.585 },
  cintura: { u: 0.5, v: 0.35, x: 0, y: 0.35 },
  bajoCentro: { u: 0.5, v: 0.0, x: 0, y: 0.0 },
  bajoIzq: { u: uDeX(-0.19), v: 0.0, x: -0.19, y: 0.0 },
  bajoDer: { u: uDeX(0.19), v: 0.0, x: 0.19, y: 0.0 },
};

/* ------------------------------------------------------------------ */
/* Malla                                                              */
/* ------------------------------------------------------------------ */
const nV = (COLUMNAS + 1) * (FILAS + 1);
const pos = new Float32Array(nV * 3);
const nor = new Float32Array(nV * 3);
const uv = new Float32Array(nV * 2);

const zDe = (u) => CURVA * (1 - (2 * u - 1) ** 2);

for (let j = 0; j <= FILAS; j++) {
  const v = VS[j];
  for (let i = 0; i <= COLUMNAS; i++) {
    const u = US[i];
    const k = j * (COLUMNAS + 1) + i;
    pos[k * 3 + 0] = (u - 0.5) * ANCHO;
    pos[k * 3 + 1] = v * ALTO;
    pos[k * 3 + 2] = zDe(u);
    uv[k * 2 + 0] = u;
    uv[k * 2 + 1] = 1 - v; // la textura tiene los hombros arriba
  }
}

// Normales por diferencias finitas sobre la rejilla.
for (let j = 0; j <= FILAS; j++) {
  for (let i = 0; i <= COLUMNAS; i++) {
    const k = j * (COLUMNAS + 1) + i;
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(COLUMNAS, i + 1);
    const j0 = Math.max(0, j - 1);
    const j1 = Math.min(FILAS, j + 1);
    const du = i1 - i0 || 1;
    const dv = j1 - j0 || 1;
    const kx0 = j * (COLUMNAS + 1) + i0;
    const kx1 = j * (COLUMNAS + 1) + i1;
    const ky0 = j0 * (COLUMNAS + 1) + i;
    const ky1 = j1 * (COLUMNAS + 1) + i;
    const tx = [
      (pos[kx1 * 3 + 0] - pos[kx0 * 3 + 0]) / du,
      (pos[kx1 * 3 + 1] - pos[kx0 * 3 + 1]) / du,
      (pos[kx1 * 3 + 2] - pos[kx0 * 3 + 2]) / du,
    ];
    const ty = [
      (pos[ky1 * 3 + 0] - pos[ky0 * 3 + 0]) / dv,
      (pos[ky1 * 3 + 1] - pos[ky0 * 3 + 1]) / dv,
      (pos[ky1 * 3 + 2] - pos[ky0 * 3 + 2]) / dv,
    ];
    let nx = ty[1] * tx[2] - ty[2] * tx[1];
    let ny = ty[2] * tx[0] - ty[0] * tx[2];
    let nz = ty[0] * tx[1] - ty[1] * tx[0];
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    if (nz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    nor[k * 3 + 0] = nx;
    nor[k * 3 + 1] = ny;
    nor[k * 3 + 2] = nz;
  }
}

const indices = new Uint32Array(COLUMNAS * FILAS * 6);
let p = 0;
for (let j = 0; j < FILAS; j++) {
  for (let i = 0; i < COLUMNAS; i++) {
    const a = j * (COLUMNAS + 1) + i;
    const b = a + 1;
    const c = a + (COLUMNAS + 1) + 1;
    const d = a + (COLUMNAS + 1);
    indices[p++] = a;
    indices[p++] = b;
    indices[p++] = c;
    indices[p++] = a;
    indices[p++] = c;
    indices[p++] = d;
  }
}

/* ------------------------------------------------------------------ */
/* Textura PNG 1024 (RGBA, alpha en cuello y sisas)                   */
/* ------------------------------------------------------------------ */
function dentroPoligono(x, y, poli) {
  let dentro = false;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const [xi, yi] = poli[i];
    const [xj, yj] = poli[j];
    const corta = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (corta) dentro = !dentro;
  }
  return dentro;
}

const xDeU = (u) => (u - 0.5) * ANCHO;
const POLI_PX = SILUETA.map(([x, y]) => [uDeX(x) * PX, (1 - y) * PX]);
const rgba = Buffer.alloc(PX * PX * 4);

const BASE = [95, 127, 102];
const FRANJA = [232, 224, 206];
const BAJO = [74, 101, 81];
const SOMBRA = [58, 82, 66];

for (let y = 0; y < PX; y++) {
  for (let x = 0; x < PX; x++) {
    // Cobertura con 2×2 muestras para bordes suaves en el alpha.
    let cubierto = 0;
    for (const dx of [0.25, 0.75]) {
      for (const dy of [0.25, 0.75]) {
        if (dentroPoligono(x + dx, y + dy, POLI_PX)) cubierto++;
      }
    }
    const k = (y * PX + x) * 4;
    if (!cubierto) {
      rgba[k + 3] = 0;
      continue;
    }
    const mx = xDeU((x + 0.5) / PX);
    const my = 1 - (y + 0.5) / PX;

    // Sombra en los costados y una banda clara a la altura del pecho.
    const lado = (mx / 0.32) ** 2;
    let c = [
      BASE[0] * (1 - 0.24 * lado),
      BASE[1] * (1 - 0.24 * lado),
      BASE[2] * (1 - 0.24 * lado),
    ];
    if (my > 0.28 && my < 0.37) c = FRANJA.slice();
    if (my < 0.04) c = BAJO.slice();
    // Costura del escote y del bajo: línea algo más oscura.
    const escote = Math.abs(Math.hypot(mx / 0.09, (my - 0.862) / 0.055) - 1);
    if (escote < 0.09) c = SOMBRA.slice();
    if (Math.abs(my - 0.05) < 0.006) c = SOMBRA.slice();
    // Ribete del bajo de las mangas.
    if (Math.abs(my - 0.6) < 0.008 && Math.abs(mx) > 0.2) c = BAJO.slice();

    rgba[k + 0] = Math.max(0, Math.min(255, Math.round(c[0])));
    rgba[k + 1] = Math.max(0, Math.min(255, Math.round(c[1])));
    rgba[k + 2] = Math.max(0, Math.min(255, Math.round(c[2])));
    rgba[k + 3] = Math.round((cubierto / 4) * 255);
  }
}

/* Codificador PNG mínimo (IHDR + IDAT + IEND, sin filtros). */
const TABLA_CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = TABLA_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function trozo(tipo, datos) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(datos.length, 0);
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo), 0);
  return Buffer.concat([len, cuerpo, crc]);
}

function png(ancho, alto_, datos) {
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto_, 4);
  cabecera[8] = 8;   // bits por canal
  cabecera[9] = 6;   // RGBA
  cabecera[10] = 0;
  cabecera[11] = 0;
  cabecera[12] = 0;

  const filas = Buffer.alloc((ancho * 4 + 1) * alto_);
  for (let y = 0; y < alto_; y++) {
    filas[y * (ancho * 4 + 1)] = 0; // filtro "none"
    datos.copy(filas, y * (ancho * 4 + 1) + 1, y * ancho * 4, (y + 1) * ancho * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', cabecera),
    trozo('IDAT', deflateSync(filas, { level: 9 })),
    trozo('IEND', Buffer.alloc(0)),
  ]);
}

const PNG = png(PX, PX, rgba);

/* ------------------------------------------------------------------ */
/* GLB                                                                */
/* ------------------------------------------------------------------ */
function rellenar(buf, byte = 0) {
  const resto = (4 - (buf.length % 4)) % 4;
  return resto ? Buffer.concat([buf, Buffer.alloc(resto, byte)]) : buf;
}

const binPartes = [];
let offset = 0;
function añadir(buffer) {
  const buf = rellenar(Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength));
  const vista = { buffer: 0, byteOffset: offset, byteLength: buf.length };
  binPartes.push(buf);
  offset += buf.length;
  return vista;
}

const vPos = añadir(pos);
const vNor = añadir(nor);
const vUv = añadir(uv);
const vIdx = añadir(indices);
const vPng = añadir(PNG);

const min = [Infinity, Infinity, Infinity];
const max = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < pos.length; i += 3) {
  for (let c = 0; c < 3; c++) {
    min[c] = Math.min(min[c], pos[i + c]);
    max[c] = Math.max(max[c], pos[i + c]);
  }
}

const gltf = {
  asset: {
    version: '2.0',
    generator: 'VivaModa · plantilla-prenda.mjs',
    extras: {
      convencion: 'alto 1 · base y=0 · centrada X/Z · frente +Z · UV = parche (u,v)',
    },
  },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [
    {
      name: 'plantilla-camiseta',
      mesh: 0,
      extras: {
        rol: 'plantilla-prenda',
        anclas: ANCLAS,
        silueta: SILUETA,
        parche: {
          ancho: ANCHO,
          alto: ALTO,
          columnas: COLUMNAS,
          filas: FILAS,
          u: US.map((x) => Number(x.toFixed(5))),
          v: VS.map((x) => Number(x.toFixed(5))),
          curvatura: CURVA,
        },
      },
    },
  ],
  meshes: [
    {
      name: 'prenda',
      primitives: [
        {
          attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
          indices: 3,
          material: 0,
          mode: 4,
        },
      ],
    },
  ],
  materials: [
    {
      name: 'tela-plantilla',
      pbrMetallicRoughness: {
        baseColorTexture: { index: 0 },
        metallicFactor: 0,
        roughnessFactor: 0.9,
      },
      alphaMode: 'MASK',
      alphaCutoff: 0.5,
      doubleSided: false,
    },
  ],
  textures: [{ sampler: 0, source: 0 }],
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
  images: [{ name: 'plantilla-camiseta', mimeType: 'image/png', bufferView: 4 }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: nV, type: 'VEC3', min, max },
    { bufferView: 1, componentType: 5126, count: nV, type: 'VEC3' },
    { bufferView: 2, componentType: 5126, count: nV, type: 'VEC2' },
    { bufferView: 3, componentType: 5125, count: indices.length, type: 'SCALAR' },
  ],
  bufferViews: [
    { ...vPos, target: 34962 },
    { ...vNor, target: 34962 },
    { ...vUv, target: 34962 },
    { ...vIdx, target: 34963 },
    { ...vPng },
  ],
  buffers: [{ byteLength: offset }],
};

const bin = Buffer.concat(binPartes);
const jsonTxt = rellenar(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);
const cabeceraGlb = Buffer.alloc(12);
cabeceraGlb.writeUInt32LE(0x46546c67, 0); // 'glTF'
cabeceraGlb.writeUInt32LE(2, 4);
cabeceraGlb.writeUInt32LE(12 + 8 + jsonTxt.length + 8 + bin.length, 8);

const chunkJson = Buffer.alloc(8);
chunkJson.writeUInt32LE(jsonTxt.length, 0);
chunkJson.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

const chunkBin = Buffer.alloc(8);
chunkBin.writeUInt32LE(bin.length, 0);
chunkBin.writeUInt32LE(0x004e4942, 4); // 'BIN'

const glb = Buffer.concat([cabeceraGlb, chunkJson, jsonTxt, chunkBin, bin]);

mkdirSync(SALIDA, { recursive: true });
writeFileSync(join(SALIDA, 'plantilla-camiseta.glb'), glb);
writeFileSync(join(SALIDA, 'plantilla-camiseta.png'), PNG);

console.log('plantilla-camiseta.glb  ', (glb.length / 1024).toFixed(1), 'KB');
console.log('plantilla-camiseta.png  ', (PNG.length / 1024).toFixed(1), 'KB');
console.log('vértices', nV, '· triángulos', indices.length / 3);
console.log('bbox min', min.map((v) => v.toFixed(4)).join(' '), 'max', max.map((v) => v.toFixed(4)).join(' '));
console.log('u:', US.map((v) => v.toFixed(3)).join(' '));
console.log('v:', VS.map((v) => v.toFixed(3)).join(' '));

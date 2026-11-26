/**
 * preparar-prendas.mjs · pasa las prendas de Softwear al probador AR
 *
 * Los GLB de `pruebas-repos/softwear/public/3dmodels` vienen con esqueleto
 * SMPL-X de 57 huesos, Draco y entre 150 k y 767 k triángulos. El probador no
 * usa ese esqueleto (calcula sus 13 huesos por distancia) y three.js r128 no
 * decodifica Draco sin decoder, así que cada prenda se:
 *
 *   1. copia sin Draco          (gltf-transform copy)
 *   2. suelda vértices sueltos  (gltf-transform weld)
 *   3. decima                   (gltf-transform simplify --ratio)
 *   4. reescala sus texturas    (gltf-transform resize --width 1024)
 *   5. guarda en `ar-lens/modelos/prendas/<id>.glb`
 *
 * Uso:
 *   node tools/preparar-prendas.mjs [--gt /ruta/a/gltf-transform]
 *
 * `gltf-transform` se instala fuera del proyecto para no tocar las dependencias
 * del repo:
 *
 *   mkdir -p /tmp/gt && cd /tmp/gt && npm init -y \
 *     && npm i @gltf-transform/cli@4
 *   node tools/preparar-prendas.mjs --gt /tmp/gt/node_modules/.bin/gltf-transform
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, statSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const REPO = join(AQUI, '..');
const BASE = join(REPO, 'pruebas-repos', 'softwear', 'public', '3dmodels');
const SALIDA = join(REPO, 'ar-lens', 'modelos', 'prendas');

const argv = process.argv.slice(2);
const solo = argv.includes('--solo')
  ? argv[argv.indexOf('--solo') + 1].split(',').map((s) => s.trim())
  : null;
const gt =
  argv.includes('--gt')
    ? argv[argv.indexOf('--gt') + 1]
    : '/tmp/gt/node_modules/.bin/gltf-transform';

if (!existsSync(gt)) {
  console.error(`No encuentro gltf-transform en ${gt}`);
  console.error('Instálalo fuera del repo: mkdir -p /tmp/gt && cd /tmp/gt && npm init -y && npm i @gltf-transform/cli@4');
  process.exit(1);
}

/**
 * id → carpeta dentro de `3dmodels`, triángulos objetivo y fuente (`mob` usa la
 * variante móvil, que ya trae menos densidad antes de decimar).
 */
const PRENDAS = [
  ['basictee', 'men/tshirts/basictee', 30000, 'full'],
  ['birkbecktee', 'men/tshirts/birkbecktee', 30000, 'full'],
  ['polotee', 'men/tshirts/polotee', 30000, 'full'],
  ['soccertee', 'men/tshirts/soccertee', 30000, 'full'],
  ['smartshirttop', 'men/upper/smartshirttop', 30000, 'full'],
  ['nycardigantop', 'men/upper/nycardigantop', 30000, 'full'],
  ['woolvesttop', 'men/upper/woolvesttop', 30000, 'full'],
  ['baseballjacket', 'men/jacketsm/baseballjacket', 40000, 'full'],
  ['leatherjacket', 'men/jacketsm/leatherjacket', 40000, 'full'],
  ['puffajacket', 'men/jacketsm/puffajacket', 40000, 'full'],
  ['suitjacket', 'men/jacketsm/suitjacket', 40000, 'full'],
  ['oxfordBlouse', 'women/tops/oxfordBlouse', 30000, 'full'],
  ['sunflowertee', 'women/tops/sunflowertee', 30000, 'full'],
  ['skylinecroptee', 'women/tops/skylinecroptee', 30000, 'full'],
  ['cableknitjumper', 'women/tops/cableknitjumper', 30000, 'full'],
  ['mintjacket', 'women/jacketsf/mintjacket', 40000, 'full'],
  ['pufferski', 'women/jacketsf/pufferski', 40000, 'full'],
  ['regenttrenchcoat', 'women/jacketsf/regenttrenchcoat', 40000, 'full'],
  ['suedebikerjacket', 'women/jacketsf/suedebikerjacket', 40000, 'full'],
  ['ysljacket', 'women/jacketsf/ysljacket', 40000, 'full'],
  ['atldress', 'women/outfits/atldress', 45000, 'full'],
  ['azure', 'women/outfits/azure', 45000, 'full'],
  ['mondriandress', 'women/outfits/mondriandress', 45000, 'full'],
  ['sportsoutfit', 'women/outfits/sportie', 45000, 'full'],
];

const TMP = '/tmp/prendas-ar';
mkdirSync(SALIDA, { recursive: true });
mkdirSync(TMP, { recursive: true });

const correr = (args) => execFileSync(gt, args, { stdio: 'pipe' });

/** Triángulos de un GLB leído del JSON: cuenta índices (o vértices) por primitiva. */
function contarTriangulos(ruta) {
  const buf = readFileSync(ruta);
  const largo = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + largo).toString('utf8'));
  let tris = 0;
  for (const malla of gltf.meshes || []) {
    for (const prim of malla.primitives || []) {
      const acc = gltf.accessors[prim.indices ?? prim.attributes.POSITION];
      tris += Math.floor((acc?.count || 0) / 3);
    }
  }
  return tris;
}

/**
 * Archivo de entrada. Tolera las dos formas en que vienen los assets: dentro de
 * su carpeta (`women/outfits/sportie/sportsoutfit.glb`) o suelto
 * (`men/upper/woolvesttop.glb`). Se prefiere la variante completa.
 */
function entrada(carpeta, fuente) {
  const nombre = carpeta.split('/').pop();
  const dir = join(BASE, carpeta);
  const candidatos = [];
  if (existsSync(dir) && statSync(dir).isDirectory()) {
    for (const f of readdirSync(dir)) {
      if (!f.endsWith('.glb')) continue;
      if (fuente === 'mob' && f.endsWith('_mob.glb')) candidatos.unshift(join(dir, f));
      else if (!f.endsWith('_mob.glb')) candidatos.push(join(dir, f));
    }
  }
  const suelto = join(BASE, `${carpeta}.glb`);
  if (existsSync(suelto)) candidatos.push(suelto);
  // Preferencia: el archivo que se llama como la carpeta.
  const propio = candidatos.find((f) => f.endsWith(`/${nombre}.glb`));
  return propio || candidatos[0] || null;
}

const filas = [];
let fallos = 0;

for (const [id, carpeta, tris, fuente] of PRENDAS) {
  if (solo && !solo.includes(id)) continue;
  const origen = entrada(carpeta, fuente);
  if (!origen) {
    console.log(`✗ ${id}: no existe el GLB en ${carpeta}`);
    fallos++;
    continue;
  }
  const paso1 = join(TMP, `${id}-1.glb`);
  const paso2 = join(TMP, `${id}-2.glb`);
  const paso3 = join(TMP, `${id}-3.glb`);
  const paso4 = join(TMP, `${id}-4.glb`);
  const paso5 = join(TMP, `${id}-5.glb`);
  const paso6 = join(TMP, `${id}-6.glb`);
  const destino = join(SALIDA, `${id}.glb`);
  try {
    correr(['copy', origen, paso1]);
    correr(['weld', paso1, paso2]);
    const antes = contarTriangulos(paso2);
    const ratio = Math.min(1, Math.max(0.02, tris / Math.max(antes, 1)));
    // `--error` alto: se prioriza llegar al presupuesto de triángulos; las
    // prendas de CLO son lisas y aguantan bien la simplificación.
    if (ratio < 0.98) {
      correr(['simplify', paso2, paso3, '--ratio', ratio.toFixed(4), '--error', '0.01']);
    } else {
      correr(['copy', paso2, paso3]);
    }
    // Texturas: 1024 como máximo y WebP (three r128 trae GLTFTextureWebPExtension).
    correr(['resize', paso3, paso4, '--width', '1024', '--height', '1024']);
    correr(['webp', paso4, paso5, '--quality', '80']);
    // Cuantización: posiciones y UV a 16 bits (KHR_mesh_quantization, soportada
    // por r128) y poda de lo que no usa el probador.
    correr(['quantize', paso5, paso6]);
    correr(['prune', paso6, destino]);
    const kb = Math.round(statSync(destino).size / 1024);
    const despues = contarTriangulos(destino);
    filas.push({ id, kb, antes, despues });
    console.log(`✓ ${id.padEnd(18)} ${String(kb).padStart(5)} KB  ${String(antes).padStart(7)} → ${String(despues).padStart(6)} tris  ← ${origen.includes('_mob') ? '_mob' : 'full'}`);
  } catch (err) {
    fallos++;
    console.log(`✗ ${id}: ${String(err.stderr || err.message).split('\n').slice(-2).join(' ').trim()}`);
  } finally {
    for (const t of [paso1, paso2, paso3, paso4, paso5, paso6]) {
      try { rmSync(t, { force: true }); } catch { /* nada */ }
    }
  }
}

const total = filas.reduce((s, f) => s + f.kb, 0);
console.log(`\n${filas.length} prendas · ${Math.round(total / 1024)} MB en total · ${fallos} fallo(s)`);
console.log('Siguiente paso: python3 tools/glb-info.py ar-lens/modelos/prendas/<id>.glb');

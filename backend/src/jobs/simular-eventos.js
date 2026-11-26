// =====================================================================
// Generador de eventos sintéticos para acelerar el recomendador
//
// Un two-tower o un SASRec necesitan secuencias de interacción
// (vista → clic → carrito). La base no tiene ninguna, así que sin este
// generador los modelos de recomendación no se pueden ni entrenar.
//
// Lo que genera está MARCADO: source = 'synthetic' y session_key 'sim-…'.
// Sirve para validar el pipeline y las formas de los datos, NO para afirmar
// calidad: un modelo entrenado solo con esto aprende del generador, no del
// cliente. Cuando lleguen eventos reales, se filtran con source = 'real'.
//
// IMPORTANTE: una elección uniforme de producto produce ruido puro y ningún
// recomendador puede superar al azar con eso. El generador aplica una
// preferencia latente por cliente (dos categorías afines, elegidas con su
// propia semilla) y un foco por sesión, y pondera por reseñas dentro de la
// categoría. Con `--plano` vuelve al comportamiento anterior (uniforme), que
// sigue siendo útil para probar formas de datos, no para medir ranking.
//
//   npm run ai:sim-eventos -- --users=25 --sessions=4 --seed=7
//   npm run ai:sim-eventos -- --force      (regenera)
// =====================================================================
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, runMigrations } from '../db.js';

const arg = (nombre, def) => {
  const pref = `--${nombre}=`;
  const found = process.argv.find((a) => a.startsWith(pref));
  return found ? Number(found.slice(pref.length)) : def;
};
const bandera = (nombre) => process.argv.includes(`--${nombre}`);

// LCG simple: reproducible con --seed y suficiente para repartir eventos.
function azar(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export async function simularEventos({ usuarios = 25, sesiones = 4, anonimos = 0, semilla = 7, force = false } = {}) {
  const ya = await pool.query(
    `SELECT COUNT(*)::int AS n FROM ai_events WHERE source = 'synthetic'`);
  if (ya.rows[0].n > 0 && !force) {
    return { saltado: true, existentes: ya.rows[0].n, insertados: 0 };
  }
  if (force) {
    await pool.query(`DELETE FROM ai_events WHERE source = 'synthetic' AND session_key LIKE 'sim-%'`);
  }

  const { rows: clientes } = await pool.query(`
    SELECT id FROM users
     WHERE role = 'client' AND is_active
     ORDER BY id
     LIMIT $1`, [usuarios]);
  // Mismo criterio que el catálogo (services/products.js): lo vendible es
  // visibility = 'store'. Los 'ops' son artículos operativos del simulador.
  const { rows: productos } = await pool.query(
    `SELECT sku, category, review_count
       FROM products WHERE is_active AND visibility = 'store' ORDER BY sku`);
  if (!clientes.length || !productos.length) {
    return { saltado: true, motivo: 'sin clientes o sin productos activos', insertados: 0 };
  }

  const rnd = azar(semilla);
  const eventos = [];
  const AHORA = Date.now();
  const DIA = 24 * 60 * 60 * 1000;
  const plano = bandera('plano');

  // Un catálogo agrupado por categoría y con pesos por reseñas: dentro de la
  // categoría afín, lo popular se ve más (como en una tienda real).
  const categorias = [...new Set(productos.map((p) => p.category).filter(Boolean))].sort();
  const porCategoria = new Map();
  for (const p of productos) {
    if (!porCategoria.has(p.category)) porCategoria.set(p.category, []);
    porCategoria.get(p.category).push(p);
  }
  const pesosPorCategoria = new Map();
  for (const [cat, lista] of porCategoria) {
    const acumulado = [];
    let total = 0;
    for (const p of lista) {
      total += 1 + Math.log1p(Number(p.review_count) || 0);
      acumulado.push(total);
    }
    pesosPorCategoria.set(cat, { acumulado, total });
  }
  const elegirDe = (lista, acumulado, total) => {
    const r = rnd() * total;
    for (let i = 0; i < acumulado.length; i += 1) if (r <= acumulado[i]) return lista[i];
    return lista[lista.length - 1];
  };

  // Una sesión: foco en una de las categorías afines y eventos vista → clic →
  // carrito. Se comparte entre clientes con cuenta y sesiones anónimas.
  const unaSesion = ({ sessionKey, userId, inicio, afinidad }) => {
    const pasos = 3 + Math.floor(rnd() * 6); // 3–8 eventos por sesión
    const foco = !plano && afinidad.length && rnd() < 0.78
      ? afinidad[Math.floor(rnd() * afinidad.length)] : null;
    const grupo = foco ? porCategoria.get(foco) : null;
    const vistos = [];
    let t = inicio;
    for (let p = 0; p < pasos; p += 1) {
      t += Math.floor((1 + rnd() * 20) * 60 * 1000);
      // El carrito es raro: casi todo son vistas y clics.
      const r = rnd();
      const evento = r < 0.6 ? 'view' : r < 0.9 ? 'click' : 'add_to_cart';
      let producto;
      if (!plano && vistos.length && rnd() < 0.22) {
        // Volver a una prenda ya vista dentro de la sesión.
        producto = vistos[Math.floor(rnd() * vistos.length)];
      } else if (grupo) {
        const { acumulado, total } = pesosPorCategoria.get(foco);
        producto = elegirDe(grupo, acumulado, total);
      } else {
        producto = productos[Math.floor(rnd() * productos.length)];
      }
      if (!vistos.some((v) => v.sku === producto.sku)) vistos.push(producto);
      eventos.push({
        user_id: userId,
        session_key: sessionKey,
        sku: producto.sku,
        event: evento,
        created_at: new Date(t).toISOString(),
      });
    }
  };

  for (const u of clientes) {
    // Afinidad del cliente: dos categorías, con semilla propia del usuario para
    // que la misma corrida y el mismo --seed den siempre el mismo historial.
    const rndU = azar(semilla + u.id * 7919);
    const afinidad = plano ? [] : [0, 1].map(() => categorias[Math.floor(rndU() * categorias.length)]);

    for (let s = 0; s < sesiones; s += 1) {
      unaSesion({
        sessionKey: `sim-u${u.id}-${s + 1}`,
        userId: u.id,
        inicio: AHORA - Math.floor(rnd() * 90) * DIA - Math.floor(rnd() * DIA),
        afinidad,
      });
    }
  }

  // Sesiones anónimas: sin cuenta, cada una es un "usuario" independiente para
  // el recomendador. Dan volumen para medir el ranking con una muestra decente;
  // sin ellas hay 30 usuarios y la métrica de test se mueve con el ruido.
  for (let a = 0; a < anonimos; a += 1) {
    const rndA = azar(semilla + 104729 + a * 31);
    const afinidad = plano ? [] : [0, 1].map(() => categorias[Math.floor(rndA() * categorias.length)]);
    unaSesion({
      sessionKey: `sim-anon-${a + 1}`,
      userId: null,
      inicio: AHORA - Math.floor(rnd() * 90) * DIA - Math.floor(rnd() * DIA),
      afinidad,
    });
  }

  // Inserción por lotes para no mandar miles de parámetros de golpe.
  let insertados = 0;
  const LOTE = 400;
  for (let i = 0; i < eventos.length; i += LOTE) {
    const lote = eventos.slice(i, i + LOTE);
    const valores = [];
    const params = [];
    lote.forEach((e, j) => {
      const b = j * 5;
      valores.push(`($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, 'synthetic')`);
      params.push(e.user_id, e.session_key, e.sku, e.event, e.created_at);
    });
    const { rowCount } = await pool.query(
      `INSERT INTO ai_events (user_id, session_key, sku, event, created_at, source)
       VALUES ${valores.join(',')}`, params);
    insertados += rowCount;
  }

  return {
    saltado: false,
    insertados,
    anonimos,
    usuarios: clientes.length,
    sesiones: clientes.length * sesiones,
    productos: productos.length,
  };
}

const esDirecto = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (esDirecto) {
  try {
    await runMigrations();
    const r = await simularEventos({
      usuarios: arg('users', 25),
      sesiones: arg('sessions', 4),
      anonimos: arg('anonimos', 0),
      semilla: arg('seed', 7),
      force: bandera('force'),
    });
    if (r.saltado) {
      console.log(`[eventos] sin cambios (${r.motivo || `${r.existentes} sintéticos ya existen; usa --force`})`);
    } else {
      console.log(`[eventos] ${r.insertados} eventos sintéticos en ${r.sesiones} sesiones de ${r.usuarios} clientes`);
      if (r.anonimos) console.log(`[eventos] + ${r.anonimos} sesiones anónimas`);
      console.log('[eventos] marcados source = synthetic: sirven para el pipeline, no para afirmar calidad');
    }
  } catch (err) {
    console.error('[eventos] error:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

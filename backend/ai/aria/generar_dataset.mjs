// =====================================================================
// DATASET DE ARIA — pares pregunta/respuesta con datos REALES de VivaModa
//
// Fuente: PostgreSQL (products, product_variants, inventory, stores).
// Salida: ai/datos/aria/dataset.jsonl  (formato chat: messages[])
//         ai/datos/aria/resumen.json   (conteo por tipo y fecha)
//
// Los pares son SINTÉTICOS en su redacción (los genera este script), pero
// cada precio, talla, color, stock y tienda sale de la base de datos. No se
// inventa ningún dato de catálogo.
// =====================================================================
import { Pool } from 'pg';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../../src/config.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SALIDA = path.join(AQUI, '..', 'datos', 'aria');

const pool = new Pool({ connectionString: config.databaseUrl });

const dinero = (n) => `$${Number(n).toFixed(2)}`;
const GENERO = { damas: 'mujer', caballeros: 'hombre', ninos: 'niño', unisex: 'unisex' };
const SISTEMA = 'Eres Aria, la estilista virtual de VivaModa. Respondes en español, con tono cálido y profesional, en máximo 90 palabras. Los precios van en dólares estadounidenses ($89.99). Nunca inventes prendas, precios ni stock: usa solo los datos del contexto. Si no hay datos, dilo y ofrece buscar por ocasión, color o presupuesto. Cierra con una pregunta breve.';

// Filtro de idioma: parte del catálogo viene de dummyjson y trae descripciones
// en inglés. Entrenar con ellas enseñaría a Aria a contestar en inglés.
const PALABRAS_ES = /\b(de|la|el|los|las|con|para|por|una|un|del|y|en|sin|más|prenda|tejido|colección|corte|manga|tela|vestido|algodón|poliéster|seda|cuero)\b/gi;
const PALABRAS_EN = /\b(the|and|with|for|of|this|is|has|from|your|our|to|in|on|by|only|wash|dry|material|style|wear)\b/gi;
function esEspanol(texto) {
  const t = String(texto || '');
  const es = (t.match(PALABRAS_ES) || []).length;
  const en = (t.match(PALABRAS_EN) || []).length;
  return es >= 4 && es > en * 1.5;
}
// Las instrucciones de cuidado son frases cortas ("Lavar a máquina en frío") y
// el umbral anterior las descartaba; aquí basta con que no sean inglesas.
const EN_CUIDADO = /\b(wash|dry|bleach|iron|only|hand|line|do not|machine)\b/i;
const esCuidadoEspanol = (t) => String(t || '').trim().length > 0 && !EN_CUIDADO.test(String(t));

const filas = [];
const vistos = new Set();
function add(kind, user, assistant) {
  const u = String(user).trim();
  const a = String(assistant).trim();
  const clave = `${u}\u0000${a}`;
  if (!u || !a || vistos.has(clave)) return;
  vistos.add(clave);
  filas.push({
    kind,
    synthetic: true,
    messages: [
      { role: 'system', content: SISTEMA },
      { role: 'user', content: u },
      { role: 'assistant', content: a },
    ],
  });
}

const PRODUCTOS = `
  SELECT p.id, p.sku, p.name, p.gender, p.category, p.badge,
         p.description, p.details,
         p.price::float8 AS price, p.compare_at::float8 AS compare_at,
         COALESCE((SELECT SUM(i.qty) FROM inventory i
                   JOIN product_variants v ON v.id = i.variant_id
                   WHERE v.product_id = p.id), 0)::int AS stock_total,
         ARRAY(SELECT DISTINCT v.size FROM product_variants v
               JOIN inventory i ON i.variant_id = v.id
               WHERE v.product_id = p.id AND i.qty > 0 AND v.size IS NOT NULL
               ORDER BY 1) AS sizes,
         ARRAY(SELECT DISTINCT v.color FROM product_variants v
               JOIN inventory i ON i.variant_id = v.id
               WHERE v.product_id = p.id AND i.qty > 0 AND v.color IS NOT NULL
               ORDER BY 1) AS colors,
         ARRAY(SELECT DISTINCT s.name FROM inventory i
               JOIN product_variants v ON v.id = i.variant_id
               JOIN stores s ON s.id = i.store_id
               WHERE v.product_id = p.id AND i.qty > 0
               ORDER BY 1) AS stores
  FROM products p
  WHERE p.is_active = TRUE
  ORDER BY p.review_count DESC, p.rating DESC`;

const { rows: productos } = await pool.query(PRODUCTOS);
const { rows: tiendas } = await pool.query('SELECT name, city FROM stores WHERE is_active ORDER BY id');

// Stock por talla y tienda: permite responder "¿tienen la M en Boutique Norte?"
// con el inventario real, no con una suposición.
const { rows: stockPorTienda } = await pool.query(`
  SELECT v.product_id, v.size, s.name AS store, SUM(i.qty)::int AS qty
  FROM inventory i
  JOIN product_variants v ON v.id = i.variant_id
  JOIN stores s ON s.id = i.store_id
  WHERE i.qty > 0 AND v.size IS NOT NULL AND v.size <> 'U'
  GROUP BY 1, 2, 3
  ORDER BY 1, 2, 3`);
const stockPorProducto = new Map();
for (const r of stockPorTienda) {
  if (!stockPorProducto.has(r.product_id)) stockPorProducto.set(r.product_id, []);
  stockPorProducto.get(r.product_id).push(r);
}

const porCategoria = new Map();
for (const p of productos) {
  if (!porCategoria.has(p.category)) porCategoria.set(p.category, []);
  porCategoria.get(p.category).push(p);
}
const categorias = [...porCategoria.keys()];

// ---------- 1. Ficha de cada producto (precio, tallas, colores, stock) ----------
for (const p of productos) {
  const genero = GENERO[p.gender] || p.gender;
  const antes = p.compare_at ? ` Ahora está en oferta: antes ${dinero(p.compare_at)}.` : '';

  add('producto_precio', `¿Cuánto cuesta ${p.name}?`,
    `**${p.name}** cuesta ${dinero(p.price)}.${antes} Es de ${p.category.toLowerCase()} para ${genero}. ¿Quieres ver tallas o te armo un look con ella?`);

  if (p.sizes?.length) {
    add('producto_tallas', `¿Qué tallas hay de ${p.name}?`,
      `**${p.name}**: tengo tallas ${p.sizes.join(', ')} con stock. ${p.stores?.length ? `También está en ${p.stores.slice(0, 2).join(' y ')}.` : ''} ¿Te ayudo a confirmar tu talla?`);
  } else {
    const alternativa = (porCategoria.get(p.category) || []).find((x) => x.sku !== p.sku && x.stock_total > 0);
    add('producto_sin_stock', `¿Tienen ${p.name}?`,
      `Ahora mismo **${p.name}** no tiene tallas con stock.${alternativa ? ` Te propongo **${alternativa.name}** (${dinero(alternativa.price)}), de la misma categoría y sí disponible.` : ''} ¿Te muestro otras opciones de ${p.category.toLowerCase()}?`);
  }

  if (p.colors?.length) {
    add('producto_color', `¿En qué colores está ${p.name}?`,
      `**${p.name}** está en ${p.colors.join(', ')}. Precio ${dinero(p.price)}. ¿Quieres que te diga qué tallas quedan de tu color?`);
  }

  if (p.stock_total > 0) {
    add('producto_stock', `¿Hay stock de ${p.name}?`,
      `Sí: hay ${p.stock_total} unidades de **${p.name}** (${dinero(p.price)})${p.stores?.length ? `, con presencia en ${p.stores.slice(0, 2).join(' y ')}` : ''}. ¿Te reservo una talla?`);
  }
}

// ---------- 1b. Descripción, cuidado, ofertas, talla por tienda y combinación ----------
const cuidadosVistos = new Set();
for (const p of productos) {
  const detalles = p.details || {};
  const descripcion = String(p.description || '').replace(/\s+/g, ' ').trim();
  if (descripcion.length > 40 && esEspanol(descripcion)) {
    add('descripcion', `¿Cómo es ${p.name}?`,
      `${descripcion.slice(0, 240)} Precio ${dinero(p.price)}. ¿Quieres ver tallas disponibles o cómo combinarlo?`);
  }

  const cuidado = Array.isArray(detalles.care) ? detalles.care.filter(esCuidadoEspanol) : [];
  const claveCuidado = cuidado.join('|');
  if (cuidado.length && !cuidadosVistos.has(claveCuidado)) {
    cuidadosVistos.add(claveCuidado);
    add('cuidado_prenda', `¿Cómo cuido ${p.name}?`,
      `Para **${p.name}**: ${cuidado.join(', ').toLowerCase()}. ¿Te muestro más prendas con el mismo cuidado?`);
  }
}

for (const p of productos) {
  if (p.compare_at && p.compare_at > p.price) {
    const pct = Math.round((1 - p.price / p.compare_at) * 100);
    add('oferta', `¿Está en oferta ${p.name}?`,
      `Sí: **${p.name}** baja de ${dinero(p.compare_at)} a ${dinero(p.price)} (${pct} % menos). ¿Aprovechas y te digo las tallas disponibles?`);
  }
}

for (const p of productos.slice(0, 40)) {
  const filas = stockPorProducto.get(p.id) || [];
  if (filas.length < 2) continue;
  const tallas = [...new Set(filas.map((f) => f.size))];
  const talla = tallas.includes('M') ? 'M' : tallas[0];
  const donde = [...new Set(filas.filter((f) => f.size === talla).map((f) => f.store))];
  if (!donde.length) continue;
  add('tienda_talla', `¿Tienen ${p.name} en talla ${talla}?`,
    `Sí, talla **${talla}** de **${p.name}** con stock en ${donde.join(', ')}. También puedes pedirla online y recogerla en 2 horas. ¿Te reservo una?`);
}

const ACCESORIOS = ['Accesorios', 'Joyería', 'Bolsos', 'Calzado', 'Relojes'];
for (const p of productos.filter((x) => !ACCESORIOS.includes(x.category)).slice(0, 40)) {
  const comp = productos
    .filter((x) => ACCESORIOS.includes(x.category) && x.stock_total > 0 && x.gender === p.gender)
    .slice(0, 2);
  if (comp.length < 2) continue;
  add('combina', `¿Con qué combino ${p.name}?`,
    `Con **${comp[0].name}** (${dinero(comp[0].price)}) y **${comp[1].name}** (${dinero(comp[1].price)}) queda equilibrado. ¿Quieres que te arme el look completo?`);
}

// ---------- 2. Catálogo por categoría y género ----------
for (const categoria of categorias) {
  const lista = porCategoria.get(categoria).filter((p) => p.stock_total > 0).slice(0, 3);
  if (!lista.length) continue;
  const generos = [...new Set(lista.map((p) => GENERO[p.gender] || p.gender))];
  add('categoria',
    `¿Qué ${categoria.toLowerCase()} tienen para ${generos[0]}?`,
    `En ${categoria.toLowerCase()} te recomiendo ${lista.map((p) => `**${p.name}** (${dinero(p.price)})`).join(', ')}. Todos con stock. ¿Cuál te muestro en detalle?`);
}

// ---------- 3. Ocasiones (con prendas reales) ----------
const OCASIONES = [
  { kind: 'ocasion_boda', user: '¿Qué me pongo para una boda de noche?', cats: ['Vestidos de Noche', 'Vestidos', 'Fiesta', 'Joyería'], intro: 'Para una boda de noche apuesta por elegancia con brillo:' },
  { kind: 'ocasion_coctel', user: 'Busco un look para un cóctel', cats: ['Vestidos', 'Fiesta', 'Calzado', 'Joyería'], intro: 'Para un cóctel, un look sofisticado y cómodo:' },
  { kind: 'ocasion_oficina', user: 'Necesito un outfit para la oficina', cats: ['Sastrería', 'Camisería', 'Camisas', 'Pantalones', 'Oficina'], intro: 'Para la oficina, sastrería limpia y versátil:' },
  { kind: 'ocasion_casual', user: '¿Qué me pongo para un plan casual?', cats: ['Casual', 'Urbano', 'Streetwear', 'Pantalones'], intro: 'Para el día a día, comodidad con intención:' },
  { kind: 'ocasion_deporte', user: 'Busco ropa para entrenar', cats: ['Deportivo', 'Athleisure', 'Calzado'], intro: 'Para entrenar, tejidos técnicos y libertad de movimiento:' },
  { kind: 'ocasion_ninos', user: '¿Tienen ropa para niños?', cats: ['Casual', 'Deportivo', 'Conjuntos'], intro: 'Para los más pequeños, prendas resistentes y fáciles de combinar:' },
  { kind: 'ocasion_regalo', user: 'Quiero un regalo, ¿qué me recomiendas?', cats: ['Joyería', 'Accesorios', 'Bolsos', 'Relojes'], intro: 'Un regalo que siempre acierta:' },
  { kind: 'ocasion_zapatos', user: '¿Qué zapatos combinan con un vestido de gala?', cats: ['Calzado'], intro: 'Para un vestido de gala, un tacón estiliza la silueta:' },
];

for (const o of OCASIONES) {
  const elegidos = [];
  for (const cat of o.cats) {
    const p = (porCategoria.get(cat) || []).find((x) => x.stock_total > 0 && !elegidos.some((e) => e.sku === x.sku));
    if (p) elegidos.push(p);
    if (elegidos.length === 3) break;
  }
  if (!elegidos.length) continue;
  add(o.kind, o.user,
    `${o.intro} ${elegidos.map((p) => `**${p.name}** (${dinero(p.price)})`).join(', ')}. ¿Quieres que te arme el look completo con accesorios?`);
}

// ---------- 4. Políticas y servicios (datos fijos del negocio) ----------
add('envio', '¿Cuánto tarda el envío?',
  'El envío express llega en **24-48 h hábiles** y es gratis en compras desde $49.99. También puedes elegir **retiro en tienda en 2 horas**. ¿Es para una fecha especial?');

add('envio_costo', '¿Cuánto cuesta el envío?',
  'El envío express es **gratis desde $49.99**; por debajo de ese monto se cobra la tarifa estándar. El retiro en tienda no tiene costo y está listo en 2 horas. ¿Quieres que te diga la tienda más cercana?');

add('devoluciones', '¿Puedo devolver una prenda?',
  'Sí: tienes **30 días naturales** para cambios o devoluciones sin costo. Recogemos en tu domicilio o lo gestionas en cualquier tienda. ¿Necesitas cambiar talla o color?');

add('tallas', '¿Cómo sé mi talla?',
  'Guíate por el busto: **XS ≤84 cm, S ≤90, M ≤96, L ≤102 y XL >102**. Si tu peso supera los 80 kg, sube una talla. Dime tu estatura o contorno y la calculo. ¿Buscas una prenda concreta?');

add('tallas_medidas', 'Mido 1.68 m, ¿qué talla uso?',
  'Con 1.68 m de estatura, la referencia es talla **M**. Para afinarla necesito tu contorno de busto: ≤84 XS, ≤90 S, ≤96 M, ≤102 L, >102 XL. ¿Quieres que revise el stock de alguna prenda?');

add('tiendas', '¿Dónde tienen tiendas?',
  `Tenemos ${tiendas.map((t) => `**${t.name}** (${t.city})`).join(', ')}. El retiro en tienda queda listo en 2 horas. ¿Te digo cuál tiene la prenda que buscas?`);

add('retiro', '¿Puedo recoger mi pedido en tienda?',
  'Sí, el **retiro en tienda tarda 2 horas** desde la confirmación y no tiene costo. Te avisamos cuando esté listo en la sucursal que elijas. ¿Quieres que revise disponibilidad por tienda?');

add('ofertas', '¿Tienen ofertas?',
  'Sí, hay **Ofertas Flash** con hasta 30 % de descuento y packs con precio especial. Dime tu talla y categoría y te muestro solo lo que tiene stock. ¿Buscas algo para esta semana?');

add('pedido', '¿Dónde está mi pedido?',
  'Puedo revisarlo con tu número de pedido (**VM-XXXX**) o desde tu cuenta. El envío express tarda 24-48 h y verás la guía en el correo de confirmación. ¿Me pasas el número?');

add('saludo', 'Hola',
  '¡Hola! Soy **Aria**, tu estilista VivaModa ✨ Cuéntame la ocasión (boda, oficina, diario), la prenda que quieres combinar o tu talla, y te armo el look con stock real. ¿Qué buscas hoy?');

add('despedida', 'Gracias, eso es todo',
  '¡Con gusto! Te dejo el look guardado en tu lista de deseos. Si necesitas tallas, otro color o completar con accesorios, aquí estoy. ¿Quieres que revise algo más?');

add('fuera_de_alcance', '¿Quién ganó el Mundial?',
  'Eso se sale de mi especialidad: yo te ayudo con moda, tallas y pedidos de VivaModa. ¿Buscamos un outfit para ver el partido o para otra ocasión?');

add('cuidado', '¿Cómo lavo una prenda delicada?',
  'Para prendas delicadas: agua fría, programa suave, detergente neutro y secado a la sombra. Si la prenda es de sastrería, mejor limpieza en seco. ¿Quieres que revise la composición de una prenda concreta?');

add('moneda', '¿Los precios son en pesos o en dólares?',
  'Todos los precios de VivaModa están en **dólares estadounidenses (USD)**, con dos decimales: por ejemplo $89.99. ¿Te ayudo a encontrar algo dentro de tu presupuesto?');

// ---------- 5. Escritura ----------
await mkdir(SALIDA, { recursive: true });
const jsonl = filas.map((f) => JSON.stringify(f)).join('\n') + '\n';
await writeFile(path.join(SALIDA, 'dataset.jsonl'), jsonl, 'utf8');

const porTipo = filas.reduce((acc, f) => { acc[f.kind] = (acc[f.kind] || 0) + 1; return acc; }, {});
const resumen = {
  generado: new Date().toISOString(),
  fuente: 'PostgreSQL vivamoda: products, product_variants, inventory, stores',
  filas: filas.length,
  productos: productos.length,
  tiendas: tiendas.length,
  por_tipo: porTipo,
  nota: 'Redacción sintética sobre datos reales. Sin precios, tallas ni stock inventados.',
};
await writeFile(path.join(SALIDA, 'resumen.json'), JSON.stringify(resumen, null, 2) + '\n', 'utf8');

console.log(`[aria] ${filas.length} pares escritos en ai/datos/aria/dataset.jsonl`);
console.log(`[aria] tipos:`, porTipo);
await pool.end();

import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { pool } from '../db.js';
import { requireAuth, publicUser } from '../middleware/auth.js';
import { validar } from '../middleware/validate.js';
import { medidasSchema } from '../schemas/vr.js';

const router = Router();

/* ============================================================
   REALIDAD AUMENTADA  (fases 0 y 1 del plan)
   ------------------------------------------------------------
   - GET /api/vr/ar/:sku          → qué puede abrir el botón «Ver en AR»:
     .glb (WebXR / Scene Viewer), .usdz (Quick Look de iOS) y medidas
     REALES del modelo en metros.
   - GET /api/vr/ar/:sku/qr.png   → QR para pasar la ficha al móvil desde
     el escritorio (misma URL con `?ar=<sku>`, que abre la RA sola).

   Las medidas salen de `public/models/generated/index.json`, que escribe
   `npm run models:3d` con las dimensiones reales de cada pieza. Si un SKU
   no tiene modelo, `disponible` viene en false y el frontend no anuncia AR.
   ============================================================ */
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MODELOS = path.resolve(AQUI, '..', '..', 'public', 'models', 'generated');

// Índice de modelos en memoria, invalidado por fecha de modificación: si se
// regeneran los .glb mientras el servidor corre, se relee solo.
let indice = { mtime: 0, porSku: new Map() };
function modeloDe(sku) {
  const ruta = path.join(MODELOS, 'index.json');
  try {
    const st = fs.statSync(ruta);
    if (st.mtimeMs !== indice.mtime) {
      const crudo = JSON.parse(fs.readFileSync(ruta, 'utf8'));
      const porSku = new Map();
      for (const m of Object.values(crudo.modelos || {})) {
        if (m && m.sku) porSku.set(m.sku, m);
      }
      indice = { mtime: st.mtimeMs, porSku };
    }
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('[vr/ar] índice de modelos:', err.message);
  }
  return indice.porSku.get(sku) || null;
}

/* ---------- POST /api/vr/ar/evento ---------- */
// Analítica de la RA sin tabla nueva: queda en el log del servidor con el
// SKU, el modo (webxr/quicklook/visor) y el instante. Es un beacon, así que
// responde 204 sin cuerpo y nunca debe romper la tienda.
router.post('/ar/evento', (req, res) => {
  const { evento, ...datos } = req.body || {};
  const nombre = String(evento || '').slice(0, 40);
  if (nombre) {
    const limpio = {};
    for (const [k, v] of Object.entries(datos)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        limpio[String(k).slice(0, 24)] = typeof v === 'string' ? v.slice(0, 80) : v;
      }
    }
    console.info('[AR]', nombre, JSON.stringify(limpio));
  }
  res.status(204).end();
});

/* ---------- GET /api/vr/ar/:sku ---------- */
router.get('/ar/:sku', async (req, res) => {
  const sku = String(req.params.sku || '').trim();
  if (!sku) return res.status(400).json({ error: 'Falta el SKU' });
  try {
    const { rows } = await pool.query(
      'SELECT sku, name, category, gender, price::float8 AS price, is_active FROM products WHERE sku = $1',
      [sku],
    );
    const p = rows[0];
    if (!p) return res.status(404).json({ error: 'Producto no encontrado', code: 'SKU_NOT_FOUND' });

    const m = modeloDe(sku);
    const glb = m ? `/models/generated/${encodeURIComponent(m.archivo || sku + '.glb')}` : null;
    // El USDZ es opcional: sin Blender solo existe el .glb y Quick Look no puede.
    const hayUsdz = fs.existsSync(path.join(MODELOS, sku + '.usdz'));
    const usdz = hayUsdz ? `/models/generated/${encodeURIComponent(sku + '.usdz')}` : null;
    const medidas = m && m.alto
      ? { alto: m.alto, ancho: m.ancho, fondo: m.fondo }
      : null;

    res.set('Cache-Control', 'public, max-age=3600');
    res.json({
      sku: p.sku,
      name: p.name,
      category: p.category,
      gender: p.gender,
      price: Number(p.price),
      isActive: p.is_active,
      familia: m ? m.familia : null,
      glb,
      usdz,
      medidas,
      disponible: Boolean(glb),
      urls: {
        glb, usdz,
        ficha: `/detalle-de-producto?sku=${encodeURIComponent(p.sku)}`,
        tienda: `/tienda-virtual-realidad?ar=${encodeURIComponent(p.sku)}`,
      },
    });
  } catch (err) {
    console.error('[vr/ar]', err);
    res.status(500).json({ error: 'Error preparando la RA' });
  }
});

/* ---------- GET /api/vr/ar/:sku/qr.png ---------- */
// El QR usa el host por el que llegó la petición: si el usuario está viendo la
// tienda desde su portátil, el móvil de al lado abre exactamente esa misma
// dirección (misma WiFi), que es lo que hace falta para las cámaras y WebXR.
router.get('/ar/:sku/qr.png', async (req, res) => {
  const sku = String(req.params.sku || '').trim();
  if (!sku) return res.status(400).type('text').send('Falta el SKU');
  try {
    const { rows } = await pool.query('SELECT sku FROM products WHERE sku = $1', [sku]);
    if (!rows[0]) return res.status(404).type('text').send('Producto no encontrado');
    const url = `${req.protocol}://${req.get('host')}/tienda-virtual-realidad?ar=${encodeURIComponent(rows[0].sku)}`;
    const png = await QRCode.toBuffer(url, { width: 480, margin: 2, errorCorrectionLevel: 'M' });
    res.type('png').set('Cache-Control', 'public, max-age=3600').send(png);
  } catch (err) {
    console.error('[vr/ar/qr]', err);
    res.status(500).type('text').send('No se pudo generar el QR');
  }
});

/* ============================================================
   ESPEJO DE MEDIDAS  (fase 5 del plan)
   ------------------------------------------------------------
   - GET  /api/vr/medidas  → última medición del cliente (si hay sesión)
   - POST /api/vr/medidas  → guarda una medición estimada con la cámara

   El cálculo ocurre ENTERO en el navegador (pose + silueta + estatura):
   por aquí sólo pasan números en centímetros. Sin sesión, el endpoint
   responde `guardado: false` y el cliente conserva el dato en su
   dispositivo: medirse no debe exigir registro.
   ============================================================ */
const medidaJSON = (m) => ({
  height: Number(m.height_cm),
  bust: m.bust_cm != null ? Number(m.bust_cm) : null,
  waist: m.waist_cm != null ? Number(m.waist_cm) : null,
  hips: m.hip_cm != null ? Number(m.hip_cm) : null,
  shoulders: m.shoulder_cm != null ? Number(m.shoulder_cm) : null,
  volume: m.torso_volume_l != null ? Number(m.torso_volume_l) : null,
  confidence: m.confidence != null ? Number(m.confidence) : null,
  calibrated: m.calibrated,
  method: m.method,
  createdAt: m.created_at,
});

router.get('/medidas', async (req, res) => {
  if (!req.user) return res.json({ medicion: null, guardado: false, motivo: 'anonimo' });
  try {
    const { rows } = await pool.query(
      `SELECT height_cm, bust_cm, waist_cm, hip_cm, shoulder_cm, torso_volume_l,
              confidence, calibrated, method, created_at
         FROM user_measurements
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 1`,
      [req.user.id],
    );
    // Es un dato personal: nunca cacheable por intermediarios.
    res.set('Cache-Control', 'private, no-store');
    res.json({ medicion: rows[0] ? medidaJSON(rows[0]) : null, guardado: Boolean(rows[0]) });
  } catch (err) {
    console.error('[vr/medidas/get]', err);
    res.status(500).json({ error: 'Error leyendo tus medidas' });
  }
});

router.post('/medidas', validar(medidasSchema), async (req, res) => {
  const m = req.body || {};
  if (!req.user) {
    // Anónimo: no se guarda nada en servidor, pero el cliente no se queda sin respuesta.
    return res.status(200).json({
      guardado: false,
      motivo: 'anonimo',
      medicion: { ...m, method: 'silueta-ar' },
    });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO user_measurements
         (user_id, height_cm, bust_cm, waist_cm, hip_cm, shoulder_cm,
          torso_volume_l, confidence, calibrated, method)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING height_cm, bust_cm, waist_cm, hip_cm, shoulder_cm, torso_volume_l,
                 confidence, calibrated, method, created_at`,
      [
        req.user.id, m.height, m.bust ?? null, m.waist ?? null, m.hips ?? null,
        m.shoulders ?? null, m.volume ?? null, m.confidence ?? null,
        Boolean(m.calibrated), m.method || 'silueta-ar',
      ],
    );
    res.status(201).json({ guardado: true, medicion: medidaJSON(rows[0]) });
  } catch (err) {
    console.error('[vr/medidas/post]', err);
    res.status(500).json({ error: 'Error guardando tus medidas' });
  }
});

/* ============================================================
   VR CUSTOMER SESSION  (persona / avatar / gustos)
   - GET    /api/vr/session             → sesión pública de la persona
     (autenticado: datos reales; no autenticado: persona anónima)
   - GET    /api/vr/session/public     → sólo los datos que la tienda VR
     puede leer sin token (paleta, avatar default, intereses defaults)
   - POST   /api/vr/session            → (auth) actualiza avatar/intereses/género
   - POST   /api/vr/session/favorite   → (auth opcional) marca producto como
     destacado para esa persona
   - GET    /api/vr/highlights?gender=&q=   → productos destacados por género
     (usado para el spotlight de la tienda VR)
   ============================================================ */

const GENDER_DEFAULTS = {
  damas:      { label: 'Damas',      avatar: 'female',   color: '#e4006c' },
  caballeros: { label: 'Caballeros', avatar: 'male',     color: '#2f54d0' },
  ninos:      { label: 'Niños',      avatar: 'child',    color: '#f0a832' },
  unisex:     { label: 'Todos',      avatar: 'neutral',  color: '#8f7bff' },
};

/* Persona anónima por defecto */
const ANON_SESSION = {
  id: null,
  email: null,
  fullName: null,
  role: 'client',
  isAnonymous: true,
  gender: 'damas',
  avatar: 'female',
  interests: ['damas'],
  vipTier: 'Classic',
  favoriteSku: null,
};

function avatarSilhouette(avatarKey) {
  //sprite de avatar simple que usará la tienda VR para el cliente que camina
  return {
    female:  { emoji: '👩', label: 'Cliente' },
    male:    { emoji: '👨', label: 'Cliente' },
    child:   { emoji: '🧒', label: 'Cliente' },
    neutral: { emoji: '🧑', label: 'Cliente' },
  }[avatarKey] || { emoji: '🧑', label: 'Cliente' };
}

/** Construye la sesión VR desde un usuario de DB (si existe) */
function sessionFromUser(user, favoriteSku = null) {
  const gender = (user?.interests && user.interests[0]) || 'damas';
  const def = GENDER_DEFAULTS[gender] || GENDER_DEFAULTS.damas;
  // El avatar se puede sobreescribir; si el usuario no tiene pref, se infiere del género
  const avatar = user?.avatar || def.avatar;
  return {
    id: user?.id ?? null,
    email: user?.email ?? null,
    fullName: user?.fullName ?? null,
    role: user?.role ?? 'client',
    isAnonymous: !user,
    gender,
    avatar,
    avatarMeta: avatarSilhouette(avatar),
    interests: user?.interests && user.interests.length ? user.interests : [gender],
    vipTier: user?.vipTier || 'Classic',
    favoriteSku,
    // paleta del género para el spotlight
    palette: {
      primary: user && user.id ? null : def.color, // cuando anónimo usamos color de género
      accent:  '#ff8ab5',
    },
  };
}

/* ---------- GET /api/vr/session ---------- */
router.get('/session', async (req, res) => {
  try {
    // fav puede venir de query para poder usarlo tanto anónimo como autenticado
    const favoriteSku = req.query.favoriteSku || null;
    const session = req.user ? sessionFromUser(req.user, favoriteSku) : sessionFromUser(null, favoriteSku);
    res.json({ session });
  } catch (err) {
    console.error('[vr/session]', err);
    res.status(500).json({ error: 'Error leyendo la sesión VR' });
  }
});

/* ---------- GET /api/vr/session/public ---------- */
router.get('/session/public', async (_req, res) => {
  try {
    // Datos públicos mínimos para la tienda VR sin token
    res.json({
      session: sessionFromUser(null),
      genders: Object.keys(GENDER_DEFAULTS).map((k) => ({
        id: k,
        label: GENDER_DEFAULTS[k].label,
        avatar: GENDER_DEFAULTS[k].avatar,
        color: GENDER_DEFAULTS[k].color,
      })),
    });
  } catch (err) {
    console.error('[vr/session/public]', err);
    res.status(500).json({ error: 'Error leyendo la sesión pública VR' });
  }
});

/* ---------- POST /api/vr/session ---------- */
router.post('/session', requireAuth, async (req, res) => {
  try {
    const { gender, avatar, interests, favoriteSku } = req.body || {};
    // Validar género
    if (gender && !GENDER_DEFAULTS[gender]) {
      return res.status(400).json({ error: 'Género inválido', code: 'INVALID_GENDER' });
    }
    // Validar avatar
    const VALID_AVATARS = new Set(Object.keys(GENDER_DEFAULTS).map((k) => GENDER_DEFAULTS[k].avatar));
    if (avatar && !VALID_AVATARS.has(avatar)) {
      return res.status(400).json({ error: 'Avatar inválido', code: 'INVALID_AVATAR' });
    }

    const fields = [];
    const params = [];
    if (gender) {
      params.push(gender);
      fields.push(`interests = $${params.length}`);
    }
    if (avatar) {
      params.push(avatar);
      fields.push(`avatar = $${params.length}`);
    }
    if (interests && Array.isArray(interests) && interests.length) {
      params.push(interests);
      fields.push(`interests = $${params.length}`);
    }
    if (!fields.length) {
      return res.status(400).json({ error: 'No hay campos para actualizar' });
    }
    params.push(req.user.id);
    await pool.query(`UPDATE users SET ${fields.join(', ')} WHERE id = $${params.length}`, params);

    const user = await loadUser(req.user.id);
    res.json({
      session: sessionFromUser({
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        interests: user.interests,
        vipTier: user.vip_tier,
        avatar: user.avatar,
      }, favoriteSku || null),
    });
  } catch (err) {
    console.error('[vr/session/post]', err);
    res.status(500).json({ error: 'Error actualizando la sesión VR' });
  }
});

async function loadUser(id) {
  const { rows } = await pool.query(
    `SELECT u.id, u.email, u.full_name, u.role, u.interests, u.vip_tier, u.avatar
     FROM users u WHERE u.id = $1`,
    [id],
  );
  if (!rows[0]) return null;
  const u = rows[0];
  return {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    role: u.role,
    interests: u.interests || [],
    vipTier: u.vip_tier,
    avatar: u.avatar || null,
  };
}

/* ---------- POST /api/vr/session/favorite ---------- */
router.post('/session/favorite', requireAuth, async (req, res) => {
  try {
    const { sku } = req.body || {};
    if (!sku || typeof sku !== 'string') {
      return res.status(400).json({ error: 'Falta sku' });
    }
    // guardamos el producto favorito en una tabla ligera de preferencias VR
    await pool.query(
      `INSERT INTO vr_user_prefs (user_id, favorite_sku, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (user_id) DO UPDATE SET favorite_sku = EXCLUDED.favorite_sku, updated_at = now()`,
      [req.user.id, sku],
    );
    const user = await loadUser(req.user.id);
    res.json({
      session: sessionFromUser({
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        interests: user.interests,
        vipTier: user.vip_tier,
        avatar: user.avatar,
      }, sku),
    });
  } catch (err) {
    console.error('[vr/session/favorite]', err);
    res.status(500).json({ error: 'Error guardando el producto destacado' });
  }
});

/* ---------- GET /api/vr/highlights ---------- */
router.get('/highlights', async (req, res) => {
  try {
    const gender = (req.query.gender || '').toLowerCase();
    const q = (req.query.q || '').trim();

    const conditions = ['p.is_active = TRUE', "p.visibility = 'store'"];
    const params = [];
    const p = (v) => { params.push(v); return `$${params.length}`; };

    if (gender && GENDER_DEFAULTS[gender]) {
      conditions.push(`p.gender = ${p(gender)}`);
    }
    if (q) {
      conditions.push(`(p.name ILIKE ${p(`%${q}%`)} OR p.category ILIKE ${p(`%${q}%`)} OR p.sku ILIKE ${p(`%${q}%`)})`);
    }

    const limit = Math.min(Number(req.query.limit) || 12, 40);

    const { rows } = await pool.query(
      `SELECT p.sku, p.name, p.category, p.gender, p.badge,
              p.price::float8 AS price, p.compare_at::float8 AS compare_at,
              p.rating::float8 AS rating, p.review_count,
              p.image_url, p.is_new, p.is_featured,
              p.details->>'care' AS care
       FROM products p
       WHERE ${conditions.join(' AND ')}
       ORDER BY p.is_featured DESC, p.rating DESC, p.created_at DESC
       LIMIT ${limit}`,
    );

    res.json({ items: rows.map((r) => ({
      sku: r.sku,
      name: r.name,
      category: r.category,
      gender: r.gender,
      badge: r.badge,
      price: Number(r.price),
      compareAt: r.compare_at != null ? Number(r.compare_at) : null,
      rating: Number(r.rating),
      reviewCount: r.review_count,
      image: r.image_url,
      isNew: r.is_new,
      isFeatured: r.is_featured,
      care: r.care || null,
    })) });
  } catch (err) {
    console.error('[vr/highlights]', err);
    res.status(500).json({ error: 'Error consultando los productos destacados' });
  }
});

/* ---------- GET /api/vr/products/:sku/care ---------- */
router.get('/products/:sku/care', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT p.name, p.category, p.price::float8 AS price, p.compare_at::float8 AS compare_at,
              p.details->>'care' AS care,
              p.details->>'materials' AS materials,
              p.details->>'origin' AS origin
       FROM products p
       WHERE p.sku = $1 AND p.is_active = TRUE`,
      [req.params.sku],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Producto no encontrado' });
    const r = rows[0];
    res.json({
      sku: req.params.sku,
      name: r.name,
      category: r.category,
      price: Number(r.price),
      compareAt: r.compare_at != null ? Number(r.compare_at) : null,
      care: r.care || null,
      materials: r.materials || null,
      origin: r.origin || null,
    });
  } catch (err) {
    console.error('[vr/products/:sku/care]', err);
    res.status(500).json({ error: 'Error consultando el cuidado del producto' });
  }
});

/* ---------- GET /api/vr/catalogo-interno ----------
   Productos que NO están en la vitrina pública: los de almacén/POS
   (`visibility='ops'`) y los desactivados. La tienda VR los expone en su
   propia vitrina para que ningún producto del catálogo se quede sin verse;
   el catálogo público, el buscador y el POS no cambian.
   Solo lectura y sin datos sensibles (nada de coste ni proveedor). */
router.get('/catalogo-interno', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 40, 80);
    const { rows } = await pool.query(
      `SELECT p.sku, p.name, p.category, p.gender, p.badge, p.visibility, p.is_active,
              p.price::float8 AS price, p.compare_at::float8 AS compare_at,
              p.rating::float8 AS rating, p.review_count,
              p.image_url, p.is_new, p.is_featured,
              p.details->>'care' AS care,
              COALESCE((SELECT array_agg(DISTINCT v.size) FROM product_variants v
                         WHERE v.product_id = p.id AND v.size IS NOT NULL), '{}') AS sizes,
              COALESCE((SELECT array_agg(DISTINCT v.color) FROM product_variants v
                         WHERE v.product_id = p.id AND v.color IS NOT NULL), '{}') AS colors,
              COALESCE((SELECT SUM(i.qty) FROM inventory i
                          JOIN product_variants v ON v.id = i.variant_id
                         WHERE v.product_id = p.id), 0)::int AS stock_total,
              COALESCE((SELECT jsonb_object_agg(t.size, t.qty) FROM (
                          SELECT v.size, SUM(i.qty)::int AS qty FROM product_variants v
                            JOIN inventory i ON i.variant_id = v.id
                           WHERE v.product_id = p.id GROUP BY v.size) t), '{}'::jsonb) AS stock_by_size
       FROM products p
       WHERE NOT (p.visibility = 'store' AND p.is_active)
       ORDER BY p.category, p.sku
       LIMIT ${limit}`,
    );

    res.json({ items: rows.map((r) => ({
      sku: r.sku,
      name: r.name,
      category: r.category,
      gender: r.gender,
      badge: r.badge,
      price: Number(r.price),
      compareAt: r.compare_at != null ? Number(r.compare_at) : null,
      rating: Number(r.rating),
      reviewCount: r.review_count,
      image: r.image_url,
      isNew: r.is_new,
      isFeatured: r.is_featured,
      care: r.care || null,
      sizes: r.sizes || [],
      colors: r.colors || [],
      stockTotal: Number(r.stock_total || 0),
      stockBySize: r.stock_by_size || {},
      visibility: r.visibility,
      isActive: r.is_active,
    })) });
  } catch (err) {
    console.error('[vr/catalogo-interno]', err);
    res.status(500).json({ error: 'Error consultando el catálogo interno' });
  }
});

export default router;

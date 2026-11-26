// =====================================================================
// IA #11 · PROBADOR VIRTUAL — IDM-VTON (ECCV 2024)
//
// Sustituye al generador texto→imagen (FLUX): aquí la prenda NO se
// describe, se envía como imagen y el modelo de difusión la injerta en
// la foto de la persona respetando cuerpo, pose y tejido.
//
//   start_tryon(dict, garm_img, garment_des, is_checked,
//               is_checked_crop, denoise_steps, seed)
//   https://huggingface.co/spaces/yisol/IDM-VTON
//
// El modelo no corre en este servidor: la GPU local (4 GB) no alcanza los
// ~16 GB que pide la pipeline SDXL. Se usa el Space público de HuggingFace
// con ZeroGPU; IDM_VTON_SPACE permite apuntar a una copia propia sin tocar
// código. El cliente Gradio está escrito a mano (subida + cola + SSE) para
// no añadir dependencias al backend.
//
// Privacidad: las dos imágenes se envían a HuggingFace y no se guardan en
// disco; el resultado se devuelve como data URL y se descarta.
// =====================================================================
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { pool } from '../db.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const MAX_GARMENT_BYTES = 8 * 1024 * 1024;
const MAX_RESULT_BYTES = 8 * 1024 * 1024;
const MAX_GARMENT_DATA_URL = 900_000; // ≈ 675 KB: una prenda de catálogo nunca necesita más

/** URL del Space. Por defecto se deriva del id (`autor/nombre` → `autor-nombre.hf.space`). */
function spaceUrl() {
  if (config.idmVtonUrl) return String(config.idmVtonUrl).replace(/\/+$/, '');
  const id = String(config.idmVtonSpace || 'yisol/IDM-VTON').trim();
  return `https://${id.replace(/\//g, '-').toLowerCase()}.hf.space`;
}

export function idmVtonStatus() {
  return {
    ok: Boolean(config.idmVtonSpace || config.idmVtonUrl),
    engine: 'IDM-VTON',
    space: config.idmVtonSpace,
    url: spaceUrl(),
    steps: config.idmVtonSteps,
    timeoutMs: config.idmVtonTimeoutMs,
  };
}

function sniffMime(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

function toDataUrl(buffer, mime) {
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

/** Descarga con tope de tamaño y corte por tiempo, sin seguir a esquemas raros. */
async function fetchBuffer(url, { signal, maxBytes = MAX_GARMENT_BYTES, timeoutMs = 20_000 } = {}) {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new Error(`la imagen pesa ${Math.round(declared / 1024)} KB`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > maxBytes) throw new Error(`la imagen pesa ${Math.round(buffer.length / 1024)} KB`);
    const mime = sniffMime(buffer);
    if (!mime) throw new Error('el archivo no es JPEG, PNG ni WebP');
    return { buffer, mime };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

/** Convierte data URL, URL http(s) o ruta pública (`/img/...`) en bytes. */
async function imageToBytes(src, { signal } = {}) {
  const value = String(src || '').trim();
  if (!value) throw new Error('imagen vacía');

  const dataUrl = value.match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
  if (dataUrl) {
    const buffer = Buffer.from(dataUrl[2].replace(/\s+/g, ''), 'base64');
    if (buffer.length > MAX_GARMENT_BYTES) throw new Error('la imagen de la prenda es demasiado grande');
    const mime = sniffMime(buffer);
    if (!mime) throw new Error('el data URL no contiene una imagen válida');
    return { buffer, mime };
  }

  if (/^https?:\/\//i.test(value)) return fetchBuffer(value, { signal });

  if (value.startsWith('/')) {
    // Solo rutas dentro de public/: `..` no puede escapar del directorio.
    const abs = path.resolve(PUBLIC_DIR, `.${value}`);
    if (!abs.startsWith(PUBLIC_DIR + path.sep)) throw new Error('ruta de imagen no permitida');
    const buffer = await fs.readFile(abs);
    if (buffer.length > MAX_GARMENT_BYTES) throw new Error('la imagen de la prenda es demasiado grande');
    const mime = sniffMime(buffer);
    if (!mime) throw new Error('el archivo no es JPEG, PNG ni WebP');
    return { buffer, mime };
  }

  throw new Error('origen de imagen no soportado');
}

/**
 * Resuelve la imagen plana de la prenda:
 *   1) la que envía el cliente (data URL o URL),
 *   2) la del catálogo por SKU (o por nombre) en `products.image_url`.
 * Devuelve { dataUrl, mime, source, sku } o { error }.
 */
export async function resolveGarmentForTryOn(garment, { signal } = {}) {
  const direct = typeof garment?.image === 'string' ? garment.image.trim() : '';
  if (direct) {
    try {
      const { buffer, mime } = await imageToBytes(direct, { signal });
      return { dataUrl: toDataUrl(buffer, mime), mime, source: 'cliente', sku: garment?.sku || null };
    } catch (err) {
      // Si la imagen enviada no sirve, se intenta el catálogo antes de fallar.
      if (!garment?.sku && !garment?.name) {
        return { error: `No pude usar la imagen de la prenda: ${err.message}` };
      }
    }
  }

  const sku = String(garment?.sku || '').trim();
  const name = String(garment?.name || '').trim();
  if (!sku && !name) {
    return { error: 'Falta la imagen de la prenda (garment.image) o su SKU para buscarla en el catálogo' };
  }

  let rows;
  try {
    ({ rows } = await pool.query(
      `SELECT sku, name, image_url
         FROM products
        WHERE is_active = TRUE
          AND image_url IS NOT NULL
          AND (sku = $1 OR ($2 <> '' AND name ILIKE $2))
        ORDER BY (sku = $1) DESC, is_featured DESC, rating DESC NULLS LAST
        LIMIT 1`,
      [sku, name ? `%${name}%` : ''],
    ));
  } catch (err) {
    return { error: `No pude consultar el catálogo: ${err.message}` };
  }

  if (!rows[0]) return { error: 'La prenda no está en el catálogo (sin SKU ni imagen)' };

  try {
    const { buffer, mime } = await imageToBytes(rows[0].image_url, { signal });
    return { dataUrl: toDataUrl(buffer, mime), mime, source: 'catalogo', sku: rows[0].sku };
  } catch (err) {
    return { error: `La imagen de catálogo de ${rows[0].sku} no se pudo leer: ${err.message}` };
  }
}

/** Sube un archivo al Space y devuelve la referencia que acepta Gradio. */
async function uploadFile(host, buffer, mime, filename, signal) {
  const form = new FormData();
  form.append('files', new Blob([buffer], { type: mime }), filename);
  const res = await fetch(`${host}/upload?upload_id=${encodeURIComponent(filename)}-${Date.now()}`, {
    method: 'POST',
    body: form,
    signal,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`subida HTTP ${res.status}${shortDetail(detail)}`);
  }
  const json = await res.json().catch(() => null);
  const first = Array.isArray(json) ? json[0] : json?.files?.[0];
  const filePath = typeof first === 'string' ? first : first?.path;
  if (!filePath) throw new Error('la subida no devolvió una ruta válida');
  return { path: filePath, orig_name: filename, mime_type: mime, meta: { _type: 'gradient' } };
}

function parseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

/** Detalle corto y sin HTML: el Space devuelve páginas de error completas. */
function shortDetail(raw) {
  const text = String(raw || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? ` · ${text.slice(0, 120)}` : '';
}

function errorText(raw) {
  const parsed = parseJson(raw);
  if (!parsed) return String(raw || 'error del Space').slice(0, 300);
  return String(parsed.error || parsed.message || parsed.msg || raw).slice(0, 300);
}

/**
 * Cola + SSE de Gradio: POST /call/tryon devuelve `event_id` y el GET
 * emite `event: complete` con el array de salidas.
 */
async function callTryon(host, payload, signal) {
  const post = await fetch(`${host}/call/tryon`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: payload }),
    signal,
  });
  if (!post.ok) {
    const detail = await post.text().catch(() => '');
    throw new Error(`cola HTTP ${post.status}${shortDetail(detail)}`);
  }
  const { event_id: eventId } = await post.json().catch(() => ({}));
  if (!eventId) throw new Error('el Space no devolvió event_id');

  const stream = await fetch(`${host}/call/tryon/${eventId}`, {
    headers: { Accept: 'text/event-stream' },
    signal,
  });
  if (!stream.ok || !stream.body) throw new Error(`stream HTTP ${stream.status}`);

  const reader = stream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let event = '';
  let dataLines = [];

  const finish = () => {
    const raw = dataLines.join('\n');
    const parsed = parseJson(raw);
    const data = Array.isArray(parsed) ? parsed : parsed?.data;
    return Array.isArray(data) ? data : null;
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, '');
      buffer = buffer.slice(newline + 1);

      if (line === '') {
        if (event === 'complete') {
          const data = finish();
          if (data) return data;
        } else if (event === 'error') {
          throw new Error(errorText(dataLines.join('\n')));
        }
        event = '';
        dataLines = [];
        continue;
      }
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
  }
  throw new Error('la cola terminó sin resultado');
}

/** Descarga la imagen generada (Gradio la expone como objeto {url, path}). */
async function downloadResult(host, output, signal) {
  const ref = typeof output === 'string' ? output : (output?.url || output?.path);
  if (!ref) throw new Error('la salida no trae imagen');
  const url = /^https?:\/\//i.test(ref) ? ref : `${host}/file=${encodeURIComponent(ref)}`;
  const { buffer, mime } = await fetchBuffer(url, { signal, maxBytes: MAX_RESULT_BYTES, timeoutMs: 30_000 });
  return toDataUrl(buffer, mime);
}

function describeGarment(garment) {
  const text = [garment?.name, garment?.category, garment?.description]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(', ');
  // IDM-VTON construye "model is wearing <texto>"; sin texto usa una prenda genérica.
  return (text || 'upper body garment').slice(0, 200);
}

function friendlyError(err) {
  const msg = String(err?.message || err || '').replace(/\s+/g, ' ').trim();
  if (err?.name === 'AbortError' || /aborted|timeout|The operation was aborted/i.test(msg)) {
    return 'El probador tardó más de lo permitido. La cola gratuita está lenta; vuelve a intentarlo en un momento.';
  }
  if (/quota|exceeded|gpu limit|too many requests/i.test(msg)) {
    return 'La cuota gratuita de GPU del probador está agotada por ahora. Prueba más tarde o usa otra foto.';
  }
  if (/queue|busy|saturated|429/i.test(msg)) {
    return 'El probador está saturado en este momento. Espera unos segundos y vuelve a intentarlo.';
  }
  if (/404|not found/i.test(msg)) {
    return `El Space de IDM-VTON no responde (${msg}). Revisa IDM_VTON_SPACE / IDM_VTON_URL.`;
  }
  return `No se pudo generar la prueba virtual: ${msg}`;
}

/**
 * Genera la prueba virtual con IDM-VTON.
 * @param {{person: {buffer: Buffer, mime: string}, garment: object, signal?: AbortSignal}} p
 * @returns {Promise<{ok: true, image: string, latencyMs: number, engine: string, space: string, garmentSource: string, steps: number} | {ok: false, error: string}>}
 */
export async function generateIdmVton({ person, garment, signal } = {}) {
  const t0 = Date.now();
  const host = spaceUrl();

  if (!person?.buffer?.length) return { ok: false, error: 'Falta la foto de la persona' };

  const resolved = await resolveGarmentForTryOn(garment, { signal });
  if (resolved.error) return { ok: false, error: resolved.error };

  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), Math.max(30_000, Number(config.idmVtonTimeoutMs) || 180_000));

  try {
    const personFile = await uploadFile(host, person.buffer, person.mime || 'image/jpeg', 'persona.jpg', ctrl.signal);
    const garmentFile = await uploadFile(host, Buffer.from(resolved.dataUrl.split(',')[1], 'base64'), resolved.mime, 'prenda.jpg', ctrl.signal);

    const data = await callTryon(host, [
      { background: personFile, layers: [], composite: null },
      garmentFile,
      describeGarment(garment),
      true,   // máscara automática (densepose + parsing)
      true,   // recorte 3:4 y reencaje en la foto original
      config.idmVtonSteps,
      42,     // semilla fija: misma foto + prenda → mismo resultado
    ], ctrl.signal);

    const image = await downloadResult(host, data[0], ctrl.signal);
    return {
      ok: true,
      image,
      latencyMs: Date.now() - t0,
      engine: 'IDM-VTON',
      space: config.idmVtonSpace,
      garmentSource: resolved.source,
      steps: config.idmVtonSteps,
    };
  } catch (err) {
    const message = friendlyError(err);
    console.warn('[idm-vton]', err?.message || err);
    return { ok: false, error: message };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

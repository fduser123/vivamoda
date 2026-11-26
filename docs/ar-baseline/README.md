# Baseline AR — Fase 0

Fecha: 2026-11-17
Commit: `1fea422a06bc6ee72f0dbd43f99a296de5d58027` (185 archivos con cambios sin commitear)
Entorno: Node v24.21.0 · Linux · PostgreSQL local

Este documento es la línea base contra la que se medirá la Fase 1 (oclusión). Sin él
no se puede afirmar "Fase 2 mejora X % sobre Fase 0".

## Smoke test

```
ℹ tests 7 · pass 7 · fail 0 · duration_ms 2354
```

Ojo con el recuento: `test/smoke.mjs` define **7** subtests, no 6. Los nombres y sus
tiempos en caliente:

| Test | Tiempo |
|---|---|
| salud y cabeceras de seguridad | 37,1 ms |
| CORS solo abre el origen declarado | 6,8 ms |
| registro y catálogo | 74,3 ms |
| carrito: alta, cambio y baja | 25,6 ms |
| validación, moderación y rutas internas | 76,0 ms |
| documentación OpenAPI | 1,9 ms |
| **total** | **225 ms** |

## Deuda técnica: el test de 7,8 s

El test `validación, moderación y rutas internas` llegó a tardar 7,8 s en el entorno
del autor y 2,17 s aquí tras el arranque. **No es un test de humo: hace una llamada de
red real.**

Desglose medido (curl, servidor recién arrancado):

| Petición | Tiempo |
|---|---|
| `POST /api/ai/chat` con `{message: 123}` | 1 ms (400, validación) |
| `POST /api/ai/chat` con inyección de prompt | 1 ms (400, moderación) |
| `GET /api/ai/stats` anónimo | 0,7 ms (403) |
| `POST /api/auth/login` admin | 67 ms |
| **`GET /api/ai/stats` como admin** | **2.000 ms** la primera vez · 5 ms después |
| `POST /api/ai/chat` en frío, 3 intentos | 7,6 / 1,6 / 1,0 ms |

La causa está localizada:

- `src/routes/ai.js:354` → `engine: await engineState()`
- `src/routes/ai.js:23` → `engineState()` llama a `llmStatus()`
- `src/services/llm.js:39` → `llmStatus()` hace un **ping HTTP real** al proveedor con
  `timeoutMs: 12_000` (`callChat`), y lo cachea 60 s en `engineCache`.

En local hay `DEEPSEEK_API_KEY` en `.env`, así que `llmProvider()` devuelve un
proveedor y el ping sale a la red hasta fallar (~2 s). En CI no hay clave y
`USE_LOCAL_AI=true`, por eso allí `llmProvider()` es `null`, `llmStatus()` retorna al
instante y el test vuela.

Consecuencias que hay que tener anotadas:

1. El tiempo del smoke depende de la red y del estado de la clave: en una red que
   *cuelga* en vez de rechazar, el test puede llegar a los 12 s.
2. Es candidato a flaky en CI si algún día se añade la clave al job.
3. Mitigación posible (no aplicada): `llmStatus()` con caché persistente y ping
   opcional, o que el subtest de stats no exija el estado del motor. La alternativa
   barata es ejecutar el smoke local con `USE_LOCAL_AI=true`.

## Fix pre-existente aplicado

`CORS_ORIGINS` no estaba definida en `backend/.env` pero CI sí la seteaba
(`.github/workflows/ci.yml:44`), así que el test "solo abre el origen declarado"
fallaba en local y pasaba en CI.

- `backend/.env` → añadida `CORS_ORIGINS=http://localhost:5173,http://allowed.test`
- `backend/.env.example` → línea 11 documentada y **descomentada**, con referencia al
  test y a CI, para que un clon nuevo no repita el fallo.
- `render.yaml` → verificado que **no** la tenía; añadida como `sync: false` con
  comentario. Se usó `sync: false` en vez de un dominio de ejemplo porque un valor
  falso en el repo no salta a la vista y bloquearía el origen real.
- `deploy/docker-compose.prod.yml` → **también le falta** (bloque `environment` del
  servicio `backend`, líneas 45-55). Pendiente de decisión: mismo argumento que
  Render. Si se añade, sería:

  ```yaml
        CORS_ORIGINS: ${CORS_ORIGINS:-}
  ```

Verificación empírica con el servidor real:

```
Origin: http://allowed.test   → 200 + Access-Control-Allow-Origin: http://allowed.test
Origin: https://evil.example  → 200 sin cabecera   (la comprobación negativa sigue viva)
OPTIONS preflight permitido   → 204
```

### Trampa de entorno encontrada

El runner de esta sesión exporta `PORT=0` en el entorno y `dotenv` **no pisa** variables
ya existentes, así que `npm run dev` arrancó escuchando en un puerto efímero
(`http://localhost:0` en el banner). Hay que arrancar el servidor explícitamente:

```bash
cd backend && PORT=3000 npm run dev
```

## Bloque B — rutas AR

Las cinco rutas del checklist (`/ar-cuerpo.html`, `/ar-medidas.html`,
`/ar-probador.html`, `/ar-torso-test.html`, `/ar-vitrina.html`) **no existen: dan 404**.
Las páginas reales son dos y no viven en `public/`:

| Ruta | Estado | Servida por |
|---|---|---|
| `http://localhost:3000/lente-ar/` | **200** | `backend/src/server.js:116` (`express.static` sobre `ar-lens/`) |
| `ar-lens/index.html` | 200 | idem |
| `ar-probador-2d/index.html` | no servida por el backend | solo su propio servidor; no hay montaje estático |

Comprobación real ejecutada:

```bash
for p in lente-ar/ lente-ar/index.html; do
  curl -s -o /dev/null -w "%{http_code} /$p\n" "http://127.0.0.1:3000/$p"
done
# 200 /lente-ar/
# 200 /lente-ar/index.html
```

## Bloque C — probador aislado

```bash
cd ar-lens && PORT=3200 node servidor.js
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3200/   # 200
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3200/index.html  # 200
```

Levantado y verificado: escucha en `127.0.0.1:3200`, pid 357122.

## Bloque D — verificación manual en navegador

**No ejecutado.** Requiere cámara y el perfil de navegador de esta sesión la tiene
denegada (`navigator.permissions` → `denied`), así que no se pueden capturar los
filtros ni los chips. Pendiente de hacer a mano:

- [ ] `/lente-ar/` carga y pide cámara
- [ ] Modo Cara: 5 filtros funcionan
- [ ] Modo Ropa: 11 chips funcionan
- [ ] Captura PNG funciona
- [ ] Captura WebM 8 s funciona

## Bloque E — FPS baseline

**No medido.** El bucle de `lente.js` retorna antes de dibujar si no hay fuente
(cámara o retrato), así que un FPS medido sin cámara no representa nada. Hay que
tomarlo en el equipo del usuario con cámara activa, con el snippet de
`requestAnimationFrame` del checklist, y anotar también si el modelo de profundidad
está cargado o no (añade ~340 ms cada 320 ms si está activo).

## Screenshots

Ninguno: dependen del Bloque D.

## Limitaciones conocidas de Fase 0

1. **AR sin oclusión por defecto.** La oclusión por profundidad existe
   (`ar-lens/profundo.js`, DA V2 a 192 px) pero el modelo pesa 95 MB y añade ~340 ms
   por mapa; es lo que aborda la Fase 1 con una heurística basada en MediaPipe.
2. **La máscara de segmentación no se persiste.** Se consume en el mismo fotograma
   (`lente.js:1480-1481` → `Prenda2D.medir`), y solo se pide para los filtros
   `moldeable` y `polo`.
3. **El smoke test depende de la red** por el ping de `llmStatus()` (ver arriba).
4. **`deploy/docker-compose.prod.yml` sin `CORS_ORIGINS`**, igual que estaba Render.
5. La precisión del modelo de profundidad a 192 px es AbsRel 0,1163 en NYUv2, frente a
   0,0829 a 392 px: la velocidad del navegador se paga en precisión.

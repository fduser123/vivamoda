# Iteración de endurecimiento, CI y evaluación

> 28-10-2026 · versión extendida del Anexo H del informe (v1.2). El Anexo G
> conserva el diagnóstico y las mediciones de la primera iteración; este
> documento registra los cambios posteriores y sus resultados reproducibles.

## 1. Qué se corrigió

### 1.1 Cabeceras y CORS

Antes, `app.use(cors())` enviaba `Access-Control-Allow-Origin: *` a cualquier
origen y no había CSP. Ahora:

- `backend/src/middleware/security.js` aplica Helmet a toda la aplicación,
  incluidas las páginas HTML y los modelos 3D.
- La CSP permite los CDN que el proyecto ya usaba (Tailwind, Three.js,
  Swagger, MediaPipe, Google Fonts) pero bloquea scripts de orígenes no
  declarados, iframes de terceros y objetos embebidos.
- `Cross-Origin-Resource-Policy` queda en `cross-origin` para que Quick Look y
  Scene Viewer sigan descargando los GLB/USDZ.
- `connect-src` incluye `blob:` **a propósito**: three.js envuelve las texturas
  embebidas de un `.glb` en un `Blob` y las pide con `fetch`, así que sin esa
  entrada la tienda VR fallaba con «TypeError: Failed to fetch» al cargar
  `/models/mk-it.glb` y caía a la base procedural con el modelo intacto en
  disco. Se detectó revisando la consola del navegador, no el servidor: el
  archivo se servia con 200 y `model/gltf-binary`.
- CORS solo abre los orígenes de `CORS_ORIGINS`; el frontend servido por el
  mismo backend no necesita ninguno. Las peticiones sin `Origin` (curl, health
  checks) no se ven afectadas.
- `X-Powered-By` se elimina, `X-Frame-Options` pasa a `DENY` y HSTS solo se
  activa con `NODE_ENV=production`.
- `/api/docs` exige Bearer de admin en producción (`DOCS_REQUIRE_ADMIN`),
  porque el contrato describe rutas internas. En desarrollo sigue abierto.

Verificación ejecutada:

```bash
curl -sS -D - -o /dev/null -H 'Origin: http://allowed.test' \
  http://127.0.0.1:3101/api/health
```

Resultado: `Access-Control-Allow-Origin: http://allowed.test`, CSP con
`default-src 'self'` y `frame-ancestors 'none'`, sin `X-Powered-By`. Un origen
ajeno no recibe `Access-Control-Allow-Origin`. `/api/docs/openapi.json`
responde 401 sin token en producción y 200 con un Bearer de admin.

### 1.2 Integración continua

`.github/workflows/ci.yml` levanta PostgreSQL con pgvector y ejecuta:

1. `npm ci` en `backend/`.
2. `node --check` sobre `src`, `public/js`, `ai` y `test`.
3. `npm run ai:eval:check` (estructura del gold set, sin base ni sidecar).
4. Arranque real de la API y `npm run test:smoke`.

Las pruebas de humo (`backend/test/smoke.mjs`) cubren salud, cabeceras, CORS,
registro, catálogo, alta/cambio/baja del carrito, validación Zod, moderación,
rutas internas de admin y OpenAPI. Son 7 pruebas y no necesitan el sidecar ni
un proveedor LLM.

También se añadió `.nvmrc` con Node 22, la misma versión que usa el CI.

### 1.3 Gold set de 200 consultas

- `backend/ai/eval/generar_gold_set.mjs` genera **200 consultas** desde
  `product_ai_attrs`, combinando tipo de prenda, color y ocasión. Solo usa
  productos activos con embedding y reparte las consultas por tipo de prenda.
- `esperados` guarda hasta 8 SKU deterministas por consulta para que
  Recall@10 siga siendo interpretable.
- `backend/ai/eval/validar_gold_set.mjs` comprueba IDs y textos únicos, SKU
  válidos, mínimo de 200 consultas y trazabilidad de atributos.
- La migración `004_fix_attr_typos.sql` corrige `jjoya` → `joya`, un typo que
  el gold set dejó visible y que generaba consultas imposibles.

Medición con el sidecar real (`npm run ai:eval`) y el modelo base:

| Métrica | 9 consultas (Anexo G) | 200 consultas (esta iteración) |
|---|---:|---:|
| Recall@10 | 90,4 % | **90,8 %** |
| MRR | 0,944 | **0,737** |
| Acierto (al menos un relevante) | 100 % | **93,5 %** |

El MRR baja porque el conjunto nuevo incluye consultas de todas las categorías,
no solo las nueve originales; no es una regresión del mismo conjunto. La
evaluación completa sigue siendo manual porque necesita el sidecar de
FashionCLIP; el CI valida la estructura del gold set, no la recuperación.

## 2. Comandos de reproducción

```bash
cd backend
npm ci
npm run ai:eval:check

# API + pruebas de humo (con PostgreSQL y CORS de prueba)
NODE_ENV=test PORT=3101 CORS_ORIGINS=http://allowed.test \
  JOBS_WORKER=false npm start &
BASE_URL=http://127.0.0.1:3101 npm run test:smoke

# Regenerar y evaluar el gold set (requiere base y sidecar)
npm run ai:gold
npm run ai:eval
```

En una base limpia, el arranque aplica 4 migraciones y deja 29 productos de
semilla. Las pruebas de humo pasan en ese escenario (7/7).

## 3. Brechas que siguen abiertas

- **Ragas/LLM-judge:** el gold set ya tiene 200 consultas, pero la evaluación
  de fidelidad generativa requiere un juez y no se ejecuta en CI.
- **Zod/OpenAPI del resto de la API:** la cobertura sigue concentrada en IA y
  cola; catálogo, POS y administración no tienen esquemas declarativos.
- **Réplica del worker y del sidecar:** `SKIP LOCKED` lo permite, pero no se
  probó con dos procesos ni con caída a mitad de un trabajo.
- **MLflow/DVC y rollback automatizado:** el registro de modelos es aún
  artesanal (`model_runs` + JSON versionados).
- **Carrito dedicado:** la API y el carrito de la tienda VR funcionan; la ruta
  `/carrito` sigue siendo una página de “módulo en construcción”.

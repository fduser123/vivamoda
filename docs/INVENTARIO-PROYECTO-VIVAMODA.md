# VivaModa · Inventario técnico del proyecto

Documento de referencia con **todo lo que compone el repositorio**: arquitectura,
código, base de datos, frontends, módulos de realidad aumentada, IA entrenada,
datos, librerías con versión, programas externos, pruebas, despliegue y
limitaciones conocidas.

> Ruta del proyecto: `proyecto 1/` (backend, frontends, AR, deploy).
> Este inventario describe el estado del árbol de trabajo, no un release concreto.

---

## 1. Qué es

Plataforma omnicanal de moda con tres piezas que se comunican por HTTP:

1. **Tienda y back office** — catálogo, carrito, pedidos, POS, almacén, panel de
   administración y demanda, servidos por una API REST en Node/Express sobre
   PostgreSQL 16 con `pgvector`.
2. **Asistentes de IA** — estilista conversacional con RAG, búsqueda visual por
   imagen, generación de imágenes de probador (FLUX), previsión de demanda y
   agentes de administración.
3. **Realidad aumentada en el navegador** — probador de prendas y accesorios
   con modelos de MediaPipe y canvas 2D/WebGL, sin backend y sin enviar vídeo.

Todo el procesamiento de cámara ocurre en la pestaña; el backend solo sirve
estáticos y API.

---

## 2. Cifras clave

| Métrica | Valor |
|---|---|
| Rutas de API (endpoints) | 89 en 13 routers |
| Líneas en `backend/src` | 12.081 (JS) |
| Líneas en `backend/public/js` | 17.770 (JS) |
| Líneas en `ar-lens` | 4.312 (JS/CSS/HTML) |
| Pantallas frontend (mockups) | 15 |
| Páginas AR servidas por el backend | 5 |
| Tablas en PostgreSQL | 17 |
| Migraciones | 5 |
| Scripts de IA (`backend/ai`) | 20 (`.py` + `.mjs`) |
| Productos en catálogo | 353 SKU |
| Imágenes de catálogo | 608 |
| Modelos 3D `.glb` | 381 |
| Documentos `.md` en `docs/` | 24 |
| Pruebas automatizadas | 1 smoke test + validaciones de IA + CI |

---

## 3. Requisitos y arranque

### Requisitos

| Componente | Versión | Nota |
|---|---|---|
| Node.js | ≥ 18 (probado con 24.21.0) | `.nvmrc` fija 22; Render usa 20 |
| npm | incluido con Node | — |
| Docker | 29.1.3 | solo para PostgreSQL local |
| PostgreSQL | 16 + pgvector | imagen `pgvector/pgvector:pg16` |
| Python | 3.14.7 en `backend/ai/.venv` | IA y modelos |
| Blender | 4.0.2 | generación de modelos 3D |
| pdflatex | TeX Live del sistema | informes en LaTeX |

`ffmpeg` y el cliente `psql` **no** están instalados en esta máquina.

### Arranque

```bash
cd backend
npm install
npm run db:up          # docker compose up -d  (PostgreSQL + pgvector)
npm run seed           # datos demo
npm run dev            # API en http://localhost:3000
```

Comandos relevantes de `backend/package.json`:

| Script | Qué hace |
|---|---|
| `dev` / `start` | servidor Express (watch / normal) |
| `db:up` / `db:down` | PostgreSQL en Docker |
| `seed` / `seed:external` | datos demo |
| `ai:setup` | crea el venv de IA |
| `ai:embed` | sirve embeddings FashionCLIP |
| `ai:embeddings` | precalcula embeddings del catálogo |
| `ai:attrs` | extrae atributos de prenda por visión |
| `ai:finetune` | fine-tuning de la torre de texto |
| `ai:twotower` | recomendador de dos torres |
| `ai:eval`, `ai:gold`, `ai:validar` | evaluación y gold set |
| `models:3d` | exporta y genera `.glb` con Blender |
| `jobs:worker` | worker de la cola de trabajos |
| `test:smoke` | prueba de humo de la API |

---

## 4. Arquitectura

```
                        ┌───────────────────────────────┐
   navegador ──────────▶│  Node/Express (backend/src)   │
   · 15 mockups         │  · estáticos + 89 endpoints   │
   · ar-lens (cámara)   │  · JWT, roles, rate limit     │
                        └───┬───────────┬───────────┬───┘
                            │           │           │
              SQL+pgvector  │           │ HTTP      │ HTTPS
                            ▼           ▼           ▼
                     ┌──────────┐  ┌──────────┐  ┌──────────────┐
                     │PostgreSQL│  │ sidecar  │  │ proveedores  │
                     │ 16 + vec │  │FashionCLIP│ │ LLM + FLUX  │
                     └──────────┘  └──────────┘  └──────────────┘
                            ▲
                     ┌──────┴───────┐
                     │ cola jobs    │  sales.sync · events.simulate
                     │ (in-process) │  sidecar.probe · informes
                     └──────────────┘
```

Capas:

| Capa | Carpeta | Responsabilidad |
|---|---|---|
| Entrada HTTP | `backend/src/server.js` | Express, CORS, CSP, estáticos, rutas de página |
| Rutas | `backend/src/routes/` | 13 routers, validación Zod |
| Middleware | `backend/src/middleware/` | JWT/roles, seguridad, validación, cuota de IA |
| Servicios | `backend/src/services/` | 21 módulos de dominio e IA |
| Persistencia | `backend/src/db.js` + `schema.sql` | pool `pg`, esquema autoaplicado |
| Trabajos | `backend/src/jobs/` | cola en proceso, worker, handlers |
| IA/modelos | `backend/ai/` | scripts Python y artefactos |
| Presentación | `backend/public/`, `frontends/` | pantallas y wiring |
| AR | `ar-lens/`, `ar-probador-2d/`, `backend/public/js/pages/vr-store/ar/` | probador en navegador |

---

## 5. Backend

### 5.1 Endpoints por router

| Router | Prefijo | Endpoints |
|---|---|---|
| `auth.js` | `/api/auth` | 4 |
| `catalog.js` | `/api` | 6 |
| `cart.js` | `/api/cart` | 4 |
| `orders.js` | `/api/orders` | 3 |
| `pos.js` | `/api/pos` | 7 |
| `admin.js` | `/api/admin` | 6 |
| `ai.js` | `/api/ai` | 11 |
| `style-rag.js` | `/api/ai` | 3 |
| `demand.js` | `/api/demand` | 9 |
| `admin-ia.js` | `/api/admin/ia` | 13 |
| `admin-ai.js` | `/api/admin` | 9 |
| `vr.js` | `/api/vr` | 12 |
| `docs.js` | `/api/docs` | 2 |

Además: `GET /api/health`, redirección `/lente-ar` → `/lente-ar/` y montaje
estático de `ar-lens/` en `/lente-ar`.

### 5.2 Middleware

| Archivo | Función |
|---|---|
| `auth.js` | JWT, roles `client` · `staff` · `admin` |
| `security.js` | cabeceras (helmet), CORS, CSP |
| `validate.js` | validación de payloads con Zod |
| `ai-guard.js` | límite de tasa y presupuesto de IA |

### 5.3 Servicios

| Área | Archivos |
|---|---|
| Catálogo y productos | `products.js`, `colors.js`, `currency.js` |
| LLM y proveedores | `llm.js`, `llm-provider.js`, `chat-context.js`, `memory.js` |
| Estilismo | `stylist.js`, `style-assistant.js`, `vision-stylist.js`, `recommender.js` |
| Búsqueda y vectores | `vector-search.js` |
| Visión e imagen | `imagegen.js`, `idm-vton.js`, `image-input.js` |
| Administración | `admin-ai.js`, `ai-admin.js`, `strategic-advisor.js` |
| Soporte | `moderation.js`, `translator.js`, `websearch.js` |

### 5.4 Cola de trabajos

`jobs/kinds.js` declara los tipos admitidos (cada uno con etiqueta, descripción,
si necesita Python y duración estimada), `queue.js` los encola, `worker.js` los
ejecuta y `handlers.js` contiene la lógica. Incluye `sales.sync`
(recalcula ventas desde pedidos pagados), `events.simulate` (genera eventos
sintéticos marcados `source=synthetic`) y `sidecar.probe` (comprueba `/health`
del servicio de embeddings).

### 5.5 Seguridad

- Contraseñas con `bcryptjs`; sesiones con `jsonwebtoken`.
- `helmet` + CORS con lista de orígenes permitida.
- Validación de entrada con `zod` en los routers que la tienen.
- Límite de cuerpo JSON de 1 MB salvo rutas de imagen, que suben el límite.
- Cuota y presupuesto por usuario en las rutas de IA.

---

## 6. Base de datos

PostgreSQL 16 con la extensión **pgvector** (embeddings de FashionCLIP en la
misma base, sin servicio vectorial aparte).

### Tablas (`backend/src/schema.sql`)

| Grupo | Tablas |
|---|---|
| Comercio | `stores`, `users`, `products`, `product_images`, `product_variants`, `inventory` |
| Ventas | `orders`, `order_items`, `carts`, `cart_items`, `wishlists` |
| IA | `ai_sessions`, `vr_user_prefs`, `ai_memory`, `ai_events`, `ai_web_cache`, `ai_usage` |

### Migraciones (`backend/db/migrations`)

| Archivo | Contenido |
|---|---|
| `001_ai_core.sql` | núcleo de IA y `vector` |
| `002_data_provenance.sql` | trazabilidad del origen de datos |
| `003_ai_jobs.sql` | cola de trabajos |
| `004_fix_attr_typos.sql` | corrección de atributos |
| `005_user_measurements.sql` | medidas de usuario |

El esquema se aplica al arrancar el servidor; los datos demo se cargan con
`npm run seed`.

---

## 7. Frontends

15 pantallas en `frontends/<nombre>/code.html`, servidas por el backend con sus
scripts reales en `backend/public/js/pages/`:

| Pantalla | Ruta | JS |
|---|---|---|
| Catálogo | `/catalogo-de-productos` | `catalogo.js` |
| Detalle + estilista | `/detalle-de-producto` | `detalle.js` |
| Hub de agentes IA | `/hub-agente-ia` | `hub.js` |
| Acceso y registro | `/iniciar-sesion`, `/registro` | `login.js` |
| POS y pedidos | `/pedidos-y-pos` | `pos.js` |
| Almacén y ventas | `/panel-de-almacen-y-ventas` | `admin.js` |
| Demanda | — | `admin-demanda.js` |
| Carrito | — | `carrito.js` |
| Asesor de estilo | — | `asesor-estilo.js`, `asesor.js` |
| Generador de imágenes | — | `generador.js` |
| Guía de producto | — | `guia.js` |
| Simulador de tienda | — | `simulador.js` |
| Ambientes | — | `ambientes.js` |
| Ver en tu espacio | — | `espacio.js` |
| Tienda VR | — | `vr-store/` |

Diseño: `backend/public/css/common.css` define la paleta (primario `#b60055`,
secundario `#4b41e1`) y la tipografía usada por tienda y AR.

---

## 8. Realidad aumentada

### 8.1 `ar-lens/` — probador completo (4.312 líneas)

Servido en `/lente-ar/` por el backend, o de forma independiente con
`ar-lens/servidor.js` (estático de 63 líneas, puerto 3200).

| Archivo | Líneas | Papel |
|---|---|---|
| `lente.js` | 2.150 | detección, métricas del cuerpo, dibujo de lentes y prendas, cámara, captura |
| `prenda2d.js` | 658 | prendas 2D deformables por máscara de segmentación |
| `prenda3d.js` | 593 | rig de 13 huesos para prendas `.glb` |
| `accesorio3d.js` | 195 | colocación de gafas y collares sobre el rostro |
| `lente.css` | 539 | estilos |
| `index.html` | 114 | estructura |
| `servidor.js` | 63 | servidor estático local |

**Modelos de visión** (MediaPipe Tasks Vision `0.10.14`, CDN jsdelivr):

| Modelo | Puntos | Uso |
|---|---|---|
| FaceLandmarker | 478 + blendshapes | lentes y accesorios |
| PoseLandmarker (lite) | 33 + máscara de segmentación | prendas y silueta |

**Modos**: Cara (5 filtros: sin filtro, visor neón, gafas 3D, gafas clásicas,
collar) y Ropa (11 chips: camiseta, camiseta 3D, básica, top, chaqueta,
vestido, conjunto, moldeable 2D, polo, vestido, sin prenda).

**Modelos 3D propios** en `ar-lens/modelos/`: `gafas-sol.glb`,
`gafas-clasicas.glb`, `collar-oro.glb`.

**Salidas**: foto PNG y clip WebM de 8 s con `canvas.captureStream`; atajos
`1`–`5`, `1`–`8`, `F` y `G`. Nada sale de la pestaña.

**Límites declarados**: sin oclusión (un brazo delante del torso no tapa la
tela) y sin simulación de tela (los pliegues son trazos fijos).

### 8.2 `ar-probador-2d/`

Una sola página (`index.html`, 151 líneas): prototipo mínimo del probador 2D.

### 8.3 Páginas AR del backend

`backend/public/ar-cuerpo.html`, `ar-medidas.html`, `ar-probador.html`,
`ar-torso-test.html`, `ar-vitrina.html`, con su lógica en
`backend/public/js/pages/vr-store/ar/`: `camara.js`, `capacidades.js`,
`cuerpo.js`, `espejo.js`, `medidas.js`, `prenda.js`, `quicklook.js`,
`sesion.js`, `ui.js`.

---

## 9. Inteligencia artificial

### 9.1 Modelos entrenados y artefactos

| Artefacto | Qué es | Métricas registradas |
|---|---|---|
| `ai/models/text-finetuned.pt` | torre de texto FashionCLIP ajustada (150 tensores de texto, 512 d) | recall 0,928→0,870; MRR 0,944→1,000 |
| `ai/models/text-finetuned.json` | métricas e hiperparámetros | 334 productos, 3 épocas, lr 5e-6 |
| `ai/models/reranker-finetuned/` | cross-encoder de re-ranking (M6) | nDCG@10 val 0,9964→0,9967 |
| `ai/models/reranker.json`, `reranker-dataset.json` | metadatos y 632 pares (524/108) | 158 productos, 3 épocas, lr 2e-5 |
| `ai/models/two_tower.pt` | recomendador de dos torres (multimodal) | recall@10 0,34 · nDCG@10 0,198 |
| `ai/models/two_tower_items.json`, `two_tower_user.json` | catálogo y usuarios del two-tower | 334 productos, 430 usuarios |
| `ai/models/depth-dav2/profundidad-cuerpo.png` | mapa de profundidad de la foto del AR (los pesos viven en la caché de Hugging Face) | 0,55 s/imagen en CPU, 24,8 M params, Apache 2.0 |
| `ai/models/depth-dav2-finetuned/` | fine-tune del cuello y la cabeza | AbsRel 0,0829→0,0727 |
| `ai/models/depth-dav2-finetuned/dav2-finetune.json` | hiperparámetros y métricas | 60 pares NYUv2, 8 épocas |
| `ai/models/depth-dav2-video/` | adaptación al vídeo del usuario por destilación (no adoptada) | acuerdo con el profesor 0,0220→0,0220 · NYUv2 0,1163→0,1156 · `adoptar: false` |
| `ai/datos/depth/nyu-ampliado/` | NYUv2 completo descargado en streaming (7.939 pares `.h5`, 16 GB) | mismo esquema que `nuy/`; 654 validación + 7.285 entrenamiento |
| `ai/models/depth-dav2-ampliado-lr1e6/` | fine-tune con el dataset ampliado, mejor configuración | lr 1e-6, 400 pasos, 192 px · AbsRel 0,1068→0,0998 · δ1 0,897→0,9035 · `adoptar: true` |

### 9.2 Scripts (`backend/ai/`)

| Script | Función |
|---|---|
| `embed_server.py` | sidecar HTTP de embeddings FashionCLIP |
| `build_embeddings.py` | precalcula embeddings del catálogo |
| `extract_attrs.py` | atributos de prenda por visión (LLM sobre la foto) |
| `features.py` | ingeniería de variables |
| `finetune_text.py` | fine-tuning de la torre de texto |
| `train_reranker.py` | entrenamiento del cross-encoder |
| `train_two_tower.py` | entrenamiento del recomendador de dos torres |
| `train_two_stage.py` | modelo de dos etapas |
| `inventory.py`, `new_products.py`, `synthetic_sales.py`, `pedidos_sinteticos.py` | generación y simulación de datos |
| `drift_y_futuro.py` | deriva de datos y escenarios |
| `informe_fase4.py` | informe de resultados |
| `probar_modelos_texto.py` | pruebas de los modelos de texto |
| `probar_dav2.py` | descarga e inferencia de profundidad |
| `entrenar_dav2.py` | fine-tune de profundidad |
| `evaluar_rag.mjs`, `validar_fase1.mjs`, `eval/*.mjs` | evaluación del RAG y gold set |

Datos de entrenamiento recientes en `backend/ai/datos/depth/nuy/` (60 pares
`.h5` imagen + profundidad, 48 MB).

### 9.3 Proveedores externos de IA

| Proveedor | Uso | Configuración |
|---|---|---|
| DeepSeek (`api.deepseek.com`) | chat, atributos, informes | `DEEPSEEK_API_KEY` |
| OpenRouter | LLM alternativo | `OPENROUTER_API_KEY` |
| Google Gemini (`generativelanguage…/openai`) | LLM compatible OpenAI | `GEMINI_API_KEY` |
| Cloudflare Workers AI | `FLUX.1-schnell` para imágenes de probador | cuenta + token |
| Sidecar propio | embeddings FashionCLIP | `EMBED_SERVICE_URL` |

Todas las claves viven en `backend/.env` (no versionado). `.env.example` solo
declara `PORT`, `NODE_ENV`, `DATABASE_URL` y `JWT_SECRET`.

---

## 10. Datos y assets

| Ruta | Contenido | Tamaño |
|---|---|---|
| `backend/public/img/` | 608 imágenes de catálogo | 135 MB (`img/ext`) |
| `backend/public/models/` | 381 modelos `.glb` generados y de terceros | — |
| `datasets/camisetas-varones/` | 222 archivos, vistas `frente` y `tres-cuartos` | 65 MB |
| `datasets/polo-video/` | material de vídeo del polo | — |
| `assets/` | logo, avatar del gerente, sistema de diseño, modelos 3D | — |
| `downloads/` | material de referencia de terceros | — |
| `polo-comportamiento humano.mp4` | vídeo de referencia | — |

Créditos y licencias de los modelos 3D en
`backend/public/models/ATTRIBUTIONS.md` y en `ar-lens/README.md`.

---

## 11. Librerías

### Backend (Node)

| Paquete | Versión | Para qué |
|---|---|---|
| `express` | 4.19.2 | servidor HTTP |
| `pg` | 8.12.0 | cliente PostgreSQL |
| `jsonwebtoken` | 9.0.2 | sesiones JWT |
| `bcryptjs` | 2.4.3 | hash de contraseñas |
| `zod` | 4.6.7 | validación de esquemas |
| `helmet` | 8.3.0 | cabeceras de seguridad |
| `cors` | 2.8.5 | CORS |
| `dotenv` | 16.4.5 | variables de entorno |
| `qrcode` | 1.5.4 | códigos QR de pedidos |

### IA (Python, `backend/ai/.venv`)

| Paquete | Versión | Para qué |
|---|---|---|
| `torch` | 2.14.1+cpu | tensores y entrenamiento |
| `transformers` | 5.23.0 | Depth Anything V2, procesadores |
| `sentence-transformers` | 6.3.0 | cross-encoder |
| `open_clip` | — | FashionCLIP (imagen y texto) |
| `datasets` | 5.2.0 | carga de datos |
| `accelerate` | 1.15.0 | ejecución de modelos |
| `safetensors` | 0.8.0 | pesos |
| `h5py` | añadido | lectura de NYUv2 |
| `PIL`, `numpy` | 12.3.0 / 2.5.3 | imagen y cálculo |

### Navegador

| Recurso | Versión | Dónde |
|---|---|---|
| `@mediapipe/tasks-vision` | 0.10.14 | jsdelivr |
| `three` + `GLTFLoader` | r128 | jsdelivr (solo prendas 3D) |
| `onnxruntime-web` | — | en `pruebas-repos/softwear` |

### Herramientas de documentación

- `docs/.venv-doc` para los generadores en Python.
- `docs/herramientas/informe_v12_a_latex.py` convierte el informe Markdown a
  LaTeX y lo compila con `pdflatex`.
- Salidas en `docs/informes/latex*/`.

---

## 12. Programas externos

| Programa | Versión | Uso en el proyecto |
|---|---|---|
| Node.js | 24.21.0 | backend, scripts, jobs |
| Docker | 29.1.3 | PostgreSQL local y despliegue |
| PostgreSQL | 16 + pgvector | base de datos |
| Blender | 4.0.2 | `npm run models:3d` genera los `.glb` |
| Python | 3.14.7 | IA y herramientas |
| pdflatex | TeX Live | informes |
| Git | sistema | control de versiones |

No instalados: `ffmpeg`, `psql`.

---

## 13. Pruebas y CI

| Pieza | Qué cubre |
|---|---|
| `backend/test/smoke.mjs` | humo de la API (`npm run test:smoke`) |
| `ai/eval/gold_set.json` | 200 consultas generadas, solo evaluación |
| `ai/evaluar_rag.mjs` | precisión del RAG y latencia |
| `ai/validar_fase1.mjs` | validación de la fase 1 |
| `ai/eval/validar_gold_set.mjs` | coherencia del gold set |
| `.github/workflows/ci.yml` | sintaxis, gold set y humo con PostgreSQL + pgvector |

El CI levanta `pgvector/pgvector:pg16` como servicio, fija `NODE_ENV=test` y
ejecuta sobre el puerto 3101.

---

## 14. Despliegue

| Archivo | Destino |
|---|---|
| `render.yaml` | backend en Render (plan free, `rootDir: backend`) |
| `deploy/Dockerfile`, `deploy/backend.Dockerfile` | contenedores |
| `deploy/docker-compose.prod.yml` | stack de producción |
| `deploy/Caddyfile` | proxy y TLS |
| `deploy/sidecar.Dockerfile` + `deploy/requirements.txt` | sidecar FashionCLIP |
| `deploy/migrar-base.sh` | migración de base |
| `deploy/DESPLIEGUE.md` | guía actualizada a 2026 |

Según `deploy/DESPLIEGUE.md`: los Spaces Docker de Hugging Face pasaron a plan
PRO; quedan como rutas gratuitas Render Free + Supabase/Neon y Oracle Always
Free (2 OCPU Ampere, 12 GB).

---

## 15. Documentación existente

| Documento | Contenido |
|---|---|
| `README.md` | visión general y arranque |
| `backend/ai/README.md` | arquitectura del RAG y validación |
| `ar-lens/README.md` | diseño del probador, límites y créditos |
| `docs/arquitectura/ARQUITECTURA.md` | arquitectura del sistema |
| `docs/arquitectura/IA-ESTILISTA.md` | estilista IA |
| `docs/arquitectura/PROVEEDORES-IA.md` | proveedores y fallback |
| `docs/arquitectura/MODELO-10-CAPAS.md` | modelo de madurez |
| `docs/arquitectura/ARIA-MEMORIA-Y-CONTEXTO.md` | memoria del asistente |
| `docs/informes/INFORME-…-v1.2-completo.md` / `.pdf` | informe académico (62 págs) |
| `docs/informes/INFORME-…-resumen.md` / `.pdf` | resumen (7 págs) |
| `docs/informes/INFORME-BALOTARIO-100-PREGUNTAS-VIVAMODA` | 100 preguntas evaluadas |
| `docs/informes/EXAMEN-SIMULACION-VIVAMODA.md` / `-B` | exámenes simulados |
| `docs/calidad/`, `docs/diagramas/`, `docs/entregables/` | calidad, diagramas, entregas |

---

## 16. Variables de entorno

| Variable | Para qué |
|---|---|
| `PORT` | puerto del backend |
| `NODE_ENV` | entorno |
| `DATABASE_URL` | conexión PostgreSQL |
| `JWT_SECRET` | firma de sesiones |
| `DEEPSEEK_API_KEY` | LLM principal |
| `OPENROUTER_API_KEY` | LLM alternativo |
| `GEMINI_API_KEY` | LLM alternativo |
| `EMBED_SERVICE_URL` | sidecar de embeddings |
| `CORS_ORIGINS` | orígenes permitidos |
| `CLOUDFLARE_*` | FLUX.1-schnell |

Los valores reales están en `backend/.env`, fuera de control de versiones.

---

## 17. Limitaciones conocidas

1. **AR con oclusión parcial**: las prendas 2D recortan la manga cuando el brazo
   está delante del torso, usando Depth Anything V2 Small en ONNX dentro de un
   worker (`ar-lens/profundo.js`). Límites: ~340 ms por mapa en WASM de un hilo
   (2–3 actualizaciones por segundo), 95 MB de descarga inicial y sin aplicación
   a las prendas 3D. La resolución de 192 px baja la precisión frente a 392 px:
   AbsRel 0,1163 frente a 0,0829 en NYUv2.
2. **Prendas 3D retiradas**: no hay `.glb` de prenda en `ar-lens/modelos/`; solo
   accesorios. El rig se conserva.
3. **GPU sin usar**: el `torch` del venv es `+cpu`; la RTX 3050 de 4 GB no se
   aprovecha en entrenamiento.
4. **Datos sintéticos**: el reranker y el two-tower se entrenaron con pares
   generados; no hay consultas reales anotadas.
5. **Atributos por LLM**: `product_ai_attrs` los generó DeepSeek mirando fotos,
   sin auditoría humana.
6. **Cámara bloqueada en navegadores automatizados**: el panel de previsualización
   devuelve `denied` sin diálogo; hay que abrir `http://localhost:3200` en un
   navegador normal.
7. **`ffmpeg` y `psql` ausentes**: los scripts que dependan de ellos fallarán.
8. **Sin commit**: todo el trabajo reciente (informes, modelos, pruebas) está en
   el árbol de trabajo.

---

## 18. Verificación rápida

```bash
# API viva
curl -s http://localhost:3000/api/health

# probador AR aislado
cd ar-lens && PORT=3200 node servidor.js   # http://localhost:3200

# modelos de texto
cd backend/ai && .venv/bin/python probar_modelos_texto.py

# profundidad
cd backend/ai && .venv/bin/python probar_dav2.py
```

---

*Inventario generado a partir del árbol de trabajo real: recuentos de archivos,
dependencias declaradas y configuraciones del repositorio.*

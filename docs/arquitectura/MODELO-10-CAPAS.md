# Modelo de arquitectura de 10 capas

### Ejemplo completo aplicado a VivaModa, con plantilla reutilizable

| Campo | Valor |
|---|---|
| **Qué es** | Una forma de describir una aplicación web inteligente separando responsabilidades en diez capas, de la interfaz al dato recuperado |
| **Para qué sirve** | Explicar dónde vive cada pieza, qué se aprende en cada nivel y qué se rompe si falla |
| **Ejemplo** | VivaModa · catálogo, POS, almacén, tienda VR, lente AR y agentes IA |
| **Uso** | Se entrega como modelo: al final hay una plantilla en blanco para otro proyecto |

**Cómo leerlo.** Las capas 1-3 son la aplicación web clásica; 4-6 son la maquinaria de IA; 7-8 son gobierno e infraestructura; 9-10 son el aprendizaje profundo y los datos que lo alimentan. Una petición real atraviesa las diez de arriba abajo, y la respuesta vuelve por el mismo camino.

```
┌──────────────────────────────────────────────────────────────────────┐
│ 1 · FRONTEND            HTML/CSS/JS · Three.js · MediaPipe · SSE     │
├──────────────────────────────────────────────────────────────────────┤
│ 2 · BACKEND             Express · routers · services · JWT           │
├──────────────────────────────────────────────────────────────────────┤
│ 3 · BASE RELACIONAL     PostgreSQL 16 · JSONB · migraciones          │
├──────────────────────────────────────────────────────────────────────┤
│ 4 · IA EXTERNA          Gemini · DeepSeek · OpenRouter · FLUX        │
├──────────────────────────────────────────────────────────────────────┤
│ 5 · MODELOS LOCALES     FashionCLIP · XGBoost · two-tower            │
├──────────────────────────────────────────────────────────────────────┤
│ 6 · COLAS Y ASÍNCRONO   ai_jobs · worker · reintentos                │
├──────────────────────────────────────────────────────────────────────┤
│ 7 · SEGURIDAD           JWT/roles · rate limit · moderación · Zod    │
├──────────────────────────────────────────────────────────────────────┤
│ 8 · INFRAESTRUCTURA     Docker · Render · Supabase · HF Spaces       │
├──────────────────────────────────────────────────────────────────────┤
│ 9 · DEEP LEARNING       CLIP/FashionCLIP · Transformers · difusión   │
├──────────────────────────────────────────────────────────────────────┤
│ 10 · DATOS Y RETRIEVAL  pgvector · 512-d · HNSW · RAG · SHAP · PSI   │
└──────────────────────────────────────────────────────────────────────┘
        ▲                                                      │
        └──────────── respuesta (JSON / SSE / imagen) ◀─────────┘
```

---

## 1. Matriz de las diez capas

| Capa | Tecnologías en VivaModa | Qué es y cuál es su rol | Tipo de aprendizaje | Componentes de soporte |
|---|---|---|---|---|
| **1 · Frontend** | HTML5, CSS3, Tailwind CDN, JS vainilla (ES Modules), Three.js r128, WebGL, Fetch, SSE, MediaPipe (WASM) | Captura texto y fotos, muestra catálogo, chat, modelos 3D y la lente AR. No ve claves de API. | No aplica | Wiring por página (`PAGE_SCRIPTS`), `VM.aiChat()`, render 3D en cliente, máquina de estados del asistente |
| **2 · Backend** | Node 20, Express 4, ESM, `pg`, JWT, bcrypt, Zod | Orquesta: valida sesión, consulta catálogo, arma contexto, aplica reglas, hace de proxy seguro hacia LLM y difusión | Orquestación de inferencia; *tool-augmented generation* | Service layer, routers por dominio, middlewares, timeouts y reintentos, SSE, telemetría |
| **3 · Base relacional** | PostgreSQL 16, JSONB, `pg`, psycopg | Persistencia transaccional: usuarios, catálogo, variantes, stock, pedidos, sesiones, memoria; también tablas analíticas | Supervisado estructurado | Esquema + migraciones 001-005, índices B-tree, transacciones, `feature_registry`, `model_runs` |
| **4 · IA externa** | Gemini 2.5 Flash, DeepSeek, OpenRouter (Llama 3.3 70B), Cloudflare Workers AI (FLUX.1-schnell) | Genera lenguaje (Aria, RAG, análisis de outfit, informes, traducción) e imágenes (probador) | LLM preentrenados, *zero/few-shot*, difusión | `llm-provider.js`, prompt engineering, JSON mode, streaming, temperatura por caso, reintentos con backoff, fallback local |
| **5 · Modelos locales** | PyTorch CPU, `open_clip_torch`, FashionCLIP, scikit-learn, XGBoost, pandas, NumPy | Inferencia que no debe depender de la nube: embeddings 512-d y modelos tabulares de demanda | Autosupervisado por contraste (CLIP); boosting y regresión | Sidecar HTTP, normalización L2, joblib/Parquet, ingeniería de features, validación rodante, SHAP |
| **6 · Colas** | PostgreSQL `ai_jobs` (`FOR UPDATE SKIP LOCKED`), worker Node, scripts npm | Procesa trabajos con estado: eventos, embeddings, atributos, demanda, deriva; reintenta sin bloquear la API | No aplica | Dedupe, `max_attempts`, backoff, recuperación a los 30 min, idempotencia por `--force`/`ON CONFLICT` |
| **7 · Seguridad** | JWT, bcrypt, roles, CORS con lista blanca, Helmet/CSP, rate limit, moderación, Zod, OpenAPI | Protege datos y cuota; separa cliente/staff/admin; bloquea inyección de prompt y valida payloads | No aplica | `attachUser`/`requireRole`, `aiRateLimit`, cost guard, reglas deterministas, SQL `READ ONLY` |
| **8 · Infraestructura** | Docker Compose (Postgres), Render, Supabase, HF Spaces, Git, MIME de modelos 3D | Contenedores y hosting: base gestionada, backend, sidecar; entrega de GLB/USDZ con caché y CORS | No aplica | Variables de entorno, health check, migraciones idempotentes, CI con pruebas de humo |
| **9 · Deep Learning** | CLIP/FashionCLIP (ViT-B/32, 512-d) con torre de texto ajustable, LLM Transformer, difusión, PyTorch | Modelos de visión, lenguaje y generación; el ajuste propio es *opt-in* y no superó el umbral | Autosupervisado, generativo, *transfer learning* con ajuste supervisado acotado | Forward pass, L2, coseno, prompting, fine-tuning de la torre de texto |
| **10 · Datos y recuperación** | pgvector, embeddings 512-d, Parquet, `feature_registry`, HNSW, RAG, SHAP, PSI | Provee datos transformados y recuperación semántica: vectores por producto, features, explicabilidad, deriva | No supervisado (embeddings), búsqueda semántica, RAG | Coseno, HNSW, chunking de 260 caracteres, re-ranking, anti-leakage, PSI, `model_runs` |

---

## 2. Ficha de cada capa

Cada ficha responde lo mismo: qué entra, qué sale, qué decisión se tomó, dónde está el código, cómo se mide y qué pasa si falla.

### Capa 1 · Frontend

- **Entra:** acciones del usuario (texto, foto, clic, voz).
- **Sale:** JSON de la API, eventos SSE, imágenes y modelos 3D.
- **Decisión:** los mockups HTML se sirven intactos y se les inyecta el script de wiring; no hay build ni framework.
- **Evidencia:** `backend/src/server.js` (`PAGE_SCRIPTS`), `public/js/pages/*.js`, `ar-lens/`.
- **Métrica:** primera pintura y tiempo hasta el primer token visible.
- **Si falla:** la tienda no se puede usar aunque la API esté sana.

### Capa 2 · Backend

- **Entra:** petición HTTP con o sin JWT.
- **Sale:** JSON, SSE o binario.
- **Decisión:** toda la lógica en Node; el modelo pesado nunca corre aquí.
- **Evidencia:** `src/routes/*.js`, `src/services/*.js`.
- **Métrica:** p95 por endpoint y tasa de error.
- **Si falla:** no hay negocio, aunque los modelos estén disponibles.

### Capa 3 · Base relacional

- **Entra:** escrituras del backend y del worker.
- **Sale:** filas, agregados y vectores.
- **Decisión:** PostgreSQL como fuente única de verdad; sin ORM, con SQL parametrizado.
- **Evidencia:** `src/schema.sql`, `db/migrations/001-005`.
- **Métrica:** latencia de consulta y tamaño de las tablas analíticas.
- **Si falla:** se pierde la trazabilidad del negocio y de la IA.

### Capa 4 · IA externa

- **Entra:** prompt + contexto acotado.
- **Sale:** texto, JSON o imagen.
- **Decisión:** proveedor intercambiable por entorno, con fallback al motor local.
- **Evidencia:** `services/llm-provider.js`, `services/imagegen.js`.
- **Métrica:** tokens, costo por consulta, `fallback rate`.
- **Si falla:** Aria degrada a reglas locales y lo declara con `llmError`.

### Capa 5 · Modelos locales

- **Entra:** texto, imagen o filas de features.
- **Sale:** vectores, probabilidades y pronósticos.
- **Decisión:** FashionCLIP congelado para el RAG; XGBoost para demanda; two-tower para ranking.
- **Evidencia:** `ai/embed_server.py`, `ai/train_two_stage.py`, `ai/train_two_tower.py`.
- **Métrica:** Recall@10, AUC, MAE/MAPE, latencia del sidecar.
- **Si falla:** sin sidecar no hay búsqueda semántica ni búsqueda visual.

### Capa 6 · Colas y asíncrono

- **Entra:** trabajos encolados por la API o por scripts.
- **Sale:** trabajos completados con estado y métricas.
- **Decisión:** cola en PostgreSQL en vez de Redis o un broker externo.
- **Evidencia:** `db/migrations/003_ai_jobs.sql`, `src/jobs/worker.js`.
- **Métrica:** tiempo en cola, reintentos, trabajos colgados recuperados.
- **Si falla:** lo pesado bloquea la API o se pierde sin dejar rastro.

### Capa 7 · Seguridad y gobierno

- **Entra:** toda petición.
- **Sale:** petición autorizada, 401/403/429 o 400 de validación.
- **Decisión:** defensa determinista y auditable; el prompt no es un control.
- **Evidencia:** `middleware/auth.js`, `ai-guard.js`, `validate.js`, `services/moderation.js`.
- **Métrica:** peticiones bloqueadas por motivo, costo diario.
- **Si falla:** fuga de datos o de presupuesto.

### Capa 8 · Infraestructura

- **Entra:** repositorio y variables de entorno.
- **Sale:** servicios en ejecución.
- **Decisión:** Docker para la base en local; servicios gestionados en producción.
- **Evidencia:** `backend/docker-compose.yml`, `render.yaml`, `deploy/DESPLIEGUE.md`.
- **Métrica:** tiempo de arranque desde cero y disponibilidad.
- **Si falla:** no se reproduce el entorno.

### Capa 9 · Deep Learning

- **Entra:** pares imagen-texto y texto de prenda.
- **Sale:** representaciones y probabilidades.
- **Decisión:** usar modelos preentrenados con ajuste acotado; nada de entrenar un LLM.
- **Evidencia:** `ai/finetune_text.py`, `ai/models/text-finetuned.json`.
- **Métrica:** recall en test frente a la base.
- **Si falla:** se vuelve al modelo congelado, que ya está medido.

### Capa 10 · Datos y recuperación

- **Entra:** catálogo, ventas, eventos y atributos.
- **Sale:** contexto recuperado, features y explicaciones.
- **Decisión:** pgvector con HNSW y coseno; tres espacios (imagen, texto, fusión 0,7/0,3).
- **Evidencia:** `db/migrations/001_ai_core.sql`, `services/vector-search.js`, `ai/features.py`.
- **Métrica:** cobertura de embeddings, nDCG, Recall@10, PSI.
- **Si falla:** el generador responde sin contexto y aparecen invenciones.

---

## 3. Un ejemplo que atraviesa las diez capas

Consulta real del asesor: **«¿Qué me pongo para una boda en la playa?»**

| Paso | Capa | Qué ocurre | Dato medido |
|---:|---|---|---|
| 1 | 1 | El usuario escribe en `/asesor-estilo`; el navegador envía `POST /api/ai/style-chat` | — |
| 2 | 7 | Zod valida el cuerpo; la moderación descarta inyección; el rate limit cuenta la petición | 1.200 caracteres máximo |
| 3 | 2 | El planner extrae ocasión `boda/playa`, género y presupuesto | fase `planner` |
| 4 | 9 | FashionCLIP vectoriza la consulta | 512 dimensiones |
| 5 | 5 | El sidecar Python calcula el embedding y lo normaliza en L2 | ~30-60 ms |
| 6 | 10 | pgvector busca por coseno sobre HNSW con filtros de género, precio y stock | top-20 |
| 7 | 10 | El re-ranker pondera ocasión, color y disponibilidad | top-5 |
| 8 | 4 | El LLM redacta usando **solo** esos 5 productos | temperatura baja |
| 9 | 10 | `verificarCitados()` comprueba que cada SKU citado existe | 100 % (10/10) |
| 10 | 3 | Se guarda la sesión y se registran tokens, latencia y costo | `ai_sessions`, `ai_usage` |
| 11 | 1 | El navegador recibe JSON con `products`, `grounding` y `phases_ms` | p95 2.890 ms |

**Y el camino largo, por la capa 6:** los atributos de las 353 prendas no se calculan en la petición. Un trabajo de `ai_jobs` los extrae por visión (~16 min) y otro genera los embeddings (~1,2 min). La API solo lee el resultado.

---

## 4. Plantilla en blanco para otro proyecto

| Capa | Tecnologías | Rol | Aprendizaje | Componentes | Métrica | Si falla |
|---|---|---|---|---|---|---|
| 1 · Frontend | | | | | | |
| 2 · Backend | | | | | | |
| 3 · Base relacional | | | | | | |
| 4 · IA externa | | | | | | |
| 5 · Modelos locales | | | | | | |
| 6 · Colas | | | | | | |
| 7 · Seguridad | | | | | | |
| 8 · Infraestructura | | | | | | |
| 9 · Deep Learning | | | | | | |
| 10 · Datos y retrieval | | | | | | |

**Regla para llenarla:** cada celda debe poder responder «¿qué archivo lo demuestra?». Si una capa no tiene archivo, está en el plan, no en el producto.

---

## 5. Checklist para defender el modelo

1. ¿Cada capa tiene al menos un archivo que la evidencia?
2. ¿La capa 9 tiene un modelo entrenado **en el proyecto**, o solo modelos de terceros?
3. ¿La capa 10 mide recuperación (recall, nDCG) o solo guarda vectores?
4. ¿La capa 6 tiene estados y reintentos, o es un script en segundo plano?
5. ¿La capa 7 bloquea por reglas auditables o confía en el prompt?
6. ¿La capa 8 permite levantar todo desde cero con un comando?
7. ¿Hay una cifra por capa? Sin métrica, la capa es una intención.

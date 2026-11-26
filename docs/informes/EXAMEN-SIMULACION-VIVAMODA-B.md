# Examen de simulación B · Aplicaciones Web Inteligentes en IA

### 10 preguntas generales para marcar + 10 para exhibir sobre VivaModa

| Campo | Valor |
|---|---|
| **Asignatura** | Inteligencia Artificial — II (Mitad de ciclo) |
| **Modalidad** | Simulación B: teoría general + defensa del proyecto |
| **Tiempo sugerido** | Parte A: 15 minutos · Parte B: 45 minutos de exposición |
| **Puntaje** | Parte A: 10 × 1 punto · Parte B: 10 × 3 puntos · Total 40 |
| **Diferencia con el simulacro A** | La parte A no menciona el proyecto: es teoría del balotario. La parte B es íntegramente sobre VivaModa. |

**Instrucciones.** En la parte A marca **una sola** opción por pregunta; las incorrectas no restan, pero dos marcas anulan la pregunta. En la parte B cada respuesta debe apoyarse en un archivo, una ruta o una cifra del proyecto. Al final están la clave comentada y la rúbrica.

---

# PARTE A · 10 preguntas generales para marcar

**A1.** ¿Cuál es la diferencia fundamental entre un pipeline ETL y uno ELT?

- **A)** ETL se escribe en Python y ELT se escribe en SQL.
- **B)** ETL transforma antes de cargar; ELT carga primero y transforma dentro del destino.
- **C)** ETL solo sirve para datos no estructurados.
- **D)** ELT no permite aplicar transformaciones.

**A2.** La métrica definida como VP / (VP + FP) se denomina:

- **A)** Precisión.
- **B)** Recall.
- **C)** F1-score.
- **D)** Exactitud (accuracy).

**A3.** Para una clasificación multiclase con clases mutuamente excluyentes, la activación de salida adecuada es:

- **A)** ReLU.
- **B)** Sigmoide.
- **C)** Lineal.
- **D)** Softmax.

**A4.** ¿Qué técnica de regularización apaga aleatoriamente una fracción de neuronas en cada paso del entrenamiento?

- **A)** Batch normalization.
- **B)** Weight decay.
- **C)** Dropout.
- **D)** Early stopping.

**A5.** ¿Qué índice de vecinos más cercanos aproximados (ANN) se usa habitualmente por su equilibrio entre velocidad y precisión?

- **A)** B-tree.
- **B)** HNSW.
- **C)** Hash plano.
- **D)** GiST.

**A6.** ¿Qué cabecera HTTP debe configurar el backend para permitir peticiones desde otro origen?

- **A)** `Content-Type`.
- **B)** `Authorization`.
- **C)** `X-Frame-Options`.
- **D)** `Access-Control-Allow-Origin`.

**A7.** En una arquitectura RAG, ¿cuál es la función de la base de datos vectorial?

- **A)** Recuperar los fragmentos más similares a la consulta para acotar el contexto.
- **B)** Entrenar el modelo de lenguaje.
- **C)** Comprimir el prompt antes de enviarlo.
- **D)** Guardar las claves de API del proveedor.

**A8.** Con un 99 % de casos negativos, ¿qué métrica resulta engañosa?

- **A)** ROC-AUC.
- **B)** F1-score.
- **C)** Accuracy (exactitud).
- **D)** Recall.

**A9.** ¿Qué ventaja ofrece ONNX frente al framework de entrenamiento al servir un modelo en producción?

- **A)** Permite entrenar más rápido.
- **B)** Es un runtime de solo inferencia, portable y más ligero.
- **C)** Sustituye a la base de datos.
- **D)** Evita tener que validar la entrada.

**A10.** ¿Qué protocolo es el estándar para audio y vídeo bidireccional de ultrabaja latencia?

- **A)** WebRTC.
- **B)** Server-Sent Events.
- **C)** HTTP polling.
- **D)** FTP.

---

# Clave comentada (parte A)

| # | Respuesta | Por qué |
|---|---|---|
| A1 | **B** | ETL transforma antes de cargar; ELT aprovecha el cómputo del destino y transforma después. |
| A2 | **A** | VP/(VP+FP) es precisión: de lo que marqué positivo, cuánto lo era. |
| A3 | **D** | Softmax convierte las salidas en una distribución que suma 1. |
| A4 | **C** | Dropout desactiva neuronas al azar solo durante el entrenamiento. |
| A5 | **B** | HNSW es el índice ANN de referencia por su recall y velocidad. |
| A6 | **D** | `Access-Control-Allow-Origin` habilita el origen; el preflight añade métodos y cabeceras. |
| A7 | **A** | La base vectorial recupera contexto; no entrena ni comprime nada. |
| A8 | **C** | Predecir siempre la clase mayoritaria da 99 % de exactitud y cero utilidad. |
| A9 | **B** | ONNX separa el modelo del framework: inferencia portable y sin dependencias de entrenamiento. |
| A10 | **A** | WebRTC transporta audio y vídeo en tiempo real; SSE solo va del servidor al cliente. |

---

# PARTE B · 10 preguntas para exhibir sobre VivaModa

> Cada pregunta se responde en 4-6 minutos. Debajo está lo que el jurado espera oír, la evidencia en el repositorio y el error típico que conviene evitar.

**B1. Describa el esquema de datos de la IA: qué guarda cada tabla y por qué vive en PostgreSQL.**

*Debe cubrir:* `ai_sessions` (hilo de conversación), `ai_memory` (hechos con confianza y fuente), `ai_events` (señales de interés), `ai_usage` (tokens, costo, latencia), `product_embeddings` (512-d con HNSW), `ai_jobs` (cola), `model_runs` y `drift_metrics`; ventaja de tener negocio y vectores en el mismo motor.

*Evidencia:* `backend/src/schema.sql`, `db/migrations/001_ai_core.sql`, `003_ai_jobs.sql`.

*Error típico:* enumerar tablas sin explicar qué decisión habilita cada una.

---

**B2. Explique los guardrails en capas y qué ataque detiene cada una.**

*Debe cubrir:* moderación determinista (inyección de prompt, jailbreak, exfiltración de secretos, tokens especiales), rate limit por usuario/IP con 429 y `Retry-After`, presupuesto diario en USD, SQL en transacción `READ ONLY` y telemetría `ai_usage`.

*Evidencia:* `services/moderation.js`, `middleware/ai-guard.js`, `routes/admin-ia.js`.

*Error típico:* decir «el prompt lo prohíbe»: el prompt no es un control de seguridad.

---

**B3. ¿Cómo se mide la calidad del RAG y qué haría si el resultado bajara?**

*Debe cubrir:* gold set de 200 consultas, Recall@10 (90,8 % medido), MRR, *grounding* 100 % (10/10), p95 de 2.890 ms; si baja: cross-encoder, búsqueda híbrida, revisar chunking y filtros, ampliar el gold set.

*Evidencia:* `ai/eval/generar_gold_set.mjs`, `ai/evaluar_rag.mjs`, `ai/validar_fase1.mjs`, `ai/informe-validacion.json`.

*Error típico:* responder «se prueba a mano»; hay un conjunto y métricas reproducibles.

---

**B4. Explique la cola `ai_jobs`: estados, reintentos y qué pasa si un trabajo queda colgado.**

*Debe cubrir:* `FOR UPDATE SKIP LOCKED` para que dos workers no tomen el mismo trabajo, `max_attempts`, *backoff*, recuperación de trabajos a los 30 minutos, idempotencia por `--force`/`ON CONFLICT`, y por qué la API no espera al trabajo.

*Evidencia:* `db/migrations/003_ai_jobs.sql`, `src/jobs/worker.js`, `src/routes/admin-ia.js`.

*Error típico:* describirlo como un cron; es una cola con estado y reintentos.

---

**B5. ¿Cómo entrena y sirve el recomendador de dos torres?**

*Debe cubrir:* entrena en Python (`train_two_tower.py`) y deja tres artefactos (vectores de ítem 128-d, pesos de la torre de usuario, métricas); Node infiere con producto escalar sobre 353 ítems, sin GPU ni proceso Python por petición; pesos por evento (vista 1,0 · clic 1,5 · carrito 2,5 · compra 3,0); si faltan los artefactos, degrada a popularidad.

*Evidencia:* `ai/train_two_tower.py`, `services/recommender.js`, `ai/models/two_tower.json`.

*Error típico:* decir que el modelo «se ejecuta en Python» en cada recomendación.

---

**B6. Explique la migración de moneda y por qué importa para los modelos.**

*Debe cubrir:* productos externos en USD, migración de los datos demo desde COP con tasa fija (1 USD = 3.950 COP), `compare_at` para el precio tachado, `fmtUSD` en el frontend; sin una unidad consistente, las series de ventas y los precios que alimentan la demanda no son comparables.

*Evidencia:* `services/currency.js`, `src/seed-external.js`, `public/js/common.js`.

*Error típico:* tratarlo como un detalle de formato y no como un problema de calidad de datos.

---

**B7. ¿Cómo se evita que el text-to-SQL dañe la base o filtre datos?**

*Debe cubrir:* transacción `READ ONLY`, validación de la consulta, límites de filas y tiempo, ejecución con un rol restringido, y por qué el prompt por sí solo no basta.

*Evidencia:* `routes/admin-ia.js`, `services/ai-admin.js`, `middleware/validate.js`.

*Error típico:* confiar en que el modelo «no va a escribir un DELETE».

---

**B8. ¿Qué ocurre cuando el proveedor de LLM falla o no hay clave?**

*Debe cubrir:* `llm-provider.js` resuelve por prioridad (API compatible → proveedor forzado → Gemini → DeepSeek → OpenRouter); sin proveedor responde el motor local de reglas; la respuesta incluye `llmError`; `ai_usage` registra el fallo; el cost guard falla abierto para no dejar la tienda sin asistente.

*Evidencia:* `services/llm-provider.js`, `services/stylist.js`, `middleware/ai-guard.js`.

*Error típico:* decir que «la IA se cae»: hay degradación explícita y medida.

---

**B9. La lente AR funciona sin backend. Explique cómo y qué implica para la privacidad.**

*Debe cubrir:* `ar-lens/servidor.js` sirve la página por su cuenta; MediaPipe (cara, pose, manos) corre en el navegador con WASM/GPU; el vídeo de la cámara no sale del dispositivo; el backend solo monta la carpeta en `/lente-ar/` con los MIME de los modelos.

*Evidencia:* `ar-lens/servidor.js`, `ar-lens/lente.js`, `src/server.js` (montaje `/lente-ar`).

*Error típico:* suponer que el vídeo se procesa en el servidor.

---

**B10. ¿Qué demuestra que el sistema se puede levantar desde cero y qué falta para producción?**

*Debe cubrir:* `docker compose` con PostgreSQL 16 + pgvector, migraciones 001-005 idempotentes, `seed` automático, `npm run test:smoke` en CI; falta CI/CD de despliegue, *staging*, A/B testing, registro formal de modelos y visemas.

*Evidencia:* `backend/docker-compose.yml`, `db/migrations/`, `test/smoke.mjs`, `.github/`, `deploy/DESPLIEGUE.md`.

*Error típico:* confundir «funciona en mi máquina» con reproducibilidad.

---

# Rúbrica de evaluación

| Criterio | Puntos | Qué se mira |
|---|---:|---|
| Parte A | 10 | Una opción correcta por pregunta (1 punto cada una). |
| Precisión técnica | 10 | Vocabulario correcto, sin inventar métricas ni rutas. |
| Evidencia en el proyecto | 10 | Cada respuesta nombra archivo, ruta o cifra real. |
| Honestidad sobre límites | 5 | Reconoce brechas sin excusas. |
| Claridad expositiva | 5 | Respuesta ordenada, con cierre que responde la pregunta. |
| **Total** | **40** | |

**Reparto sugerido del tiempo en la parte B:** 1 minuto para la tesis, 3 minutos de desarrollo con evidencia, 1 minuto de límites y cierre.

---

# Cómo usar este simulacro

1. Resuelve la parte A sin mirar la clave: es teoría pura, sin pistas del proyecto.
2. En la parte B, escribe tres palabras por pregunta (tesis, evidencia, límite) y expón cronometrando.
3. Si una respuesta de la parte B no cita un archivo, considérala incompleta.

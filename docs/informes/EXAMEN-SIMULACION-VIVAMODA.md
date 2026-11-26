# Examen de simulación · Aplicaciones Web Inteligentes en IA

### VivaModa · 10 preguntas para marcar + 10 preguntas para exhibir

| Campo | Valor |
|---|---|
| **Asignatura** | Inteligencia Artificial — II (Mitad de ciclo) |
| **Modalidad** | Simulación de examen: parte objetiva + parte oral de exhibición |
| **Tiempo sugerido** | Parte A: 20 minutos · Parte B: 45 minutos de exposición |
| **Puntaje** | Parte A: 10 × 1 punto · Parte B: 10 × 3 puntos · Total 40 |
| **Base** | Balotario oficial de 100 preguntas + proyecto `proyecto 1` (VivaModa) |

**Instrucciones.** En la parte A marca **una sola** opción por pregunta; las incorrectas no restan, pero dos marcas anulan la pregunta. En la parte B no se pide teoría genérica: cada respuesta debe apoyarse en un archivo, una ruta o una cifra del proyecto. Al final están la clave comentada y la rúbrica.

---

# PARTE A · 10 preguntas para marcar

**A1.** En VivaModa, ¿qué impide que una inferencia de FashionCLIP bloquee el hilo de peticiones de Express?

- **A)** Se ejecuta en un `worker_threads` distinto por cada petición.
- **B)** Se sube `max_tokens` para que la petición termine antes.
- **C)** Vive en un proceso Python aparte (sidecar en `127.0.0.1:8001`) y lo pesado pasa por la cola `ai_jobs`.
- **D)** PostgreSQL reparte la carga entre conexiones del pool.

**A2.** El pipeline que va del catálogo a los vectores —atributos por visión, texto enriquecido de hasta 260 caracteres, embeddings, índice— es un ejemplo de:

- **A)** ELT puro, porque todo se transforma dentro de PostgreSQL.
- **B)** ETL, porque se transforma antes de cargar en el almacén vectorial.
- **C)** Streaming en tiempo real.
- **D)** Batch sin transformación.

**A3.** La métrica que reporta `validar_fase1.mjs` como «100 % (10/10 consultas sin invenciones)» corresponde a:

- **A)** Precisión: productos citados que existen sobre el total citado.
- **B)** Recall.
- **C)** ROC-AUC.
- **D)** MAE.

**A4.** Para una clasificación multiclase con clases mutuamente excluyentes, la activación de salida adecuada es:

- **A)** ReLU.
- **B)** Sigmoide.
- **C)** Tangente hiperbólica.
- **D)** Softmax.

**A5.** La búsqueda vectorial del proyecto compara los embeddings de 512 dimensiones con:

- **A)** Distancia euclídea (L2).
- **B)** Similitud coseno, con vectores normalizados en L2.
- **C)** Distancia Manhattan.
- **D)** Índice de Jaccard.

**A6.** El formato que sirve la tienda VR para sus modelos 3D es:

- **A)** FBX.
- **B)** OBJ.
- **C)** GLB (glTF binario), con USDZ como complemento para iOS.
- **D)** STL.

**A7.** ¿Qué es lo que realmente reduce las alucinaciones de Aria?

- **A)** El RAG con contexto acotado a los productos recuperados y la verificación posterior de los SKU citados.
- **B)** Subir la temperatura del modelo.
- **C)** Aumentar el número de tokens de salida.
- **D)** La caché de búsquedas web de 6 horas.

**A8.** El historial de demanda tiene un 43,8 % de filas con cero ventas. ¿Qué métrica resulta engañosa en ese escenario?

- **A)** ROC-AUC.
- **B)** MAE.
- **C)** Accuracy (exactitud).
- **D)** Pinball loss.

**A9.** Si un frontend en otro origen debe llamar a `/api/ai/*`, el backend tiene que configurar:

- **A)** `Set-Cookie` con `SameSite=None`.
- **B)** `Content-Encoding: gzip`.
- **C)** `X-Frame-Options: DENY`.
- **D)** `Access-Control-Allow-Origin` con el origen permitido (lista blanca `CORS_ORIGINS`).

**A10.** El chatbot del hub ejecuta el TTS local **en el navegador** gracias a:

- **A)** TensorRT en el servidor.
- **B)** ONNX Runtime Web a través de Transformers.js, con el modelo servido desde `/vendor/voz-local/`.
- **C)** WebRTC con un servidor de voz.
- **D)** La GPU del backend con CUDA.

---

# Clave comentada (parte A)

| # | Respuesta | Por qué |
|---|---|---|
| A1 | **C** | El backend Node no ejecuta la inferencia: `ai/embed_server.py` es un proceso aparte y la cola `ai_jobs` absorbe lo que tarda minutos (`src/jobs/worker.js`). |
| A2 | **B** | Transforma antes de cargar: `extract_attrs.py` → texto enriquecido → `build_embeddings.py` → `product_embeddings`. |
| A3 | **A** | `validar_fase1.mjs:98` calcula `citados / (citados + inventados)`, que es precisión, no recall. |
| A4 | **D** | Softmax normaliza las salidas a una distribución que suma 1; sigmoide se usa cuando las clases no son excluyentes. |
| A5 | **B** | `1 - (vec <=> $1)` con `vector_cosine_ops` y vectores normalizados en el sidecar. |
| A6 | **C** | Blender exporta GLB y USDZ opcional; el servidor declara los MIME exactos (`model/gltf-binary`, `model/vnd.usdz+zip`). |
| A7 | **A** | Contexto acotado a 5 productos + `verificarCitados()`: 100 % de los citados existen. |
| A8 | **C** | Un modelo que siempre predice «no vende» acierta el 56,2 %; por eso se evalúa con AUC (0,951), MAE y MAPE. |
| A9 | **D** | CORS cerrado por defecto con lista blanca; los modelos 3D abren `*` solo para lectura. |
| A10 | **B** | `Xenova/mms-tts-spa` en WASM con ONNX Runtime Web; el importmap se inyecta desde `server.js`. |

---

# PARTE B · 10 preguntas para exhibir

> Cada pregunta se responde en 4-6 minutos. Abajo de cada una está lo que el jurado espera oír, la evidencia en el repositorio y el error típico que conviene evitar.

**B1. Recorra el camino completo de una consulta a Aria, desde que el cliente escribe hasta que ve la respuesta.**

*Debe cubrir:* endpoint `POST /api/ai/chat/stream` → validación con Zod → moderación determinista → armado de contexto (perfil, carrito, pedidos, stock, memoria) → decisión de herramientas (catálogo, memoria, web, text-to-SQL) → streaming SSE con eventos `start`, `delta`, `done` → persistencia en `ai_sessions`.

*Evidencia:* `backend/src/routes/ai.js`, `services/chat-context.js`, `middleware/validate.js`, `services/moderation.js`.

*Error típico:* describirlo como «el LLM responde» sin mencionar el contexto de negocio ni el streaming.

---

**B2. Defienda pgvector frente a Qdrant o Pinecone con los números de su proyecto.**

*Debe cubrir:* 354 productos / 353 SKU, vectores de 512-d, tres espacios (imagen, texto, fusión), HNSW con coseno; 353 filas no justifican otro motor; ventaja de filtrar por talla y stock en el mismo `WHERE`; coste: menos escala y funciones ANN avanzadas.

*Evidencia:* `db/migrations/001_ai_core.sql`, `services/vector-search.js`, `ai/README.md` (p95 215 ms, cobertura 100 %).

*Error típico:* decir que pgvector «es más rápido» sin cifras; lo correcto es que es *suficiente* y elimina sincronización.

---

**B3. Su backend no usa ORM. Justifique la decisión y explique cómo evita la inyección SQL.**

*Debe cubrir:* SQL parametrizado con `pg` (`$1, $2`), migraciones numeradas idempotentes, `vector(512)` y `JSONB` mal encajados en un ORM; validación de entrada con Zod; text-to-SQL en transacción `READ ONLY`.

*Evidencia:* `src/db.js`, `db/migrations/001…005`, `middleware/validate.js`, `routes/admin-ia.js`.

*Error típico:* afirmar que «sin ORM no hay validación»: la validación está en Zod y en los tipos de la base.

---

**B4. Explique dónde puede aparecer fuga de información en su pipeline y cómo lo evita.**

*Debe cubrir:* el escalador se ajusta solo con productos antiguos (`new_products.py`), `feature_registry` marca qué features pueden usar el futuro, validación rodante y holdout en demanda, y split separado en el fine-tuning (298/36).

*Evidencia:* `ai/new_products.py:103-105`, `ai/features.py`, `ai/train_two_stage.py`, `ai/finetune_text.py`.

*Error típico:* hablar de fuga solo como «overfitting»; son problemas distintos.

---

**B5. Su pronóstico se apoya en historial sintético. ¿Qué demuestra entonces y qué no?**

*Debe cubrir:* AUC 0,951 y MAE/MAPE validan el *pipeline*, no la demanda real; el 43,8 % de ceros hace que la media simple sesgue el inventario; la UI y el README lo advierten; solo 18 celdas son reales; el paso siguiente es instrumentar ventas y un piloto en sombra.

*Evidencia:* `ai/README-FASE4.md`, `ai/informe-fase4.json` y la advertencia de la figura 2.10 del informe v1.2.

*Error típico:* presentar el AUC como prueba de calidad del negocio.

---

**B6. Entrenó la torre de texto de FashionCLIP y no la adoptó. Explique la decisión.**

*Debe cubrir:* subió en validación (0,5455 → 0,6364 de recall) pero en test quedó igual que la base (0,9284, mejora 0,0); el checkpoint es *opt-in* (`EMBED_TEXT_WEIGHTS`); adoptar un modelo que no mejora una métrica medible contradice el criterio del proyecto.

*Evidencia:* `ai/models/text-finetuned.json`, `ai/finetune_text.py`, `ai/embed_server.py`.

*Error típico:* decir que «falló el entrenamiento»: el entrenamiento funcionó; lo que no hubo fue mejora medible.

---

**B7. Del vídeo de 100 s salieron 79 fotos y el modelo de perfil dio R² = −0,04. Explique el embudo y qué cambiaría.**

*Debe cubrir:* 3.028 fotogramas → 379 candidatos a 4 fps → 79 guardados (56 borrosos, 244 repetidos) → 57 con pose → 23 con máscara utilizable; brillo medio 46, cámara en mano, giro máximo 71°, sin espalda; R² negativo = peor que la media, así que no se integró; con trípode, luz difusa y giro de 360° el rango y la máscara mejorarían.

*Evidencia:* `backend/tools/dataset-camisetas/{desde-video,etiquetar,entrenar-perfil}.py`, `datasets/polo-video/perfil-prenda.json`.

*Error típico:* culpar al algoritmo; el límite fue la calidad y cobertura de los datos.

---

**B8. Demuestre que las claves de los proveedores no pueden llegar al navegador.**

*Debe cubrir:* claves solo en `backend/.env` leídas por `config.js`; el frontend habla con `/api/ai/*`; `moderation.js` redacta patrones de clave en las respuestas; las imágenes del probador se envían a Hugging Face y no se almacenan.

*Evidencia:* `src/config.js`, `services/moderation.js`, `services/idm-vton.js`, `middleware/security.js` (CSP).

*Error típico:* contestar «están en `.env`» sin explicar cómo se impide que salgan en una respuesta del modelo.

---

**B9. Señale la capa más débil de su arquitectura de 10 capas y defiéndala como decisión.**

*Debe cubrir:* la capa de avatar y voz (sin visemas ni lip-sync) y la de MLOps (sin MLflow/DVC/CI-CD completo); justificar por coste y alcance (RTX 3050 de 4 GB, proyecto académico); qué falta exactamente y en qué orden se haría.

*Evidencia:* informe v1.2, Anexo C.2; `ai/README.md`; `ar-lens/README.md`.

*Error típico:* negar la brecha o disfrazarla; el jurado premia el diagnóstico honesto con plan.

---

**B10. ¿Qué demuestra su recorrido catálogo → POS → almacén → VR/AR como integración completa, y qué falta para producción?**

*Debe cubrir:* una sola API con JWT y roles, PostgreSQL 16 + pgvector, datos sembrados, prueba de humo en CI que recorre salud, seguridad, catálogo, carrito, validación, moderación y admin; falta CI/CD de despliegue, *staging*, A/B testing, registro formal de modelos y visemas.

*Evidencia:* `backend/test/smoke.mjs`, `.github/`, `deploy/DESPLIEGUE.md`, `docs/informes/INFORME-BALOTARIO-100-PREGUNTAS-VIVAMODA.md`.

*Error típico:* enumerar pantallas sin explicar el contrato único que las sostiene.

---

# Rúbrica de evaluación

| Criterio | Puntos | Qué se mira |
|---|---:|---|
| Parte A | 10 | Una opción correcta por pregunta (1 punto cada una). |
| Precisión técnica | 10 | Vocabulario correcto, sin inventar métricas ni rutas. |
| Evidencia en el proyecto | 10 | Cada respuesta nombra archivo, ruta o cifra real. |
| Honestidad sobre límites | 5 | Reconoce brechas (visemas, A/B, datos sintéticos) sin excusas. |
| Claridad expositiva | 5 | Respuesta ordenada, con cierre que responde la pregunta. |
| **Total** | **40** | |

**Reparto sugerido del tiempo en la parte B:** 1 minuto para la tesis, 3 minutos de desarrollo con evidencia, 1 minuto de límites y cierre.

---

# Cómo usar este simulacro

1. Resuelve la parte A **sin mirar la clave** y anota las dudas, no solo los fallos.
2. Para la parte B, escríbete tres palabras por pregunta (tesis, evidencia, límite) y expón en voz alta cronometrando.
3. Si una respuesta no menciona un archivo concreto, considérala incompleta: es el criterio que separa «lo estudié» de «lo construí».

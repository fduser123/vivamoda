# VivaModa · Respuesta al balotario de 100 preguntas

### Aplicaciones web inteligentes en IA — verificación pregunta por pregunta contra el proyecto real

| Campo | Valor |
|---|---|
| **Proyecto revisado** | `proyecto 1` — VivaModa (catálogo web, POS, almacén, tienda VR, lente AR, agentes IA) |
| **Documento de referencia** | `Practica calificada II Valotario_100_Preguntas_IA_Aplicaciones_Web.docx` (10 módulos, 100 preguntas) |
| **Informe anterior revisado** | `docs/informes/INFORME-PRACTICA-CALIFICADA-II-VIVAMODA-v1.2-completo.md` (v1.2, 28-10-2026, 1.441 líneas) |
| **Fecha de esta revisión** | 11 de noviembre de 2026 |
| **Método** | Lectura del balotario, del informe v1.2 y del código; cada respuesta se contrasta con un archivo concreto del repositorio |

---

## 0. Veredicto sobre el informe anterior

**El informe v1.2 no responde el balotario pregunta por pregunta, pero sí cubre sus diez módulos.**

Concretamente:

| Comprobación | Resultado |
|---|---|
| ¿Existe una sección dedicada al balotario? | Sí: **Anexo C.2 «Cobertura del balotario (10 módulos)»**, líneas 1090-1104. |
| ¿Qué granularidad tiene? | **Una fila por módulo** (10 filas), con una columna «Nivel» de 1 a 5 y una «Acción para el examen». |
| ¿Hay respuestas numeradas del 1 al 100? | **No.** Ni una sola de las 100 preguntas aparece contestada de forma individual. |
| ¿Sirve como base? | Sí: el cuerpo (capítulos I-VII y anexos A-H) documenta arquitectura, ETL, DL, vectorial, avatar, agentes, MLOps e integración, que es el sustrato de las 100 respuestas. |
| Niveles que se autoasigna | M1 4 · M2 4 · M3 3 · M4 2 · M5 4 · M6 2 · M7 4 · M8 2 · M9 4 · M10 3 |

**Conclusión de la verificación:** el informe anterior **cumple el requisito temático** (los 10 módulos están tratados y con evidencia en archivos) pero **no cumple el requisito literal** de responder las preguntas. Este documento cierra esa brecha: contesta las 100 y, en cada una, dice cómo lo hace VivaModa o por qué no lo hace.

**Dos advertencias sobre el propio balotario:**

1. La **pregunta 10 no tiene enunciado** en el documento original: solo aparece «¿Qué estándar de autorización es el más adecuado?», sin la situación que la introduce. Se responde por el contexto del módulo (autorización en APIs de IA).
2. Varias preguntas presuponen un stack que el proyecto **no usa** (Laravel, Django, DRF, FastAPI, Streamlit, BigQuery). En esos casos se marca **➖ No aplica** con el equivalente real de VivaModa, para que la respuesta siga sirviendo en el examen.

**Leyenda de estado:** ✅ Cumple · 🟡 Cumple parcialmente o con matices · ⛔ Brecha real del proyecto · ➖ No aplica al stack (se da el equivalente).

**Balance:** 7 brechas reales (25, 26, 30, 47, 56, 58, 78), 7 preguntas de stack o dominio ajeno —Laravel, Django, DRF, FastAPI, Streamlit, BigQuery, mantenimiento industrial— (8, 19, 69, 81, 82, 83, 90) y el resto se cumple o se cumple parcialmente con evidencia en archivos.

---

# MÓDULO 1 · ARQUITECTURA DE SOFTWARE Y FRAMEWORKS WEB DE IA

**1. Integrar un modelo de Deep Learning en un backend sin bloquear el hilo de peticiones HTTP.**

*Respuesta:* sacar la inferencia pesada del proceso web: servicio aparte (sidecar o API), cola de trabajos asíncrona y tiempo de espera con reintentos.

*En VivaModa:* el backend es Node/Express de un solo hilo y **no ejecuta la inferencia**. FashionCLIP vive en un proceso Python independiente (`ai/embed_server.py`, `127.0.0.1:8001`), el try-on se delega al Space de IDM-VTON (`services/idm-vton.js`) y la generación de imágenes a Cloudflare Workers AI (`services/imagegen.js`). Lo que tarda minutos —atributos, embeddings, features de demanda— va por la cola `ai_jobs` con worker propio (`src/jobs/worker.js`).

*Estado:* ✅

---

**2. Mecanismo de comunicación entre un panel Laravel y un backend de IA en Django/FastAPI.**

*Respuesta:* API HTTP interna (REST o gRPC) con autenticación de servicio, más una cola para lo asíncrono; nunca compartir la base de datos como canal.

*En VivaModa:* el panel (`frontends/panel-almacen`, `src/routes/admin.js`) y la IA están **en el mismo proceso Node**, así que no hay salto de red. El único salto equivalente es Node → sidecar Python por HTTP (`POST /embed/text`, `/embed/image`, `GET /health`), con el modelo cargado una vez y normalización L2 de los vectores.

*Estado:* ✅

---

**3. Función del ORM en Django/Laravel al desarrollar aplicaciones inteligentes.**

*Respuesta:* traducir tablas a objetos y consultas a código, con migraciones, validación y protección contra inyección SQL.

*En VivaModa:* **no hay ORM**. Se usa `pg` con SQL parametrizado (`src/db.js`), un `schema.sql` y migraciones SQL numeradas (`db/migrations/001_ai_core.sql` … `005_user_measurements.sql`). El motivo está escrito en el README: el esquema incluye `vector(512)`, `JSONB` e índices HNSW, que un ORM académico estorba más de lo que ayuda. La protección contra inyección se logra con parámetros (`$1, $2`) y transacciones `READ ONLY` para text-to-SQL.

*Estado:* 🟡 (equivalente sin ORM, decisión explícita)

---

**4. Ventaja de empaquetar la aplicación inteligente en contenedores Docker.**

*Respuesta:* reproducibilidad, aislamiento de dependencias y paridad entre desarrollo, pruebas y producción.

*En VivaModa:* `backend/docker-compose.yml` levanta **PostgreSQL 16 + pgvector** con volumen persistente; el despliegue está documentado en `deploy/DESPLIEGUE.md` (Render + Supabase + Hugging Face Spaces) y `render.yaml` existe en la raíz. El sidecar tiene su propia imagen (`ai/setup.sh` crea el venv; el Space usa contenedor). Lo que **no** está contenedorizado es el propio Node: se despliega como servicio gestionado.

*Estado:* 🟡 (infraestructura sí, aplicación Node no)

---

**5. Característica crítica de un endpoint FastAPI con un modelo de Deep Learning para mantener baja latencia.**

*Respuesta:* mantener el modelo cargado (modelo «caliente»), serializar la inferencia, usar lotes y evitar el arranque por petición; en FastAPI, `lifespan` en lugar de cargar en cada request.

*En VivaModa:* el sidecar carga FashionCLIP al arrancar y lo reutiliza (`cargar()` en `embed_server.py`), con `ThreadingHTTPServer` y un `Lock` para que el modelo no se pise. La latencia medida está en `ai/README.md`: búsqueda visual **p95 215 ms**, chat RAG **p95 2.890 ms**, cobertura de embeddings 100 % (353/353 SKU).

*Estado:* ✅

---

**6. Middleware de Laravel para autenticar y limitar tasa en endpoints de IA.**

*Respuesta:* `auth:sanctum` (o `auth:api`) para autenticar y `throttle:<n>,1` para el límite por minuto, ambos en el grupo de rutas.

*En VivaModa:* el equivalente en Express son dos middlewares propios: `attachUser` (JWT) y `aiRateLimit` (`src/middleware/ai-guard.js`), montados sobre todo `/api/ai`. Devuelve cabeceras `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` y **429 con `Retry-After`**; las rutas con imagen tienen un tope más bajo (`HEAVY`).

*Estado:* 🟡 (equivalente correcto; el stack es Express)

---

**7. Patrón de arquitectura para transmitir respuestas por partes en tiempo real desde un LLM.**

*Respuesta:* streaming por **SSE** (Server-Sent Events) para texto unidireccional; WebSocket solo si hace falta bidireccionalidad.

*En VivaModa:* `POST /api/ai/chat/stream` responde `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, y emite eventos `start`, `delta`, `done` y `error` (`src/routes/ai.js:144`). El frontend lo consume con `VM.aiChat()` y escribe el texto mientras llega.

*Estado:* ✅

---

**8. Componente de Django REST Framework que serializa objetos a JSON.**

*Respuesta:* los **serializers** (`serializers.ModelSerializer` / `Serializer`), que convierten instancias y validan la entrada.

*En VivaModa:* ➖ no hay DRF. El equivalente es doble: respuestas JSON construidas a mano en los routers y **validación de entrada con Zod** (`src/middleware/validate.js` + `src/schemas/ai.js`), que es la otra mitad del trabajo de un serializer. El contrato público está en OpenAPI 3.1 (`/api/docs/openapi.json`).

*Estado:* ➖ (equivalente: Zod + JSON manual)

---

**9. Práctica que evita el acoplamiento directo entre el código web y los modelos de IA.**

*Respuesta:* una capa de abstracción (adaptador o servicio) con contrato estable, y modelos tratados como artefactos versionados, no como código embebido.

*En VivaModa:* tres piezas lo materializan: `services/llm-provider.js` (un único punto para Gemini, DeepSeek, OpenRouter o cualquier API compatible, con fallback al motor local), el sidecar de embeddings tras HTTP, y los artefactos en `ai/models/*.json` + `ai/artifacts/*` que se recargan por `mtime` sin reiniciar (`services/recommender.js`). Cambiar de proveedor o reentrenar no toca ni una ruta.

*Estado:* ✅

---

**10. Estándar de autorización más adecuado (enunciado incompleto en el balotario).**

*Respuesta:* para una API consumida por SPA y servicios, **OAuth 2.1 / JWT Bearer** con roles y scopes; sesiones con cookie solo para el frontend propio.

*En VivaModa:* JWT firmado con `JWT_SECRET`, `Authorization: Bearer <token>`, roles `client`/`staff`/`admin` y guardas `requireRole` (`src/middleware/auth.js`). Las rutas internas de IA (`/memory`, `/stats`, `/admin/ia`, `/demand`, `/jobs`) exigen admin; los modelos 3D se sirven con CORS abierto solo para lectura.

*Estado:* ✅

---

# MÓDULO 2 · PIPELINES DE DATOS (ETL / ELT)

**11. Diferencia entre ETL y ELT.**

*Respuesta:* ETL transforma **antes** de cargar (destino con esquema rígido); ELT carga crudo y transforma **dentro** del destino (warehouse con cómputo elástico).

*En VivaModa:* conviven los dos. El pipeline de IA es **ETL**: catálogo → atributos por visión (`extract_attrs.py`) → texto enriquecido → vectores (`build_embeddings.py`) → `product_embeddings`. El pipeline de demanda es **ELT**: se cargan ventas y eventos tal cual y las features se calculan en SQL/Python (`features.py`), con `feature_registry` como contrato.

*Estado:* ✅

---

**12. Qué representa la etapa de «Data Cleaning» en la ingesta para entrenamiento supervisado.**

*Respuesta:* detectar y corregir duplicados, ruido, valores atípicos, nulos y etiquetas erróneas antes de que el modelo aprenda de ellos.

*En VivaModa:* está implementado en el kit de dataset (`backend/tools/dataset-camisetas/`): deduplicación por **SHA-256** en fotos (`recolectar.py`) y por **hash perceptual de 64 bits** en vídeo (`desde-video.py`), descarte por nitidez (varianza del laplaciano), descarte de fotogramas sin pose, conversión de WebP con Pillow y **procedencia y licencia por archivo**. Medición de hoy: 3.028 fotogramas leídos → 79 guardados (56 borrosos, 244 repetidos) → 57 con pose → 23 con máscara de prenda utilizable.

*Estado:* ✅

---

**13. Herramienta de Python para orquestar pipelines complejos de ETL/ELT.**

*Respuesta:* Airflow, Prefect o Dagster para orquestación; dbt para transformación; Luigi/Python puro para lo pequeño.

*En VivaModa:* **no hay orquestador**. La orquestación es explícita y mínima: scripts npm (`ai:attrs`, `ai:embeddings`, `f4:2stage`, `f4:drift`) y la cola `ai_jobs` con `FOR UPDATE SKIP LOCKED`, reintentos y recuperación a los 30 minutos. Es una decisión consciente —y una brecha declarada en el Anexo B— no montar Airflow en una instalación de un solo nodo.

*Estado:* 🟡 (orquestación propia; falta planificador)

---

**14. En qué consiste «One-Hot Encoding».**

*Respuesta:* convertir una categórica en columnas binarias mutuamente excluyentes, una por valor.

*En VivaModa:* se usa en `ai/new_products.py:80` con `pd.get_dummies` sobre categoría, tipo, color, material, ocasión y temporada para el modelo de productos nuevos. En el modelo de demanda, las categóricas van como features nativas de XGBoost (que las parte por umbrales) en lugar de one-hot, para no explotar la dimensión.

*Estado:* ✅

---

**15. Por qué es crítico el escalamiento antes de SVM o redes neuronales.**

*Respuesta:* porque esas técnicas miden distancias o gradientes y una feature con rango 10.000 domina sobre otra de rango 1, distorsionando el ajuste y la convergencia.

*En VivaModa:* `ai/new_products.py:103-105` aplica `StandardScaler` antes de la etapa densa; en los embeddings la normalización es **L2** (`embed_server.py` normaliza los 512-d para que el coseno sea comparable), y en el two-tower la torre de usuario normaliza su salida antes del producto escalar (`services/recommender.js`).

*Estado:* ✅

---

**16. Qué problema ocurre si el escalador se ajusta con train + test.**

*Respuesta:* **fuga de información**: la media y la desviación del test entran en el entrenamiento, las métricas salen optimistas y el modelo no se comporta igual en producción.

*En VivaModa:* el caso está resuelto de forma explícita: `new_products.py` ajusta el escalador **solo con los productos antiguos** (`StandardScaler().fit(...[viejos])`) y lo aplica a los nuevos. En demanda, `features.py` registra qué features pueden usar el futuro (`feature_registry`, validación anti-leakage) y el modelo se valida con **holdout y validación rodante**, no con el conjunto completo.

*Estado:* ✅

---

**17. Función de la etapa de «Data Ingestion» en una arquitectura web inteligente.**

*Respuesta:* traer datos de fuentes externas o del propio producto de forma fiable, idempotente y reanudable, dejándolos disponibles para transformación.

*En VivaModa:* tres ingestas conviven: catálogo externo por API (`src/seed-external.js`, DummyJSON, idempotente por SKU `-EXT`), señales de uso (`ai_events`, `ai_memory`, eventos simulados con `ai:sim-eventos`) y ventas (`src/jobs/sync-sales.js`). El kit de dataset añade ingesta de imágenes con reanudación (`estado.json`) y respeto de `Retry-After`.

*Estado:* ✅

---

**18. Cuándo preferir streaming sobre batch.**

*Respuesta:* cuando la decisión pierde valor con el retraso: fraude, detección de anomalías, personalización en sesión, alertas operativas.

*En VivaModa:* el producto **no ingiere streams**: la demanda se procesa por lotes (features semanales) y las señales de clic se escriben en `ai_events` para el recomendador, pero sin motor de streaming. Lo más cercano es el SSE del chat (streaming de *salida*, no de ingesta). Para el probador AR, el «streaming» es el vídeo de la cámara procesado en el navegador, que no pasa por el servidor.

*Estado:* 🟡 (streaming de salida sí; ingesta en tiempo real no)

---

**19. En ELT sobre warehouses cloud, qué lenguaje se usa para las transformaciones.**

*Respuesta:* **SQL** (con dbt/Jinja para versionarlo); Python/UDF solo para lo que el SQL no cubre.

*En VivaModa:* ➖ no hay BigQuery ni Snowflake. El equivalente es PostgreSQL con SQL versionado en el repositorio: `backend/ai/sql/proveedores.sql`, migraciones `db/migrations/*.sql` y consultas parametrizadas en `db.js`. El principio —transformar con SQL revisable en Git— se cumple.

*Estado:* ➖ (equivalente en PostgreSQL)

---

**20. Qué es el «Data Lineage».**

*Respuesta:* la trazabilidad de cada dato: de qué fuente salió, qué transformaciones sufrió y qué modelos o informes lo consumen.

*En VivaModa:* está parcialmente implementado y es uno de los puntos fuertes del kit nuevo: `manifiesto.jsonl` guarda por imagen fuente, licencia, autor, URL, hash y fecha; `atribucion.csv` lo replica para citación; `feature_registry` documenta origen y ventana de cada feature; `model_runs` registra run, métricas y artefacto; `ai_usage` registra proveedor, modelo, tokens y costo por llamada. Falta un grafo de linaje formal (DVC/OpenLineage).

*Estado:* 🟡

---

# MÓDULO 3 · MACHINE LEARNING SUPERVISADO Y NO SUPERVISADO

**21. Característica distintiva del aprendizaje supervisado.**

*Respuesta:* hay etiquetas (la respuesta correcta) y el objetivo es aprender el mapeo entrada → etiqueta.

*En VivaModa:* el modelo de demanda aprende de ventas observadas por SKU/tienda/semana (etiqueta = unidades), y el recomendador de eventos con señal (vista < clic < carrito < compra). El caso no supervisado está en los embeddings de FashionCLIP, que no necesitan etiqueta.

*Estado:* ✅

---

**22. Predecir el precio continuo de una vivienda: ¿qué tipo de problema es?**

*Respuesta:* regresión (supervisado, salida continua).

*En VivaModa:* el equivalente es la previsión de **unidades vendidas** por SKU/tienda/semana: un two-stage donde el clasificador decide si habrá venta (AUC 0,951 en el holdout) y el regresor estima la magnitud (`ai/train_two_stage.py`, métricas MAE y MAPE en `informe-fase4.json`).

*Estado:* ✅

---

**23. Métrica que mide VP / (VP + FP).**

*Respuesta:* **precisión** (precision).

*En VivaModa:* se calcula en la validación del RAG: `validar_fase1.mjs:98` obtiene la precisión como productos citados que existen sobre el total citado, y da **100 % (10/10 consultas sin invenciones)**. En el clasificador de demanda se reporta además AUC, porque con clases desbalanceadas la precisión sola engaña.

*Estado:* ✅

---

**24. Qué es un «Falso Positivo» en un detector de spam.**

*Respuesta:* un correo legítimo marcado como spam; el coste lo paga el usuario.

*En VivaModa:* el caso análogo es la moderación de Aria: un falso positivo es una consulta de moda legítima bloqueada por las reglas de `services/moderation.js` (inyección de prompt, jailbreak, exfiltración). Por eso las reglas son **deterministas y explicables** y devuelven un código, en vez de un clasificador opaco: permite medir y afinar falsos positivos.

*Estado:* ✅

---

**25. Algoritmo no supervisado para agrupar clientes sin etiquetas.**

*Respuesta:* **k-means** (o DBSCAN / clustering jerárquico) sobre features de comportamiento.

*En VivaModa:* **no hay clustering implementado**. La segmentación existe por reglas de negocio (Gold/Black/Classic en `users.vip_tier`) y por memoria de cliente (`ai_memory`), pero no por agrupamiento. El Anexo C.2 ya lo marcaba como acción pendiente («documentar clustering de catálogo»).

*Estado:* ⛔ Brecha

---

**26. En qué consiste PCA.**

*Respuesta:* proyección lineal a las direcciones de máxima varianza, para reducir dimensión perdiendo lo mínimo y poder visualizar o desacoplar features.

*En VivaModa:* **no se usa**. La reducción de dimensión del proyecto es de otro tipo: FashionCLIP produce 512-d y la torre de ítems del recomendador proyecta a 128-d por aprendizaje (`train_two_tower.py`), no por PCA. No hay análisis de componentes en el código.

*Estado:* ⛔ Brecha

---

**27. Qué indica un R² cercano a 1.**

*Respuesta:* que el modelo explica casi toda la varianza de la variable objetivo; en regresión lineal, ajuste casi perfecto (y sospechoso si es en test con datos ruidosos).

*En VivaModa:* el R² se usa como criterio en el modelo de perfil de prenda por ángulo: `entrenar-perfil.py` lo reporta en test y el resultado de hoy fue **R² = −0,04** con 23 fotogramas útiles, es decir, **el modelo no explica nada** y por eso no se integró en el espejo. Es el ejemplo real de cómo se lee la métrica: un R² negativo no es «casi cero», es «peor que la media».

*Estado:* ✅

---

**28. Modelo con 99 % en train y 55 % en test: ¿qué problema sufre?**

*Respuesta:* **sobreajuste** (overfitting): memoriza el entrenamiento y no generaliza; se corrige con más datos, regularización, dropout, validación y modelos más simples.

*En VivaModa:* está documentado con cifras: el fine-tuning de la torre de texto de FashionCLIP subió en validación (0,5455 → 0,6364 de recall) pero en test quedó **igual que la base (0,9284, mejora 0,0)**, así que el checkpoint es *opt-in* y no se adoptó (`ai/models/text-finetuned.json`). Es justo el caso de mejora aparente que no se traslada.

*Estado:* ✅

---

**29. Algoritmo de ensamble con Bagging sobre árboles.**

*Respuesta:* **Random Forest** (bagging: muestras y features aleatorias, promedio). XGBoost/LightGBM son **boosting** (árboles secuenciales que corrigen el error anterior).

*En VivaModa:* se usa **boosting**: two-stage XGBoost en `train_two_stage.py`. La distinción se explica porque importa: con 43,8 % de ceros en las ventas, el boosting con `scale_pos_weight` y dos etapas funciona mejor que un bosque que promedia.

*Estado:* ✅

---

**30. Objetivo de t-SNE.**

*Respuesta:* reducción no lineal para **visualizar** estructura en 2D/3D preservando vecindades; no sirve para features de producción.

*En VivaModa:* **no se usa**. Para inspeccionar los espacios de embeddings hay un script comparativo (`ai/comparar-espacios.mjs`) que mide recall por espacio (imagen, texto, fusión) en lugar de proyectar. No hay t-SNE ni UMAP en el repositorio.

*Estado:* ⛔ Brecha

---

# MÓDULO 4 · DEEP LEARNING

**31. Función de activación en la salida de una clasificación multiclase excluyente.**

*Respuesta:* **softmax** (con pérdida de entropía cruzada categórica).

*En VivaModa:* no hay un clasificador multiclase propio; el caso más cercano es el segmentador de persona/ropa de MediaPipe (6 clases) que se usa en el kit de dataset y la clase 4 se extrae de la máscara de categorías (`entrenar-perfil.py`). En el clasificador de ocurrencia de demanda, que es binario, la salida es sigmoide + logloss.

*Estado:* ✅ (conceptual, aplicado en binario y en segmentación preentrenada)

---

**32. Función del «Backpropagation».**

*Respuesta:* calcular el gradiente de la pérdida respecto a cada peso aplicando la regla de la cadena, para que el optimizador actualice los parámetros.

*En VivaModa:* se usa en `ai/finetune_text.py`: se congela el modelo de visión, se entrena la torre de texto con pares imagen-texto del catálogo (298 SKU, validación separada) y el resultado se guarda como checkpoint opcional (`EMBED_TEXT_WEIGHTS`). Es el único entrenamiento con retropropagación del proyecto; el recomendador y el pronóstico son modelos supervisados clásicos.

*Estado:* ✅

---

**33. Por qué las CNN son eficientes en imágenes frente a las MLP.**

*Respuesta:* comparten pesos, tienen campo receptivo local y explotan la estructura espacial, reduciendo parámetros y preservando la vecindad de píxeles.

*En VivaModa:* el codificador visual es **CLIP ViT-B/32**, un Transformer de parches, no una CNN: se beneficia de la atención y del preentrenamiento a gran escala más que de la convolución. La eficiencia práctica se logra con el *batching* del sidecar, el redimensionado a 640 px (`MAX_LADO`) y la normalización L2.

*Estado:* 🟡 (matiz: el proyecto usa ViT; el argumento CNN se explica en el informe)

---

**34. Técnica de regularización que apaga neuronas al azar.**

*Respuesta:* **dropout** (con `p` entre 0,1 y 0,5), activo solo en entrenamiento.

*En VivaModa:* el two-tower usa capas densas con ReLU y L2, pero **no configura dropout explícito**; la regularización efectiva es la normalización L2, el tamaño pequeño del modelo (128-d) y la validación. En el fine-tuning de CLIP se usa aumento de datos y early stopping por recall de validación.

*Estado:* 🟡 (concepto cubierto, no aplicado como capa)

---

**35. Componente del Transformer que permite paralelizar la secuencia.**

*Respuesta:* la **auto-atención** (self-attention) multi-cabeza, que relaciona cualquier par de posiciones en un solo paso, más la codificación posicional.

*En VivaModa:* es la base de los LLM que usa el proyecto (Gemini, DeepSeek, Llama) y de FashionCLIP (ViT). El proyecto no implementa atención propia: la consume vía API o vía `open_clip`.

*Estado:* ✅ (conceptual y usada como dependencia)

---

**36. Qué representa un «Embedding».**

*Respuesta:* un vector denso que codifica el significado de un texto, imagen o ítem, de modo que la proximidad geométrica refleje similitud semántica.

*En VivaModa:* es el corazón del RAG: FashionCLIP genera **512-d** para imagen, texto y fusión; se guardan en `product_embeddings` con índice HNSW y se comparan por coseno. El recomendador añade un embedding aprendido de 128-d por ítem.

*Estado:* ✅

---

**37. Ventaja del «Transfer Learning».**

*Respuesta:* partir de un modelo preentrenado en datos masivos reduce datos y cómputo necesarios, y suele mejorar la generalización frente a entrenar desde cero.

*En VivaModa:* todo el sistema se apoya en ello: FashionCLIP congelado (cero entrenamiento para el RAG), un fine-tuning acotado de 298 SKU para la torre de texto, y LLM de terceros usados con prompting. Es la única vía realista con una RTX 3050 de 4 GB.

*Estado:* ✅

---

**38. Técnica que reduce la precisión numérica de los pesos (FP32 → INT8).**

*Respuesta:* **cuantización** (post-training o QAT), con calibración; típicamente 4× menos memoria y 2-4× más velocidad con pérdida mínima.

*En VivaModa:* el único modelo que se ejecuta cuantizado es el TTS local del chatbot: `Xenova/mms-tts-spa` corre en el navegador con **Transformers.js + ONNX Runtime Web (WASM)**, servido desde `/vendor/voz-local/`. El backend no exporta modelos a INT8: esa es una brecha del Anexo B.

*Estado:* 🟡 (en cliente sí; en servidor no)

---

**39. Pérdida adecuada para clasificación binaria (detector de enfermedades).**

*Respuesta:* **entropía cruzada binaria** (BCE / log loss), o focal loss si hay desbalance extremo; nunca MSE.

*En VivaModa:* el two-stage usa clasificación binaria de ocurrencia con XGBoost (`binary:logistic`, optimiza logloss) y el desbalance se trata con `scale_pos_weight` y la segunda etapa de magnitud. El caso de radiografías no existe en el proyecto, pero la elección de pérdida es la misma.

*Estado:* ✅

---

**40. Qué significa «Temperature» en la generación de un LLM.**

*Respuesta:* escala los logits antes del muestreo: baja (0-0,3) = determinista y fiel; alta (0,8-1,2) = creativa y dispersa.

*En VivaModa:* se configura por caso de uso en `callChat()` (`services/llm-provider.js`): baja para análisis estructurado y text-to-SQL (donde la salida debe ser JSON válido o SQL ejecutable) y algo más alta para copy de moda y descripciones. El Anexo A documenta el rango 0-0,7 usado.

*Estado:* ✅

---

# MÓDULO 5 · BASES DE DATOS (RELACIONALES, NOSQL, VECTORIALES)

**41. Base de datos especializada en búsqueda por similitud sobre vectores.**

*Respuesta:* base de datos vectorial (Pinecone, Weaviate, Qdrant, Milvus) o una extensión vectorial sobre SQL (pgvector).

*En VivaModa:* **pgvector** sobre PostgreSQL 16, con columnas `vector(512)` para imagen, texto y fusión, e índices **HNSW** con `vector_cosine_ops` (`db/migrations/001_ai_core.sql:28-32`). No hay motor vectorial externo: 353 SKU no lo justifican.

*Estado:* ✅

---

**42. Rol de la base vectorial en un RAG.**

*Respuesta:* recuperar los fragmentos o ítems más similares a la consulta para acotar el contexto que recibe el generador.

*En VivaModa:* recupera top-20 productos por coseno con filtros SQL (género, categoría, precio, stock), el re-ranker deja 5 y el LLM **solo** puede citar esos 5. Después `verificarCitados()` comprueba que los SKU citados existen: grounding 100 %.

*Estado:* ✅

---

**43. Métrica de similitud que mide el ángulo entre vectores normalizados.**

*Respuesta:* **similitud coseno** (equivalente al producto escalar si están normalizados).

*En VivaModa:* `1 - (vec <=> $1)` con el operador coseno de pgvector, y los vectores salen normalizados L2 desde el sidecar precisamente para que la comparación sea válida.

*Estado:* ✅

---

**44. Ventaja de `pgvector` frente a un clúster vectorial dedicado.**

*Respuesta:* un solo motor, transacciones y joins con los datos de negocio, sin sincronización ni coste extra; a cambio, menos escala y menos funciones ANN avanzadas.

*En VivaModa:* es la decisión documentada en `ai/README.md`: el catálogo, el stock, el carrito y los vectores viven juntos, así que el filtro por talla/stock es un `WHERE` normal y no una segunda consulta a otro sistema.

*Estado:* ✅

---

**45. Función de Redis en una aplicación predictiva web.**

*Respuesta:* caché en memoria clave-valor para sesiones, contadores, rate limit distribuido y colas ligeras, con TTL.

*En VivaModa:* **no hay Redis**. El rate limit es un `Map` en memoria del proceso (`ai-guard.js`), con la limitación declarada: varias réplicas llevarían cuentas distintas. La caché de búsqueda web usa la tabla `ai_web_cache` (TTL 6 h) y los artefactos del recomendador se cachean en memoria con control de `mtime`.

*Estado:* 🟡 (equivalente sin Redis; limitación conocida)

---

**46. Elemento esencial en columnas usadas en WHERE y JOIN.**

*Respuesta:* **índices** (B-tree por defecto; compuesto o parcial según la consulta), para evitar escaneos completos.

*En VivaModa:* el esquema crea índices únicos e índices de consulta (`idx_ai_events_sku`, `idx_ai_events_user`, `idx_ai_memory_owner` con `COALESCE` para soportar usuario o sesión anónima) y los HNSW para los vectores. Las claves primarias y `UNIQUE` cubren los accesos por SKU, correo y código de empleado.

*Estado:* ✅

---

**47. Estrategia de sharding (particionamiento) en sistemas predictivos grandes.**

*Respuesta:* partir por una clave de alta cardinalidad y bajo cruce (usuario, tenant, región) o por tiempo en tablas de hechos, con enrutamiento en la capa de datos.

*En VivaModa:* **no hay sharding**: una sola instancia de PostgreSQL con 354 productos y 138.944 filas de historial. Se documenta como capacidad futura, no como necesidad actual. Lo que sí existe es separación lógica por tienda (`store_id`) y por canal.

*Estado:* ⛔ Brecha (justificada por escala)

---

**48. En qué consiste el «Chunking» antes de guardar en una base vectorial.**

*Respuesta:* trocear documentos largos en fragmentos coherentes (por párrafo, sección o ventana con solape) para que cada vector represente una unidad recuperable.

*En VivaModa:* el «documento» es la ficha de producto: los atributos extraídos por visión se componen en un texto enriquecido de **hasta 260 caracteres** por prenda, y de ahí salen los vectores de texto y de fusión. No hay troceo con solape porque la unidad natural es el producto.

*Estado:* ✅

---

**49. Diferencia entre base local (SQLite/Chroma) y externa cloud (Pinecone/RDS).**

*Respuesta:* la local es un archivo o proceso embebido (cero latencia de red, sin concurrencia ni respaldo gestionado); la cloud ofrece escala, réplicas, backups y disponibilidad, con coste y latencia de red.

*En VivaModa:* desarrollo con PostgreSQL en Docker local; producción propuesta sobre Supabase gestionado (`deploy/DESPLIEGUE.md`). El kit de dataset usa ficheros locales (JSONL/CSV) para el manifiesto, que es el extremo local del mismo espectro.

*Estado:* ✅

---

**50. Técnica de indexación ANN habitual por su equilibrio velocidad/precisión.**

*Respuesta:* **HNSW** (grafo de vecinos pequeños mundos jerárquico), con IVF-PQ como alternativa para volúmenes muy grandes.

*En VivaModa:* HNSW sobre los tres espacios (`image_vec`, `text_vec`, `fused_vec`) en la migración 001. El reindexado se hace con `npm run ai:embeddings -- --force`.

*Estado:* ✅

---

# MÓDULO 6 · AVATARES 3D E INTERFACES INTERACTIVAS

**51. Tecnología web para 3D acelerado por GPU sin plugins.**

*Respuesta:* **WebGL** (y WebGPU como evolución), a través de Three.js o Babylon.js.

*En VivaModa:* Three.js **r128** + WebGL en la tienda VR (`frontends/tienda-vr`, `ar-lens`), con navegación en primera persona, escenarios y avatares. La CSP autoriza `wasm-unsafe-eval` y `blob:` justamente para texturas y workers.

*Estado:* ✅

---

**52. Formato 3D abierto recomendado para web.**

*Respuesta:* **glTF/GLB** (binario, con materiales PBR); USDZ como complemento para AR en iOS.

*En VivaModa:* exportación GLB con Blender (`tools/modelos3d/generar_modelos.py`) y USDZ opcional; el servidor sirve los MIME exactos (`model/gltf-binary`, `model/vnd.usdz+zip`) para que Scene Viewer y Quick Look los acepten, con caché de una semana.

*Estado:* ✅

---

**53. Qué es un «Visema».**

*Respuesta:* la unidad visual del habla (forma de boca/labios asociada a un fonema), base de la sincronización labial; los estándares típicos son 15 visemas Oculus o 52 blendshapes ARKit.

*En VivaModa:* **no hay visemas**. Hay blendshapes, pero de **expresión facial** para los filtros AR (`FaceLandmarker` con 478 puntos y `outputFaceBlendshapes: true`, `ar-lens/lente.js:1186`), no de habla. El Anexo B describe el plan fonema→visema→morph targets y el informe v1.2 lo declara brecha.

*Estado:* 🟡 (blendshapes sí; visemas no)

---

**54. Combinación de servicios para voz a voz en tiempo real con avatar.**

*Respuesta:* STT (Whisper/Deepgram) → LLM → TTS con streaming (ElevenLabs/Azure) → visemas → render del avatar.

*En VivaModa:* la cadena está a medias y de forma deliberada: el chatbot ya **habla** con TTS local (`Xenova/mms-tts-spa` en WASM, verificado con 84.992 muestras a 16 kHz en 8,9 s), pero **no escucha** (no hay STT en el backend) y no hay avatar animado que lo acompañe. El canal de entrada sigue siendo texto.

*Estado:* 🟡

---

**55. Biblioteca JS basada en WebGL para escenas 3D.**

*Respuesta:* **Three.js** (o Babylon.js), con GLTFLoader, luces, cámaras y OrbitControls.

*En VivaModa:* Three.js es la única librería 3D del frontend, usada tanto en la tienda VR como en el cargador de accesorios de la lente AR (`ar-lens/accesorio3d.js`).

*Estado:* ✅

---

**56. Cómo se logra lip-sync en tiempo real con baja latencia.**

*Respuesta:* alinear el audio con una secuencia de visemas (forzado o estimada) y aplicar los pesos a los morph targets del avatar en cada fotograma, con antelación de unos 50-80 ms.

*En VivaModa:* **no está implementado**. El TTS devuelve audio y el texto se escribe, pero no se genera timeline de visemas ni se anima ninguna boca. Es la brecha más visible de la capa de avatar.

*Estado:* ⛔ Brecha

---

**57. Función de plataformas de avatares generados por IA en vídeo (HeyGen, D-ID).**

*Respuesta:* generar vídeo de un presentador sintético a partir de texto/audio, evitando renderizar y animar el avatar en el cliente.

*En VivaModa:* no se usan. La generación visual del proyecto va por otro camino: **FLUX.1-schnell** en Cloudflare Workers AI para previsualizaciones y **IDM-VTON** en un Space de Hugging Face para el probador (imagen estática, no vídeo). El avatarlos 3D se renderiza en cliente.

*Estado:* 🟡 (equivalente estático, no vídeo)

---

**58. Protocolo para vídeo/audio bidireccional de ultrabaja latencia.**

*Respuesta:* **WebRTC** (SRTP/UDP, con ICE/STUN/TURN); WebSocket solo para señalización o datos.

*En VivaModa:* **no hay WebRTC**. La comunicación en vivo es SSE (servidor → cliente) y HTTP normal; la cámara del probador AR se procesa localmente con MediaPipe y no sale del navegador.

*Estado:* ⛔ Brecha

---

**59. Qué son «Blendshapes» o «Morph Targets».**

*Respuesta:* mallas deformadas precalculadas que se mezclan con pesos (0-1) para expresar movimientos faciales sin animación esquelética.

*En VivaModa:* se **leen** con FaceLandmarker en la lente AR: las categorías de blendshapes (`browInnerUp`, `jawOpen`, etc.) se mapean a parámetros de filtros y accesorios (`lente.js:1416`). No se **escriben** sobre un avatar glTF: eso queda para el plan de visemas.

*Estado:* ✅ (lectura) / brecha en escritura

---

**60. Ventaja de animar el avatar en el cliente frente a transmitir vídeo renderizado.**

*Respuesta:* menor ancho de banda, interactividad real, sin coste de GPU en servidor y sin latencia de vídeo; a cambio, el cliente debe poder renderizar.

*En VivaModa:* es exactamente el enfoque: GLB/USDZ servidos como estáticos con caché, render por GPU del dispositivo, y el presupuesto de 5 MB por modelo. La contrapartida asumida es que un móvil modesto baja los fps.

*Estado:* ✅

---

# MÓDULO 7 · ASISTENTES INTELIGENTES Y SISTEMAS PREDICTIVOS

**61. Qué es un Agente Inteligente en una aplicación web moderna.**

*Respuesta:* un componente que percibe contexto, decide y actúa usando herramientas, con memoria y un objetivo, no solo un generador de texto.

*En VivaModa:* Aria es un agente real: recibe mensaje + perfil + carrito + pedidos + stock, decide si consultar el catálogo, la memoria, la web o la base (text-to-SQL), y responde con acciones (sugerencias con SKU y tallas). Se orquesta en `services/chat-context.js` y `routes/ai.js`.

*Estado:* ✅

---

**62. Qué es «Tool Calling» / «Function Calling».**

*Respuesta:* declarar funciones al modelo y dejar que emita una llamada estructurada (nombre + argumentos) que el backend ejecuta y devuelve como observación.

*En VivaModa:* las herramientas existen como funciones del servidor y el modelo las invoca por contrato de prompt, no por el esquema formal de `tools` de la API: búsqueda en catálogo, consulta de pedidos, memoria del cliente, búsqueda web y text-to-SQL en transacción `READ ONLY`. Funciona, pero la adopción del esquema nativo de function calling es una mejora pendiente del Anexo A.

*Estado:* 🟡

---

**63. Framework de Python para pipelines con LLM y agentes.**

*Respuesta:* LangChain / LangGraph, LlamaIndex o Pydantic AI; con orquestación propia cuando el flujo es pequeño.

*En VivaModa:* **no usa framework**: el orquestador es propio, en Node, con fases explícitas (planner → retrieval → rerank → generate → verificación) y el sidecar Python solo hace embeddings. La decisión está razonada en `ai/README.md`: evitar duplicar catálogo, auth y carrito en un segundo servicio.

*Estado:* 🟡 (orquestación propia, sin framework)

---

**64. En qué consiste el «Prompt Engineering».**

*Respuesta:* diseñar instrucciones, contexto, ejemplos y formato de salida para obtener respuestas fiables y acotadas del modelo.

*En VivaModa:* hay prompts versionados por caso (Aria, asesor RAG, analista admin, estilista visual, traductor), con delimitadores, orden de no recomendar fuera del contexto, salida JSON cuando se parsea, y few-shot en el análisis de outfit.

*Estado:* ✅

---

**65. Qué es la «Memoria de Conversación».**

*Respuesta:* el estado persistido del diálogo (turnos, preferencias, hechos aprendidos) que se recupera entre mensajes y sesiones.

*En VivaModa:* doble capa: `ai_sessions.messages` guarda el hilo y `ai_memory` guarda **hechos** con confianza y fuente (talla, presupuesto, colores, para quién busca), corregibles y olvidables desde el panel admin. Viaja entre dispositivos porque vive en la base, no en el navegador.

*Estado:* ✅

---

**66. Qué es el «Filtrado Colaborativo» en un e-commerce.**

*Respuesta:* recomendar a partir de patrones de usuarios similares (user-user) o de ítems co-consumidos (item-item), sin usar el contenido del producto.

*En VivaModa:* el enfoque es el equivalente moderno: un **two-tower** entrenado con feedback implícito (vista 1,0 · clic 1,5 · carrito 2,5 · compra 3,0), que aprende un vector de usuario y otro de ítem y los cruza por producto escalar. El filtrado colaborativo clásico no está implementado.

*Estado:* 🟡

---

**67. Qué es una «Alucinación».**

*Respuesta:* una afirmación del modelo que suena plausible pero es falsa o no está respaldada por el contexto.

*En VivaModa:* se combate con RAG acotado a 5 productos, orden explícita de no inventar y verificación posterior: `verificarCitados()` comprueba que cada SKU citado existe en el catálogo (100 % en 10/10 consultas). El fallback a motor local también elimina la invención cuando no hay LLM.

*Estado:* ✅

---

**68. Arquitectura que reduce alucinaciones restringiendo el conocimiento.**

*Respuesta:* **RAG** (Retrieval-Augmented Generation): recuperar de una base documental comprobada y generar solo sobre ese contexto.

*En VivaModa:* está implementado de punta a punta con pgvector, re-ranker y *grounding* medido (ver 42 y 67).

*Estado:* ✅

---

**69. Qué datos alimentan un modelo de mantenimiento industrial predictivo.**

*Respuesta:* series de sensores (vibración, temperatura, presión), horas de operación, historial de fallos y órdenes de mantenimiento.

*En VivaModa:* ➖ no hay mantenimiento industrial. El análogo es la previsión de demanda: ventas por SKU/tienda/semana, calendario, precios, promociones, stock y atributos de prenda (26 features con registro anti-leakage). La disciplina de datos es la misma.

*Estado:* ➖ (equivalente: demanda e inventario)

---

**70. Qué son los «Guardrails».**

*Respuesta:* límites que impiden que el asistente haga daño: moderación de entrada/salida, restricción de herramientas, límites de coste, trazabilidad y escalado a humano.

*En VivaModa:* cuatro capas reales: `moderation.js` (inyección de prompt, jailbreak, exfiltración de secretos, redacción de claves), `ai-guard.js` (rate limit por usuario/IP y presupuesto diario en USD con 429), SQL en transacción `READ ONLY` para text-to-SQL y telemetría `ai_usage` con proveedor, tokens y costo. Las reglas son deterministas para poder auditarlas.

*Estado:* ✅

---

# MÓDULO 8 · MLOPS Y EVALUACIÓN DE MODELOS

**71. Qué es MLOps.**

*Respuesta:* llevar el ciclo de vida del modelo (datos, entrenamiento, evaluación, despliegue, monitoreo, reentrenamiento) con las mismas prácticas que el software: versionado, CI, automatización y trazabilidad.

*En VivaModa:* hay MLOps **parcial y honesto**: migraciones SQL versionadas, artefactos con métricas en JSON, `model_runs` como registro, PSI para deriva, pruebas de humo en CI y scripts reproducibles (`ai:validar`, `f4:informe`). Faltan MLflow/DVC, planificador de reentrenamiento y despliegue en sombra.

*Estado:* 🟡

---

**72. Qué ocurre en el «Concept Drift».**

*Respuesta:* cambia la relación entre entradas y objetivo (no solo la distribución de entradas), el modelo pierde validez y hay que reentrenar o reajustar.

*En VivaModa:* se monitorea con **PSI** por feature en `ai/drift_y_futuro.py`, con umbrales explícitos: <0,10 estable, <0,25 vigilar, ≥0,25 deriva. El resultado se guarda en `drift_metrics` y se marca la feature para revisión; el reentrenamiento automático es propuesto, no implementado.

*Estado:* ✅ (detección) / 🟡 (reentrenamiento automático)

---

**73. Herramienta de código abierto para tracking de experimentos y registro de modelos.**

*Respuesta:* **MLflow** (también Weights & Biases, DVC, Neptune).

*En VivaModa:* **no se usa MLflow**. El registro es propio: tabla `model_runs` (run, métricas, artefacto) más los JSON en `ai/models/*.json` (`two_tower.json`, `text-finetuned.json`) y `ai/informe-fase4.json`. Cumple la función mínima de trazabilidad, no el estándar.

*Estado:* 🟡

---

**74. Por qué «Accuracy» engaña con desbalance (99/1).**

*Respuesta:* porque un modelo que siempre predice la clase mayoritaria acierta el 99 % sin detectar nada; hacen falta precisión, recall, F1, AUC y matrices de confusión.

*En VivaModa:* el caso es real: **43,8 % de las filas con cero ventas**. Por eso el modelo se evalúa con AUC (0,951), MAE y MAPE, y no con exactitud; el clasificador de ocurrencia usa `scale_pos_weight`.

*Estado:* ✅

---

**75. Qué indica el ROC-AUC.**

*Respuesta:* la probabilidad de que el modelo puntúe un positivo real por encima de un negativo elegido al azar, en todo el rango de umbrales (0,5 = azar, 1 = perfecto).

*En VivaModa:* `roc_auc_score` en `train_two_stage.py:124`, reportado en `informe-fase4.json` con **AUC 0,951** en el holdout. Se acompaña de MAE/MAPE porque el AUC no dice nada de la magnitud.

*Estado:* ✅

---

**76. Función de Swagger/OpenAPI en APIs de IA.**

*Respuesta:* describir el contrato (rutas, esquemas, códigos, auth) de forma legible por humanos y por herramientas, habilitando clientes y pruebas.

*En VivaModa:* `GET /api/docs` sirve **Swagger UI** y `/api/docs/openapi.json` la especificación **OpenAPI 3.1**, escrita a mano, que cubre IA y cola (11 rutas) con esquemas coherentes con Zod (`src/routes/docs.js`).

*Estado:* ✅

---

**77. Por qué usar ONNX en web frente al framework de entrenamiento.**

*Respuesta:* ONNX separa el modelo del framework: inferencia portable, más ligera, con runtimes optimizados por hardware y sin arrastrar la librería de entrenamiento.

*En VivaModa:* se usa en el cliente: el TTS corre con **ONNX Runtime Web** vía Transformers.js (importmap inyectado desde `server.js`). En servidor, la exportación ONNX de FashionCLIP y del two-tower sigue pendiente (Anexo B, OE-1).

*Estado:* 🟡 (cliente sí, servidor no)

---

**78. Qué es el «A/B Testing» en soluciones predictivas.**

*Respuesta:* repartir tráfico entre dos variantes (modelo viejo vs. nuevo) y comparar métricas de negocio con significación estadística antes de generalizar.

*En VivaModa:* **no está implementado**. Hay evaluación offline (gold set de 200, Recall@10, nDCG@10) y despliegue en sombra propuesto en el plan, pero ningún mecanismo de reparto de tráfico ni de comparación en vivo.

*Estado:* ⛔ Brecha

---

**79. Qué problema resuelve el «Reranking» en RAG.**

*Respuesta:* corregir el orden de los candidatos recuperados por similitud vectorial, que prioriza parecido semántico y no relevancia real, con un modelo más caro aplicado a pocos ítems.

*En VivaModa:* hay re-ranker, pero **heurístico**: combina similitud con coincidencia de ocasión, color, tipo, categoría y stock (`services/style-assistant.js`). No es un cross-encoder entrenado; esa es la mejora de la Fase 1 del plan.

*Estado:* 🟡

---

**80. Qué es la «Explicabilidad de la IA» (XAI).**

*Respuesta:* poder justificar por qué el modelo dio una predicción, con atribuciones por variable, casos similares o reglas auditables.

*En VivaModa:* **SHAP** sobre los dos árboles del two-stage (`TreeExplainer` para ocurrencia y magnitud), con importancias guardadas en `artifacts/shap_importancias.joblib`. En el asistente, la explicabilidad es por diseño: cada sugerencia cita el motivo y las fuentes.

*Estado:* ✅

---

# MÓDULO 9 · INTEGRACIÓN PRÁCTICA BACKEND Y FRONTEND

**81. Cómo exponer en FastAPI/Flask un POST que reciba imagen y devuelva JSON.**

*Respuesta:* `UploadFile`/`request.files` + validación de tipo y tamaño + respuesta `JSONResponse`; en FastAPI, `async def` y `run_in_threadpool` para la inferencia CPU.

*En VivaModa:* ➖ no hay FastAPI. El equivalente Node es `POST /api/ai/visual-search`, que acepta **base64 o binario** con `Content-Type: image/*`, limita tamaño y devuelve `{ results, count, latency_ms, embed_ms }`. La validación de imagen está centralizada en `services/image-input.js`.

*Estado:* ➖ (equivalente en Express)

---

**82. Paquete nativo de Laravel para autenticar APIs con tokens.**

*Respuesta:* **Laravel Sanctum** (tokens personales) o Passport para OAuth2 completo.

*En VivaModa:* ➖ no hay Laravel. El equivalente es JWT propio con `jsonwebtoken`, `bcryptjs` para las contraseñas y middleware `attachUser`/`requireRole`.

*Estado:* ➖ (equivalente: JWT Bearer)

---

**83. Librería de Python para prototipos de IA con interfaz web sin HTML/JS.**

*Respuesta:* **Streamlit** (o Gradio, Dash).

*En VivaModa:* ➖ no se usa. Las interfaces son los mockups HTML reales servidos por Express, y los scripts de Python son de línea de comandos (`ai/*.py`). Para demos rápidas, el sidecar expone HTTP y se prueba con `ai/probar-endpoints.sh`.

*Estado:* ➖ (equivalente: mockups + scripts CLI)

---

**84. Qué cabecera debe configurar el backend para evitar bloqueos CORS.**

*Respuesta:* `Access-Control-Allow-Origin` (con el origen exacto), más `Access-Control-Allow-Methods`, `Allow-Headers` y `Allow-Credentials` cuando aplica; y responder al preflight `OPTIONS`.

*En VivaModa:* CORS **cerrado por defecto** con lista blanca `CORS_ORIGINS` (`src/middleware/security.js`): mismo origen no necesita cabecera; los modelos 3D abren `*` solo para lectura porque Quick Look y Scene Viewer los descargan desde otro origen. Hay prueba de humo de CORS permitido y denegado.

*Estado:* ✅

---

**85. Cómo gestionar la API key de un proveedor externo.**

*Respuesta:* solo en el servidor (variable de entorno o gestor de secretos), nunca en el frontend ni en el repositorio; rotación y mínimo privilegio.

*En VivaModa:* todas las claves viven en `backend/.env` y se leen en `src/config.js`; el navegador solo habla con `/api/ai/*`. Además, `moderation.js` redacta patrones de clave en las respuestas por si alguna se colara en el contexto.

*Estado:* ✅

---

**86. Función asíncrona estándar para consultar el backend sin recargar.**

*Respuesta:* `fetch()` con `async/await` (o `XMLHttpRequest`/axios).

*En VivaModa:* `fetch` en `public/js/common.js` y en el cliente único `VM.aiChat()`, que además consume el SSE del chat.

*Estado:* ✅

---

**87. Formato estandarizado para enviar coordenadas de detección (bounding boxes).**

*Respuesta:* JSON con `{x, y, width, height}` y una convención declarada (píxeles o normalizado 0-1), o COCO `[x, y, w, h]`.

*En VivaModa:* no hay cajas: la lente AR usa **landmarks normalizados** (0-1) de MediaPipe —cara 478 puntos, pose 33— y los convierte a píxeles de canvas con la transformación de la cámara. Las detecciones viajan como arrays de puntos con visibilidad, no como rectángulos.

*Estado:* 🟡 (formato propio, no estándar de cajas)

---

**88. Patrón de frontend para estados complejos del asistente (cargando, respondiendo, error).**

*Respuesta:* una **máquina de estados** explícita (o store con reducer), con estados mutuamente excluyentes y transiciones definidas.

*En VivaModa:* el módulo de voz del hub implementa exactamente eso: estados `inactivo → cargando → listo → hablando → listo`, con error y cancelación, reflejados en la UI. El chat además tiene estados de streaming (`start`, `delta`, `done`, `error`).

*Estado:* ✅

---

**89. Qué validación del lado del servidor previene inyección al enviar texto a un modelo.**

*Respuesta:* validar tipo, longitud y esquema; neutralizar delimitadores y tokens especiales; moderar instrucciones maliciosas; nunca concatenar texto en SQL.

*En VivaModa:* cuatro capas: Zod (`validate.js`, `schemas/ai.js`) con límites de longitud y campos desconocidos descartados; `moderation.js` con reglas de inyección y token injection (`<|im_start|>`, `[INST]`); SQL parametrizado; y text-to-SQL en transacción `READ ONLY`.

*Estado:* ✅

---

**90. Comando CLI de Django para aplicar cambios de esquema.**

*Respuesta:* `python manage.py migrate` (tras `makemigrations`).

*En VivaModa:* ➖ no hay Django. El equivalente son las migraciones SQL numeradas en `backend/db/migrations/` (001 a 005), aplicadas de forma idempotente al arrancar (`ensureSchema()` en `src/db.js`).

*Estado:* ➖ (equivalente: migraciones SQL idempotentes)

---

# MÓDULO 10 · CASOS INTEGRALES, EVALUACIÓN CUALITATIVA Y PRODUCCIÓN

**91. Secuencia de un avatar 3D conversacional en tiempo real (caso Laravel).**

*Respuesta:* navegador captura audio → STT → orquestador (LLM con herramientas) → TTS en streaming + visemas → WebSocket/WebRTC al cliente → morph targets del avatar → audio y vídeo sincronizados.

*En VivaModa:* no hay Laravel ni avatar conversacional completo, pero la secuencia está implementada hasta donde llega el proyecto: navegador → `POST /api/ai/chat/stream` (SSE) → Aria con contexto y herramientas → texto en pantalla → botón «Escuchar» → TTS local en WASM. Falta el tramo de visemas y avatar animado.

*Estado:* 🟡

---

**92. Ventaja de una base híbrida (relacional + vectorial).**

*Respuesta:* negocio y contexto de IA en un mismo sistema: joins con stock y pedidos, una sola transacción, sin sincronización entre motores.

*En VivaModa:* es la arquitectura real: PostgreSQL 16 con tablas de negocio, analíticas (`sales_history`, `feature_registry`, `model_runs`, `drift_metrics`) y `product_embeddings` con HNSW. Una consulta filtra por talla/stock y ordena por coseno a la vez.

*Estado:* ✅

---

**93. Modelo de admisiones con sesgo discriminatorio: qué paso auditar primero.**

*Respuesta:* los **datos y las etiquetas** (representatividad, variables proxy, histórico de decisiones humanas); después la selección de features, la métrica por subgrupos y el umbral.

*En VivaModa:* no hay modelo de admisiones; el criterio se aplicó al proyecto: el histórico de demanda es **sintético y etiquetado como tal** (`is_synthetic`), la UI advierte que valida el pipeline y no la demanda real, `feature_registry` documenta el origen de cada feature y no se usan atributos demográficos. El sesgo de exposición del recomendador está reconocido como riesgo, sin auditoría formal todavía.

*Estado:* 🟡

---

**94. Framework de pruebas para backend e inferencias en un proyecto Django.**

*Respuesta:* `unittest`/`pytest` con `pytest-django`, más pruebas de contrato de la API.

*En VivaModa:* ➖ no hay Django. En Node hay suite de humo con **`node:test`** (`backend/test/smoke.mjs`: salud, seguridad, catálogo, carrito, validación, moderación, admin y docs) ejecutada en CI contra PostgreSQL real; en Python hay scripts de validación (`ai/validar_fase1.mjs`, `ai/evaluar_rag.mjs`) pero **no** una suite `pytest`. Esa es la parte floja.

*Estado:* 🟡 (Node sí; Python sin suite)

---

**95. Herramienta open source para transformaciones SQL versionables en el warehouse.**

*Respuesta:* **dbt** (con modelos `.sql` y tests en Git), o SQLMesh.

*En VivaModa:* no hay dbt. El SQL vive versionado a mano en `backend/ai/sql/proveedores.sql` y en las migraciones, y las transformaciones grandes se hacen en pandas/psycopg (`features.py`). El principio se respeta; la herramienta no.

*Estado:* 🟡

---

**96. Indicador cualitativo de latencia de primera respuesta (TTFT).**

*Respuesta:* **Time To First Token**: tiempo hasta que el usuario ve el primer fragmento de texto.

*En VivaModa:* se mide de dos formas: el SSE permite medirlo en cliente y `ai_usage.latency_ms` registra la latencia total por llamada (p50 1.946 ms, p95 2.890 ms en el chat RAG). El objetivo del tablero es TTFT < 800 ms.

*Estado:* ✅

---

**97. Por qué ONNX Runtime o TensorRT frente a PyTorch completo en producción.**

*Respuesta:* runtime de solo inferencia: menos memoria, arranque más rápido, optimizaciones de grafo y hardware, y sin el peso ni la superficie de ataque del framework de entrenamiento.

*En VivaModa:* se aplica en el cliente con ONNX Runtime Web (TTS). En servidor no hay exportación todavía: FashionCLIP corre con PyTorch CPU en el sidecar (~200 MB de entorno) y ese es el coste que el Anexo B quiere eliminar con ONNX.

*Estado:* 🟡

---

**98. Cómo evitar que la clave de la base vectorial externa llegue al frontend.**

*Respuesta:* que el frontend nunca hable con la base: el backend actúa de intermediario y guarda la credencial en el servidor; si hay que exponer algo, un token de corta vida con permisos mínimos.

*En VivaModa:* no hay base vectorial externa que proteger (pgvector en el mismo PostgreSQL), y la regla se cumple igual: el navegador solo conoce `/api/*`; las credenciales de Cloudflare, Hugging Face y LLM viven en `backend/.env`.

*Estado:* ✅

---

**99. Estándar de interoperabilidad para conectar herramientas, datos y agentes de IA.**

*Respuesta:* **MCP (Model Context Protocol)**, junto con la API compatible con OpenAI y los esquemas de function calling.

*En VivaModa:* hay MCP en uso: `.mcp.json` declara el servidor remoto de **Figma** (`https://mcp.figma.com/mcp`, HTTP + OAuth), documentado en `AGENTS.md`, que permite leer componentes y variables reales antes de escribir UI. Y todo el backend habla la API compatible con OpenAI, lo que le permite cambiar de proveedor sin tocar código.

*Estado:* ✅

---

**100. Qué elemento demuestra la integración completa de los componentes exigidos.**

*Respuesta:* un recorrido de punta a punta que atraviesa frontend, API, base de datos, IA y operación, verificable con datos reales.

*En VivaModa:* el recorrido existe y es demostrable: catálogo (`/catalogo-de-productos`) → detalle con stock omnicanal (`/detalle-de-producto?sku=…`) → Aria con RAG y memoria (`/hub-agente-ia`) → carrito y pedido → POS (`/pedidos-y-pos`) → panel de almacén con KPIs y previsión (`/panel-de-almacen-y-ventas`) → tienda VR (`/tienda-virtual-realidad`) y lente AR (`/lente-ar/`). Todo sobre una sola API con JWT, PostgreSQL 16 + pgvector y una tienda con datos sembrados. La prueba de humo en CI recorre el camino crítico.

*Estado:* ✅

---

# ANEXO · Brechas detectadas y su cierre

| # | Pregunta | Brecha | Qué haría falta |
|---:|---|---|---|
| 1 | 25 | Sin clustering de clientes | k-means sobre `ai_events` + perfil, con silhouette |
| 2 | 26 | Sin PCA | Análisis de componentes para diagnóstico de features |
| 3 | 30 | Sin t-SNE/UMAP | Proyección de embeddings para inspección visual |
| 4 | 47 | Sin sharding | No urgente: 354 productos; documentar umbral de escala |
| 5 | 56 | Sin lip-sync | Timeline fonema→visema + morph targets en el GLB |
| 6 | 58 | Sin WebRTC | Solo necesario si se añade voz bidireccional en vivo |
| 7 | 78 | Sin A/B testing | Reparto por sesión + métrica de negocio por variante |

**Cierre rápido de mayor impacto para el examen:** las brechas 56 y 58 se resuelven juntas si se implementa el tramo de voz del avatar; la 78 es la más barata de las restantes (un flag por sesión y una tabla de resultados). Las 25, 26 y 30 son de análisis, no de producto: se documentan como trabajo futuro con una figura cada una.

---

# ANEXO · Evidencia usada

| Tema | Archivo |
|---|---|
| Rutas y montaje de IA, SSE, estáticos 3D | `backend/src/server.js`, `backend/src/routes/ai.js` |
| Rate limit y presupuesto | `backend/src/middleware/ai-guard.js` |
| CORS, CSP, Helmet | `backend/src/middleware/security.js` |
| Validación Zod | `backend/src/middleware/validate.js`, `backend/src/schemas/ai.js` |
| Moderación y guardrails | `backend/src/services/moderation.js` |
| Proveedor LLM y fallback | `backend/src/services/llm-provider.js` |
| RAG, re-ranker, grounding | `backend/src/services/style-assistant.js`, `ai/README.md`, `ai/validar_fase1.mjs` |
| pgvector y HNSW | `backend/db/migrations/001_ai_core.sql`, `backend/src/services/vector-search.js` |
| Sidecar de embeddings | `backend/ai/embed_server.py` |
| Two-tower y SHAP | `backend/ai/train_two_tower.py`, `backend/ai/train_two_stage.py`, `backend/ai/informe-fase4.json` |
| Deriva (PSI) | `backend/ai/drift_y_futuro.py` |
| OpenAPI | `backend/src/routes/docs.js` |
| Pruebas de humo | `backend/test/smoke.mjs` |
| Lente AR y blendshapes | `ar-lens/lente.js`, `ar-lens/README.md` |
| Voz local | `backend/public/js/voz-local.js`, `backend/public/vendor/voz-local/` |
| Kit de dataset y modelo de perfil | `backend/tools/dataset-camisetas/{recolectar,etiquetar,desde-video,entrenar-perfil}.py` |
| Informe anterior y su cobertura | `docs/informes/INFORME-PRACTICA-CALIFICADA-II-VIVAMODA-v1.2-completo.md` (Anexo C, líneas 1085-1104) |

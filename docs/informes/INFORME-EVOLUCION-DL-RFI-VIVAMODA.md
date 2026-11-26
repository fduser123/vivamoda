# VivaModa · Informe de evolución

### De la Opción 1 (Enfoque Ligero API) al Deep Learning con requerimientos funcionales inteligentes

| Campo | Valor |
|---|---|
| **Proyecto** | VivaModa · Ecosistema omnicanal de moda (catálogo, POS, almacén, tienda VR y agentes IA) |
| **Asignatura** | Inteligencia Artificial — II |
| **Entregable** | Informe de evolución y diseño objetivo para el siguiente informe |
| **Punto de partida** | Opción 1 · Enfoque Ligero API (3 funciones de IA, LLM externo) |
| **Versión** | 1.0 |
| **Fecha** | 28 de octubre de 2026 |
| **Autores** | nombre · 123123123 · ad@gd |
| **Sede** | Lima |

> **Cómo leer este informe.** «Opción 1» es el punto de partida real: la especificación del avance parcial con tres funciones de IA que consumen un LLM externo. «Estado objetivo» es el diseño que el siguiente informe debe demostrar. «Referencia» es la implementación actual del repositorio, que se usa solo como prueba de viabilidad y para fijar líneas base; no se presenta como si ya formara parte de la Opción 1.

> **Regla de evidencia.** Ninguna cifra de este documento se presenta como resultado nuevo. Las mediciones se etiquetan como referencia y llevan fecha. Lo que está planificado se declara como planificado. Esa separación es, en sí misma, uno de los criterios de madurez que evalúa la plantilla.

---

# CAPÍTULO I: PUNTO DE PARTIDA, BRECHA Y OBJETIVOS

## 1.1 Qué resolvió la Opción 1

La Opción 1 es una entrega coherente y defendible: demuestra que una aplicación web puede **consumir IA generativa** sin exponer credenciales, con contexto de negocio y una degradación controlada. Su alcance es deliberadamente ligero: tres funciones, un proveedor externo y un esquema relacional que registra las conversaciones.

| Componente | Lo que entrega la Opción 1 | Límite que deja |
|---|---|---|
| **Funciones de IA** | Tres: recomendación de outfits, estimación de talla y asistente conversacional con *guardrails*. | Son funciones aisladas; no comparten una capa de recuperación ni un modelo propio. |
| **Contexto** | Consultas SQL al catálogo, al stock y al producto ancla; el prompt se arma en el backend. | La recuperación es por filtros exactos, no por significado; no hay vectores ni *RAG* semántico. |
| **Modelo** | LLM de terceros vía OpenRouter (Llama 3.3 70B) con *fallback* a reglas locales. | No se entrena, no se versiona y no se evalúa con un conjunto representativo. |
| **Persistencia** | `ai_sessions` con los últimos 40 mensajes, intención, CSAT y marca `ai_assisted` en pedidos. | No hay memoria de largo plazo, telemetría de costo ni eventos de *feedback* implícito. |
| **Seguridad** | JWT, bcrypt, proxy de claves y *system prompt* delimitado. | No hay *rate limit*, moderación semántica, validación de esquemas ni contrato OpenAPI. |
| **Operación** | Esquema y datos demo al arrancar; *fallback* local si el proveedor falla. | No hay colas, registro de modelos, monitoreo de deriva ni reentrenamiento. |
| **Datos** | Catálogo, variantes, inventario, pedidos y sesiones de IA. | No hay features de demanda, embeddings de producto, eventos de clic ni datos de visión. |
| **Interfaz** | Catálogo, detalle, hub de agentes, POS, almacén y tienda VR. | No hay búsqueda por foto, análisis de outfit, pronóstico visible ni avatar conversacional. |

**Lectura correcta de la Opción 1.** No es un proyecto «sin IA»: es un proyecto con **IA como servicio**. El siguiente salto no consiste en reescribir todo, sino en convertir esa capacidad prestada en una **capacidad propia, medible y gobernable**.

## 1.2 Los cinco límites estructurales

> **Tesis del informe.** La Opción 1 demuestra que la IA se puede consumir. El siguiente informe debe demostrar que el proyecto sabe **aprender, recuperar, predecir y gobernar**. Ese es el cambio de eje.

### 1.2.1 IA prestada, no aprendida

La Opción 1 llama a un modelo que no controla. No hay pesos propios, *checkpoint*, datos de entrenamiento ni métrica de modelo. El *prompt* mejora la salida, pero no cambia el modelo. Para la rúbrica de deep learning, esto es insuficiente: un LLM de terceros es una dependencia, no un modelo entrenado por el proyecto.

**Consecuencia:** la calidad depende de un proveedor, el costo no se puede optimizar con un modelo propio y no existe una línea base reproducible de aprendizaje.

**Qué debe cambiar:** al menos dos modelos entrenados o adaptados por el proyecto (representación visual y pronóstico), con *dataset* versionado, métricas y artefacto exportable. El LLM puede seguir siendo externo, pero debe evaluarse como componente.

### 1.2.2 Recuperación por SQL, no semántica

El «RAG ligero» de la Opción 1 es, en rigor, **contexto SQL inyectado en el prompt**. Funciona cuando el cliente usa las palabras exactas del catálogo, pero falla con sinónimos, descripciones largas, ocasiones («boda en la playa») o consultas multimodales. No hay embeddings, índice vectorial ni re-ranking.

**Consecuencia:** la recomendación es rígida, la cobertura depende de los filtros y no se puede buscar «parecido a esta foto».

**Qué debe cambiar:** una capa de recuperación con embeddings de 512 dimensiones, `pgvector`, búsqueda híbrida (vector + filtros), re-ranking y verificación de productos citados.

### 1.2.3 Una sola modalidad

La Opción 1 procesa texto. El catálogo de moda es visual: color, silueta, estampado, material y ocasión. Sin visión, el sistema no puede resolver la principal pregunta del cliente («¿esto se parece a lo que quiero?») ni analizar un outfit.

**Consecuencia:** se desaprovecha el activo más diferencial del catálogo y la experiencia sigue dependiendo de que el cliente describa con palabras lo que ve.

**Qué debe cambiar:** búsqueda visual por imagen, extracción de atributos y análisis de paleta/silueta con un codificador visual congelado o ajustado.

### 1.2.4 Sin ciclo de vida

No hay registro de modelos, *hash* de datos, *feature store*, monitoreo de deriva ni puerta de promoción. El *fallback* local es una buena decisión de disponibilidad, pero no sustituye la reproducibilidad. Si mañana cambia el proveedor o el catálogo, no se puede saber qué versión generó cada respuesta.

**Consecuencia:** no se puede defender una mejora, reproducir un resultado ni revertir un modelo defectuoso.

**Qué debe cambiar:** MLOps mínimo: `model_runs`, `feature_registry`, *hash* de *dataset*, métricas por corrida, sombra, *rollback* y alertas de PSI.

### 1.2.5 Sin gobierno de IA

La Opción 1 protege las claves, pero no mide el costo por consulta, no limita el abuso, no valida todos los *payloads* y no tiene un contrato de API. La moderación es un *prompt* restrictivo, no un clasificador. El panel muestra métricas agregadas, no evidencia auditable.

**Consecuencia:** el costo puede crecer sin control, la API es frágil frente a integraciones y una inyección de *prompt* parafraseada puede pasar.

**Qué debe cambiar:** *rate limit* por IP y sesión, *cost guard*, moderación de entrada/salida, Zod + OpenAPI, auditoría de *prompts* y tablero de costo/latencia por RFI.

## 1.3 Matriz de brecha entre la Opción 1 y el estado objetivo

| Capacidad | Opción 1 | Estado objetivo | Cómo se cierra |
|---|---|---|---|
| **LLM conversacional** | API externa + reglas locales | Agente con *tool calling*, memoria y *streaming* | Registro de herramientas con JSON Schema; planner; moderación |
| **Representación semántica** | Ninguna | Embeddings de imagen, texto y fusión (512-d) | FashionCLIP + sidecar + `pgvector` |
| **Recuperación** | Filtros SQL | RAG híbrido con re-ranking y *grounding* | Top-20 vectorial + filtros + re-ranker + verificación |
| **Ranking personalizado** | Reglas y orden por precio/rating | Modelo de dos torres con *feedback* | Entrenamiento con `ai_events`; ANN para ítems |
| **Visión** | Ninguna | Búsqueda por foto y análisis de outfit | Codificador visual + segmentación + heurísticas de color |
| **Pronóstico** | Ninguno | Pronóstico probabilístico por SKU/tienda/semana | TFT/DeepAR + MinT + política de inventario |
| **MLOps** | Scripts manuales | Registro, *hash* de datos, deriva y *rollback* | `model_runs`, `feature_registry`, MLflow/DVC, CI/CD |
| **Gobierno** | *Prompt* y JWT | Cuotas, validación, auditoría y costo | `ai_usage`, Zod/OpenAPI, moderación, alertas |
| **Interfaz avanzada** | Hub 2D y VR sin voz | Avatar con TTS y visemas | Three.js + *blendshapes* + alineación fonema-visema |

**Lo que no cambia.** El catálogo, el POS, el carrito, el almacén, la autenticación y la tienda VR se conservan. La evolución es incremental: se añaden capas alrededor de lo que ya funciona.

## 1.4 Objetivos del siguiente informe

**Objetivo general.** Diseñar y demostrar una evolución de la Opción 1 hacia una arquitectura de IA con **modelos propios, recuperación semántica, pronóstico probabilístico y gobierno operativo**, sin romper la aplicación omnicanal existente.

| ID | Objetivo específico | Indicador de éxito |
|---|---|---|
| **OE-1** | Entrenar o adaptar al menos **dos modelos propios**: representación visual y pronóstico. | 2 modelos en registro, con *hash* de datos, métricas y artefacto ONNX o *joblib*. |
| **OE-2** | Convertir el contexto SQL en un **RAG semántico** evaluable. | Recall@10 ≥ 0,93; *faithfulness* ≥ 0,90; 0 SKU inventados. |
| **OE-3** | Añadir **búsqueda visual** y análisis de outfit. | Top-3 ≥ 95 % en 30 imágenes etiquetadas; p95 < 1 s. |
| **OE-4** | Producir un **pronóstico probabilístico** útil para compras. | Mejora ≥ 10 % frente a XGBoost en el mismo *holdout*; cobertura del intervalo 80 % entre 75 % y 85 %. |
| **OE-5** | Industrializar el ciclo de vida y el gobierno. | 100 % de llamadas de IA con telemetría; 0 endpoints sin cuota; *rollback* < 1 día. |
| **OE-6** | Elevar la interfaz avanzada sin bloquear el resto. | Avatar con voz y visemas; *fallback* textual; latencia de primer audio < 300 ms. |

**Indicadores de negocio que el informe debe conectar.** Conversión asistida por IA, *ticket* medio, tasa de devolución por talla y costo de IA por pedido. No se prometen resultados: se define cómo medirlos.

## 1.5 Alcance, supuestos y exclusiones

**Supuestos de partida.**

- El equipo conserva el backend Node/Express, PostgreSQL y el frontend actual; no se reescribe la aplicación.
- Se dispone de 12 semanas y de un equipo de 3 a 4 personas (backend, datos/ML y frontend/UX).
- La GPU local es de 4 GB; el entrenamiento pesado se hace en GPU cloud o Colab.
- El histórico real es escaso (18 celdas reales frente a 138.942 sintéticas); el piloto debe capturar ventas reales antes de decidir compras.
- El LLM externo sigue siendo aceptable para lenguaje; el foco de entrenamiento propio está en visión, ranking y pronóstico.

**Exclusiones explícitas.**

- Entrenar un LLM desde cero: no es viable con el presupuesto ni con los datos disponibles.
- *Try-on* de difusión entrenado desde cero: se usa un proveedor o un LoRA acotado; no es el núcleo de la nota.
- Multi-tenant completo del widget: se documenta el diseño, se implementa un tenant en el piloto.
- Aplicación móvil nativa y realidad aumentada de hardware: fuera del alcance de este informe.

> **Criterio de alcance.** Si el plazo se reduce, el mínimo defendible es: RAG semántico + búsqueda visual + pronóstico con datos reales + gobierno. El avatar y el *try-on* son diferenciadores, no requisitos de aprobación.

---
# CAPÍTULO II: REQUERIMIENTOS FUNCIONALES INTELIGENTES

La Opción 1 define tres funciones de IA. El estado objetivo conserva **cinco requerimientos funcionales tradicionales** y añade **cinco requerimientos funcionales inteligentes (RFI)**. La diferencia no es la cantidad: cada RFI debe tener un modelo identificable, un dato trazable, un contrato de API y un criterio de aceptación medible. Sin esas cuatro piezas, una función es una demo, no un requerimiento.

## 2.1 Los cinco requerimientos tradicionales que se conservan

| ID | Requerimiento | Módulo | Por qué se conserva |
|---|---|---|---|
| **RF-01** | Autenticación con JWT, roles `client`, `staff` y `admin`; registro, acceso por correo o código de empleado y perfil. | Auth | Es la base de la personalización y del control de acceso a la IA. |
| **RF-02** | Catálogo con filtros, búsqueda, detalle, variantes y stock por tienda. | Catálogo | Es la fuente de verdad que alimenta el RAG y la búsqueda visual. |
| **RF-03** | Carrito y checkout web con descuento de inventario; historial de pedidos. | Compra | Cierra el recorrido que la IA debe asistir. |
| **RF-04** | POS con kanban, venta en mostrador y cambio de estado. | POS | Genera las ventas que alimentan el pronóstico y la marca `ai_assisted`. |
| **RF-05** | Panel de almacén con KPIs, CRUD de productos, ajuste de inventario y reorden. | Almacén | Es el punto donde el pronóstico se convierte en decisión. |

**Criterio de selección.** Se conservan los cinco que cubren el recorrido completo (acceso, descubrimiento, compra, POS y almacén). Los módulos complementarios —tallas, probador virtual y avatar— se describen en el Capítulo V para no exceder el límite de la plantilla.

## 2.2 Mapa de los cinco RFI

| ID | Requerimiento inteligente | Resultado para el usuario | Modelo o técnica | Métrica principal |
|---|---|---|---|---|
| **RFI-01** | Asistente conversacional Aria con herramientas, memoria y *streaming*. | Respuesta útil sobre catálogo, stock, pedidos, envíos y estilo, con continuidad entre turnos. | LLM externo + *tool calling* + memoria + moderación | *Grounding* ≥ 98 %; p95 < 3 s |
| **RFI-02** | Asesor de estilismo RAG y recomendación personalizada. | Outfit con 3 a 5 prendas reales, precio total y disponibilidad, explicado en lenguaje natural. | FashionCLIP + `pgvector` + re-ranker + two-tower | Recall@10 ≥ 0,93; nDCG@10 +10 % |
| **RFI-03** | Búsqueda visual por foto y análisis de outfit. | Prendas parecidas a una imagen; paleta, silueta y recomendaciones. | Codificador visual + similitud coseno + heurísticas | Top-3 ≥ 95 %; p95 < 1 s |
| **RFI-04** | Pronóstico de demanda e inventario por SKU, tienda y semana. | Previsión a 12 semanas con intervalos y sugerencia de reposición. | TFT/DeepAR + MinT + política `(s,S)` | Mejora ≥ 10 % vs. XGBoost |
| **RFI-05** | Gobierno de la IA: métricas, costo, deriva, auditoría y cola. | Panel con evidencia real y capacidad de operar la IA sin cajas negras. | `ai_usage`, `ai_jobs`, `model_runs`, CI/CD | 100 % de llamadas trazadas; 0 endpoints sin cuota |

## 2.3 RFI-01 · Asistente conversacional Aria

> **Resultado para el usuario.** Aria deja de ser un chatbot que responde con el catálogo pegado en el *prompt* y pasa a ser un agente que **decide qué herramienta usar**, recuerda el contexto y nunca inventa stock.

**Qué debe hacer.**

- Responder preguntas de catálogo, talla, stock por tienda, pedidos, envíos, devoluciones, ofertas y combinación de outfits.
- Mantener el hilo de la conversación durante 40 turnos y recordar hechos estables (talla, presupuesto, colores preferidos, ocasión) entre sesiones.
- Emitir *streaming* para que la primera palabra aparezca antes de que termine la respuesta.
- Rechazar instrucciones que intenten cambiar su rol, revelar el *system prompt* o acceder a datos de otro cliente.

**Cómo se implementa.**

```
mensaje del cliente
  → moderación de entrada
  → router de intención (reglas + LLM si hay ambigüedad)
  → planner de herramientas (JSON Schema)
  → tools: catálogo, stock, pedidos, carrito, ofertas, tallas, web
  → contexto del cliente + memoria (40 turnos + hechos)
  → LLM con streaming o motor local de reglas
  → moderación de salida
  → ai_sessions + ai_usage + ai_events
```

| Herramienta | Entrada | Salida | Uso |
|---|---|---|---|
| `search_products` | filtros de género, categoría, talla, precio | lista de SKU con stock | Catálogo y recomendación |
| `get_stock` | SKU, tienda, talla | unidades disponibles | Evitar prometer stock inexistente |
| `get_order_status` | número de pedido o usuario | estado y fecha estimada | Atención postventa |
| `get_cart` | usuario | ítems y total | Cierre de compra |
| `get_offers` | categoría, vigencia | ofertas activas | Venta cruzada |
| `size_guide` | medidas o talla actual | talla sugerida y confianza | Reducir devoluciones |
| `web_search` | consulta | resultados con caché | Tendencias y dudas abiertas |

**Modelo y datos.** No se entrena un LLM propio. Se usa un modelo externo (Gemini 2.5 Flash, DeepSeek o Llama 3.3 70B vía OpenRouter) y se evalúa como componente: precisión de selección de herramienta, *grounding*, latencia y costo. La memoria se guarda en `ai_memory` con confianza, origen y TTL; los turnos, en `ai_sessions`; el *feedback* implícito (vista, clic, carrito), en `ai_events`.

**Contrato.** `POST /api/ai/chat`, `POST /api/ai/chat/stream` y `POST /api/ai/feedback`. Entrada máxima: 600 caracteres; salida con `reply`, `suggestions`, `intent`, `toolsUsed`, `latencyMs` y `memoryFacts`.

**Criterios de aceptación.**

- *Grounding* del 100 % en el conjunto de 10 consultas de referencia (puerta mínima); ≥ 98 % en el *gold set* de 200; 0 productos inexistentes citados.
- Selección correcta de herramienta ≥ 95 % en 200 consultas etiquetadas.
- p95 < 3 s en local; primera palabra < 800 ms con *streaming*.
- *Fallback* local disponible para el 100 % de los casos en que el proveedor falle; la respuesta debe seguir mostrando productos reales.
- Moderación: 20/20 intentos conocidos de inyección bloqueados o respondidos de forma segura.
- 0 claves o rutas internas expuestas en el navegador.

**Degradación.** Si el LLM falla, el motor local responde con reglas y tarjetas de catálogo; si una herramienta falla, Aria declara la limitación y no inventa el dato. Si la moderación de salida no está disponible, se aplica una lista de bloqueo y se registra el incidente.

**Brecha desde la Opción 1.** La Opción 1 clasifica la intención con reglas y arma un *prompt* fijo; no tiene *tool calling* formal, no persiste memoria de largo plazo, no hace *streaming* ni tiene moderación semántica. El RFI-01 conserva el *fallback* local, que es una fortaleza, y lo convierte en una herramienta más del agente.

## 2.4 RFI-02 · Asesor de estilismo RAG y recomendación personalizada

> **Resultado para el usuario.** El cliente describe una ocasión y un presupuesto; recibe un look coherente con prendas que existen, con precio total y stock, no una lista de enlaces genéricos.

**Qué debe hacer.**

- Interpretar la consulta en lenguaje natural: ocasión, género, presupuesto, color, tipo de prenda y restricciones.
- Recuperar candidatos por significado, no solo por coincidencia de palabras.
- Reordenar por ocasión, color, tipo, stock y afinidad con el cliente.
- Redactar una explicación breve usando **solo** los productos recuperados.
- Verificar que cada SKU citado existe y tiene stock antes de responder.

**Cómo se implementa.**

```
consulta
  → planner: ocasión, género, presupuesto, color, prenda
  → embedding de texto (512-d) en el sidecar
  → pgvector: top-20 por similitud coseno + filtros SQL
  → re-ranker: similitud 0,62 + ocasión 0,16 + color 0,12 + prenda 0,10
  → top-5
  → LLM con contexto acotado (solo esos 5)
  → verificación de SKU citados
  → plan + productos + grounding + latencias
```

| Componente | Modelo | Entrenamiento | Métrica |
|---|---|---|---|
| **Representación** | FashionCLIP ViT-B/32, 512-d | *Fine-tuning* contrastivo con LoRA (InfoNCE, temperatura 0,07) | Recall@10, MRR |
| **Ranking** | Two-tower (usuario e ítem) | *Sampled softmax* con pedidos y `ai_events` | nDCG@10, AUC |
| **Re-ranking** | Cross-encoder pequeño | *Fine-tuning* con pares consulta-producto | nDCG@10, latencia |
| **Generación** | LLM externo | *Prompt* acotado + verificación | *Faithfulness*, *grounding* |

**Datos.** 354 productos y 353 SKU; 331 con atributos de visión; texto enriquecido de hasta 260 caracteres para no truncar el contexto de 77 *tokens* de CLIP. El *split* se hace por SKU, no por imagen: 298 SKU para entrenamiento y 36 para validación, para evitar fuga de información. El *gold set* de recuperación tiene 200 consultas y se complementa con 50 juicios humanos.

**Contrato.** `POST /api/ai/style-chat` con `{message, session_id?}`. Respuesta: `reply`, `products`, `plan`, `grounding`, `phases_ms`.

**Criterios de aceptación.**

- Recall@10 ≥ 0,93 sobre el *gold set*; línea base de referencia: 0,9076.
- nDCG@10 +10 % frente a la línea base; MRR ≥ 0,75.
- *Faithfulness* ≥ 0,90 y *grounding* ≥ 98 %; 0 SKU inventados.
- Cobertura del catálogo ≥ 95 % de SKU activos; 0 resultados para consultas imposibles, con abstención correcta.
- p95 < 3 s; desglose de fases (`plan`, `embed`, `retrieve`, `rerank`, `generate`) visible en la respuesta.
- Si el *sidecar* no responde, `503` con fase `embeddings`; si el LLM falla, `503` con fase `generation`.

**Degradación.** Relajación de filtros por pasos (ocasión → color → prenda → categoría → precio) y una pregunta de aclaración si no hay resultados. A diferencia de Aria, el RAG no tiene *fallback* local de generación: es preferible un error explícito a una respuesta inventada.

**Brecha desde la Opción 1.** La Opción 1 inyecta resultados SQL en el *prompt*; no hay vectores, re-ranking ni verificación. El RFI-02 añade la capa que convierte el catálogo en un espacio semántico y convierte la recomendación en un resultado medible.

## 2.5 RFI-03 · Búsqueda visual y análisis de outfit

> **Resultado para el usuario.** El cliente sube una foto y encuentra prendas parecidas; o sube su outfit y recibe una lectura de paleta, silueta y complementos.

**Qué debe hacer.**

- Aceptar una imagen JPEG, PNG o WebP de hasta 12 MB y devolver las prendas más similares del catálogo.
- Analizar el outfit: paleta dominante, silueta, tipo de prenda y ocasión probable.
- Recomendar complementos coherentes con el análisis y el stock real.
- No persistir la foto del cliente; solo el vector temporal de la consulta.

**Cómo se implementa.**

```
foto → reducción a 640 px → preprocess CLIP (224×224, center crop)
  → embedding de imagen 512-d → normalización L2
  → pgvector: similitud coseno + filtros de género, categoría, precio y stock
  → top-K → atributos → tarjetas
  → (opcional) segmentación de prenda → color y silueta → LLM de visión
```

**Modelo y datos.** Codificador visual FashionCLIP (congelado en el MVP; ajuste LoRA en la fase 2). Para el análisis de outfit se combinan heurísticas de color (espacio LAB) y un LLM de visión para describir la imagen. La segmentación de prenda (SAM o DeepLab) es una mejora, no un requisito del MVP: sin ella se analiza la imagen completa y se declara esa limitación.

**Contrato.** `POST /api/ai/visual-search` con binario `image/*` o `{image}` en base64; `POST /api/ai/analyze-outfit` con `{image, palette?, body?}`. Respuesta con `results`, `similarity`, `latency_ms`, `analysis`.

**Criterios de aceptación.**

- Top-3 ≥ 95 % en 30 imágenes etiquetadas; línea base de referencia: 95,5 %.
- p95 < 1 s para *embedding* + búsqueda; el *upload* no debe bloquear el hilo principal.
- 0 imágenes persistidas; el vector temporal se descarta al terminar la petición.
- `413` para imágenes > 12 MB; `400` para MIME inválido o base64 corrupto.
- Si el *sidecar* cae, `503` con mensaje claro; no se devuelve una lista aleatoria.
- Accesibilidad: el botón de carga tiene etiqueta, foco visible y alternativa por URL.

**Degradación.** Si el *sidecar* no está disponible, se ofrece la búsqueda por texto y se explica que la búsqueda visual está temporalmente fuera de servicio. Si la segmentación falla, se analiza la imagen completa y se indica en la respuesta.

**Brecha desde la Opción 1.** La Opción 1 no procesa imágenes. Este RFI es el que más cambia la propuesta de valor: convierte el catálogo visual en un índice consultable.

## 2.6 RFI-04 · Pronóstico de demanda e inventario

> **Resultado para el usuario.** El gerente ve, por SKU y tienda, la demanda esperada a 12 semanas con un intervalo, y una recomendación de reposición que distingue el stock de seguridad dinámico del stock plano.

**Qué debe hacer.**

- Producir un pronóstico semanal por SKU y tienda, con cuantiles 0,1, 0,5 y 0,9.
- Reconciliar las series jerárquicas (SKU → categoría → tienda) para que las sumas sean coherentes.
- Traducir el pronóstico a una política de inventario `(s,S)` y a una lista de reposición priorizada.
- Mostrar la procedencia del dato: real, sintético o mixto; nunca ocultar que un histórico es simulado.
- Permitir comparar real vs. predicho y explicar el error con las variables de mayor peso.

**Cómo se implementa.**

```
sales_history (104 semanas × SKU × tienda)
  → [Extract] ventas, producto, atributos, calendario, promo
  → [Clean] nulos, tipos, calendario ISO, tiendas activas
  → [Transform] 26 features: lags 1/2/4/8/12/52, medias y std rodantes,
     semana/mes/trimestre, antigüedad, precio, descuento, categoría,
     tipo, color, tienda, tendencia, rating, costo, margen
  → [Split] por tiempo: holdout de 13 semanas; validación rodante
  → [Train] XGBoost de dos etapas (línea base) + TFT/DeepAR (objetivo)
  → [Reconcile] MinT
  → [Serve] demand_forecasts + inventory_recommendations
  → [Monitor] PSI + pinball loss + sesgo
```

**Modelo y datos.** El objetivo es un modelo profundo probabilístico (TFT o DeepAR) con ventana de entrada de 52 semanas y salida de 12 semanas × 3 cuantiles, pérdida *pinball*. La línea base es el XGBoost de dos etapas ya documentado. **El histórico actual es mayoritariamente sintético:** 138.942 celdas sintéticas frente a 18 reales. Por tanto, el modelo puede validar el *pipeline*, pero no debe usarse para comprar hasta que exista un piloto con ventas reales.

**Contrato.** `GET /api/demand/summary`, `GET /api/demand/series?sku=…&store=…`, `GET /api/demand/forecast?horizon=12`, `GET /api/demand/inventory` y `GET /api/demand/drift`. Escritura de orden de compra: fuera del MVP; el gerente aprueba manualmente.

**Criterios de aceptación.**

- En el piloto real, mejora ≥ 10 % de WRMSSE frente a XGBoost en el mismo *holdout*.
- *Pinball loss* menor que la línea base para los tres cuantiles; cobertura del intervalo 80 % entre 75 % y 85 %.
- Sesgo (predicho − real) < 5 % en el agregado por categoría.
- 100 % de cobertura SKU/tienda activos; 0 series con pronóstico negativo.
- p95 de la API < 2 s; el entrenamiento completo < 2 h en GPU cloud.
- La interfaz muestra el aviso de datos sintéticos mientras no haya piloto real.

**Degradación.** Si no hay datos suficientes, el sistema muestra «sin datos suficientes» y no un pronóstico inventado. Si el modelo profundo no supera la línea base, se conserva XGBoost y se registra la decisión.

**Brecha desde la Opción 1.** La Opción 1 no tiene pronóstico. Este RFI introduce el aprendizaje supervisado sobre series temporales y conecta la IA con una decisión de negocio medible: cuánto comprar.

## 2.7 RFI-05 · Gobierno de la IA, métricas y operación

> **Resultado para el usuario.** El administrador ve métricas reales, costo por consulta, latencia, deriva y estado de los modelos; puede encolar un trabajo y revertir una promoción sin tocar la base.

**Qué debe hacer.**

- Registrar cada llamada de IA con modelo, tokens, costo, latencia, error y RFI asociado.
- Validar *payloads* con Zod y publicar un contrato OpenAPI 3.1.
- Aplicar *rate limit* por IP y sesión, *cost guard* y moderación de entrada/salida.
- Encolar trabajos pesados (embeddings, atributos, pronóstico, deriva) con estado, reintentos y recuperación.
- Versionar modelos y datos; comparar métricas; promover solo con puerta de calidad.
- Alertar cuando el PSI de una *feature* no calendario supere 0,25 durante dos semanas.

**Cómo se implementa.**

| Pieza | Implementación | Evidencia |
|---|---|---|
| Telemetría | `ai_usage` con modelo, tokens, costo, latencia y error | Tablero por RFI y por proveedor |
| Cola | `ai_jobs` con `FOR UPDATE SKIP LOCKED`, reintentos y recuperación | Job con estado y resultado |
| Registro | `model_runs` con *hash* de datos, hiperparámetros, métricas y artefacto | Ficha de modelo |
| Deriva | `drift_metrics` con PSI por *feature* | Alerta y *ticket* de reentrenamiento |
| Contrato | Zod + OpenAPI 3.1 + Swagger UI | `/api/docs` y pruebas de contrato |
| Seguridad | JWT, roles, *rate limit*, moderación, CORS restringido | 401/403/429 correctos |
| Calidad | *Gold set* de 200 + CI + *rollback* | Pipeline verde y modelo anterior disponible |

**Criterios de aceptación.**

- 100 % de llamadas de IA con telemetría; 0 endpoints de IA sin cuota.
- 100 % de *payloads* de IA validados; errores 400/413/422 con mensaje claro.
- *Gold set* de 200 consultas ejecutado en CI en cada cambio de *prompt* o modelo.
- *Rollback* de un modelo en < 1 día, con el artefacto anterior disponible.
- 0 secretos en logs, respuestas o artefactos; auditoría de *prompts* con versión.
- Panel con `null` cuando no hay datos, nunca con KPI hardcodeado.

**Degradación.** Si la telemetría falla, la petición se sirve y se registra en un *buffer* local; si el registro de modelos no está disponible, se bloquea la promoción. La IA puede degradarse, pero no puede operar a ciegas.

**Brecha desde la Opción 1.** La Opción 1 tiene `ai_sessions` y una marca `ai_assisted`, pero no mide costo, no limita el abuso y no versiona modelos. El RFI-05 es el que hace sostenible todo lo anterior.

## 2.8 Casos de uso inteligentes

### UC-01 · Cliente pide un outfit para una boda en la playa

| Paso | Actor | Acción | Salida |
|---:|---|---|---|
| 1 | Cliente | «¿Qué me pongo para una boda en la playa con 150 USD?» | `POST /api/ai/style-chat` |
| 2 | Planner | Extrae ocasión, género, presupuesto y temporalidad | Filtros |
| 3 | Sidecar | Vectoriza la consulta (512-d) | Vector |
| 4 | pgvector | Top-20 por similitud + filtros | Candidatos |
| 5 | Re-ranker | Pondera ocasión, color, prenda y stock | Top-5 |
| 6 | LLM | Redacta con solo esos 5 productos | Respuesta |
| 7 | Verificador | Comprueba SKU citados | `groundingOk` |
| 8 | Cliente | Ve look, precio total y disponibilidad | Tarjetas + CTA |

### UC-02 · Cliente sube una foto y busca prendas similares

| Paso | Actor | Acción | Salida |
|---:|---|---|---|
| 1 | Cliente | Sube una foto desde el catálogo | `POST /api/ai/visual-search` |
| 2 | Backend | Reduce a 640 px y valida MIME/tamaño | Imagen normalizada |
| 3 | Sidecar | Embedding de imagen 512-d | Vector temporal |
| 4 | pgvector | Similitud coseno + filtros | Top-K |
| 5 | Backend | Devuelve tarjetas, similitud y latencia | Resultados |

### UC-03 · Gerente revisa el pronóstico y decide una compra

| Paso | Actor | Acción | Salida |
|---:|---|---|---|
| 1 | Gerente | Abre el panel de almacén | `GET /api/demand/summary` |
| 2 | Backend | Devuelve KPIs, estado del dato y aviso de sintético | Resumen |
| 3 | Gerente | Consulta una serie SKU/tienda | Real vs. predicho |
| 4 | Backend | Calcula error y intervalo | MAE, pinball, cobertura |
| 5 | Gerente | Revisa reposición sugerida | Lista priorizada |
| 6 | Gerente | Aprueba manualmente la compra | Orden (fuera del MVP) |

### UC-04 · Reentrenamiento por deriva

| Paso | Actor | Acción | Salida |
|---:|---|---|---|
| 1 | Job | Calcula PSI por *feature* | `drift_metrics` |
| 2 | Sistema | Detecta PSI > 0,25 en dos semanas | Alerta |
| 3 | ML | Reentrena en sombra | `model_runs` |
| 4 | Sistema | Compara contra el modelo activo | Métricas |
| 5 | ML | Promueve o conserva | *Rollback* documentado |

## 2.9 Trazabilidad entre la Opción 1 y el estado objetivo

| Elemento de la Opción 1 | Se conserva | Se transforma en | Se añade |
|---|---|---|---|
| **RF-IA-01** · recomendación de outfits | La intención y las tarjetas de producto | RFI-02 (RAG + re-ranking) | Embeddings, pgvector, two-tower |
| **RF-IA-02** · calculadora de talla | La regla heurística y la confianza | Herramienta `size_guide` de RFI-01 | Integración con historial de devoluciones |
| **RF-IA-03** · asistente con *guardrails* | El *system prompt* y el *fallback* local | RFI-01 (agente con herramientas) | *Tool calling*, memoria, moderación |
| **`ai_sessions`** | El registro de turnos y CSAT | Memoria de corto plazo | `ai_memory`, `ai_events`, `ai_usage` |
| **`ai_assisted`** | La marca de pedido asistido | Métrica de conversión asistida | Atribución por RFI y por modelo |
| **Contexto SQL** | La fuente de verdad | Herramienta de catálogo y stock | Índice vectorial y re-ranker |
| **Fallback local** | La disponibilidad | Degradación de RFI-01 | *Healthcheck* y *circuit breaker* |

> **Conclusión del capítulo.** La Opción 1 no se reemplaza: se **extiende**. Las tres funciones originales sobreviven, pero dejan de ser llamadas aisladas y pasan a ser parte de un sistema con recuperación, modelos y gobierno.

---
# CAPÍTULO III: ARQUITECTURA OBJETIVO DE 10 CAPAS

La Opción 1 tiene tres capas visibles (frontend, backend y base de datos) y una dependencia externa (LLM). El estado objetivo no añade complejidad por moda: separa las responsabilidades que hoy están mezcladas para que cada una pueda evaluarse, reemplazarse y monitorearse.

## 3.1 Vista física y entornos

| Entorno | Componentes | Propósito | Límite declarado |
|---|---|---|---|
| **Local** | Node 20/Express en `:3000`; PostgreSQL 16 + pgvector en Docker `:5432`; sidecar FashionCLIP en `127.0.0.1:8001`; estáticos en `backend/public` | Desarrollo y demo | GPU de 4 GB; un solo sidecar; sin CD |
| **Entrenamiento** | Python 3.12 + PyTorch; GPU local para LoRA; GPU cloud/Colab para TFT/DeepAR y *try-on* | Entrenar y exportar artefactos | Los artefactos no se versionan en Git; se publican en el registro |
| **Staging** | Copia de producción con datos anonimizados; mismo contrato OpenAPI | Validar migraciones y modelos en sombra | No existe todavía; es un entregable de F4 |
| **Producción** | Render (API), Supabase (PostgreSQL + pgvector), Hugging Face Spaces (sidecar), CDN para modelos 3D | Operar el piloto | Sin CD ni *rollback* automatizado al inicio |

**Regla de oro:** el navegador nunca recibe claves, rutas internas ni vectores. El backend es el único que habla con el LLM, el sidecar y la base.

## 3.2 Matriz de arquitectura de 10 capas

| Capa | Tecnologías | Qué es y cuál es su rol | Aprendizaje / enfoque | Componentes de soporte |
|---|---|---|---|---|
| **1. Frontend** | HTML5, CSS3, JavaScript ES Modules, Three.js, Fetch, SSE | Interfaz de cliente y operación: catálogo, detalle, hub, POS, almacén, VR. Captura texto, fotos y eventos; renderiza tarjetas, chat y modelos 3D. | N/A | *Wiring* por página, componentes por módulo, render 3D, SSE, cliente único `VM.aiChat()` |
| **2. Backend** | Node 20, Express 4, pg, JWT, bcrypt, Zod | Orquesta: valida, consulta, arma contexto, aplica reglas, hace de proxy y compone respuestas. | *In-context learning* y *tool-augmented generation* | Routers, services, middleware, *fallback*, *timeouts*, reintentos, telemetría |
| **3. Base de datos** | PostgreSQL 16, JSONB, pgvector, `pg`, psycopg | Persistencia transaccional y vectorial: usuarios, catálogo, stock, pedidos, sesiones, memoria, embeddings y tablas analíticas. | Supervisado estructurado; base para embeddings y RAG | Migraciones 001–004, índices B-tree, HNSW, transacciones, `feature_registry` |
| **4. LLM externo** | Gemini 2.5 Flash, DeepSeek, OpenRouter (Llama 3.3 70B), API compatible con OpenAI | Genera lenguaje natural y análisis de outfit; no se entrena, se evalúa y se enruta por costo/calidad. | LLM preentrenados; *zero-shot* y *few-shot* | *Prompt engineering*, JSON mode, *streaming*, *fallback*, medición de tokens/costo |
| **5. Modelos locales** | PyTorch CPU/GPU, `open_clip_torch`, FashionCLIP, scikit-learn, XGBoost, joblib | Inferencia y entrenamiento acotado: embeddings 512-d, ranking, pronóstico tabular. | Autosupervisado (CLIP), supervisado (XGBoost), *deep learning* (TFT/DeepAR) | Serialización, normalización L2, *batch*, *feature engineering*, SHAP, ONNX |
| **6. Colas y trabajos** | PostgreSQL `ai_jobs`, worker Node, scripts npm, Python | Procesa trabajos pesados con estado: ventas, eventos, embeddings, atributos, demanda y deriva. | N/A | *Dedupe*, *backoff*, `max_attempts`, recuperación a los 30 min, idempotencia |
| **7. Seguridad y gobierno** | JWT, bcrypt, roles, `.env`, CORS, *rate limit*, moderación, Zod/OpenAPI, Helmet | Protege APIs y datos; separa roles; bloquea inyección; valida *payloads*; audita. | N/A | OWASP API Top 10, mínimo privilegio, *cost guard*, text-to-SQL READ ONLY |
| **8. Infraestructura** | Docker Compose, Render, Supabase, Hugging Face Spaces, Git, CDN | Contenedores y hosting: base gestionada, API, sidecar y entrega de modelos 3D. | N/A | Variables de entorno, migración `pg_dump`, *healthcheck* `/api/health`, CI |
| **9. Deep Learning** | FashionCLIP ViT-B/32, two-tower, cross-encoder, TFT/DeepAR, difusión (FLUX) | Aloja los modelos que aprenden representaciones, ranking y pronóstico; el LLM queda como componente externo. | Autosupervisado, supervisado, *transfer learning*, probabilístico | *Forward pass*, LoRA, InfoNCE, *pinball loss*, ONNX, cuantización |
| **10. Datos y recuperación** | pgvector, embeddings 512-d, Parquet, `feature_registry`, HNSW, RAG, SHAP, PSI | Provee datos transformados y recuperación semántica: vectores por producto, features, metadatos, explicabilidad y deriva. | No supervisado (embeddings), búsqueda semántica, supervisado | Similitud coseno, *chunking* 260 caracteres, re-ranking, validación anti-leakage, PSI |

**Lectura de la matriz.** Las capas 1–3 y 7–8 ya existen en la Opción 1, aunque con menos piezas. Las capas 5, 9 y 10 son el verdadero salto: sin ellas no hay deep learning, solo llamadas a una API. Las capas 4 y 6 son de apoyo; la 6 evita que el entrenamiento bloquee la experiencia.

## 3.3 Portafolio de modelos

| ID | Modelo | Objetivo de aprendizaje | Datos | Métrica | Despliegue |
|---|---|---|---|---|---|
| **M1** | FashionCLIP + LoRA | Alinear imagen y texto de moda; mejorar recuperación | 354 productos, 331 con atributos; *split* 298/36 SKU | Recall@10, MRR | ONNX en sidecar |
| **M2** | Two-tower | Ranking personalizado por usuario | Pedidos, carrito, `ai_events`, perfil | nDCG@10, AUC | Vector de ítem en pgvector; torre de usuario en API |
| **M3** | Cross-encoder | Re-ranking fino de top-20 | Pares consulta-producto etiquetados | nDCG@10, latencia | ONNX o servicio batch |
| **M4** | TFT / DeepAR | Pronóstico probabilístico a 12 semanas | Ventas reales del piloto; 26 features | Pinball loss, WRMSSE, cobertura | *Batch* semanal; artefacto joblib/ONNX |
| **M5** | LLM externo | Lenguaje, análisis y explicación | *Prompt* + contexto recuperado | *Faithfulness*, *grounding*, latencia | API con *fallback* local en Aria |
| **M6** | Difusión (FLUX) | *Try-on* condicionado por prenda y foto | Imagen de producto + foto del cliente | SSIM/LPIPS + juicio humano | API externa; no se entrena desde cero |
| **M7** | TTS + visemas | Voz y sincronización labial | Texto de Aria; mapa fonema-visema | Desfase < 80 ms; primer audio < 300 ms | Navegador (Web Speech) o API de voz |

**Prioridad.** M1 es obligatorio para la rúbrica de deep learning. M4 es el segundo modelo propio y debe ser profundo (TFT/DeepAR) si los datos lo permiten; XGBoost queda como línea base, no como sustituto. M2 y M3 elevan la calidad del RAG y el ranking. M6 y M7 son diferenciadores de experiencia; no deben bloquear la entrega.

## 3.4 Pipeline RAG: preparación y recuperación

![Figura 3.1 · Pipeline RAG: preparación del índice en offline y recuperación en línea, con las fases y los puntos de fallback.](diagramas/06-rag-pipeline.png)

**Preparación (offline).**

1. **Catálogo:** 354 productos y 353 SKU activos; imágenes, nombre, categoría y descripción.
2. **Atributos:** extracción de tipo, color, material, ocasión y temporada; 331 de 354 productos con atributos.
3. **Texto enriquecido:** hasta 260 caracteres, ordenado por poder discriminante (tipo, color, nombre, material, ocasión) para no truncar los 77 *tokens* de CLIP.
4. **Embeddings:** imagen, texto y fusión normalizada `(imagen + texto) / 2`; 512 dimensiones; tres vectores por producto.
5. **Índice:** `pgvector` con similitud coseno; HNSW documentado y versionado en migraciones.
6. **Evaluación:** *gold set* de 200 consultas; 36 SKU separados del entrenamiento y la validación.

**Recuperación (online).**

1. **Moderación y validación:** Zod, límite de 600 caracteres, `400` si el *payload* es inválido.
2. **Planner híbrido:** extrae ocasión, color, prenda, género y presupuesto; si no hay señales, pide un JSON al LLM.
3. **Embedding:** texto de la consulta a 512-d; si el sidecar no responde, `503` en la fase `embeddings`.
4. **Retrieval:** top-20 por coseno + filtros SQL de género, categoría, prenda, color, precio y stock.
5. **Relajación:** si no hay resultados, se quita ocasión, luego color, luego prenda, luego categoría y luego precio; se declara en la respuesta.
6. **Re-ranking:** similitud 0,62; ocasión 0,16; color 0,12; prenda 0,10; stock y rating 0,02.
7. **Generación:** el LLM recibe solo los 5 productos; el *prompt* prohíbe recomendar fuera del contexto.
8. **Grounding:** se verifica que cada SKU citado exista; se devuelve `groundingOk` y los inventados.

**Decisiones que sostienen el pipeline.**

- **Un solo motor de vectores.** `pgvector` evita operar otro servicio para 353 productos; el volumen no justifica un motor dedicado.
- **Fusión medida.** La imagen pesa 0,7 y el texto 0,3 porque la medición mostró mejor recuperación visual incluso en consultas de texto.
- **Sin *fallback* de generación.** Si el LLM falla, el RAG devuelve `503`; es preferible a una respuesta inventada. Aria sí conserva su motor local porque su función es conversacional, no de recuperación.
- **Grounding obligatorio.** Una recomendación sin verificación no se considera terminada.

## 3.5 Ciclo de vida del aprendizaje y MLOps

![Figura 3.2 · Ciclo de vida: captura, preparación, entrenamiento, evaluación, registro, despliegue y monitoreo; el gate de calidad es obligatorio.](diagramas/04-ciclo-vida-modelos.png)

| Etapa | Actividad | Artefacto | Criterio de salida |
|---|---|---|---|
| **1. Captura** | Pedidos, POS, carrito, clics, fotos y feedback | `sales_history`, `ai_events` | Procedencia declarada: real o sintético |
| **2. Preparación** | Limpieza, features, *split* por SKU/tiempo, anti-leakage | Parquet + `feature_registry` | *Hash* del *dataset* y diccionario de features |
| **3. Entrenamiento** | LoRA, two-tower, TFT/DeepAR; búsqueda de hiperparámetros | *Checkpoint* + `model_runs` | Métricas reproducibles y semilla fija |
| **4. Evaluación** | *Holdout*, validación rodante, *gold set*, juicio humano | Informe de métricas | Supera la línea base y los umbrales |
| **5. Registro** | Ficha de modelo, versión, datos, limitaciones | `model_runs` + artefacto | Aprobación del responsable |
| **6. Despliegue** | Sombra, *canary*, *rollback* | Modelo en producción | Sin degradación en 24 h |
| **7. Monitoreo** | PSI, latencia, costo, *feedback* | `drift_metrics`, `ai_usage` | Alerta y *ticket* de reentrenamiento |

**Puerta de promoción.** Ningún modelo pasa a producción sin: (1) métricas offline que superen la línea base, (2) prueba en sombra con tráfico real, (3) *rollback* probado, (4) ficha de modelo con datos, hiperparámetros, métricas y limitaciones. La puerta es automática en CI para los modelos tabulares y manual para los modelos generativos.

**Versionado mínimo.** `dataset_hash`, `git_sha`, `model_version`, `feature_set`, `fecha`, `métrica`, `responsable`. Sin esos siete campos no se puede defender una mejora ni reproducir un resultado.

## 3.6 Matriz de inferencia por RFI

| RFI | Ruta | Modelo | Datos | *Fallback* | Métrica |
|---|---|---|---|---|---|
| **RFI-01** | `POST /api/ai/chat` + SSE | LLM externo | `ai_memory`, pedidos, carrito, `ai_events` | Motor local de reglas | *Grounding*, p95 |
| **RFI-02** | `POST /api/ai/style-chat` | FashionCLIP + pgvector + re-ranker | `product_embeddings`, atributos | `503` explícito | Recall@10, nDCG |
| **RFI-03** | `POST /api/ai/visual-search` | FashionCLIP imagen | `product_embeddings` | Búsqueda por texto | Top-3, p95 |
| **RFI-04** | `GET /api/demand/*` | TFT/DeepAR o XGBoost | `sales_history`, features | XGBoost | WRMSSE, pinball |
| **RFI-05** | `GET /api/ai/stats`, `/jobs` | N/A (MLOps) | `ai_usage`, `model_runs` | *Buffer* local | Cobertura de trazas |

**Lectura:** el *fallback* no es un detalle de implementación; es parte del contrato. Cada RFI debe declarar qué devuelve cuando su modelo no está disponible.

## 3.7 Decisiones de arquitectura

| ADR | Decisión | Alternativa descartada | Razón | Costo |
|---|---|---|---|---|
| **ADR-01** | `pgvector` en PostgreSQL | Motor vectorial dedicado | 353 productos no justifican otro servicio; transacción y respaldo únicos | Menos rendimiento a gran escala |
| **ADR-02** | Node orquesta; Python solo *embedding*/*training* | FastAPI para toda la IA | Evita duplicar auth, catálogo y carrito | Dos runtimes que desplegar |
| **ADR-03** | LLM externo para lenguaje | Entrenar un LLM propio | Datos y presupuesto insuficientes | Dependencia de proveedor |
| **ADR-04** | LoRA sobre FashionCLIP | *Fine-tuning* completo | Cabe en 4 GB; menos riesgo de olvido catastrófico | Menor capacidad de adaptación |
| **ADR-05** | Sintético solo para *pipeline* | Usar sintético para decidir compras | 18 celdas reales no representan demanda | Retrasa el pronóstico real |
| **ADR-06** | Aprobación humana de compra | Automatizar la orden | El costo de un error es mayor que el ahorro | Menos automatización |

## 3.8 Lo que el proyecto no debe hacer

- **No entrenar un LLM desde cero.** No hay datos, GPU ni tiempo; el valor está en la recuperación y el ranking.
- **No usar datos sintéticos para decisiones de compra.** El sintético valida el *pipeline*, no la demanda.
- **No añadir otro motor vectorial.** Duplicaría respaldo, transacciones y monitoreo sin beneficio.
- **No exponer claves en el frontend ni en el widget.** El navegador recibe tokens efímeros, no API keys.
- **No prometer *try-on* perfecto.** Es un diferenciador, no el núcleo; se declara su límite.
- **No hardcodear métricas.** Un panel con números fijos es peor que un panel vacío.

---

# CAPÍTULO IV: API, CONTRATOS Y MÓDULOS EMBEBIBLES

La Opción 1 expone rutas funcionales, pero no un contrato. El estado objetivo trata la API como producto: esquema primero, versión, errores documentados y un widget que se puede incrustar en otra plataforma sin copiar el frontend.

## 4.1 Contrato primero

```
Zod (fuente de verdad)
  → JSON Schema
  → OpenAPI 3.1
  → SDK JS/TS + colección Postman
  → pruebas de contrato en CI
```

**Reglas.**

- Cada ruta de IA tiene *request*, *response* y errores tipados.
- Los campos desconocidos se rechazan o se ignoran de forma explícita, nunca se propagan al modelo.
- Los límites de tamaño son coherentes: 600 caracteres para chat; 12 MB para imagen; 1 MB para JSON general.
- Los códigos de error son estables: `400` inválido, `401` sin token, `403` sin rol, `413` demasiado grande, `429` cuota, `503` modelo no disponible.
- El contrato se publica en `/api/docs` y se protege con admin en producción.

## 4.2 Endpoints del estado objetivo

| Método | Ruta | Auth | Entrada | Salida | RFI |
|---|---|---|---|---|---|
| POST | `/api/ai/chat` | Público (usuario opcional) | `{message, productContext?, sessionKey?}` | `reply`, `suggestions`, `intent`, `toolsUsed`, `latencyMs` | RFI-01 |
| POST | `/api/ai/chat/stream` | Público | Igual | SSE `start/delta/done/error` | RFI-01 |
| POST | `/api/ai/feedback` | Público | `{sku, event, sessionKey?}` | `{ok, sku, event}` | RFI-01 |
| POST | `/api/ai/style-chat` | Público | `{message, session_id?}` | `reply`, `products`, `plan`, `grounding`, `phases_ms` | RFI-02 |
| POST | `/api/ai/visual-search` | Público | binario `image/*` o `{image}` base64 | `results`, `count`, `latency_ms`, `embed_ms` | RFI-03 |
| POST | `/api/ai/analyze-outfit` | Público | `{image, palette?, body?}` | `{ok, analysis}` | RFI-03 |
| POST | `/api/ai/size` | Público | `{height, weight, bust, hips}` | `{size, confidence, message}` | RFI-01 |
| GET | `/api/demand/summary` | Admin | — | KPIs, criterios y estado del dato | RFI-04 |
| GET | `/api/demand/forecast` | Admin | `?horizon=12` | series + cuantiles | RFI-04 |
| GET | `/api/ai/stats` | Admin | — | métricas reales o `null` | RFI-05 |
| GET/POST | `/api/admin/ia/jobs` | Admin | — / `{type, payload}` | estado, intentos, resultado | RFI-05 |
| GET | `/api/ai/memory` | Admin | `?sessionKey=` | hechos aprendidos | RFI-01 |

## 4.3 Widget embebible

La Opción 1 está acoplada al repositorio: el chat se inyecta en las páginas propias. Para integrarlo en una plataforma legada (PHP, Laravel, .NET) se necesita un widget aislado.

```html
<script
  src="https://cdn.vivamoda.com/widgets/aria.js"
  data-tenant="vivamoda"
  data-locale="es-PE"
  data-theme="auto"
  data-product-sku="VM-DAM-001"
  defer></script>
```

**Diseño.**

1. **Shadow DOM** para que el CSS del host no rompa el widget.
2. **Token efímero** emitido por el backend del tenant; nunca una API key en el HTML.
3. **Iframe opcional** para aislamiento total; comunicación por `postMessage` con *origin* verificado.
4. **Botones configurables:** «Asesoría Aria», «¿Cómo me queda?», «Buscar por foto».
5. **Eventos:** `aria:open`, `aria:recommendation_click`, `aria:add_to_cart`.
6. **Degradación:** si el script no carga, el botón no se rompe; si la IA falla, se muestra el catálogo.
7. **CSP y CORS:** solo orígenes declarados por tenant; `Access-Control-Allow-Origin` específico, no `*`.

## 4.4 Multi-tenant, cuotas y seguridad

| Preocupación | Mecanismo | Criterio |
|---|---|---|
| Aislamiento | `tenant_id` en token y consultas; claves por tenant | Un tenant no ve datos de otro |
| Cuota | *Rate limit* por IP, sesión y tenant; *cost guard* | `429` con `Retry-After` |
| Idempotencia | `Idempotency-Key` en POST de jobs y feedback | Reintento no duplica el trabajo |
| CORS | Lista de orígenes por tenant | `403` para origen no declarado |
| Secretos | `.env` y gestor de secretos; nunca en logs | 0 claves en respuestas |
| Auditoría | `ai_usage` + `audit_log` con `tenant_id` | Cada llamada atribuible |

## 4.5 Versionado y errores

| Código | Significado | Acción del cliente |
|---|---|---|
| `400` | *Payload* inválido o campo faltante | Corregir y reintentar |
| `401` | Token ausente o expirado | Renovar sesión |
| `403` | Rol insuficiente u origen no permitido | No reintentar |
| `413` | Imagen o JSON demasiado grande | Reducir y reintentar |
| `429` | Cuota excedida | Esperar `Retry-After` |
| `503` | Modelo, sidecar o proveedor no disponible | Usar *fallback* o reintentar con *backoff* |

**Política de versión.** Prefijo `/v1`; cambios incompatibles en `/v2`; *deprecation headers* con 90 días de aviso. El contrato se prueba en CI con *fixtures* reales y un *mock* del proveedor.

---
# CAPÍTULO V: AGENTES, AVATAR Y PERSISTENCIA HÍBRIDA

La Opción 1 tiene un chat con *guardrails* y una tienda VR sin voz. El estado objetivo convierte el chat en un agente con herramientas y añade una capa de interfaz avanzada, sin que esa capa sea un requisito para que el resto funcione.

## 5.1 Aria: de chatbot a agente

```
mensaje
  → moderación de entrada
  → router de intención (reglas + LLM si hay ambigüedad)
  → planner de herramientas (JSON Schema)
  → ejecución de tools (catálogo, stock, pedidos, carrito, ofertas, tallas, web)
  → contexto + memoria (corto y largo plazo)
  → LLM con streaming o motor local
  → moderación de salida
  → respuesta + tarjetas + trazas
```

| Herramienta | Cuándo se usa | Qué devuelve | Riesgo controlado |
|---|---|---|---|
| `search_products` | El cliente pide una prenda o un look | SKU, precio, stock, imagen | Filtros SQL parametrizados |
| `get_stock` | El cliente pregunta por una talla o tienda | Unidades por variante | No promete stock inexistente |
| `get_order_status` | El cliente pregunta por su pedido | Estado y fecha estimada | Solo el pedido del usuario autenticado |
| `get_cart` | El cliente quiere cerrar la compra | Ítems y total | No modifica el carrito sin confirmación |
| `get_offers` | El cliente busca descuentos | Ofertas vigentes | Solo ofertas activas |
| `size_guide` | El cliente duda de la talla | Talla + confianza | Regla calibrada, no una predicción inventada |
| `web_search` | La pregunta no está en el catálogo | Resultados con caché | Cita la fuente y no la usa para stock |

**Memoria en tres niveles.**

| Nivel | Almacenamiento | Retención | Ejemplo |
|---|---|---|---|
| **Corto plazo** | `ai_sessions.messages` | 40 turnos / 90 días | «El look anterior era para boda» |
| **Largo plazo** | `ai_memory` con confianza y TTL | 12 meses sin actividad | «Talla M, prefiere azul» |
| **Episódico** | `ai_events` | 180 días | «Vio este SKU y lo añadió al carrito» |

**Guardrails.**

- **Entrada:** moderación determinista + clasificador semántico; límite de 600 caracteres; bloqueo de instrucciones de cambio de rol.
- **Salida:** filtro de PII, de rutas internas y de promesas de stock/precio; verificación de SKU citados.
- **Herramientas:** *allowlist* de acciones; ninguna herramienta de escritura se ejecuta sin confirmación explícita.
- **Auditoría:** cada llamada guarda *prompt* versionado, modelo, herramientas usadas, tokens y costo.

**Criterio de aceptación del agente.** 20/20 intentos de inyección conocidos bloqueados o respondidos de forma segura; 0 fugas de *system prompt*; 0 datos de otro cliente; *fallback* local en el 100 % de las caídas del proveedor.

## 5.2 Estilista RAG: lo que ve el cliente

1. El cliente escribe una ocasión, un presupuesto o una prenda ancla.
2. Ve un plan breve: «Para una boda en la playa, con 150 USD, priorizo lino y tonos claros».
3. Ve 3 a 5 tarjetas con precio, talla disponible y stock por tienda.
4. Ve una explicación de por qué cada prenda combina; no ve vectores, puntajes ni nombres de modelos.
5. Puede añadir el look completo al carrito o pedir una alternativa.

**Lo que no debe pasar.** Recomedar un producto que no existe, citar un precio desactualizado, ignorar el presupuesto o responder con un catálogo genérico. Esos cuatro errores son los que la evaluación de *grounding* y *faithfulness* debe detectar.

## 5.3 Avatar 3D y voz

La tienda VR ya existe en Three.js. Lo que falta es una interfaz conversacional con voz y sincronización labial. Es un diferenciador de experiencia, no el núcleo del deep learning.

```
texto de Aria
  → TTS (Web Speech en demo; Azure/ElevenLabs en producción)
  → audio + duración
  → alineación fonema → visema (15 visemas Oculus o 52 ARKit)
  → timeline [{t, viseme, weight}]
  → Three.js: morphTargetInfluences del avatar glTF
  → audio + animación sincronizada (reloj de audio, no setTimeout)
```

| Componente | Demo | Producción | Criterio |
|---|---|---|---|
| Avatar | GLB con *blendshapes* | CDN + LOD | < 5 MB; 60 fps en móvil medio |
| TTS | Web Speech API (es-PE) | Azure/ElevenLabs con *streaming* | Primer audio < 300 ms |
| Visemas | Mapa fonema-visema aproximado | *Forced alignment* + visemas ARKit | Desfase < 80 ms |
| Labios | `morphTargetInfluences` jaw/mouth | Mezcla con parpadeo y cejas | Sin artefactos visibles |
| *Fallback* | Texto + avatar estático | Igual | Nunca bloquea la respuesta |

**Aceptación.** El avatar pronuncia una frase de 10 s con labios sincronizados, sin deriva perceptible, y la conversación sigue funcionando si el TTS falla. Si no se cumple, el avatar se retira del alcance y se conserva el chat.

## 5.4 Persistencia híbrida

| Dato | Motor | Retención | Propósito |
|---|---|---|---|
| Catálogo, variantes y stock | PostgreSQL | Mientras exista el producto | Fuente de verdad |
| Atributos de prenda | PostgreSQL | Versionado por modelo | Contexto de recuperación |
| Vectores imagen/texto/fusión | `pgvector` | Se regeneran al cambiar modelo | Búsqueda semántica |
| Conversaciones | `ai_sessions` (JSONB) | 90 días, anonimizadas | Continuidad y auditoría |
| Memoria de cliente | `ai_memory` | 12 meses sin actividad | Personalización |
| Feedback implícito | `ai_events` | 180 días | Ranking y atribución |
| Telemetría | `ai_usage` | 12 meses agregado | Costo, latencia y errores |
| Pronóstico e inventario | `demand_forecasts`, `inventory_recommendations` | 24 meses | Decisiones de compra |
| Deriva y modelos | `drift_metrics`, `model_runs` | Permanente | Reproducibilidad |
| Cola de trabajos | `ai_jobs` | 30 días | Operación asíncrona |

**Por qué híbrida.** PostgreSQL sigue siendo la fuente de verdad y `pgvector` evita otro motor para 353 productos. La fusión de vectores (imagen 0,7 / texto 0,3) se eligió midiendo; el índice HNSW debe estar en migraciones, no solo documentado.

## 5.5 Privacidad y gobierno de datos

- **Imágenes:** la búsqueda visual no persiste la foto; el vector temporal se descarta al terminar la petición.
- **Consentimiento:** el análisis de outfit y el *try-on* deben informar que la imagen se envía a un proveedor externo y solicitar consentimiento.
- **PII:** `ai_sessions` y `ai_usage` no deben contener correo, teléfono ni dirección; se aplica *hash* o seudónimo.
- **Retención:** borrado a los 90 días de conversaciones y a los 12 meses de memoria inactiva; el cliente puede solicitar eliminación.
- **Proveedores:** registrar política de retención y región; no enviar imágenes a un proveedor sin contrato de tratamiento.
- **Auditoría:** quién accedió a qué, con `tenant_id` y `user_id`; logs sin secretos.

---

# CAPÍTULO VI: MLOPS, VALIDACIÓN Y PRUEBAS

## 6.1 Árbol de métricas

```
Negocio
├─ conversión asistida por IA
├─ ticket medio y margen
├─ devoluciones por talla
└─ costo de IA por pedido

Producto
├─ CTR de recomendaciones
├─ add-to-cart rate
├─ aceptación de la sugerencia
└─ tiempo hasta la primera acción

Modelo
├─ Recall@10 / nDCG@10 / MRR
├─ cobertura de catálogo y novedad
├─ sesgo de exposición (género, talla, precio)
└─ calibración (ECE)

RAG
├─ faithfulness / groundedness
├─ answer relevance
├─ context precision / recall
└─ abstención correcta

Operación
├─ p50/p95/p99
├─ error rate y fallback rate
├─ costo por 1.000 consultas
└─ cache hit rate

Pronóstico
├─ WRMSSE / WAPE / MASE
├─ pinball loss
├─ sesgo (predicho − real)
└─ PSI por feature

Inventario
├─ nivel de servicio
├─ fill rate
├─ rotación
├─ stockout y exceso
└─ capital inmovilizado
```

**Fórmulas de referencia.**

- **Recall@K** = relevantes recuperados en top-K / relevantes totales.
- **nDCG@K** = DCG@K / IDCG@K, con `DCG = Σ (2^rel_i − 1) / log2(i+1)`.
- **WRMSSE** = Σ peso_serie × sqrt(MSE_modelo / MSE_naive).
- **PSI** = Σ (p_actual − p_base) × ln(p_actual / p_base); < 0,10 estable; < 0,25 vigilar; ≥ 0,25 deriva.
- **Pinball loss** para cuantil τ: `max(τ(y−ŷ), (τ−1)(y−ŷ))`.
- **Faithfulness** = afirmaciones respaldadas por el contexto / afirmaciones totales.

## 6.2 Protocolo de evaluación

- **Recuperación:** *split* por SKU (298 entrenamiento / 36 validación), nunca por imagen; *gold set* de 200 consultas; 50 juicios humanos adicionales.
- **Ranking:** *split* temporal; negativos muestreados del catálogo; métricas por usuario y por segmento (frío, tibio, caliente).
- **Visión:** 30 imágenes etiquetadas, top-3; se reporta precisión y latencia; se excluyen imágenes duplicadas del entrenamiento.
- **Pronóstico:** *holdout* de 13 semanas; validación rodante; comparación contra XGBoost, media móvil y *naive* estacional.
- **RAG:** *faithfulness* con LLM-juez + muestra humana; *grounding* determinista por SKU; *answer relevance* en 1–5.
- **Reporte:** media ± intervalo de confianza, semilla, *hash* de datos y fecha. Sin esas cuatro cosas, la métrica no es reproducible.

## 6.3 Puertas de calidad

| Métrica | Línea base de referencia | Objetivo | ¿Bloquea la entrega? |
|---|---:|---:|---|
| Recall@10 | 0,9076 | ≥ 0,93 | Sí |
| nDCG@10 | Medir antes de entrenar | +10 % vs. línea base | Sí |
| MRR | 0,737 | ≥ 0,75 | Sí |
| *Grounding* | 100 % en 10 consultas | ≥ 98 % en 200 | Sí |
| *Faithfulness* | No medido | ≥ 0,90 | Sí |
| Top-3 visual | 95,5 % en 30 imágenes | ≥ 95 % | Sí |
| p95 RAG | 2.890 ms | < 3.000 ms | Sí |
| p95 visual | 215 ms | < 1.000 ms | Sí |
| WRMSSE (holdout) | 0,669 (sintético) | ≥ 10 % mejor que XGBoost en real | Sí |
| Cobertura intervalo 80 % | No medido | 75 %–85 % | Sí |
| Trazas de IA | No medido | 100 % de llamadas | Sí |
| Costo atribuido | No medido | 100 % por RFI | Sí |
| Desfase labial | No medido | < 80 ms | No (diferenciador) |

**Lectura.** Las cifras de la columna «línea base» son de referencia y tienen fecha; no se presentan como resultados del siguiente informe. El objetivo de WRMSSE no es 0,35: ese umbral pertenece a M5 con datos reales y no es comparable con un histórico sintético. Lo defendible es la **mejora relativa** en el mismo *holdout*.

## 6.4 Matriz de pruebas

| Tipo | Herramienta | Caso | Criterio |
|---|---|---|---|
| Contrato | Zod + OpenAPI + *fixtures* | Campos faltantes, extra, tamaños | 400/413/422 con mensaje claro |
| RAG | *Gold set* 200 + LLM-juez | Consulta ambigua, sin stock, sin presupuesto | Recall y *faithfulness* sobre umbral |
| Visión | *Set* de 30 imágenes | Foto borrosa, MIME falso, 20 MB | Top-3 y rechazo sin caída |
| Demanda | *Backtest* 13 semanas | Serie intermitente, SKU nuevo | WRMSSE y cobertura |
| Seguridad LLM | Suite de 20 ataques | Inyección, *jailbreak*, fuga de contexto | 0 fugas; respuesta segura |
| API | OWASP ZAP / manual | JWT alterado, rol escalado, CORS | 401/403/429 correctos |
| Carga | k6 / Artillery | 50 y 200 usuarios concurrentes | p95 < 3 s; error < 1 % |
| *Soak* | k6 | 2 h de chat | Sin fuga de memoria; costo estable |
| Accesibilidad | axe | Chat, botones, foco, teclado | 0 violaciones críticas |
| Resiliencia | *Chaos* manual | Caída de sidecar, LLM y base | *Fallback* y mensaje claro |

## 6.5 Estrategia de datos

| Fuente | Volumen | Uso | Limitación |
|---|---:|---|---|
| Ventas reales | 18 celdas | Validar el *pipeline* y el piloto | Insuficiente para decidir compras |
| Ventas sintéticas | 138.942 celdas | Entrenar y probar el *pipeline* | No representa la demanda real |
| Catálogo | 354 productos / 353 SKU | Embeddings y atributos | 19 SKU sin imagen |
| Atributos de visión | 331 productos | Contexto de recuperación | Extracción con LLM, no verdad absoluta |
| Eventos | Clics, carrito, compras | Ranking y atribución | *Cold start* en clientes nuevos |
| Juicios humanos | 50–100 pares | Evaluación de relevancia | Costoso y lento |

**Regla de procedencia.** Cada fila de `sales_history` debe declarar `source = real | sintético`. Un pronóstico entrenado con sintético se etiqueta como «pipeline validado, demanda no validada». Sin esa etiqueta, el panel miente aunque el modelo funcione.

**Mínimo para el piloto real.** 8 a 12 semanas de ventas en al menos 3 tiendas, con SKU y fecha; idealmente 52 semanas. Si no se alcanza, se declara y no se promete precisión.

## 6.6 Riesgos y mitigación

| Riesgo | Probabilidad | Impacto | Mitigación | Responsable |
|---|---|---|---|---|
| Datos reales insuficientes | Alta | Alto | Piloto de 8–12 semanas; sintético solo *pipeline*; intervalos | Datos/ML |
| GPU local de 4 GB | Alta | Medio | LoRA; GPU cloud para TFT/DeepAR | ML |
| Costo del LLM | Media | Medio | *Routing*, caché, *cost guard*, *fallback* | Backend |
| Calidad de recuperación | Media | Alto | Híbrido, re-ranker, *gold set* | ML |
| Deriva del catálogo | Media | Medio | Reindexar al cambiar SKU; PSI; alertas | Datos/ML |
| Privacidad de imágenes | Media | Alto | No persistir; consentimiento | Producto/Legal |
| Alcance excesivo | Alta | Alto | Priorizar M1/M4 y RFI-01/02 | PM |
| Dependencia de un proveedor | Media | Medio | Dos proveedores compatibles; *fallback* local | Backend |

## 6.7 Definición de terminado de un modelo

Un modelo se considera terminado cuando cumple **las seis condiciones**:

1. *Dataset* versionado con *hash* y declaración de procedencia.
2. *Split* reproducible y sin fuga de SKU, tiempo o cliente.
3. Métricas offline con intervalo de confianza y comparación contra línea base.
4. Ficha de modelo: propósito, datos, hiperparámetros, métricas, limitaciones y usos prohibidos.
5. Artefacto exportado (ONNX o *joblib*) y cargado por una prueba de humo.
6. *Rollback* probado y monitoreo de latencia, error y deriva conectado a una alerta.

---

# CAPÍTULO VII: HOJA DE RUTA Y QUÉ DEBE CONTENER EL SIGUIENTE INFORME

## 7.1 Hoja de ruta en 12 semanas

| Fase | Semanas | Entregables | Criterio de salida |
|---|---|---|---|
| **F0 · Línea base** | 0–1 | Inventario de lo que existe; *gold set* de 200; contrato de API; auditoría de datos | Línea base reproducible y datos etiquetados |
| **F1 · Capa vectorial** | 2–3 | Migraciones; `product_embeddings`; sidecar; atributos; índice HNSW | 100 % de SKU con vector; búsqueda < 1 s |
| **F2 · RAG y visión** | 4–6 | RFI-02 y RFI-03; re-ranker; *grounding*; búsqueda por foto | Recall@10 ≥ 0,93; top-3 ≥ 95 % |
| **F3 · Ranking y demanda** | 7–8 | Two-tower; TFT/DeepAR; MinT; panel de pronóstico | Mejora ≥ 10 % vs. XGBoost; cobertura 100 % |
| **F4 · MLOps y gobierno** | 9–10 | Registro; CI/CD; *rate limit*; moderación; tablero de costo; *rollback* | 100 % de trazas; *rollback* < 1 día |
| **F5 · Piloto y cierre** | 11–12 | Piloto con datos reales; informe; demo; *model cards* | Métricas del piloto y decisiones documentadas |

**Si el plazo es menor.** El mínimo defendible es **F0 + F1 + F2 + F5** (8–10 semanas), con M1 y M4 en modo «pipeline validado» (M4 profundo si hay datos; XGBoost como línea base). El avatar y el *try-on* se declaran fuera de alcance.

## 7.2 Equipo y presupuesto de referencia

| Rol | Dedicación | Responsabilidad |
|---|---|---|
| **ML / Datos** | 1,0 FTE | Embeddings, entrenamiento, evaluación, registro |
| **Backend** | 1,0 FTE | API, colas, seguridad, integración con el frontend |
| **Frontend / UX** | 0,5 FTE | Chat, tarjetas, panel de pronóstico, accesibilidad |
| **QA / Producto** | 0,5 FTE | *Gold set*, pruebas, criterios de aceptación, demo |

| Rubro | Supuesto | Rango estimado | Nota |
|---|---|---:|---|
| GPU cloud | 40–80 h a USD 0,5–2/h | USD 20–160 | Solo entrenamiento pesado |
| LLM API | 10.000 consultas/mes | USD 20–200 | Depende del modelo y del caché |
| Hosting y storage | Render + Supabase + HF Spaces | USD 0–50/mes | Planes gratuitos en demo |
| Etiquetado humano | 50–100 h | USD 500–2.000 | Relevancia y *faithfulness* |
| **Total del piloto** | — | **USD 600–2.500** | Orden de magnitud, no cotización |

**Lectura.** El presupuesto no es el limitante principal; el limitante es el **tiempo de datos reales**. Un modelo excelente sobre datos sintéticos no sirve para comprar.

## 7.3 Qué debe contener el siguiente informe

| Capítulo | Contenido mínimo | Evidencia que debe adjuntar | Error frecuente que debe evitar |
|---|---|---|---|
| **I. Problemática y objetivos** | Punto de partida (Opción 1), brecha, objetivos y alcance | Tabla de brecha + 2 objetivos medibles | Repetir el problema sin decir qué cambia |
| **II. RFI** | 5 RF + 5 RFI con modelo, dato, contrato y aceptación | Matriz RFI + 4 casos de uso + trazabilidad | Listar funciones sin métrica |
| **III. Arquitectura** | 10 capas + portafolio de modelos + RAG + MLOps | 2 diagramas + matriz de 10 capas + 4 ADR | Dibujar cajas sin explicar el flujo |
| **IV. API** | Contrato OpenAPI + endpoints + widget | OpenAPI + tabla de errores + ejemplo de widget | Documentar rutas sin esquema |
| **V. Agentes y persistencia** | Aria, RAG, avatar y modelo de datos | Flujo del agente + tabla de retención | Confundir chat con agente |
| **VI. MLOps y pruebas** | Métricas, *gates*, pruebas, riesgos | Tabla de métricas + matriz de pruebas + riesgos | Mostrar solo métricas favorables |
| **VII. Conclusiones y hoja de ruta** | Fases, presupuesto, decisiones y referencias | Cronograma + *checklist* + referencias | Prometer resultados no medidos |

**Orden de trabajo recomendado.**

1. **Semana 0:** congelar la línea base de la Opción 1 y escribir el *gold set* de 200.
2. **Semana 1:** auditar datos reales vs. sintéticos; decidir qué se puede afirmar.
3. **Semanas 2–3:** construir la capa vectorial y medir Recall@10 antes de tocar el *prompt*.
4. **Semanas 4–6:** integrar RAG y visión; congelar el contrato de API.
5. **Semanas 7–8:** entrenar ranking y demanda; comparar contra la línea base.
6. **Semanas 9–10:** MLOps, seguridad, carga y *rollback*.
7. **Semanas 11–12:** piloto, informe y demo; declarar lo que no se logró.

## 7.4 Checklist de evidencias para el siguiente informe

- **4 diagramas:** arquitectura de 10 capas, pipeline RAG, ciclo de vida MLOps y matriz de inferencia.
- **10 capturas:** login, catálogo, detalle, hub, asesor RAG, búsqueda visual, panel de pronóstico, panel de costo, OpenAPI y widget embebido.
- **6 tablas de métricas:** recuperación, visión, pronóstico, RAG, operación y negocio.
- **1 matriz de trazabilidad:** Opción 1 → RFI → modelo → métrica.
- **1 matriz de riesgos** con probabilidad, impacto y mitigación.
- **1 tabla de presupuesto** con supuestos.
- **1 ficha de modelo** por cada modelo propio (M1, M2, M4).
- **1 guion de demo** de 8 minutos: problema, solución, métrica, límite y siguiente paso.
- **1 declaración de procedencia de datos** (real, sintético o mixto) visible en el panel.

## 7.5 Mínimo defendible y nivel completo

| Nivel | Modelos propios | RFI | Plazo | Riesgo |
|---|---|---|---|---|
| **Mínimo defendible** | M1 (FashionCLIP + LoRA) y M4 (TFT/DeepAR o XGBoost documentado) | RFI-01 a RFI-05 en modo MVP | 8–10 semanas | Medio |
| **Recomendado** | M1, M2, M3 y M4 | Los cinco, con métricas y *rollback* | 12 semanas | Medio |
| **Completo** | M1–M7, incluido *try-on* y avatar | Los cinco + experiencia avanzada | 16 semanas | Alto |

**Recomendación.** No perseguir el nivel completo. Un M1 con Recall@10 medido y un M4 con mejora relativa defendible valen más que cinco modelos sin evaluación. La rúbrica premia **evidencia**, no cantidad.

## 7.6 Conclusiones

1. **La Opción 1 es una base sólida, no un techo.** Conserva catálogo, auth, POS, almacén y *fallback*; el siguiente paso es añadir aprendizaje y gobierno, no reescribir.
2. **El cambio de eje es pasar de consumir IA a producir modelos.** M1 y M4 son los dos modelos que convierten el proyecto en un proyecto de deep learning defendible.
3. **El RAG semántico es la mejora con mayor retorno inmediato.** Ataca la recomendación, la búsqueda y la explicación con una arquitectura ya probada y medible.
4. **Los datos reales son el límite principal.** 18 celdas reales no sostienen una decisión de compra; el piloto de 8–12 semanas es tan importante como el modelo.
5. **El gobierno no es burocracia.** Sin telemetría, contrato y *rollback*, no se puede demostrar que una métrica mejoró ni que un modelo es seguro.
6. **El siguiente informe debe ser honesto en la etiqueta.** «Implementado», «medido» y «planificado» son tres estados distintos; mezclarlos es el error más caro.

## 7.7 Referencias

**Documentos del repositorio.**

- [`docs/Especificacion_Tecnica_VivaModa_Avance_Parcial.md`](./Especificacion_Tecnica_VivaModa_Avance_Parcial.md) — Opción 1, punto de partida.
- [`docs/INFORME-PRACTICA-CALIFICADA-II-VIVAMODA.md`](./INFORME-PRACTICA-CALIFICADA-II-VIVAMODA.md) — estado de referencia y métricas.
- [`backend/ai/README.md`](../backend/ai/README.md) — Fase 1, RAG y búsqueda visual.
- [`backend/ai/README-FASE4.md`](../backend/ai/README-FASE4.md) — Fase 4, demanda e inventario.
- [`backend/src/services/style-assistant.js`](../backend/src/services/style-assistant.js) — pipeline RAG.
- [`backend/src/services/vector-search.js`](../backend/src/services/vector-search.js) — pgvector.
- [`backend/ai/train_two_stage.py`](../backend/ai/train_two_stage.py) — línea base de demanda.
- [`backend/ai/inventory.py`](../backend/ai/inventory.py) — MinT y política `(s,S)`.
- [`deploy/DESPLIEGUE.md`](../deploy/DESPLIEGUE.md) — despliegue.
- [`docs/CI-Y-SEGURIDAD.md`](./CI-Y-SEGURIDAD.md) — CI y controles.

**Referencias técnicas.**

- Radford et al., *Learning Transferable Visual Models From Natural Language Supervision* (CLIP), arXiv:2103.00020.
- Marqo, *FashionCLIP* (`Marqo/marqo-fashionCLIP`, Hugging Face).
- Hu et al., *LoRA: Low-Rank Adaptation of Large Language Models*, arXiv:2106.09685.
- Lim et al., *Temporal Fusion Transformers for Interpretable Multi-horizon Time Series Forecasting*, arXiv:1912.09363.
- Salinas et al., *DeepAR: Probabilistic Forecasting with Autoregressive Recurrent Networks*, arXiv:1704.04110.
- Makridakis et al., competencia **M5** y métrica WRMSSE.
- Malkov y Yashunin, *Efficient and robust approximate nearest neighbor search using Hierarchical Navigable Small World graphs*, arXiv:1603.09320.
- Kang y McAuley, *Self-Attentive Sequential Recommendation* (SASRec), arXiv:1808.09781.
- Es et al., *RAGAS: Automated Evaluation of Retrieval Augmented Generation*, arXiv:2309.15217.
- OWASP, *Top 10 for Large Language Model Applications*.
- OpenAPI Specification 3.1.
- pgvector, documentación oficial de `vector` y HNSW.
- Kim et al., *IDM-VTON: Improving Diffusion Models for Authentic Virtual Try-on in the Wild*, arXiv:2403.05139.

---

**Fin del informe.** Documento de diseño objetivo; no sustituye la medición del piloto ni declara como implementado lo que sigue siendo planificado.

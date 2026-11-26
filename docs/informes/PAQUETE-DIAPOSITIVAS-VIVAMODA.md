# VivaModa · Paquete de diapositivas

## Brief de contenido, diseño y diagramas para una IA generativa

**Documento de entrega:** [INFORME-EVOLUCION-DL-RFI-VIVAMODA.md](INFORME-EVOLUCION-DL-RFI-VIVAMODA.md) · versión 1.0 · 28/10/2026
**Objetivo de este paquete:** que otra IA generativa de diapositivas produzca una presentación de 18 diapositivas sin inventar datos, sin cambiar las métricas y sin romper la identidad visual de VivaModa.

---

## 0. Cómo usar este documento

1. **Adjunta las imágenes** de `docs/capturas/` y `docs/diagramas/` a la herramienta de diapositivas.
2. **Copia la sección 8 completa** en el campo de instrucciones de la IA. Si la herramienta tiene límite de caracteres, usa la sección 9.
3. **Pide la salida en el orden exacto** de la sección 3. No dejes que agregue, quite o renombre diapositivas.
4. **Revisa los tres puntos de control:** RFI-05 siempre es *gobierno de la IA*; las cifras deben coincidir con la sección 1; las capturas faltantes deben quedar como marcador, nunca inventadas.
5. **Genera los diagramas con Mermaid o FigJam**, no con un modelo de difusión. Los modelos de imagen escriben mal las etiquetas técnicas; el código de la sección 5 sí es fiel.

> **Regla de oro:** la presentación no demuestra que el sistema ya funciona. Demuestra que el diseño es coherente, medible y honesto sobre lo que falta. Cada diapositiva debe sostener esa idea.

---

## 1. Ficha del proyecto y datos verificables

| Dato | Valor exacto | Fuente |
|---|---|---|
| Proyecto | VivaModa · ecosistema omnicanal de moda | Informe, portada |
| Punto de partida | Opción 1 · Enfoque Ligero API: 3 funciones de IA y LLM externo | Cap. I |
| Requerimientos tradicionales | 5 (RF-01 a RF-05) | §2.1 |
| Requerimientos funcionales inteligentes | 5 (RFI-01 a RFI-05) | §2.2 |
| Capas de arquitectura | 10 | §3.2 |
| Modelos del portafolio | 7 (M1 a M7); M1 y M4 son obligatorios | §3.3 |
| Catálogo | 354 productos · 353 SKU activos · 331 con atributos · 19 sin imagen | §2.4 |
| *Split* de recuperación | 298 SKU entrenamiento / 36 SKU validación; por SKU, nunca por imagen | §2.4 |
| *Gold set* | 200 consultas + 50 juicios humanos | §2.4 |
| Embeddings | 512 dimensiones; imagen, texto y fusión `(imagen + texto) / 2` | §3.4 |
| Texto enriquecido | Hasta 260 caracteres (límite de 77 *tokens* de CLIP) | §3.4 |
| Recuperación | Top-20 por coseno → re-ranking → top-5 | §3.4 |
| Pesos del re-ranker | Similitud 0,62 · ocasión 0,16 · color 0,12 · prenda 0,10 · stock/rating 0,02 | §3.4 |
| Recall@10 | Línea base 0,9076 → objetivo ≥ 0,93 | §6.3 |
| MRR | Línea base 0,737 → objetivo ≥ 0,75 | §6.3 |
| nDCG@10 | Objetivo +10 % frente a la línea base | §6.3 |
| Top-3 visual | Línea base 95,5 % → objetivo ≥ 95 % | §6.3 |
| p95 RAG | Línea base 2.890 ms → objetivo < 3.000 ms | §6.3 |
| p95 visual | Línea base 215 ms → objetivo < 1.000 ms | §6.3 |
| Grounding | ≥ 98 % en 200 consultas; 0 SKU inventados | §2.4 |
| Faithfulness | ≥ 0,90 | §2.4 |
| Memoria de Aria | 40 turnos + hechos estables | §2.3 |
| Entrada de chat | 600 caracteres | §2.3 |
| Imagen | Hasta 12 MB; JPEG, PNG o WebP | §2.5 |
| Ventas reales | 18 celdas | §2.6 |
| Ventas sintéticas | 138.942 celdas | §2.6 |
| Histórico de demanda | 104 semanas × SKU × tienda; 26 features; entrada 52 semanas; salida 12 semanas × 3 cuantiles | §2.6 |
| WRMSSE | 0,669 con datos sintéticos; objetivo ≥ 10 % mejor que XGBoost en *holdout* real | §6.3 |
| Trazas de IA | 100 % de llamadas con modelo, tokens, costo, latencia y error | §2.7 |
| Deriva | PSI ≥ 0,25 durante dos semanas → alerta y reentrenamiento | §2.7 |
| *Rollback* | < 1 día | §2.7 |
| Plazo | 12 semanas; mínimo defendible 8–10 semanas | §7.1 |
| Equipo | ML 1,0 · Backend 1,0 · Frontend/UX 0,5 · QA/Producto 0,5 | §7.2 |
| Presupuesto | USD 600–2.500 para el piloto | §7.2 |
| Ataques de inyección | 20 intentos conocidos; 0 fugas | §6.4 |

**Si un número no está en esta tabla, no se escribe.** Se usa `[DATO PENDIENTE]` o se omite. La IA no debe redondear, extrapolar ni convertir metas en resultados.

---

## 2. Sistema de diseño

### 2.1 Paleta

| Rol | Hex | Uso |
|---|---|---|
| Magenta VivaModa | `#B60055` | Títulos, acentos, cifras clave, barra superior |
| Violeta profundo | `#4B41E1` | Diagramas, enlaces, series secundarias |
| Tinta | `#1C1B1D` | Texto principal |
| Gris cálido | `#6B5A62` | Texto secundario, notas |
| Fondo | `#FBF8FA` | Fondo de diapositiva |
| Borde | `#E8DDE4` | Separadores y tarjetas |
| Blanco | `#FFFFFF` | Tarjetas y espacio negativo |
| Éxito | `#1E8E5A` | Métrica que cumple |
| Advertencia | `#B26A00` | Riesgo o dato sintético |
| Peligro | `#B3261E` | Límite o métrica que no cumple |

### 2.2 Tipografía y retícula

- **Titulares:** Inter SemiBold (alternativa: Arial Bold). 40–44 pt.
- **Cuerpo:** Inter Regular. 20–22 pt.
- **Datos y KPI:** Inter Bold. 52–64 pt.
- **Pies y fuentes:** Inter Regular. 12–14 pt.
- **Formato:** 16:9, 1920 × 1080 px o 13,333 × 7,5 in.
- **Márgenes:** 64 px; retícula de 12 columnas; gutter de 24 px.
- **Máximo por diapositiva:** 5 viñetas, 12 palabras por viñeta, 40 palabras de cuerpo.
- **Una idea por diapositiva.** Si hay dos ideas, se parte en dos.
- **Pie de página:** `VivaModa · Informe de evolución DL + RFI · <sección>` + número.

### 2.3 Reglas visuales

- Nada de fotos de stock de modelos o personas: se usan capturas reales del producto o diagramas.
- Nada de gráficos 3D, sombras duras ni degradados en diapositivas de datos.
- Los diagramas van en plano, con líneas de 2 px, esquinas de 8 px y etiquetas legibles.
- Cada cifra lleva unidad y, si es línea base, la etiqueta `referencia`.
- Los datos sintéticos llevan siempre un chip ámbar con la palabra `SINTÉTICO`.
- Las capturas faltantes se reemplazan por un marco gris con el texto `CAPTURA PENDIENTE`, no por una interfaz inventada.

---

## 3. Mapa de 18 diapositivas

| # | Sección | Título | Mensaje clave | Visual | Tiempo |
|---|---|---|---|---|---|
| 1 | Portada | VivaModa: de la IA prestada al deep learning medible | El informe diseña el siguiente salto, no lo presenta como hecho | Fondo magenta + marca | 0:20 |
| 2 | Punto de partida | Tres funciones de IA, ninguna que aprenda | La Opción 1 resolvió el producto, no el aprendizaje | D0 · Arquitectura de la Opción 1 | 0:50 |
| 3 | Propuesta | Cinco RFI, cuatro piezas por RFI | Sin modelo, dato, contrato y métrica no hay requerimiento inteligente | D5 · Cómo aprende cada RFI | 1:00 |
| 4 | RFI-01 | Aria deja de responder con el catálogo pegado | El agente decide qué herramienta usar y no inventa stock | Captura `informe-04b-vision.png` | 1:00 |
| 5 | RFI-02 | El catálogo se convierte en espacio semántico | La recuperación se mide antes de tocar el *prompt* | Captura `informe-05-asesor-estilo.png` | 1:00 |
| 6 | RFI-03 | Una foto también es una consulta | La visión amplía la propuesta de valor y no persiste imágenes | Marco `CAPTURA PENDIENTE` | 1:00 |
| 7 | RFI-04 | Pronosticar sí; comprar con sintético, no | El límite no es el modelo: es el dato real | Captura `informe-07b-prevision.png` | 1:00 |
| 8 | RFI-05 | Sin telemetría no hay IA sostenible | Gobierno es lo que permite defender las métricas | Captura `informe-07-panel-ia.png` o marco pendiente | 1:00 |
| 9 | Arquitectura | Diez capas, tres saltos reales | Las capas 5, 9 y 10 son el deep learning; el resto sostiene | D1 · Arquitectura lógica de 10 capas | 1:00 |
| 10 | RAG | Preparar offline, recuperar online | La calidad se decide en la preparación, no en el *prompt* | D2 · Pipeline RAG | 1:00 |
| 11 | MLOps | Siete etapas y una puerta que no se salta | Un modelo sin ficha y sin *rollback* no está terminado | D3 · Ciclo de vida | 1:00 |
| 12 | Inferencia | Cada RFI sabe qué hacer cuando su modelo falla | El *fallback* es parte del contrato | D4 · Matriz de inferencia | 0:50 |
| 13 | Modelos | Siete modelos, dos obligatorios | La rúbrica premia evidencia, no cantidad | Tabla M1–M7 | 0:50 |
| 14 | API | Contrato primero; el widget es un cliente más | El navegador nunca recibe una clave | Captura `informe-10-openapi.png` + widget pendiente | 0:50 |
| 15 | Métricas | Las métricas que bloquean la entrega | Las líneas base son referencia, no resultados nuevos | Tabla o barras línea base vs. meta | 0:50 |
| 16 | Datos | 18 celdas reales no sostienen una compra | Declarar el límite es parte de la defensa | Dos KPI: 18 vs. 138.942 | 0:50 |
| 17 | Hoja de ruta | Doce semanas, seis fases, un mínimo defendible | Si el plazo se acorta, se recorta alcance, no evidencia | Gantt de 12 semanas | 0:50 |
| 18 | Cierre | Lo que se puede defender hoy y lo que falta | La rúbrica premia evidencia, no promesas | Matriz de límites y próximos pasos | 0:40 |

**Versión de 8 minutos:** 1, 2, 3, 5, 7, 9, 10, 16, 17 y 18. Las demás quedan como respaldo para preguntas.

**Respaldo para preguntas:** D6 · Arquitectura física y de entornos (no cuenta dentro de las 18).

---

## 4. Guion diapositiva por diapositiva

### Diapositiva 1 · Portada

- **Antetítulo:** Práctica Calificada II · Inteligencia Artificial
- **Título:** VivaModa: de la IA prestada al deep learning medible
- **Subtítulo:** Evolución de la Opción 1 a cinco requerimientos funcionales inteligentes
- **Pie:** `[Nombre del autor] · [Código] · [Correo] · Sede Lima · 2026`
- **Visual:** fondo magenta `#B60055`, marca VivaModa en blanco, retícula discreta.
- **Nota:** «Este informe no dice que el sistema ya está terminado. Dice qué debe tener para poder demostrarse.»

### Diapositiva 2 · Tres funciones de IA, ninguna que aprenda

- **Antetítulo:** Punto de partida · Opción 1
- **Viñetas:**
  - LLM externo para chat, recomendación y *guardrails*; sin modelo propio.
  - Recuperación por SQL, no semántica: los resultados se pegan en el *prompt*.
  - Una sola modalidad: texto; sin imagen ni pronóstico.
  - Sin ciclo de vida ni gobierno: no hay costo, deriva ni *rollback*.
- **Visual:** D0 · Arquitectura de la Opción 1: cliente, servidor, PostgreSQL y LLM externo; todo en gris, con un solo acento magenta en el LLM. Al pie, la etiqueta «3 capas visibles · 1 dependencia externa · 0 modelos propios».
- **Nota:** «La Opción 1 fue una decisión correcta para el plazo. El problema es que no deja nada que aprender.»

### Diapositiva 3 · Cinco RFI, cuatro piezas por RFI

- **Antetítulo:** Propuesta · requerimientos funcionales inteligentes
- **Viñetas:**
  - RFI-01 · Aria: agente con herramientas, memoria y *streaming*.
  - RFI-02 · Estilismo: RAG semántico con re-ranking y *grounding*.
  - RFI-03 · Visión: búsqueda por foto y análisis de *outfit*.
  - RFI-04 · Demanda: pronóstico probabilístico a 12 semanas.
  - RFI-05 · Gobierno: telemetría, costo, deriva y *rollback*.
- **Visual:** D5, cinco columnas con «qué aprende / qué se congela / qué se compra».
- **Nota:** «Cada RFI tiene modelo, dato, contrato y métrica. Sin las cuatro, es una demo.»

### Diapositiva 4 · Aria deja de responder con el catálogo pegado

- **Antetítulo:** RFI-01 · Asistente conversacional
- **Viñetas:**
  - Siete herramientas: catálogo, stock, pedidos, carrito, ofertas, tallas y web.
  - Memoria de 40 turnos + hechos estables; respuesta en *streaming*.
  - *Grounding* ≥ 98 %, selección de herramienta ≥ 95 %, p95 < 3 s.
  - *Fallback* local si el proveedor falla; nunca inventa stock.
- **Visual:** captura `informe-04b-vision.png`, recortada al chat y las tarjetas.
- **Nota:** «No entrenamos un LLM. Entrenamos y evaluamos el uso que hace del contexto.»

### Diapositiva 5 · El catálogo se convierte en espacio semántico

- **Antetítulo:** RFI-02 · Asesor de estilismo RAG
- **Viñetas:**
  - FashionCLIP 512-d + `pgvector`; 354 productos y 331 con atributos.
  - Top-20 → re-ranking (0,62 similitud · 0,16 ocasión · 0,12 color · 0,10 prenda) → top-5.
  - Recall@10 0,9076 → ≥ 0,93; MRR 0,737 → ≥ 0,75.
  - *Grounding* obligatorio: 0 SKU inventados.
- **Visual:** captura `informe-05-asesor-estilo.png`, con el *outfit* y la cobertura visibles.
- **Nota:** «Primero se mide la recuperación; después se escribe el *prompt*. Al revés no se puede atribuir la mejora.»

### Diapositiva 6 · Una foto también es una consulta

- **Antetítulo:** RFI-03 · Búsqueda visual
- **Viñetas:**
  - Imagen → 640 px → CLIP 224×224 → vector 512-d → similitud coseno.
  - Top-3 ≥ 95 % (línea base 95,5 %); p95 < 1 s.
  - 0 imágenes persistidas: solo el vector temporal de la consulta.
  - Si el *sidecar* cae, se ofrece búsqueda por texto.
- **Visual:** marco gris `CAPTURA PENDIENTE · búsqueda visual`; no inventar la interfaz.
- **Nota:** «Este es el RFI que más cambia la propuesta de valor, pero no se puede mostrar si la captura no existe.»

### Diapositiva 7 · Pronosticar sí; comprar con sintético, no

- **Antetítulo:** RFI-04 · Demanda e inventario
- **Viñetas:**
  - 104 semanas × SKU × tienda; 26 *features*; entrada 52 semanas; salida 12 semanas × 3 cuantiles.
  - TFT/DeepAR como objetivo; XGBoost como línea base, no como sustituto.
  - Meta: ≥ 10 % mejor WRMSSE en *holdout* real.
  - 18 celdas reales frente a 138.942 sintéticas: *pipeline* validado, demanda no validada.
- **Visual:** captura `informe-07b-prevision.png`; añadir chip ámbar `SINTÉTICO`.
- **Nota:** «El modelo puede estar bien y la decisión de compra seguir siendo inválida. Por eso el dato se declara.»

### Diapositiva 8 · Sin telemetría no hay IA sostenible

- **Antetítulo:** RFI-05 · Gobierno de la IA
- **Viñetas:**
  - 100 % de llamadas con modelo, *tokens*, costo, latencia y error.
  - `ai_jobs` con reintentos; `model_runs` con *hash* de datos, métricas y artefacto.
  - PSI ≥ 0,25 durante dos semanas → alerta y reentrenamiento.
  - *Rollback* < 1 día; panel con `null`, nunca KPI *hardcodeado*.
- **Visual:** captura `informe-07-panel-ia.png`; si se usa el panel de costo, marco pendiente.
- **Nota:** «Gobierno no es un anexo: es lo que permite afirmar que las métricas son reales.»

### Diapositiva 9 · Diez capas, tres saltos reales

- **Antetítulo:** Arquitectura objetivo
- **Viñetas:**
  - Capas 1–3 y 7–8 ya existen, con menos piezas.
  - Capas 5, 9 y 10 son el salto: modelos, *deep learning* y recuperación.
  - Capas 4 y 6 apoyan: LLM externo y colas de trabajo.
  - El navegador nunca recibe claves, rutas internas ni vectores.
- **Visual:** D1 · Arquitectura lógica de 10 capas, a página completa; las capas 5, 9 y 10 resaltadas en magenta.
- **Nota:** «No es complejidad por moda. Es separar lo que hoy está mezclado para poder evaluarlo.»

### Diapositiva 10 · Preparar offline, recuperar online

- **Antetítulo:** Pipeline RAG
- **Viñetas:**
  - *Offline*: catálogo → atributos → texto de 260 caracteres → 3 vectores → HNSW → *gold set* de 200.
  - *Online*: moderación → planner → *embedding* → top-20 → re-ranking → top-5 → *grounding*.
  - *Fallback* explícito: 503 en `embeddings` o `generation`; nunca una respuesta inventada.
  - *Split* 298/36 por SKU, no por imagen.
- **Visual:** D2 a página completa.
- **Nota:** «La recuperación no empieza cuando el cliente escribe. Empieza cuando se indexa el catálogo.»

### Diapositiva 11 · Siete etapas y una puerta que no se salta

- **Antetítulo:** Ciclo de vida y MLOps
- **Viñetas:**
  - Captura → preparación → entrenamiento → evaluación → registro → despliegue → monitoreo.
  - *Gate*: supera línea base + prueba en sombra + *rollback* probado + ficha de modelo.
  - Versionado mínimo: `dataset_hash`, `git_sha`, `model_version`, `feature_set`, fecha, métrica y responsable.
  - Deriva PSI ≥ 0,25 → alerta y *ticket* de reentrenamiento.
- **Visual:** D3 a página completa.
- **Nota:** «Un modelo sin ficha no está terminado, aunque su métrica sea buena.»

### Diapositiva 12 · Cada RFI sabe qué hacer cuando su modelo falla

- **Antetítulo:** Matriz de inferencia
- **Viñetas:**
  - Aria: motor local de reglas; RAG: 503 explícito.
  - Visión: búsqueda por texto; demanda: XGBoost.
  - Gobierno: *buffer* local; ninguna ruta sin cuota.
- **Visual:** D4 a página completa.
- **Nota:** «El *fallback* no es un detalle de implementación; es parte del contrato de cada RFI.»

### Diapositiva 13 · Siete modelos, dos obligatorios

- **Antetítulo:** Portafolio de modelos
- **Viñetas:**
  - M1 FashionCLIP + LoRA y M4 TFT/DeepAR: obligatorios para la rúbrica.
  - M2 two-tower y M3 cross-encoder: calidad del ranking.
  - M5 LLM externo, M6 difusión y M7 TTS: apoyo y experiencia.
  - Prioridad: M1 y M4 con métricas propias antes que siete modelos sin evaluación.
- **Visual:** tabla compacta M1–M7 con columnas «modelo · datos · métrica · despliegue».
- **Nota:** «No se persigue el nivel completo. Se persigue un M1 y un M4 defendibles.»

### Diapositiva 14 · Contrato primero; el widget es un cliente más

- **Antetítulo:** API y módulos embebibles
- **Viñetas:**
  - OpenAPI 3.1 + Zod; errores 400, 401, 403, 413, 429 y 503.
  - Límites: 600 caracteres de chat, 12 MB de imagen, 1 MB de JSON.
  - Widget con Shadow DOM, token efímero y CSP/CORS por *tenant*.
  - Nunca una API key en el navegador.
- **Visual:** captura `informe-10-openapi.png`; a la derecha, marco `CAPTURA PENDIENTE · widget`.
- **Nota:** «La API se prueba como producto: contrato, errores y cuota antes de la demo.»

### Diapositiva 15 · Las métricas que bloquean la entrega

- **Antetítulo:** Validación
- **Viñetas:**
  - Recall@10 ≥ 0,93; MRR ≥ 0,75; nDCG@10 +10 %.
  - *Grounding* ≥ 98 %; *faithfulness* ≥ 0,90; top-3 ≥ 95 %.
  - p95 RAG < 3 s; p95 visual < 1 s; WRMSSE ≥ 10 % mejor.
  - 100 % de trazas y costo atribuido por RFI.
- **Visual:** tabla de 5 filas o barras horizontales «línea base vs. meta»; marcar la línea base como `referencia`.
- **Nota:** «Las cifras de línea base tienen fecha. No son resultados del siguiente informe.»

### Diapositiva 16 · 18 celdas reales no sostienen una compra

- **Antetítulo:** Realidad del dato
- **Viñetas:**
  - 18 celdas reales frente a 138.942 sintéticas; 354 productos y 353 SKU.
  - El sintético valida el *pipeline*, no la demanda.
  - Piloto: 8–12 semanas, al menos 3 tiendas, con SKU y fecha; ideal 52 semanas.
  - Cada fila de `sales_history` declara `real` o `sintético`; el panel muestra la procedencia.
- **Visual:** dos KPI gigantes `18` y `138.942`, con chip ámbar `SINTÉTICO`; debajo, una barra de proporción.
- **Nota:** «Declarar el límite no debilita el informe. Lo hace defendible.»

### Diapositiva 17 · Doce semanas, seis fases, un mínimo defendible

- **Antetítulo:** Hoja de ruta
- **Viñetas:**
  - F0 línea base · F1 capa vectorial · F2 RAG y visión · F3 ranking y demanda · F4 MLOps · F5 piloto.
  - Mínimo 8–10 semanas: F0 + F1 + F2 + F5.
  - Equipo: ML 1,0 · Backend 1,0 · Frontend/UX 0,5 · QA/Producto 0,5.
  - Presupuesto del piloto: USD 600–2.500.
- **Visual:** Gantt de 12 semanas con las 6 fases y el mínimo defendible resaltado.
- **Nota:** «Si el plazo se acorta, se recorta alcance. No se recorta la evidencia.»

### Diapositiva 18 · Lo que se puede defender hoy y lo que falta

- **Antetítulo:** Cierre
- **Viñetas:**
  - Meta defendible: M1 con Recall@10 medido y M4 con mejora relativa en el *pipeline*.
  - Pendiente: ventas reales, piloto, *staging* y *rollback* automatizado.
  - No se promete: *try-on* perfecto, LLM propio ni precisión sin datos.
  - Siguiente paso: congelar la línea base y el *gold set* en la semana 0.
- **Visual:** matriz de dos columnas «Hoy / Falta», con iconos de check y reloj.
- **Nota:** «La rúbrica premia evidencia, no cantidad. Este informe se defiende por lo que mide, no por lo que promete.»

---

## 5. Especificación de diagramas

### Familia de arquitecturas

| ID | Diagrama | Pregunta que responde | Dónde se usa |
|---|---|---|---|
| **D0** | Arquitectura de la Opción 1 | ¿De dónde partimos? | Diapositiva 2 |
| **D1** | Arquitectura lógica de 10 capas | ¿Cómo se organiza el estado objetivo? | Diapositiva 9 |
| **D6** | Arquitectura física y de entornos | ¿Dónde corre cada pieza y qué límites tiene? | Respaldo para preguntas |

### Reglas comunes

- **Formato:** 1920 × 1080 px, fondo `#FBF8FA`, título arriba a la izquierda, subtítulo debajo.
- **Tipografía:** Inter; títulos 34–38 px, etiquetas 20–24 px, notas 16 px.
- **Líneas:** 2 px; flechas con punta de 8 px; curvas orthogonales, no diagonales largas.
- **Colores:** magenta para el flujo principal; violeta para soporte; gris para contexto; ámbar solo para advertir; verde solo para una puerta superada.
- **Etiquetas:** en español, con la misma palabra que el informe. No usar sinónimos («recuperación» no es «búsqueda»).
- **Prohibido:** capturas de pantalla dentro del diagrama, iconos decorativos sin significado, texto menor a 16 px y más de 3 niveles de anidación.
- **Accesibilidad:** no codificar información solo por color; añadir etiqueta o forma.

---

### Diagrama D0 · Arquitectura de la Opción 1

**Ubicación:** diapositiva 2 y §1.1 del informe.
**Objetivo:** fijar la línea base real, sin caricaturizarla: tres capas visibles y una dependencia externa.
**Lectura:** de arriba hacia abajo; el navegador a la izquierda, el servidor al centro, la base abajo y el LLM como caja externa.

**Composición:** tres bandas y una caja externa.

| Banda | Elementos | Qué debe mostrar |
|---|---|---|
| Cliente | Mockups HTML + Tailwind CDN; `common.js`; `pages/*.js`; `vr-store/*.js` | `fetch`, JWT, carrito, *guards*; catálogo, detalle, hub, login, POS, admin; Three.js r128 con 11 módulos |
| Servidor | `server.js`; `middleware/auth.js`; `routes/*`; `services/*`; `db.js` | Express 4; JWT con `requireAuth` y `requireRole`; rutas auth, catalog, cart, orders, pos, admin, ai, vr; pool, `query`, `tx`, `ensureSchema`, `seedIfEmpty` |
| Datos | PostgreSQL 16; `schema.sql`; `seed.js` | Tablas transaccionales: productos, variantes, inventario, pedidos, carrito y sesiones; DDL idempotente; datos demo |
| Externo | LLM | API compatible con OpenAI; *prompt* + contexto; sin vectores, sin entrenamiento, sin colas ni registro de modelos |

**Flujos obligatorios:**

1. `Cliente → Servidor`: HTTP/JSON + `Authorization: Bearer JWT`.
2. `Servidor → PostgreSQL`: SQL parametrizado.
3. `Servidor → LLM`: *prompt* + contexto; el LLM devuelve texto.
4. `Cliente → localStorage`: `vm_token`, `vm_user`, `vm_cart_guest` (línea discontinua).

**Etiquetas de lectura:** «3 capas visibles · 1 dependencia externa · 0 modelos propios».

**Mermaid:**

```mermaid
flowchart TB
    subgraph CLI["CLIENTE · 3 capas visibles"]
        C1["Mockups HTML + Tailwind CDN"]
        C2["common.js<br/>fetch · JWT · carrito · guards"]
        C3["pages/*.js<br/>catálogo · detalle · hub · login · POS · admin"]
        C4["vr-store/*.js<br/>Three.js r128 · 11 módulos"]
        C1 --> C2
        C1 --> C3
        C1 --> C4
    end

    subgraph SRV["SERVIDOR · Express 4"]
        S1["server.js<br/>CORS · JSON 1 MB · attachUser"]
        S2["middleware/auth.js<br/>JWT · requireAuth · requireRole"]
        S3["routes/*<br/>auth · catalog · cart · orders · pos · admin · ai · vr"]
        S4["services/*<br/>products · stylist"]
        S5["db.js<br/>pool · query · tx · ensureSchema · seedIfEmpty"]
        S1 --> S2 --> S3 --> S4 --> S5
    end

    subgraph DATA["DATOS · PostgreSQL 16"]
        D1[("Tablas transaccionales<br/>productos · variantes · inventario<br/>pedidos · carrito · sesiones")]
        D2["schema.sql<br/>DDL idempotente"]
        D3["seed.js<br/>datos demo"]
        D2 --> D1
        D3 --> D1
    end

    LLM["LLM externo<br/>API compatible con OpenAI<br/>prompt · sin vectores · sin entrenamiento"]
    LS[["localStorage<br/>vm_token · vm_user<br/>vm_cart_guest"]]

    C2 -- "HTTP · JSON · JWT" --> S1
    S5 -- "SQL parametrizado" --> D1
    S4 -- "prompt + contexto" --> LLM
    LLM -- "texto" --> S4
    C2 -. "sesión" .-> LS
```

**Comparativa de arquitecturas:** úsala como tabla de apoyo en la diapositiva 2 o en la 9.

| Dimensión | Opción 1 | Estado objetivo |
|---|---|---|
| Capas | 3 visibles + LLM externo | 10 capas |
| Recuperación | SQL inyectado en el *prompt* | `pgvector` + RAG + re-ranking |
| Modalidades | Texto | Texto + imagen + series temporales |
| Modelos propios | 0 | M1–M4; M1 y M4 obligatorios |
| Ciclo de vida | Ninguno | MLOps con *gate* y *rollback* |
| Gobierno | `ai_sessions` y `ai_assisted` | `ai_usage`, `ai_jobs`, `model_runs`, deriva |

**Regla visual:** todo en gris; solo la caja del LLM lleva un acento magenta, porque es la única pieza de IA y es prestada. No dibujar vectores ni modelos que no existen.

---

### Diagrama D1 · Arquitectura lógica de 10 capas

**Ubicación:** diapositiva 9 y capítulo III del informe.
**Objetivo:** mostrar que las capas 5, 9 y 10 son el *deep learning* y que las demás las sostienen.
**Lectura:** de arriba hacia abajo; el flujo principal baja por la izquierda y vuelve por la derecha.

**Composición:** cuatro bandas horizontales.

| Banda | Capas | Color de banda | Contenido |
|---|---|---|---|
| Experiencia | 1 | Magenta claro | Frontend: HTML5, CSS3, JS ES Modules, Three.js, SSE; catálogo, detalle, hub, POS, almacén, VR. |
| Orquestación | 2, 4, 6 | Violeta claro | Backend (Node 20, Express 4, Zod, JWT); LLM externo (Gemini 2.5 Flash, DeepSeek, Llama 3.3 70B); colas (`ai_jobs`, worker, `SKIP LOCKED`, *backoff*). |
| Inteligencia | 5, 9, 10 | Magenta intenso | Modelos locales (FashionCLIP, two-tower, cross-encoder, XGBoost); *deep learning* (LoRA, InfoNCE, TFT/DeepAR, difusión); datos y recuperación (`pgvector`, 512-d, HNSW, RAG, SHAP, PSI). |
| Plataforma | 3, 7, 8 | Gris cálido | PostgreSQL 16 + JSONB + `pgvector`; seguridad y gobierno (JWT, roles, *rate limit*, moderación, OpenAPI); infraestructura (Docker, Render, Supabase, HF Spaces, CDN, CI). |

**Flujos obligatorios:**

1. `1 Frontend → 2 Backend`: HTTPS/JSON + JWT.
2. `2 Backend ↔ 4 LLM`: *prompt* y *streaming*.
3. `2 Backend ↔ 5 Modelos`: inferencia.
4. `2 Backend ↔ 10 Recuperación`: *retrieval*.
5. `2 Backend → 6 Colas`: encola trabajos pesados.
6. `6 Colas → 9 Deep Learning`: entrena e indexa.
7. `5 Modelos → 9 Deep Learning`: artefactos.
8. `9 Deep Learning → 10 Recuperación`: vectores y *features*.
9. `5, 9 y 10 → 3 Base de datos`: persistencia.
10. `7 Seguridad` atraviesa 2 y 3 con línea discontinua.
11. `8 Infraestructura` sostiene 2 y 3 con línea discontinua.

**Texto de cierre dentro del diagrama:** «El navegador nunca recibe claves, rutas internas ni vectores.»

**Mermaid:**

```mermaid
flowchart TB
    subgraph EXP["EXPERIENCIA · capa 1"]
        L1["1 · Frontend<br/>HTML5 · CSS3 · JS ES Modules · Three.js · SSE<br/>catálogo · detalle · hub · POS · almacén · VR"]
    end

    subgraph ORQ["ORQUESTACIÓN · capas 2, 4 y 6"]
        direction LR
        L2["2 · Backend<br/>Node 20 · Express 4 · Zod · JWT<br/>valida · consulta · compone · proxy"]
        L4["4 · LLM externo<br/>Gemini 2.5 Flash · DeepSeek · Llama 3.3 70B<br/>no se entrena: se evalúa y se enruta"]
        L6["6 · Colas y trabajos<br/>ai_jobs · worker · SKIP LOCKED<br/>backoff · max_attempts · idempotencia"]
    end

    subgraph INT["INTELIGENCIA · capas 5, 9 y 10"]
        direction LR
        L5["5 · Modelos locales<br/>FashionCLIP · two-tower · cross-encoder · XGBoost<br/>ONNX · joblib · batch"]
        L9["9 · Deep Learning<br/>LoRA · InfoNCE · TFT/DeepAR · difusión<br/>pinball loss · cuantización"]
        L10["10 · Datos y recuperación<br/>pgvector · embeddings 512-d · HNSW<br/>RAG · SHAP · PSI"]
    end

    subgraph PLAT["PLATAFORMA · capas 3, 7 y 8"]
        direction LR
        L3["3 · Base de datos<br/>PostgreSQL 16 · JSONB · pgvector<br/>migraciones 001–004"]
        L7["7 · Seguridad y gobierno<br/>JWT · roles · rate limit · moderación<br/>Zod/OpenAPI · auditoría"]
        L8["8 · Infraestructura<br/>Docker Compose · Render · Supabase<br/>HF Spaces · CDN · CI"]
    end

    L1 -->|"HTTPS · JSON · JWT"| L2
    L2 <-->|"prompt · streaming"| L4
    L2 <-->|"inferencia"| L5
    L2 <-->|"retrieval"| L10
    L2 -->|"encola"| L6
    L6 -->|"entrena · indexa"| L9
    L5 -->|"artefactos"| L9
    L9 -->|"vectores · features"| L10
    L5 --> L3
    L9 --> L3
    L10 --> L3
    L7 -.->|"transversal"| L2
    L7 -.->|"transversal"| L3
    L8 -.->|"despliegue"| L2
    L8 -.->|"despliegue"| L3
```

**Prompt de imagen (solo si no se usa Mermaid):** «Technical flat diagram, 16:9, white background, four horizontal swimlanes labeled EXPERIENCIA, ORQUESTACIÓN, INTELIGENCIA and PLATAFORMA; magenta #B60055 for the main flow, violet #4B41E1 for support, warm gray for platform; ten numbered cards, readable sans-serif labels, orthogonal arrows, no people, no photos, no 3D.»

---

### Diagrama D2 · Pipeline RAG: preparación y recuperación

**Ubicación:** diapositiva 10 y §3.4.
**Objetivo:** separar lo que se hace una vez (*offline*) de lo que se hace en cada consulta (*online*), y mostrar dónde falla.

**Composición:** dos columnas.

| Columna | Título | Pasos |
|---|---|---|
| Izquierda | PREPARACIÓN · OFFLINE | 1. Catálogo (354 productos, 353 SKU) · 2. Atributos (331 productos) · 3. Texto enriquecido (≤ 260 caracteres) · 4. Embeddings 512-d (imagen, texto, fusión) · 5. Índice `pgvector` (coseno, HNSW) · 6. Evaluación (*gold set* 200; *split* 298/36) |
| Derecha | RECUPERACIÓN · ONLINE | 1. Consulta · 2. Moderación + Zod (≤ 600 caracteres) · 3. Planner híbrido (ocasión, color, prenda, género, presupuesto) · 4. *Embedding* 512-d · 5. Top-20 + filtros SQL · 6. Re-ranking (0,62 · 0,16 · 0,12 · 0,10 · 0,02) · 7. Top-5 + LLM · 8. *Grounding* |

**Flujos y excepciones:**

- `Índice` (offline) alimenta `Top-20` (online) con línea discontinua.
- `Top-20` sin resultados → `Relajación`: ocasión → color → prenda → categoría → precio; vuelve a `Top-20`.
- `Embedding` sin *sidecar* → `503 · fase embeddings`.
- `LLM` sin proveedor → `503 · fase generation`; **no** hay *fallback* de generación en RAG.
- Banda inferior con cuatro reglas: «un solo motor vectorial», «fusión 0,7 imagen / 0,3 texto», «sin *fallback* de generación», «*grounding* obligatorio».

**Mermaid:**

```mermaid
flowchart LR
    subgraph OFF["PREPARACIÓN · OFFLINE"]
        A1["1 · Catálogo<br/>354 productos · 353 SKU"] --> A2["2 · Atributos<br/>331 productos"]
        A2 --> A3["3 · Texto enriquecido<br/>≤ 260 caracteres"]
        A3 --> A4["4 · Embeddings 512-d<br/>imagen · texto · fusión"]
        A4 --> A5["5 · Índice pgvector<br/>coseno · HNSW"]
        A5 --> A6["6 · Evaluación<br/>gold set 200 · split 298/36"]
    end

    subgraph ON["RECUPERACIÓN · ONLINE"]
        B1["1 · Consulta"] --> B2["2 · Moderación + Zod<br/>≤ 600 caracteres"]
        B2 --> B3["3 · Planner híbrido<br/>ocasión · color · prenda · género · precio"]
        B3 --> B4["4 · Embedding 512-d"]
        B4 --> B5["5 · Top-20 pgvector<br/>+ filtros SQL"]
        B5 --> B6["6 · Re-ranking<br/>0,62 · 0,16 · 0,12 · 0,10 · 0,02"]
        B6 --> B7["7 · Top-5 + LLM<br/>contexto acotado"]
        B7 --> B8["8 · Grounding<br/>verificación de SKU"]
    end

    A5 -. "índice" .-> B5
    B5 -. "sin resultados" .-> R["Relajación<br/>ocasión → color → prenda → categoría → precio"]
    R --> B5
    B4 -. "sidecar caído" .-> E1["503 · fase embeddings"]
    B7 -. "LLM caído" .-> E2["503 · fase generation"]
```

**Texto de cierre:** «La calidad se decide en la preparación; el *prompt* solo presenta lo que ya se recuperó bien.»

---

### Diagrama D3 · Ciclo de vida y MLOps

**Ubicación:** diapositiva 11 y §3.5.
**Objetivo:** demostrar que el modelo tiene un ciclo reproducible y una puerta de promoción.

**Composición:** siete tarjetas alrededor de un rombo central `GATE`; flechas en sentido horario; una flecha de retorno desde monitoreo a preparación.

| Etapa | Título | Artefacto | Criterio de salida |
|---|---|---|---|
| 1 | Captura | `sales_history`, `ai_events` | Procedencia `real` o `sintético` declarada |
| 2 | Preparación | Parquet + `feature_registry` | *Hash* del *dataset* y diccionario de *features* |
| 3 | Entrenamiento | *Checkpoint* + `model_runs` | Métricas reproducibles y semilla fija |
| 4 | Evaluación | Informe de métricas | Supera línea base y umbrales |
| 5 | Registro | Ficha + artefacto | Aprobación del responsable |
| 6 | Despliegue | Modelo en producción | Sin degradación en 24 h |
| 7 | Monitoreo | `drift_metrics`, `ai_usage` | Alerta y *ticket* de reentrenamiento |

**Puerta central:** «Supera línea base · prueba en sombra · *rollback* probado · ficha de modelo». Si no cumple, vuelve a entrenamiento; no avanza.

**Banda inferior:** «Versionado mínimo: `dataset_hash` · `git_sha` · `model_version` · `feature_set` · fecha · métrica · responsable».

**Mermaid:**

```mermaid
flowchart LR
    S1["1 · Captura<br/>pedidos · POS · clics · fotos"] --> S2["2 · Preparación<br/>features · split · anti-leakage"]
    S2 --> S3["3 · Entrenamiento<br/>LoRA · two-tower · TFT/DeepAR"]
    S3 --> S4["4 · Evaluación<br/>holdout · gold set · juicio humano"]
    S4 --> G{"GATE<br/>supera línea base"}
    G -- "no" --> S3
    G -- "sí" --> S5["5 · Registro<br/>model_runs · ficha · artefacto"]
    S5 --> S6["6 · Despliegue<br/>sombra · canary · rollback"]
    S6 --> S7["7 · Monitoreo<br/>PSI · latencia · costo"]
    S7 -. "PSI ≥ 0,25 durante 2 semanas" .-> S2
```

**Regla visual:** el rombo del *gate* es el único elemento en ámbar; las etapas en violeta; el retorno en gris discontinuo.

---

### Diagrama D4 · Matriz de inferencia por RFI

**Ubicación:** diapositiva 12 y §3.6.
**Objetivo:** que cada RFI declare su ruta, modelo, dato, *fallback* y métrica.

**Composición:** matriz de 5 filas × 6 columnas; encabezado magenta; filas alternas `#FFFFFF` y `#FBF8FA`; la columna *Fallback* con chip de color.

| RFI | Ruta | Modelo | Datos | *Fallback* | Métrica |
|---|---|---|---|---|---|
| RFI-01 | `POST /api/ai/chat` + SSE | LLM externo | `ai_memory`, pedidos, carrito, `ai_events` | Motor local de reglas | *Grounding*, p95 |
| RFI-02 | `POST /api/ai/style-chat` | FashionCLIP + `pgvector` + re-ranker | `product_embeddings`, atributos | `503` explícito | Recall@10, nDCG |
| RFI-03 | `POST /api/ai/visual-search` | FashionCLIP imagen | `product_embeddings` | Búsqueda por texto | Top-3, p95 |
| RFI-04 | `GET /api/demand/*` | TFT/DeepAR o XGBoost | `sales_history`, *features* | XGBoost | WRMSSE, pinball |
| RFI-05 | `GET /api/ai/stats`, `/jobs` | N/A (MLOps) | `ai_usage`, `model_runs` | *Buffer* local | Cobertura de trazas |

**Texto de cierre:** «El *fallback* es parte del contrato: cada RFI declara qué devuelve cuando su modelo no está disponible.»

**Nota:** esta lámina es una matriz, no un *flowchart*. Si se convierte en diagrama de flujo, se pierde la comparación; mantener la tabla.

---

### Diagrama D5 · Cómo aprende el deep learning en cada RFI (opcional, muy recomendado)

**Ubicación:** diapositiva 3, como mapa de la propuesta; también sirve en el capítulo II.
**Objetivo:** responder «qué se entrena, qué se congela y qué se compra» sin confundir LLM con *deep learning*.

**Composición:** cinco columnas, una por RFI; tres filas: «Qué aprende», «Qué se congela», «Qué se compra / aporta».

| RFI | Qué aprende | Qué se congela | Qué se compra / aporta |
|---|---|---|---|
| RFI-01 Aria | Nada: el LLM no se entrena | El modelo externo; se ajusta el *prompt* y las herramientas | LLM + *tool calling* + memoria; se evalúa *grounding* y latencia |
| RFI-02 Estilismo | LoRA contrastivo sobre FashionCLIP; two-tower; cross-encoder | El codificador base y el catálogo | `pgvector` + re-ranking; se mide Recall@10 y nDCG |
| RFI-03 Visión | CLIP congelado en el MVP; LoRA opcional en fase 2 | El codificador visual | Similitud coseno + heurísticas; se mide Top-3 y p95 |
| RFI-04 Demanda | TFT/DeepAR supervisado; XGBoost como línea base | Nada: se entrena con ventas reales del piloto | GPU para entrenamiento; se mide WRMSSE y cobertura |
| RFI-05 Gobierno | Nada: no hay modelo | Toda la infraestructura | Telemetría, deriva, auditoría y *rollback* |

**Mermaid:**

```mermaid
flowchart LR
    subgraph R1["RFI-01 · Aria"]
        A1["No entrena<br/>LLM externo"] --> A2["Prompt + tool calling<br/>+ memoria"]
    end
    subgraph R2["RFI-02 · Estilismo"]
        B1["LoRA contrastivo<br/>FashionCLIP"] --> B2["Two-tower<br/>+ cross-encoder"]
    end
    subgraph R3["RFI-03 · Visión"]
        C1["CLIP congelado<br/>MVP"] --> C2["LoRA opcional<br/>fase 2"]
    end
    subgraph R4["RFI-04 · Demanda"]
        D1["Supervisado<br/>TFT / DeepAR"] --> D2["XGBoost como<br/>línea base"]
    end
    subgraph R5["RFI-05 · Gobierno"]
        E1["No entrena"] --> E2["Telemetría · deriva<br/>· auditoría"]
    end
```

**Advertencia de consistencia:** los PNG actuales `03-rfi-aprendizaje.png` y `05-inferencia-por-rfi.png` rotulan **RFI-05 como “Probador virtual”**. No deben usarse hasta corregirlos: en el informe, RFI-05 es **gobierno de la IA**. Esta especificación usa la definición correcta.

---

### Diagrama D6 · Arquitectura física y de entornos

**Ubicación:** respaldo para preguntas y §3.1 del informe. No cuenta dentro de las 18 diapositivas; se usa si el jurado pregunta dónde corre cada pieza.
**Objetivo:** mostrar los cuatro entornos, sus límites y el camino de promoción de un modelo. También deja claro que *staging* todavía no existe.
**Composición:** cuatro columnas de izquierda a derecha: Local, Entrenamiento, Staging y Producción. Flechas de promoción y un retorno discontinuo de monitoreo a entrenamiento.

| Entorno | Componentes | Propósito | Límite declarado |
|---|---|---|---|
| **Local** | Node 20/Express en `:3000`; PostgreSQL 16 + `pgvector` en Docker `:5432`; *sidecar* FashionCLIP en `127.0.0.1:8001`; estáticos en `backend/public` | Desarrollo y demo | GPU de 4 GB; un solo *sidecar*; sin CD |
| **Entrenamiento** | Python 3.12 + PyTorch; GPU local para LoRA; GPU cloud/Colab para TFT/DeepAR y *try-on* | Entrenar y exportar artefactos | Los artefactos no se versionan en Git; se publican en el registro |
| **Staging** | Copia de producción con datos anonimizados; mismo contrato OpenAPI; modelos en sombra | Validar migraciones y modelos | No existe todavía; es entregable de F4 |
| **Producción** | Render (API), Supabase (PostgreSQL + `pgvector`), Hugging Face Spaces (*sidecar*), CDN para modelos 3D | Operar el piloto | Sin CD ni *rollback* automatizado al inicio |

**Flujos obligatorios:**

1. `Local → Entrenamiento`: *dataset* y *features* (offline).
2. `Entrenamiento → Staging`: artefacto candidato, nunca directo a producción.
3. `Staging → Producción`: promoción solo si se cumple el *gate* de D3.
4. `Producción → Entrenamiento`: métricas y deriva (línea discontinua).
5. `Navegador → Producción`: solo HTTPS; nunca claves, rutas internas ni vectores.

**Mermaid:**

```mermaid
flowchart LR
    subgraph LOCAL["LOCAL · desarrollo y demo"]
        L1["Node 20 + Express :3000"]
        L2["PostgreSQL 16 + pgvector<br/>Docker :5432"]
        L3["Sidecar FashionCLIP<br/>127.0.0.1:8001"]
        L4["Estáticos<br/>backend/public"]
        L1 --> L2
        L1 --> L3
        L1 --> L4
    end

    subgraph TRAIN["ENTRENAMIENTO"]
        T1["Python 3.12 + PyTorch"]
        T2["GPU local 4 GB<br/>LoRA"]
        T3["GPU cloud / Colab<br/>TFT/DeepAR · try-on"]
        T4["Registro de artefactos<br/>no en Git"]
        T1 --> T2 --> T4
        T1 --> T3 --> T4
    end

    subgraph STAGE["STAGING · validación (pendiente F4)"]
        S1["Copia de producción<br/>datos anonimizados"]
        S2["Mismo contrato OpenAPI"]
        S3["Modelo en sombra"]
        S1 --> S2 --> S3
    end

    subgraph PROD["PRODUCCIÓN · piloto"]
        P1["Render · API"]
        P2["Supabase<br/>PostgreSQL + pgvector"]
        P3["HF Spaces<br/>sidecar"]
        P4["CDN · modelos 3D"]
        P1 --> P2
        P1 --> P3
        P1 --> P4
    end

    L2 -. "dataset · features" .-> T1
    T4 -. "candidato" .-> S3
    S3 -- "promoción con gate" --> P1
    P1 -. "métricas · deriva" .-> T1
```

**Regla visual:** Local en gris, Entrenamiento en violeta, Staging en ámbar discontinuo (pendiente) y Producción en magenta. La frontera de seguridad es una línea vertical entre el navegador y Producción.

**Texto de cierre:** «El modelo no salta de la laptop a producción: pasa por un registro, una sombra y una puerta de calidad».

**Nota:** el diagrama entidad-relación del sistema vive en `docs/ARQUITECTURA.md`; no se incluye en las 18 diapositivas para no desviar el foco del *deep learning*. Úsalo solo si preguntan por el modelo de datos.

---

## 6. Inventario de capturas

| # | Captura | Archivo | Diapositiva | Estado | Pie sugerido |
|---|---|---|---|---|---|
| C1 | Login y roles | `capturas/informe-01-login.png` | Respaldo (2 o 14) | Existe | «Acceso con roles client, staff y admin.» |
| C2 | Catálogo | `capturas/informe-02-catalogo.png` | Respaldo (5) | Existe | «Catálogo con filtros, búsqueda y stock por tienda.» |
| C3 | Detalle | `capturas/informe-03-detalle.png` | Respaldo (5) | Existe | «Detalle con tallas, variantes y disponibilidad.» |
| C4 | Hub de agentes | `capturas/informe-04b-vision.png` | 4 | Existe | «Aria: chat, herramientas y tarjetas de producto.» |
| C5 | Asesor RAG | `capturas/informe-05-asesor-estilo.png` | 5 | Existe | «Outfit con prendas reales, precio y cobertura.» |
| C6 | Búsqueda visual | — | 6 | **Falta** | «Búsqueda por foto: resultados similares.» |
| C7 | Pronóstico | `capturas/informe-07b-prevision.png` | 7 | Existe | «Pronóstico a 12 semanas con intervalo y reposición.» |
| C8 | Panel de costo | — | 8 | **Falta** | «Costo, latencia, deriva y auditoría por RFI.» |
| C9 | OpenAPI | `capturas/informe-10-openapi.png` | 14 | Existe | «Contrato OpenAPI 3.1 y códigos de error.» |
| C10 | Widget embebido | — | 14 | **Falta** | «Aria dentro de una página de terceros.» |

**Capturas de apoyo (opcionales):** `informe-06-pos.png`, `informe-07-panel-ia.png`, `informe-08-tienda-vr.png`, `informe-09-asesora-3d.png`, `informe-11-almacen.png`.

**Instrucción para la IA:** usa solo los archivos adjuntos. Si una captura no está, coloca un marco gris con el texto exacto `CAPTURA PENDIENTE · <nombre>` y una nota de pie que explique qué debería verse. No generes una interfaz ficticia.

---

## 7. Reglas de precisión para la IA

1. **RFI-05 es gobierno de la IA**, no probador virtual. Si una imagen o un texto dice lo contrario, se descarta.
2. **No convertir metas en resultados.** «Recall@10 ≥ 0,93» es objetivo; «Recall@10 = 0,93» es un resultado inventado.
3. **Etiquetar la línea base.** Toda cifra 0,9076, 0,737, 95,5 %, 2.890 ms, 215 ms o 0,669 lleva la palabra `referencia` y su fecha.
4. **Etiquetar lo sintético.** 138.942 celdas son sintéticas; 18 son reales. Nunca decir «datos históricos» sin aclarar.
5. **No inventar capturas, endpoints, modelos ni métricas.** Si falta, se marca.
6. **No afirmar que el sistema está en producción.** El informe diseña el estado objetivo; la implementación actual es referencia de viabilidad.
7. **Mantener los nombres.** `pgvector`, `FashionCLIP`, `TFT/DeepAR`, `WRMSSE`, `PSI`, `ai_jobs`, `model_runs` se escriben igual que en el informe.
8. **Una idea por diapositiva.** Si una lámina tiene dos mensajes, se divide.
9. **Máximo 5 viñetas y 40 palabras.** El resto va a la nota del presentador.
10. **Cada diapositiva debe poder defenderse sola.** Si no tiene dato, diagrama o captura, no aporta.

---

## 8. Prompt maestro para la IA de diapositivas

> Copia todo el bloque siguiente en la herramienta. Adjunta antes las capturas y los diagramas.

```text
Actúa como diseñador senior de presentaciones técnicas y editor académico.

CONTEXTO
VivaModa es un ecosistema omnicanal de moda (catálogo, POS, almacén, tienda VR y agentes de IA). El documento base describe la evolución de la "Opción 1" (tres funciones de IA con un LLM externo) hacia una arquitectura con deep learning y cinco requerimientos funcionales inteligentes (RFI-01 a RFI-05). Es un informe de diseño, no una demostración de producción.

TAREA
Produce una presentación de exactamente 18 diapositivas en español, formato 16:9, a partir del brief adjunto. No agregues, quites ni renombres diapositivas. No inventes datos, capturas ni métricas.

ESTRUCTURA OBLIGATORIA
1. Portada.
2. Punto de partida: tres funciones de IA, ninguna que aprenda.
3. Cinco RFI, cuatro piezas por RFI.
4. RFI-01 Aria: agente con herramientas.
5. RFI-02 Estilismo: RAG semántico.
6. RFI-03 Visión: búsqueda por foto.
7. RFI-04 Demanda: pronóstico probabilístico.
8. RFI-05 Gobierno: telemetría y deriva.
9. Arquitectura de 10 capas.
10. Pipeline RAG: offline y online.
11. Ciclo de vida MLOps y puerta de promoción.
12. Matriz de inferencia y fallback por RFI.
13. Portafolio de siete modelos.
14. API, contrato y widget embebible.
15. Métricas y puertas de calidad.
16. Realidad del dato: 18 reales vs. 138.942 sintéticos.
17. Hoja de ruta de 12 semanas.
18. Cierre: lo defendible y lo pendiente.

ESTILO
- Paleta: magenta #B60055, violeta #4B41E1, tinta #1C1B1D, gris #6B5A62, fondo #FBF8FA, borde #E8DDE4.
- Tipografía Inter (o Arial). Títulos 40-44 pt; cuerpo 20-22 pt; notas 12-14 pt.
- Máximo 5 viñetas por diapositiva y 12 palabras por viñeta.
- Una idea por diapositiva. Sin párrafos largos.
- Diagramas planos, sin 3D, sin sombras, sin fotos de stock.
- Cada cifra lleva unidad y, si es línea base, la etiqueta "referencia".
- Los datos sintéticos llevan un chip ámbar "SINTÉTICO".
- Pie de página: "VivaModa · Informe de evolución DL + RFI" + número.

REGLAS DE CONTENIDO
- RFI-05 es gobierno de la IA, nunca probador virtual.
- No conviertas metas en resultados: "≥ 0,93" no es "0,93".
- Etiqueta como "referencia" las cifras 0,9076, 0,737, 95,5 %, 2.890 ms, 215 ms y 0,669.
- 18 celdas reales y 138.942 sintéticas: no las presentes como un histórico homogéneo.
- No inventes capturas. Si falta una, usa un marco gris con "CAPTURA PENDIENTE · <nombre>".
- No afirmes que el sistema está en producción: es un diseño objetivo.
- Usa los nombres exactos: pgvector, FashionCLIP, TFT/DeepAR, WRMSSE, PSI, ai_jobs, model_runs.

SALIDA
Para cada diapositiva entrega:
- Número y título.
- Antetítulo corto.
- 3 a 5 viñetas con el contenido exacto.
- Visual asignado (diagrama D0-D6, captura C1-C10 o "sin visual").
- Nota del presentador de 1 a 2 frases.
- Si el visual falta, la instrucción exacta del marcador.

Al final, agrega una tabla de control con: diapositiva, cifra usada, fuente y si es referencia, objetivo o resultado.
```

---

## 9. Prompt corto (para herramientas con límite de caracteres)

```text
Diseña 18 diapositivas 16:9 en español sobre VivaModa: de la Opción 1 (IA prestada) a una arquitectura con deep learning y 5 RFI. Estructura: portada; punto de partida; mapa RFI; RFI-01 Aria; RFI-02 RAG; RFI-03 visión; RFI-04 demanda; RFI-05 gobierno; arquitectura 10 capas; pipeline RAG; MLOps; matriz de inferencia; portafolio M1-M7; API y widget; métricas; 18 reales vs 138.942 sintéticos; hoja de ruta 12 semanas; cierre. Paleta #B60055/#4B41E1/#1C1B1D/#FBF8FA, Inter, máximo 5 viñetas, una idea por slide. No inventes datos ni capturas. RFI-05 = gobierno, no probador virtual. Etiqueta como "referencia" 0,9076, 0,737, 95,5 %, 2.890 ms, 215 ms y 0,669. Marca lo sintético con chip ámbar. Si falta una captura, usa "CAPTURA PENDIENTE".
```

---

## 10. Checklist de entrega

- [ ] 18 diapositivas, ni una más ni una menos.
- [ ] Portada con nombre, código, correo y sede completos.
- [ ] RFI-05 definido como gobierno en texto, diagramas y capturas.
- [ ] D0, D1, D2, D3 y D4 insertados como imagen nítida; D5 si se usa la diapositiva 3; D6 disponible como respaldo.
- [ ] 4 capturas del guion principal insertadas (C4, C5, C7, C9) + el panel IA de apoyo en la diapositiva 8; C1–C3 disponibles como respaldo; C6, C8 y C10 con marcador explícito.
- [ ] Cifras de línea base etiquetadas como `referencia`.
- [ ] Chip `SINTÉTICO` en la diapositiva 7 y en la 16.
- [ ] Sin frases que afirmen producción o resultados no medidos.
- [ ] Pie de página y numeración en todas las diapositivas.
- [ ] Notas del presentador en las 18 diapositivas.
- [ ] Tabla de control de cifras completada.
- [ ] Exportación a PDF revisada: sin texto cortado, sin tablas partidas, sin viudas.

---

## Anexo A · Tabla de control de cifras

| Cifra | Valor | Tipo | Diapositiva | Fuente |
|---|---|---|---|---|
| Recall@10 | 0,9076 | Referencia | 5, 15 | §6.3 |
| Recall@10 | ≥ 0,93 | Objetivo | 5, 15 | §2.4 |
| MRR | 0,737 | Referencia | 5, 15 | §6.3 |
| MRR | ≥ 0,75 | Objetivo | 5, 15 | §2.4 |
| nDCG@10 | +10 % | Objetivo | 5, 15 | §2.4 |
| Top-3 visual | 95,5 % | Referencia | 6, 15 | §6.3 |
| Top-3 visual | ≥ 95 % | Objetivo | 6, 15 | §2.5 |
| p95 RAG | 2.890 ms | Referencia | 5, 15 | §6.3 |
| p95 RAG | < 3.000 ms | Objetivo | 5, 15 | §2.4 |
| p95 visual | 215 ms | Referencia | 6, 15 | §6.3 |
| p95 visual | < 1.000 ms | Objetivo | 6, 15 | §2.5 |
| *Grounding* | ≥ 98 % | Objetivo | 4, 5, 15 | §2.4 |
| *Faithfulness* | ≥ 0,90 | Objetivo | 5, 15 | §2.4 |
| WRMSSE | 0,669 | Referencia sintética | 7, 15 | §6.3 |
| WRMSSE | ≥ 10 % mejor que XGBoost | Objetivo | 7, 15 | §2.6 |
| Ventas reales | 18 celdas | Contexto | 7, 16 | §2.6 |
| Ventas sintéticas | 138.942 celdas | Contexto | 7, 16 | §2.6 |
| Catálogo | 354 productos · 353 SKU · 331 atributos | Contexto | 5, 9 | §2.4 |
| Arquitectura | 10 capas | Contexto | 9 | §3.2 |
| Portafolio | 7 modelos; M1 y M4 obligatorios | Contexto | 13 | §3.3 |
| Plazo | 12 semanas; mínimo 8–10 | Plan | 17 | §7.1 |
| Presupuesto | USD 600–2.500 | Estimación | 17 | §7.2 |

**Uso:** la IA de diapositivas debe reproducir esta tabla al final de su salida y marcar cualquier cifra que no pueda mapear a una fila. Si una cifra no aparece aquí, no se usa.

---

**Fin del paquete.** Si la IA de diapositivas cambia una cifra, una definición o un visual, el documento deja de ser fiel al informe. La presentación se corrige contra este archivo, no contra la memoria del modelo.

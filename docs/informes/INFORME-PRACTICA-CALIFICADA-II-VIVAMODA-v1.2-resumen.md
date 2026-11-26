# VivaModa · Resumen del informe de revisión y plan de evolución del subsistema de IA

### Práctica Calificada II — Aplicación Web Inteligente con Deep Learning y Arquitectura de 10 Capas

| Campo | Valor |
|---|---|
| Curso | Aplicaciones Web Inteligentes en IA |
| Entregable | Resumen del informe de revisión y plan de proyecto |
| Versión | 1.2 (resumen) |
| Autor | [completar: apellidos y nombres] |
| Código | [completar] |
| Docente | [completar] |
| Sede | Lima |
| Fecha | 12 de noviembre de 2026 |

## 1. La idea en cinco líneas

VivaModa es una tienda de moda con un subsistema de inteligencia artificial construido sobre una aplicación web clásica (Node.js, PostgreSQL y pgvector). El sistema ya resuelve cuatro tareas reales: recomendar conjuntos, buscar prendas por foto, recordar el historial del cliente y pronosticar la demanda. La revisión concluye que el producto y la recuperación de información están por encima de la media de un prototipo académico, pero que **el núcleo de deep learning sigue incompleto**: los modelos profundos se usan en inferencia, no se entrenan ni se adoptan como propios. La madurez global se estima en **3 sobre 5**, y el salto a 4 exige un modelo profundo que mejore una métrica medible y opere con datos reales.

## 2. El problema que resuelve

Una tienda de moda pequeña compite con catálogos enormes y con asesores de imagen que solo existen en las grandes marcas. El cliente necesita tres cosas que el comercio electrónico tradicional no da: que alguien le proponga combinaciones coherentes con su estilo, encontrar una prenda parecida a la de una foto, y ser recordado entre visitas. Del otro lado, el gerente necesita comprar sin excederse de stock ni quedarse corto, y el dueño necesita que la inteligencia artificial no se convierta en una factura impredecible.

VivaModa ataca esas cuatro necesidades con un subsistema de IA integrado en la misma plataforma: asesoría conversacional con recuperación de productos reales (RAG), búsqueda visual por similitud, memoria persistente del cliente y un modelo de previsión de demanda con política de inventario. La decisión de diseño importante es que **la IA no reemplaza la aplicación, se injerta en ella**: cada función inteligente es una ruta que la interfaz existente puede invocar.

## 3. Cómo está construido: arquitectura de 10 capas

La arquitectura se organiza en diez capas y cada una cumple un rol distinto. La tabla siguiente es el mapa mínimo para entender dónde vive cada responsabilidad y cuán madura está (escala de 1 a 5).

| Capa | Rol principal | Nivel |
|---|---|---:|
| 1. Frontend | Catálogo, detalle, POS, panel de almacén, tienda VR; captura texto y fotos. Nunca ve claves de API. | 4 |
| 2. Backend | Orquesta: valida sesión, arma el contexto, aplica reglas y hace de proxy seguro hacia los modelos. | 4 |
| 3. Base de datos | PostgreSQL con pgvector: catálogo, pedidos, memoria de IA y vectores de 512 dimensiones. | 4 |
| 4. LLM externo | Gemini, DeepSeek o cualquier API compatible; genera lenguaje e imágenes. | 4 |
| 5. Modelos locales | FashionCLIP para embeddings y XGBoost para demanda; corren sin depender de la nube. | 3 |
| 6. Colas | Tabla `ai_jobs` con reintentos: embeddings, atributos y ventas sin bloquear la API. | 3 |
| 7. Seguridad | JWT, roles, rate limit, moderación determinista y validación de payloads. | 4 |
| 8. Infraestructura | Docker para la base, backend en la nube y sidecar de embeddings. | 2 |
| 9. Deep learning | Visión, lenguaje y difusión; un ajuste propio de la torre de texto, aún no adoptado. | 2 |
| 10. Datos y recuperación | Vectores por producto, 26 features de demanda, explicabilidad y monitoreo de deriva. | 4 |

El promedio esconde la historia: las capas 1 a 4 y la 10 sostienen el producto, mientras que las capas 8 y 9 son las que impiden llamar «deep learning» al conjunto con rigor.

## 4. Lo que ya funciona, con números

Lo defendible del proyecto no es la cantidad de funciones, sino que las que existen están medidas. El RAG cita productos que existen en el catálogo en el 100 % de las consultas evaluadas, con una latencia p95 de 2,89 s. La búsqueda visual acierta en el top-3 en el 95,5 % de los casos evaluables y responde en 215 ms. Los embeddings cubren el 100 % de los SKUs. Y la previsión de demanda, aunque se apoya en historial sintético, sigue una metodología correcta: registro anti-fuga de 26 variables, validación rodante, explicabilidad con SHAP y reconciliación jerárquica con un error de coherencia prácticamente nulo.

| Capacidad | Métrica | Resultado |
|---|---|---:|
| RAG | Productos citados que existen | 100 % (10/10) |
| RAG | Latencia p95 | 2.890 ms |
| Búsqueda visual | Precisión top-3 | 95,5 % |
| Búsqueda visual | Latencia p95 | 215 ms |
| Embeddings | Cobertura del catálogo | 100 % (353/353) |
| Inventario | Reducción de faltantes | 92,1 % |

![Figura 1 · Catálogo de la tienda con filtros y navegación por categorías](capturas/informe-02b-catalogo-grilla.png)

![Figura 2 · Asesor de estilo conversando sobre productos reales del catálogo](capturas/informe-05-asesor-estilo.png)

## 5. Lo que falta, y por qué importa

La revisión identificó dieciocho hallazgos; cinco explican por sí solos la diferencia entre «tiene IA» y «es un sistema de deep learning». Tras las dos últimas iteraciones, tres de ellos quedaron resueltos o reducidos a su versión mínima.

| Problema | Por qué bloquea | Estado |
|---|---|---|
| No hay modelo profundo entrenado en el proyecto | El ajuste de la torre de texto es opcional, no mejoró el recall y no se adoptó | Parcial |
| El historial de ventas es sintético | Las métricas prueban el proceso, no la capacidad predictiva | Parcial |
| El esquema de IA no estaba versionado | Una instalación limpia no reconstruía el subsistema | Resuelto |
| No había colas ni trabajos asíncronos | Los procesos pesados bloqueaban la API y no se podían reintentar | Resuelto (mínimo) |
| Seguridad y evaluación incompletas | Riesgo de costo, abuso e invención de cifras en el panel | Parcial |

La lectura honesta es que el proyecto mejoró en ingeniería (migraciones, cola, contrato de API, rate limit) pero **no en el eje que la rúbrica premia**: sigue sin existir un modelo profundo propio, adoptado y versionado.

## 6. Cobertura del balotario de 100 preguntas

El informe contrasta las 100 preguntas del balotario contra el repositorio y clasifica cada una en cuatro estados: cumple, parcial, brecha y no aplica. El resultado global es 60 preguntas cumplidas, 26 parciales, 7 brechas y 7 no aplicables. Las brechas se concentran en tres módulos —aprendizaje profundo, asistentes conversacionales y avatares 3D—, que son exactamente los que el plan de evolución ataca primero.

| Estado | Preguntas | Lectura |
|---|---:|---|
| Cumple | 60 | Existe implementación verificable en el repositorio |
| Parcial | 26 | Hay una versión mínima o incompleta de lo pedido |
| Brecha | 7 | No está implementado |
| No aplica | 7 | El proyecto no usa esa tecnología y se justifica |

## 7. El plan: seis fases en doce semanas

El plan no reescribe la plataforma; añade capacidad donde falta y lo hace en el orden en que cada fase habilita a la siguiente. Cada fase tiene un criterio de salida medible, de modo que el avance se pueda auditar.

| Fase | Duración | Resultado | Criterio de salida |
|---|---:|---|---|
| F0 · Saneamiento | 1 semana | Instalación reproducible y seguridad básica | El sistema levanta y el RAG responde tras un despliegue limpio |
| F1 · Retrieval 2.0 | 2 semanas | Reordenamiento neuronal y búsqueda híbrida | nDCG@10 +5 puntos; fidelidad ≥ 0,90 |
| F2 · Recomendador | 4 semanas | Modelo de dos torres y recomendación de sesión | nDCG@10 +10 % frente a popularidad |
| F3 · Demanda | 4 semanas | Previsión probabilística y demanda intermitente | Mejor error que XGBoost; nivel de servicio ≥ 95 % |
| F4 · Multimodal | 3 semanas | Probador condicionado, atributos por visión y voz | Métricas de imagen aceptables; voz < 300 ms |
| F5 · MLOps | 4 semanas | Registro de modelos, monitoreo y reversión | Simulacro de reentrenamiento y rollback exitoso |

## 8. Conclusión

VivaModa es un proyecto bien pensado que ya entrega valor medible: la recuperación de productos, la búsqueda visual y la previsión funcionan, están documentadas y tienen números que se pueden repetir. Su límite no es de arquitectura sino de alcance: usa modelos profundos ajenos y no ha adoptado uno propio. Ese es el trabajo que el plan propone, y es también el que convierte el prototipo en un sistema defendible ante un jurado y ante un cliente real.

Tres recomendaciones resumen la prioridad. Primera: cerrar la instrumentación de datos reales, porque sin ventas verdaderas ninguna métrica de deep learning es defendible. Segunda: entrenar y adoptar un modelo profundo con un umbral de mejora definido de antemano, de modo que la decisión no dependa de la intuición. Tercera: sostener la disciplina metodológica que ya existe —registro de variables, validación separada, explicabilidad— porque es la ventaja más difícil de copiar y la que hace creíble todo lo demás.

# lente · filtros de cara y probador de ropa en el navegador

Filtros y accesorios AR sobre la cámara. Se sirve dentro de la tienda en
**`/lente-ar/`** (icono de cámara en la cabecera) y también se abre sola, sin
backend, con `servidor.js`. No depende de la API: el vídeo, la detección y la
captura ocurren en la pestaña y nada sale del navegador.

## Cómo abrirla

En la tienda: arranca el backend y abre `http://localhost:3000/lente-ar/`
(el `server.js` monta esta carpeta como estáticos; `GET /lente-ar` redirige a la
barra final para que las rutas relativas del modelo resuelvan bien).

Suelta, sin backend:

```bash
cd "proyecto 1/ar-lens"
PORT=3200 node servidor.js
# http://localhost:3200
```

`servidor.js` es un estático de ~60 líneas sin dependencias. Se sirve en
`127.0.0.1` a propósito: `getUserMedia` sólo funciona en contexto seguro y
`file://` no cuenta.

## Diseño

La interfaz usa la paleta y la tipografía de la tienda, tomadas de
`backend/public/css/common.css` y de las páginas AR del proyecto
(`ar-probador.html`, `ar-cuerpo.html`): primario `#b60055` (hover `#8f0041`),
secundario `#4b41e1`, fondo `#fcf8fb`, superficie sutil `#f6f2f5`, borde
`#e9e2e7`, texto `#1c1b1d` y radio de tarjeta 16 px. La fuente es **Plus Jakarta
Sans** en lugar de Space Grotesk.

El escenario de la cámara se queda oscuro (`#121013`, el fondo del tema oscuro)
porque el vídeo necesita contraste, igual que en el probador AR de la tienda.
Así la página puede embeberse más adelante sin volver a tocar los colores.

## Qué hace

La página tiene dos modos, y cada uno carga su propio modelo la primera vez:

- **Cara** — **MediaPipe FaceLandmarker** (478 puntos + blendshapes). Siete
  lentes: **Sin filtro**, **Visor neón** (dibujado en canvas 2D) y tres
  accesorios en 3D —**Gafas 3D**, **Gafas clásicas** y **Collar**— que son
  modelos `.glb` del catálogo colocados sobre los puntos del rostro.
- **Ropa** — **MediaPipe PoseLandmarker** (33 puntos del cuerpo). Las prendas
  del catálogo (camisetas, top, chaqueta, vestido, conjunto), la **moldeable 2D**
  y el **polo**. Las de catálogo usan modelos 3D del proyecto deformados con un
  esqueleto; la moldeable y el polo son modelos 2D que recalculan su forma con
  la silueta real de la persona.

En los dos modos: foto en PNG, clip de hasta 8 s en WebM con
`canvas.captureStream`, atajos `1`–`5` en Cara y `1`–`8` en Ropa, `F` (foto) y `G` (clip), y una foto de
prueba local para usar la página sin cámara.

## Modo ropa

La prenda se construye a partir de los puntos del cuerpo, no de una caja:

- El torso va de la línea de hombros a las caderas; si las caderas no entran en
  el cuadro, el largo se estima desde el ancho de hombros.
- Las mangas son tubos que siguen hombro → codo → muñeca, así que acompañan los
  brazos en vez de quedarse rígidas.
- El ángulo de los hombros se normaliza (el hombro «A» puede caer a cualquier
  lado al espejar la imagen), de modo que la prenda nunca sale cabeza abajo.
- Si el cuerpo gira, la nariz se sale del centro de los hombros y la prenda se
  estrecha en esa proporción.
- Para la foto de prueba, la imagen se recorta al cuerpo detectado y se vuelve a
  medir sobre el recorte, así la prenda no sale diminuta.

**Oclusión (prendas 2D):** con `profundo.js` la manga se recorta cuando el brazo
pasa por delante del torso. Se compara la profundidad medida del brazo con la del
centro del cuerpo usando Depth Anything V2 Small en ONNX (192 px, Apache 2.0); si
el brazo está más cerca por un margen de 0,10, se borra esa zona de la capa de la
prenda con borde suave. El recorte se hace **sobre la capa de la prenda**, nunca
sobre el vídeo.

**Límites honestos (prendas 2D):** la oclusión depende del modelo de profundidad:
tarda ~340 ms por mapa en WASM de un solo hilo, así que se actualiza 2–3 veces por
segundo y puede ir un cuarto de segundo por detrás de un gesto rápido. Requiere
descargar 99 MB de ONNX la primera vez y no está activa en las prendas 3D, que ya
tienen su propio búfer de profundidad en WebGL. Tampoco hay simulación de tela; los
pliegues son trazos fijos. Las prendas 3D sí tienen volumen, pero se doblan con
huesos, no con física.

### Prendas 3D

> **Estado actual:** no hay modelos 3D **de prendas** en `modelos/`; se eliminaron
> los seis GLB de Sketchfab porque no funcionaban bien en la prueba. El Lente usa
> solo las prendas 2D. El rig de `prenda3d.js` se conserva por si se añade un
> modelo nuevo. La carpeta sí contiene ya los tres accesorios de los filtros 3D.

El diseño original usaba cuatro prendas 3D con modelos reales del proyecto:

| Chip | Modelo copiado | Origen |
| --- | --- | --- |
| Camiseta 3D | `modelos/camiseta.glb` — 178 KB, 2.261 triángulos | `backend/public/models/camiseta.glb` |
| Sudadera | `modelos/sudadera.glb` — 16 MB, 500 k triángulos | `backend/public/models/hoodie.glb`, el que ya usa el probador |
| Chaqueta vaquera | `modelos/chaqueta-denim.glb` — 56 KB, 964 triángulos | `models/generated/VM-NIN-005.glb` |
| Blazer | `modelos/blazer.glb` — 48 KB, 964 triángulos | `models/generated/VM-CAB-8820.glb` |

Los originales del proyecto se conservaron; las copias de este apartado se
eliminaron. El Lente ya no solicita modelos 3D hasta que se añada uno nuevo.

Cómo se coloca cada prenda:

- `prenda3d.js` es una copia de `backend/public/js/pages/vr-store/ar/prenda.js`,
  el rig que ya usa el probador de la tienda. Fusiona las mallas del `.glb` (los
  GLB de Sketchfab vienen troceados por el límite de 65 535 índices), normaliza
  la prenda (alto 1, base en `y = 0`), calcula pesos de skinning por distancia a
  13 huesos y la dobla cada fotograma con los hombros, codos y muñecas de la
  persona. Son rotaciones ancladas en la articulación, no traslaciones: la manga
  se dobla como tela en vez de encogerse.
- Three.js r128 y `GLTFLoader` se piden al CDN sólo al elegir el chip. La escena
  es una cámara ortográfica en píxeles; la malla se pinta en su propio WebGL y se
  compone en el canvas de la lente **fuera** del `scale(-1, 1)`, porque el rig ya
  trabaja en espacio espejado (`x = 0.5 − x`, igual que el vídeo). Así la prenda
  sale también en la foto y en el clip sin trabajo extra.
- Cada modelo se mide al cargarlo: se recorre su silueta en diez bandas y se
  busca la altura a la que la manga ensancha el torso, que es su línea de
  hombros (0,8 en la camiseta, la sudadera y el denim; 0,9 en el blazer, que
  tiene cuello alto). La prenda se escala para caer de la línea de hombros de la
  persona a un poco por debajo de la cadera, y cada chip tiene su `holgura`: la
  sudadera cae más larga que la camiseta. El deslizador de escala multiplica el
  resultado.
- Las mangas van separadas del torso. El rig mezcla el peso en el hombro para
  que no se abra la costura, y en prendas anchas eso hacía que la manga
  compartiera influencia con el pecho: giraba poco y arrastraba medio torso. Al
  cargar cada modelo se recalcula el peso de los vértices que están dentro de la
  manga —más cerca de la cadena del brazo que del torso, o por fuera de la
  articulación del hombro— para que mande la cadena hombro → codo → mano, con
  una rampa de 5 cm en la sisa para que la costura no se abra. `separarMangas()`
  guarda los pesos originales, así que se puede volver atrás.
- El rig fusiona todas las mallas del `.glb` en una geometría y se queda con el
  primer material. Si el modelo trae color propio (denim, blazer) se respeta; la
  camiseta de Poly venía casi negra, así que se tiñe de algodón crudo.

### Prenda 2D moldeable

Método distinto a las prendas dibujadas con medidas fijas y a las 3D con
esqueleto. El modelo es 2D (paleta, escote, mangas y franjas), pero su forma no
está escrita: cada fotograma se reconstruye en 18 bandas horizontales y el ancho
de cada banda sale de la **máscara de segmentación** del cuerpo
(`outputSegmentationMasks` de PoseLandmarker).

- `prenda2d.js` mide ocho filas entre la línea de hombros y la cadera. En cada
  una busca el tramo continuo de persona que contiene el centro del cuerpo y
  guarda su ancho y su desplazamiento respecto al centro de los hombros, en
  unidades de ancho de hombros: así el perfil no depende de la resolución ni de
  la distancia a la cámara.
- El perfil se suaviza con una media exponencial de 200 ms y caduca a los 1,4 s
  sin medidas (persona fuera de cuadro). Sin máscara se usa un perfil
  antropométrico de respaldo, corregido por el giro del torso.
- Con ese perfil se dibuja la silueta (curvas por el borde izquierdo y derecho,
  escote y bajo) y encima se recortan franjas, costuras y dobladillo, que por
  tanto se estiran y se comprimen con el cuerpo. Las mangas se siguen dibujando
  sobre hombro → codo, con el radio tomado del ancho medido.
- Límites: 0,3–1,32 anchos de hombros por fila (los brazos pegados al cuerpo
  inflan la medida y se recorta) y ±12 % de desplazamiento del centro. No hay
  oclusión: si un brazo pasa por delante, la tela se dibuja encima. La foto de
  prueba deja el perfil fijo, porque la imagen no cambia.

## Cámara

El permiso es por pestaña y sólo se concede en contexto seguro (`localhost` vale).
Si el navegador lo tiene bloqueado, la página lo dice y no falla en silencio: hay
que habilitarlo en el candado de la barra de direcciones y recargar. La espera al
permiso está acotada a 15 s para que la interfaz no se quede colgada. Nada se
graba hasta pulsar foto o clip.

Ojo con los navegadores embebidos o automatizados (paneles de previsualización de
editores y agentes): muchos deniegan la cámara sin enseñar ningún diálogo, y
entonces no hay forma de concederla desde la página. En ese caso ábrela en tu
navegador de siempre: `http://localhost:3200`.

## Dependencias externas (CDN)

| Recurso | Origen |
| --- | --- |
| `@mediapipe/tasks-vision@0.10.14` (bundle + WASM) | jsdelivr |
| `onnxruntime-web@1.20.1` (WASM) | jsdelivr |
| `face_landmarker.task` (~3,7 MB) | storage.googleapis.com/mediapipe-models |
| `pose_landmarker_lite.task` (~5,5 MB) | storage.googleapis.com/mediapipe-models |
| `three@0.128.0` + `GLTFLoader` (~700 KB) | jsdelivr (sólo al usar una prenda 3D) |
| Space Grotesk | Google Fonts |

La versión es la misma que ya usan las páginas AR del proyecto
(`backend/public/js/pages/vr-store/ar/*`). La primera carga descarga el modelo del
modo activo; después queda en caché del navegador.

## Fotos de prueba

- `retrato.jpg` procede de Wikimedia Commons:
  <https://commons.wikimedia.org/wiki/File:Portrait_of_Pearl_Bailey_as_Butterfly_in_St._Louis_Woman.jpg>.
- `cuerpo.jpg` es «Woman standing in a garden - full length portrait (GN03697)»,
  State Government Photographer, hacia 1915, **CC0**, History Trust of South
  Australia:
  <https://commons.wikimedia.org/wiki/File:Woman_standing_in_a_garden_-_full_length_portrait(GN03697).jpg>.

Las dos sirven únicamente como fuente estática para probar sin cámara.

## Créditos de modelos

- `modelos/camiseta.glb` — «T-shirt», **Poly by Google**
  (<https://poly.pizza/m/bdOMzzh-fSl>), **CC BY 4.0**. Es una copia de
  `backend/public/models/camiseta.glb`; las licencias del resto de modelos del
  proyecto están en `backend/public/models/ATTRIBUTIONS.md`.
- `modelos/sudadera.glb` — copia del hoodie del probador
  (`backend/public/models/hoodie.glb`), el mismo modelo que usa la página AR de
  la tienda.
- `modelos/blazer.glb` y `modelos/chaqueta-denim.glb` — copias de los modelos
  paramétricos que genera el propio proyecto con
  `backend/tools/modelos3d/generar_modelos.py` (`backend/public/models/generated/`).
- `modelos/gafas-sol.glb` — «Sunglasses», **J-Toastie**
  (<https://poly.pizza/m/jfVp7cW8E5>), **CC BY 4.0**.
- `modelos/gafas-clasicas.glb` — «Gafas de Sol Clásicas» (`VM-ACC-EXT155`),
  modelo paramétrico del propio proyecto (`backend/public/models/generated/`).
- `modelos/collar-oro.glb` — «Gold necklace / chain», **Mckai**
  (<https://sketchfab.com/3d-models/none-8bb2ebea4fbd4a3a9b21cba9f5d5fdc8>),
  **CC BY 4.0**.

## Archivos

| Archivo | Papel |
| --- | --- |
| `index.html` | estructura, conmutador cara/ropa, panel y tira de filtros |
| `lente.css` | estilos de la página |
| `lente.js` | detección, métricas y dibujo de lentes y prendas |
| `prenda2d.js` | prendas 2D frontales deformables (camiseta y polo): miden la silueta y la ajustan por bandas |
| `prenda3d.js` | rig con esqueleto para deformar la prenda 3D (copia del probador de la tienda) |
| `profundo.js` | profundidad monocular en el navegador: expone `window.Profundo` |
| `depth-worker.js` | worker que ejecuta el ONNX de profundidad fuera del hilo principal |
| `modelos/depth-dav2-192.onnx` | Depth Anything V2 Small exportado a 192 px (99 MB) |
| `accesorio3d.js` | coloca los accesorios `.glb` sobre el rostro: posición, escala e inclinación |
| `modelos/gafas-sol.glb` | gafas de sol del catálogo para el filtro 3D |
| `modelos/gafas-clasicas.glb` | montura clásica del catálogo (`VM-ACC-EXT155`) |
| `modelos/collar-oro.glb` | cadena de oro de la colección de Sketchfab |
| `modelos/camiseta.glb` | copia del modelo de la camiseta para el chip 3D |
| `modelos/sudadera.glb` | copia de `hoodie.glb` para la sudadera 3D |
| `modelos/chaqueta-denim.glb` | copia del denim generado (`VM-NIN-005`) |
| `modelos/blazer.glb` | copia del blazer generado (`VM-CAB-8820`) |
| `servidor.js` | estático local en el puerto 3200 |
| `retrato.jpg` | foto de prueba para el modo cara |
| `cuerpo.jpg` | foto de prueba para el modo ropa |

Para añadir una lente: escribe una función `(ctx, M, t, escala)` y regístrala en
`FILTROS` con `id`, `nombre`, `nota` e `icono`. `M` trae los puntos ya en píxeles
(`centro`, `ojoIA`, `ojoIB`, `frente`, `sienA`, `sienB`, `narizPunta`,
`bocaArriba`, `bocaAbajo`, `mejillaA`, `mejillaB`, `d`, `ang`) y `M.gesto(nombre)`
devuelve un blendshape entre 0 y 1.

Para añadir una prenda 2D: escribe una función `(ctx, P, t, escala)` y regístrala
en `PRENDAS`. Si comparte la mecánica de silueta, no dupliques el dibujo: define
su ficha en `prenda2d.js` (`MODELO_POLO` es el ejemplo), píntala con
`pintar(ctx, P, t, escala, modelo)` y exponla como `pintarPolo`. `P` trae hombros, codos, muñecas, caderas y rodillas en píxeles,
más `ancho`, `anchoPrenda` (ya corregido por el giro), `anchoCadera`, `alto`,
`ang` y `giro`. Dentro de la función, traslada a `P.cuello`, gira por `P.ang` y
dibuja en un sistema donde `y = 0` es la línea de hombros y `y = alto` la cadera.
Hay ayudas reutilizables: `contornoTorso`, `volumenCuerpo`, `manga`, `boton`,
`pliegues` y `sombraMenton`.

Para una prenda que se deforme con la silueta real: usa `Prenda2D` (cargado en
`index.html` antes del módulo). `window.Prenda2D.pintar(ctx, P, t, escala)` hace
todo el trabajo; el modelo (colores, escote, mangas y franjas) vive en
`Prenda2D.MODELO`, y `window.Prenda2D.medir(máscara, landmarks)` acepta cualquier
`MPMask` de PoseLandmarker para fijar el perfil desde fuera.

Para añadir una prenda 3D: deja su modelo en `modelos/`, añade una entrada a
`PRENDAS_3D` (`url` y, si hace falta, `color` y `holgura`) y pon
`tres: PRENDAS_3D.tuclave` en el chip, dejando su `dibujar` como respaldo. La
carga, la medición de la silueta, la colocación y la composición las hace
`cargarPrenda3d`.

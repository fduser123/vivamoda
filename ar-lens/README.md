# lente · filtros de cara y probador de ropa y calzado en el navegador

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

### Entrar directo al probador de ropa

La página abre en «Cara» (los filtros). Para abrirla ya en ropa, con la prenda
elegida, se pasan dos parámetros:

```
http://localhost:3200/?modo=ropa
http://localhost:3200/?modo=ropa&prenda=camisa-formal-3d
```

Para abrirlo en calzado, con el zapato elegido:

```
http://localhost:3200/?modo=calzado
http://localhost:3200/?modo=calzado&zapato=cal-beige
```

`zapato` acepta los ids de `ZAPATOS` en `lente.js` (`cal-sneaker-realista`,
`cal-beige`, `cal-zapatos-par`, `cal-zapatos`, `cal-sneaker-animada` y los 17
generados `cal-8811`, `cal-9910`, `cal-ext88`…`cal-ext189`,
`cal-nike-flex`, `cal-asics`, `cal-sandalias`, `cal-jordan13`, `cal-botines`);
un id desconocido cae en `cal-sneaker-realista`.

`prenda` acepta los ids de `PRENDAS` en `lente.js`, que ahora son las 24 prendas
de Softwear (`basictee`, `birkbecktee`, `polotee`, `soccertee`, `smartshirttop`,
`nycardigantop`, `woolvesttop`, `baseballjacket`, `leatherjacket`, `puffajacket`,
`suitjacket`, `oxfordBlouse`, `sunflowertee`, `skylinecroptee`, `cableknitjumper`,
`mintjacket`, `pufferski`, `regenttrenchcoat`, `suedebikerjacket`, `ysljacket`,
`atldress`, `azure`, `mondriandress`, `sportsoutfit`) más `ninguna`; un id
desconocido cae en `basictee`. Así se puede enlazar una ficha del catálogo
directamente al probador con esa prenda puesta. Los chips con `tres` descargan
su GLB también al entrar por enlace, sin esperar a que se pulse el chip.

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

La página tiene tres modos, y cada uno carga su propio modelo la primera vez:

- **Cara** — **MediaPipe FaceLandmarker** (478 puntos + blendshapes). Siete
  lentes: **Sin filtro**, **Visor neón** (dibujado en canvas 2D) y tres
  accesorios en 3D —**Gafas 3D**, **Gafas clásicas** y **Collar**— que son
  modelos `.glb` del catálogo colocados sobre los puntos del rostro.
- **Ropa** — **MediaPipe PoseLandmarker** (33 puntos del cuerpo). Las prendas
  del catálogo (camisetas, top, chaqueta, vestido, conjunto, **camisa formal**
  adaptada a la pose de reposo del rig), la **moldeable 2D**
  y el **polo**. Las de catálogo usan modelos 3D del proyecto deformados con un
  esqueleto;   la moldeable y el polo son modelos 2D que recalculan su forma con
  la silueta real de la persona.
- **Calzado** — el mismo **PoseLandmarker**, sin detector aparte (se crea otra
  instancia sin máscara de segmentación). Coloca un zapato `.glb` en cada pie
  con talón, puntera y tobillo. Veintidós modelos del proyecto, con chip por
  modelo. Detalles y límites en «Modo calzado».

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

**Oclusión (prendas 2D):** dos modelos, ambos servidos desde `modelos/` y ejecutados
en workers con onnxruntime-web (WASM de un hilo):

- `profundo.js` → `depth-oclusion-int8.onnx` (Depth Anything V2 Small, 27 MB,
  entrada 192 px). Compara la profundidad del brazo con la del centro del torso;
  si el brazo está más cerca por un margen de 0,10, recorta esa manga.
- `parsing.js` → `parsing-lip20-int8.onnx` (SCHP-LIP-20, 66 MB, entrada 473 px).
  Da la máscara de 20 partes del cuerpo y decide **dónde** se puede recortar:
  solo tramos etiquetados como brazo/guante sobre torso. La profundidad decide
  **cuándo**. Si la máscara aún no llega, la lente sigue funcionando solo con
  profundidad, como antes.

El recorte se hace con `destination-out` **sobre la capa de la prenda**, nunca
sobre el vídeo.

**Límites honestos (prendas 2D):** el mapa de profundidad tarda ~275 ms y se
actualiza 2–3 veces por segundo; la máscara de parsing tarda ~3 s, así que se
reutiliza varios frames y puede irse por detrás de un gesto rápido. La primera
carga son ~93 MB de ONNX entre los dos modelos, solo en modo Ropa. La oclusión no
está activa en las prendas 3D, que ya tienen su propio búfer de profundidad en
WebGL. Tampoco hay simulación de tela; los pliegues son trazos fijos. Las prendas
3D sí tienen volumen, pero se doblan con huesos, no con física.

**Aviso de skinning:** `prenda3d.js` crea el `SkinnedMesh` con
`bindMode = 'detached'`. Con el valor de serie (`attached`), Three recalcula
`bindMatrixInverse` con la matriz de la malla en cada fotograma y **cancela** la
escala y la posición que pone la lente: la prenda se dibujaba en el origen a
tamaño 1 unidad (0 píxeles visibles, medido). Se detectó al cargar las prendas
de Softwear y afectaba también a la camisa formal.

Los dos ONNX se copiaron de `../Modelos Oclusion TryOn/`; el de profundidad se
comprobó en 20 pares de validación de NYU (correlación de orden −0,734 frente a
−0,714 del modelo anterior) y ambos se ejecutaron en el navegador con
onnxruntime-web 1.20.1 antes de cablearlos. `node test/test-oclusion.mjs` cubre
las seis decisiones originales y tres casos nuevos de filtrado con parsing.

### Prendas 3D

> **Estado actual:** la tira de ropa tiene **sólo las 24 prendas de Softwear**
> más «Sin prenda»; se retiraron los chips 2D y los dos 3D propios. Sus archivos
> siguen en `modelos/` (`camisa-formal-ar.glb`, `plantilla-camiseta.glb`), así que
> volver a poner un chip es añadir una entrada con su `tres`. La carpeta contiene
> además los tres accesorios de los filtros 3D.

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
  sus huesos y la dobla cada fotograma con los hombros y codos de la persona. Son rotaciones ancladas en la articulación, no traslaciones: la manga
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
- El rig fusiona todas las mallas del `.glb` en una geometría y conserva un
grupo por material. Si el modelo trae color propio (denim, blazer) se respeta;
  la camiseta de Poly venía casi negra, así que se tiñe de algodón crudo.

#### Plantilla de prenda (`tools/plantilla-prenda.mjs`)

`node tools/plantilla-prenda.mjs` escribe desde cero `modelos/plantilla-camiseta.glb`
y `modelos/plantilla-camiseta.png`, sin dependencias: el GLB y el PNG se componen
a mano con `node:zlib`. Es la base para modelar o pintar prendas nuevas.

| Requisito | Valor |
| --- | --- |
| Malla | una sola: 775 vértices, 1 440 triángulos |
| Alto y base | 1 unidad de alto, base en `y = 0`, centrada en X/Z |
| Frente | `+Z` (la cámara ortográfica mira desde `+Z`) |
| Textura | PNG 1024² RGBA embebida, `alphaMode: MASK`, `alphaCutoff: 0,5` |
| Material | `MeshStandardMaterial`: metallic 0, roughness 0,9, sin doble cara |
| Rejilla | 24×30 quads, con columnas apiñadas en la sisa y filas en la axila y el bajo |
| Anclas | `extras.anclas` del nodo: cuello, escote, hombros, sisas, cintura y bajo, en (u,v) y (x,y) |

La silueta deja la sisa en `x = ±0,20` e `y = 0,585` y la costura del hombro en
`y = 0,845`, que es donde `prenda3d.js` pone `hombroL/R` (±0,19, 0,76) y
`brazoL/R`: por eso la manga se va con el brazo y no con el pecho. Medido al
cargarla: 348 de los 775 vértices quedan en la cadena del brazo tras
`separarMangas()`.

Para una prenda nueva se repinta `plantilla-camiseta.png` (misma silueta, alpha
fuera de la tela) y se vuelve a empaquetar, o se modela una malla propia con
estas convenciones y se comprueba con `python3 tools/glb-info.py`.

#### Prendas de Softwear (24 chips)

`pruebas-repos/softwear/public/3dmodels` trae 24 prendas de torso y vestidos
con esqueleto SMPL-X de 56-57 huesos, Draco y entre 7 k y 1,1 M de triángulos.
`node tools/preparar-prendas.mjs` las deja listas en `modelos/prendas/`:

| Paso (gltf-transform) | Por qué |
| --- | --- |
| `copy` | quita Draco: r128 no lo decodifica sin decoder |
| `weld` | suelda vértices duplicados para que la simplificación tenga malla |
| `simplify` | baja a 30 k (tops), 40 k (chaquetas) o 45 k (vestidos) triángulos |
| `resize` + `webp` | texturas a 1024 como mucho, en WebP (r128 trae `EXT_texture_webp`) |
| `quantize` + `prune` | posiciones y UV a 16 bits (`KHR_mesh_quantization`) y fuera lo no usado |

Resultado: **41 MB** para las 24, de 0,3 a 3,6 MB por prenda. La excepción es
`azure` (10 MB): sus 18 primitivas no se pueden colapsar más sin romper las UV,
así que se queda en 108 k triángulos. Van al final de la tira de chips para no
mover los atajos `1`-`8` ni los ids de `?prenda=`.

El esqueleto de 57 huesos no se usa: `prenda3d.js` calcula sus huesos por
distancia. Se queda dentro del GLB porque no estorba a `fusionar()`, que sólo lee
posiciones, normales y UV.

Y de esos huesos, una prenda de tronco superior sólo monta los suyos, vía
`cargar(url, { huesos })`. Dos listas en `lente.js`:

| Lista | Huesos | Para |
| --- | --- | --- |
| `HUESOS_TRONCO` | `pelvis`, `pecho`, `brazoL/R` | doblez y torsión del tronco + mangas cortas (4 huesos) |
| `HUESOS_MANGA_LARGA` | lo anterior + `antebrazoL/R` | mangas largas (6 huesos) |

Fuera quedan `cuello` y `hombroL/R` (la clavícula sólo servía para encogerse de
hombros y metía medio pecho en la manga), `caderaL/R` (arrastraban el bajo
hacia las piernas) y `manoL/R` (retorcían la bocamanga al girar la mano). La columna `manga` de
`PRENDAS_SOFTWEAR` decide qué lista recibe cada chip; cambiarla es una palabra.
`separarMangas()` se salta la prenda si no le quedan huesos de brazo.

#### El cruce de lados

La malla va girada 180° sobre Y (`pieza.malla.rotation.y = π + yaw`), así que
cada manga queda en el brazo contrario. Si los huesos `L` se alimentaran con los
landmarks `L`, la manga se deformaría en el lado opuesto al que se mueve. Por eso
`aplicar()` cruza los índices de los brazos con `CRUZADO` (11↔12, 13↔14, 15↔16,
17↔18, 19↔20): `brazoL` sigue al hombro, codo y muñeca derechos y `brazoR` a los
izquierdos. La palma y el plano del codo se cruzan igual (y la clavícula, si la
prenda la monta), y los signos del giro del antebrazo se invierten porque la mano que arrastra cada manga
es la contraria. El torso no se cruza: se usa por puntos medios de hombros y
caderas, que son simétricos.

Prueba rápida sin cámara: `pieza.aplicar(world)` con una pose inventada (un brazo
horizontal y otro colgando) y comparar `pieza.posicionPiel(i)` en los vértices de
`|x| > 0,22`: con `11/13/15` levantado debe subir la manga de `x > 0` y quedarse
quieta la de `x < 0` (medido: Δy medio 0,294 frente a −0,001; hueso `R` a 98° y
`L` a 13°). Cada chip tiene su `holgura` (0,82 para el top corto,
1,28 para la gabardina) para que la prenda caiga hasta donde cae de verdad.

#### La pose del modelo no es la del esqueleto

Los 24 GLB de Softwear vienen en **T-pose**: las mangas salen horizontales, hasta
0,6–0,9 de medio ancho frente a 0,26 del torso. El esqueleto de `prenda3d.js`
está escrito para mangas colgando (hombro → codo → muñeca hacia abajo), así que
con una manga horizontal el giro que debía acompañar al brazo era casi nulo: la
prenda se quedaba abierta en el aire y donde se deformaba no coincidía con el
brazo que se movía.

`cargar()` mide ahora la manga en la propia prenda (`medirMangas`: centro de la
franja exterior de cada lado) y **baja las mangas antes de calcular pesos**
(`bajarMangas`): gira los vértices alrededor del hombro hasta poner el eje de la
manga en vertical, con una rampa entre `|x| = 0,20` y `0,30` para no abrir la
costura de la sisa. La misma medición da la línea de hombros de la prenda
(`pieza.hombro`), que antes se adivinaba por bandas y podía caer en la banda de
las mangas.

Medido sobre los clips de prueba (`test/videos/`), con `prenda3d` y MediaPipe,
90/90 fotogramas y 70/70 en dos prendas: cada puño queda más cerca de **su**
muñeca que de la contraria (blusa Oxford: 0,85 y 0,61 anchos de hombro frente a
2,1 y 2,5; básica: 0,68 y 0,71 frente a 2,1 y 2,5). Ningún fotograma cruzado.

> **Licencia:** el repositorio Softwear no declara licencia, así que estas 24
> prendas quedan para pruebas hasta confirmar derechos. Las fichas lo dicen.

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

## Modo calzado

Tercera pestaña (`?modo=calzado`): pone un zapato `.glb` en cada pie con los 33
puntos de PoseLandmarker. Usa los puntos 29/30 (talón), 31/32 (puntera) y 27/28
(tobillo).

- **Los 22 modelos** del proyecto, copiados a `modelos/calzado/` (19 MB): los
  cuatro reales —la sneaker de Khronos, su versión animada, `zapatos.glb` de Poly,
  el par de Poly y las zapatillas beige de Sketchfab— y los 17 `VM-CAL-*` /
  `VM-DAM-SH*` del generador paramétrico del catálogo. Esos 17 son mallas de
  bloque de 200-600 triángulos con el nombre del producto: sirven para probar el
  tubo (carga, anclaje, escala, giro), no para valorar el zapato.
- **Normalización al cargar** (`calzado3d.js`): se hornean las transformaciones
  del GLB, se recorta el zapato que sobra en los tres modelos que traen el par
  (plano a mitad del eje en que están separados), y se deja el largo sobre X, la
  suela en `y = 0` y el largo = 1. El chip sólo aporta el factor `largo`.
  El recorte pasa la geometría a no indexada a propósito: quedarse con un
  subconjunto del índice deja los vértices descartados en el buffer y
  `computeBoundingBox` los sigue midiendo (el zapato se escalaba como si fuese
  el par entero).
- **Escala**: no sale del pie. Un pie que apunta a la cámara se ve escorzado y
  el zapato saldría diminuto, así que la escala en px/m sale del ancho de cadera
  en metros (`worldLandmarks`) contra el mismo ancho en píxeles. Si el torso no
  entra en cuadro —lo normal en este modo— manda la **espinilla** (rodilla →
  tobillo, ≈0,42 m) y, si tampoco se ve la rodilla, el ancho de hombros y el pie
  (que escorzado peca de corto, nunca de largo). El zapato mide 0,29 m y el
  deslizador de ajuste multiplica el resultado.
- **Encuadre**: en calzado el cuerpo vale con una **pierna** (rodilla, tobillo,
  talón y puntera con más de 0,4 de visibilidad). Antes se exigían los dos
  hombros y, apuntando la cámara a los pies, el zapato no aparecía nunca. Los
  pies solos tampoco valen: en un primer plano el modelo inventa el resto del
  cuerpo (ver «Calibrar con un clip»).
- **Orientación 3D según la cámara**: el zapato no gira sólo en el plano de la
  imagen. Con `worldLandmarks` se arma la base del pie —largo talón → puntera y
  "arriba" tobillo → rodilla, ortogonalizado— y el zapato se coloca con esa
  orientación (`baseDePie()` en `lente.js` y el cuaternión de `calzado3d.js`).
  Así la cámara ve la cara que toca: de lado enseña el perfil y su textura
  lateral, desde arriba enseña la pala, y de frente el talón. La base se suaviza
  con el resto de la medida (slerp, 90 ms).
- **Giro de respaldo**: sin base (pie muy de canto, sin mundo o landmarks
  dudosos) se vuelve al giro en el plano talón → puntera: si el pie se ve muy
  escorzado el ángulo proyectado no dice nada y se deja casi de frente, con
  ±7°; si se ve de verdad manda el ángulo medido, con tope de ±34°.
- **Escorzo de respaldo**: sólo en ese caso el zapato se acorta en el eje de la
  suela (factor limitado a 0,5). Con base 3D el escorzo lo resuelve la propia
  orientación, que es lo que hace que la textura cuadre con el ángulo.
- **Oclusión**: el zapato se recorta donde algo real está de verdad delante.
  `ocluirCalzado()` compara la profundidad del pie (mediana del mapa de DA V2
  a lo largo de talón → puntera) con la del **otro pie** y con la del
  **antebrazo/muñeca**; si la diferencia pasa de 0,12 borra con `destination-out`
  sobre una capa propia, con borde suave. Así, al cruzar las piernas, el zapato
  del pie de atrás desaparece bajo la pierna de delante, y una mano delante del
  pie lo tapa. El modelo de profundidad (27 MB) hace ~3 inferencias/s y sólo se
  pide en ropa y calzado.

  El margen de 0,12 está medido sobre `pies-caminando-ccby.webm`: con los pies
  uno al lado del otro la diferencia de profundidad entre ellos es de 0,008 de
  mediana y 0,028 como máximo (ruido del mapa), así que 0,12 es cuatro veces el
  ruido; en ese mismo clip las manos van 0,18–0,21 **por detrás** de los pies,
  de modo que tampoco recorta de más.
- **Estabilidad**: posición, giro y escorzo se suavizan con una media
  exponencial de 90 ms; el largo usa 300 ms y descarta saltos de más del 45 %,
  porque es lo que más se dispara cuando el detector cambia de persona. El
  zapato aguanta 220 ms cuando se pierde un pie, así que no parpadea. El zapato
  del pie más cercano se pinta delante (z de `worldLandmarks`), no siempre el
  izquierdo.

Limitaciones, para no vender humo: la oclusión es por tramos (pie y antebrazo),
no píxel a píxel, así que un objeto cualquiera delante del zapato no lo tapa; y
el zapato no se deforma con el pie. Los dos pies llevan el
mismo modelo, sin espejar. La orientación 3D necesita que el detector vea el pie
con su pierna: en un primer plano de pies no hay base y no se pinta nada (ver
«Calibrar con un clip»). Los puntos del pie son los más ruidosos del modelo
«lite»; de ahí el suavizado y el slerp de la orientación.

Para añadir un zapato: deja el `.glb` en `modelos/calzado/` y añade una fila a
`ZAPATOS` en `lente.js` con `id`, nombre, archivo y opciones: `giro` (media
vuelta si la puntera viene al revés), `mitad` (`'x'` o `'z'`: el eje por el que
están separados los dos zapatos del par) y `largo` (factor sobre 0,29 m).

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

## Probar con vídeos

La página acepta un clip como fuente en lugar de la cámara:

```bash
# http://localhost:3200/?modo=ropa&prenda=basictee&video=/test/videos/<clip>.webm
```

`usarVideo(url)` pone el archivo en el `<video>` que ya usaba la cámara, en
bucle, y el resto del tubo (pose, rig, pintado) no cambia. El servidor manda
`Range`/206, que Chrome necesita para reproducir y moverse por el clip. Desde la
consola: `Lente.usarVideo('/test/videos/clip.webm')` y
`Lente.detenerVideoArchivo()`.

Clips de pies sin cámara, para el probador de calzado:

- `test/videos/pies-caminando-ccby.webm` (18 s, 720p): una persona camina por la
  orilla con los pies y las piernas en cuadro. Es el que mejor funciona.
  «Walking in the sands», **sgu18ify**, **CC BY 3.0**
  (<https://commons.wikimedia.org/wiki/File:Walking_in_the_sands.webm>).
- `test/videos/pedestrian-area-cc0.webm` (15 s, 1080p): viandantes de cuerpo
  entero con cámara baja, la gente pasa muy cerca de los bordes. «Video Codec
  Test pedestrian area», **Taurus Media Technik**, **CC0**
  (<https://commons.wikimedia.org/wiki/File:Video_Codec_Test_pedestrian_area_1080p25.y4m.webm>).
- `test/videos/usuario-20261126-093941.mp4`: enlace al vídeo del usuario
  (`../20261126_093941.mp4`), primeros planos de pies con distintas zapatillas.
  Es el caso que hoy **no** se puede anclar: sirve como prueba negativa.

Los cinco clips `2026-11-26-*.webm` son pruebas de ropa (primeros planos): no
sirven para calzado.

### Calibrar con un clip

`test/calibrar-calzado.js` mide un clip fotograma a fotograma con el detector
real y compara la escala que usa la lente con la geometría del propio cuerpo:

```js
const c = await import('./test/calibrar-calzado.js');
await c.correr({ paso: 0.5, desde: 0, hasta: 30 });   // muestrea
c.analizar();                                        // tasas y errores
await c.correr({ paso: 0.6, desde: 55, hasta: 75, modelo: 'full' });
```

En cada fila guarda visibilidades, distancias en píxeles y en metros de cadera,
espinilla y pies, y la medida que da `metricasPies()`. `analizar()` devuelve la
tasa de detección, cuántos fotogramas traen cada parte del cuerpo y el error de
la escala actual frente a la referencia del clip.

Lo medido con clips (26-11-2026):

| Clip | Detección | Visibilidad pies | Escala |
| --- | --- | --- | --- |
| `pies-caminando-ccby.webm` | 100 % | 0,69–0,84 | 61–312 px/m |
| `usuario-20261126-093941.mp4` | 23 % (lite y full) | 0,16–0,23 | 72–1 470 px/m |

Conclusiones que están en el código:

- **Un primer plano de pies no sirve para anclar el zapato.** En el vídeo del
  usuario el detector inventa un cuerpo entero: hombros y caderas con 0,95–0,99
  de confianza, pero caderas de 4–16 cm de ancho (reales ≈30) y pies de 3–16 cm
  (reales ≈22). De ahí salen escalas de 1 470 px/m, o sea zapatos de 400 px.
  Por eso el zapato exige rodilla y tobillo por encima de 0,4: el corte cae entre
  el 0,23 de los pies inventados y el 0,69 de los reales.
- **No se puede entrenar la colocación con ese clip.** Con 12 fotogramas
  detectados de 53 y sin geometría coherente no hay datos con los que ajustar
  nada; el `full` de MediaPipe tampoco detecta (0 % en el tramo 55–75 s). Para
  entrenar habría que grabar con las piernas enteras en cuadro o etiquetar pies
  a mano y usar un modelo de puntos de pie, que MediaPipe no trae.
- **Los huesos del modelo «lite» son ruidosos incluso de cuerpo entero**: el
  ancho de cadera en metros que da (`worldLandmarks`) va de 9 a 21 cm, así que
  la escala salta hasta 5× dentro de un mismo clip. El suavizado de
  `calzado3d.js` (90/300 ms y descarte de saltos >45 %) es la defensa práctica.

Herramientas en `test/`:

- `analisis-video.html?v=videos/<clip>.webm&n=16` — rejilla de fotogramas del
  clip para ver el movimiento de un vistazo.
- `test-oclusion-calzado.mjs` — prueba `ocluirCalzado()` sin navegador: recorta
  el código real de `lente.js`, lo ejecuta con un canvas falso y un mapa de
  profundidad sintético (pies a distinta distancia, manos delante, mapa
  caducado, trazo espejado). `node ar-lens/test/test-oclusion-calzado.mjs`.
- `diag-video.js` — reproduce el clip llamando al detector y al rig, y devuelve
  por fotograma la elevación de cada brazo, las muñecas y codos en pantalla, el
  puño de cada manga y la caja de la prenda:

  ```js
  const m = await import('./test/diag-video.js');
  m.correr({ maxFilas: 40, ritmo: 2 });   // en segundo plano
  m.datos();                              // filas + resumen
  ```

  Mientras corre aparta la página del bucle (`estado.modo = 'diag'`) porque dos
  llamadas al detector con relojes distintos rompen el grafo de MediaPipe. Tras
  usarlo, **recarga** antes de mirar la página en vivo: el detector queda con
  sellos de tiempo que ya no encajan con los del bucle.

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
- `modelos/calzado/sneaker-realista.glb` y `sneaker-animada.glb` — «Materials
  Variants Shoe», **Shopify Inc.**
  (<https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/MaterialsVariantsShoe>),
  **CC BY 4.0**. El segundo es el mismo modelo con su animación (la lente no la
  reproduce: aquí sólo interesa la malla).
- `modelos/calzado/zapatos.glb` — «Shoes», **Poly by Google**
  (<https://poly.pizza/m/0ASn5OTnrkz>), **CC BY 4.0**.
- `modelos/calzado/zapatillas-beige.glb` — «beige cute Sneakers», **biea5930**
  (<https://sketchfab.com/3d-models/none-ba7b63c23a4e470088b8bf90d6f85ab3>),
  **CC BY 4.0**.
- `modelos/calzado/zapatos-par.glb` — copia de
  `backend/public/models/exhibidores/zapatos-pair.glb`; el repositorio no trae
  ficha de autor de esa pieza, así que sólo para pruebas.
- Los 17 `modelos/calzado/VM-*.glb` — generador paramétrico del propio proyecto
  (`backend/tools/modelos3d/generar_modelos.py`), copiados de
  `backend/public/models/generated/`.

## Archivos

| Archivo | Papel |
| --- | --- |
| `index.html` | estructura, conmutador cara/ropa/calzado, panel y tira de filtros |
| `lente.css` | estilos de la página |
| `lente.js` | detección, métricas y dibujo de lentes y prendas |
| `prenda2d.js` | prendas 2D frontales deformables (camiseta y polo): miden la silueta y la ajustan por bandas |
| `prenda3d.js` | rig con esqueleto para deformar la prenda 3D (copia del probador de la tienda) |
| `profundo.js` | profundidad monocular en el navegador: expone `window.Profundo` |
| `depth-worker.js` | worker que ejecuta el ONNX de profundidad fuera del hilo principal |
| `modelos/depth-dav2-192.onnx` | Depth Anything V2 Small exportado a 192 px (99 MB) |
| `accesorio3d.js` | coloca los accesorios `.glb` sobre el rostro: posición, escala e inclinación |
| `calzado3d.js` | carga, normaliza y coloca los zapatos `.glb` sobre los dos pies |
| `test/calibrar-calzado.js` | mide un clip de pies y compara la escala del zapato con la del cuerpo |
| `test/test-oclusion-calzado.mjs` | prueba sin navegador la oclusión por profundidad del zapato |
| `modelos/calzado/*.glb` | los 22 zapatos del proyecto (ver «Modo calzado») |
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

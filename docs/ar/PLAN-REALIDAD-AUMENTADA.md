# Plan de implementación — Realidad Aumentada en VivaModa

Estado: **implementado** (19/10/2026) — ver
[AR-MATRIZ-DE-PRUEBAS.md](AR-MATRIZ-DE-PRUEBAS.md) para lo verificado y lo que
sigue pendiente de un móvil real.
Alcance: llevar la tienda VR a RA real en el móvil, reutilizando los `.glb`
que ya genera Blender y el probador virtual que ya existe.

---

## 1. Punto de partida (lo que ya hay)

| Pieza | Dónde | Estado |
|---|---|---|
| Escena three.js r128 (globals, sin bundler) | `backend/public/js/pages/vr-store/core.js` | funcional |
| Escena 3D de la tienda (avatar / catálogo / FPS) | `mode-fps.js`, `avatar.js`, `interaccion.js` | funcional |
| Modelos por SKU | `public/models/generated/<sku>.glb` | generados por `npm run models:3d` |
| Carga de modelos con caché y encaje | `mk-ropa.js` (`cargarModelo`, `plantillas`) | funcional |
| Probador virtual con IA (foto + prenda → IDM-VTON) | `probador.js` + `POST /api/ai/tryon` | funcional |
| QR de producto (dependencia ya instalada) | `src/routes/catalog.js` (`qrcode`) | funcional |
| Servidor | Express, estático en `public/`, `http://localhost:3000` | funcional |

Tres hechos que condicionan el diseño:

1. **No hay bundler.** Todo entra por `<script>` global. Cualquier librería nueva
   debe funcionar por CDN o como archivo suelto en `public/js/`.
2. **three r128** ya está fijado y todos los módulos usan la API global
   (`THREE.*`). Subir de versión rompería `examples/js`, así que la RA se
   construye sobre r128 (hit-test a mano, ~90 líneas).
3. **El `.glb` no está a escala real**: Blender lo exporta con proporciones
   derivadas del precio y `mk-ropa.js` lo reescala para el riel. Para RA eso hay
   que arreglarlo en el origen (metros reales), no en el visor.

---

## 2. Decisión de arquitectura: 3 capas, no una

La RA "de verdad" en web no es un único camino. WebXR `immersive-ar` no existe
en iOS Safari, y el probador AR tipo espejo no necesita WebXR. Por eso:

```
                    ┌─────────────────────────────┐
   Botón "Ver en AR" │  detectarAR()  (capacidades) │
                    └──────────┬──────────────────┘
             ┌─────────────────┼──────────────────────┐
             ▼                 ▼                      ▼
   WebXR immersive-ar    iOS Quick Look        Escritorio / sin AR
   (Android + ARCore)    (USDZ nativo)         (visor 3D + QR al móvil)
   three.js + hit-test   <a rel="ar">          ya existe (OrbitControls)
```

Y en paralelo, independiente de lo anterior:

```
   Probador AR "espejo"  →  cámara + pose (MediaPipe)
   (funciona en iOS y Android, sin WebXR)
```

**Recomendación:** implementar en este orden — Fase 1 da valor visible en un día,
Fase 2 es la RA "de colocación" que se defiende en la demo, Fase 3 es la que más
impacta en moda (verse la prenda puesta en tiempo real). No empezar por la 3: la
segmentación sin WebXR es la parte con más riesgo de calidad visual.

---

## 3. Fases

### Fase 0 — Base segura y detección de capacidades (2–3 h)

Sin esto nada funciona en un móvil real.

- [x] **HTTPS para pruebas.** WebXR exige contexto seguro. Dos caminos:
      - `localhost` ya cuenta como seguro: probar con `adb reverse tcp:3000 tcp:3000`
        desde Chrome Android (`chrome://inspect` → Port forwarding).
      - Para QR / otros móviles: `mkcert` + un `https.createServer` opcional en
        `src/server.js` cuando `HTTPS_CERT` y `HTTPS_KEY` estén definidos.
- [x] **`public/js/pages/vr-store/ar/capacidades.js`**: detecta
      `navigator.xr?.isSessionSupported('immersive-ar')`, iOS (`/iPad|iPhone|iPod/`),
      y si hay cámara (`navigator.mediaDevices.getUserMedia`). Devuelve
      `{ modo: 'webxr' | 'quicklook' | 'visor' }`.
- [x] **Flag de producto**: en lugar de una columna nueva, la fuente es
      `public/models/generated/index.json` (que ya trae medidas reales por SKU).
      Si el SKU no está en el índice no hay `glb`, y el botón no se muestra: no
      se anuncia RA de lo que no tiene modelo. Las medidas reales viajan en
      `medidas: { alto, ancho, fondo }` dentro de la respuesta de la API.
- [x] **`GET /api/vr/ar/:sku`** en `src/routes/vr.js`: devuelve URLs de `.glb` /
      `.usdz`, medidas reales y si el modelo ya está exportado. Cachea 1 h.

**Criterio de aceptación:** en un Android con ARCore, `capacidades.js` responde
`webxr`; en un iPhone responde `quicklook`; en escritorio `visor`.

---

### Fase 1 — "Ver en AR" inmediato: Quick Look + Scene Viewer (4–6 h)

La vía barata y la que **sí funciona en iPhone**: un enlace que abre el visor AR
nativo. Sin WebXR, sin permisos de cámara, sin código de render.

- [ ] **Convertir a USDZ.** Implementado en `generar_modelos.py` (`--usdz`) con
      el operador `bpy.ops.wm.usdz_export` y el script
      `npm run models:3d:usdz`; salida `public/models/generated/<sku>.usdz`.
      **Pendiente de ejecutar**: el Blender 4.0.2 de esta máquina (paquete de
      Debian) no incluye el módulo USD, así que no hay ningún `.usdz` todavía.
      Con un Blender oficial 4.0+ el comando los genera.
- [x] **MIME correcto** en `src/server.js`:
      `express.static(PUBLIC, { setHeaders })` → `.usdz` como
      `model/vnd.usdz+zip`. Sin esto Safari descarga un archivo en vez de abrir AR.
- [x] **`ar/quicklook.js`**: crea `<a rel="ar" href="...usdz"><img></a>` (Safari
      exige un `<img>` dentro del `<a>`). En Android, `intent://arvr.google.com/scene-viewer/1.0?file=<glb>&mode=ar_preferred`
      con fallback a `https://arvr.google.com/scene-viewer/1.0?file=...`.
- [x] **Botón en la tarjeta de producto** (`interaccion.js`, junto a `cardLink`):
      "Ver en tu espacio" con icono `view_in_ar`, visible solo si hay modelo.
- [x] **Fallback escritorio**: el mismo botón abre un QR (`qrcode` ya está en
      `package.json`) con la URL `?ar=<sku>` para pasar la sesión al móvil.

**Criterio de aceptación:** en iPhone, el botón abre Quick Look con la prenda a
escala 1:1 sobre la mesa; en Android abre Scene Viewer; en escritorio aparece el
QR y al escanearlo se abre la ficha en el móvil.

---

### Fase 2 — WebXR `immersive-ar` con colocación en el suelo (8–12 h)

La experiencia "tienda en tu casa": colocar la prenda (o el maniquí completo) en
el espacio real, con hit-test y escala real.

- [x] **`ar/escala.js` + medidas reales.** Los `.glb` ya salen en metros
      reales y `index.json` guarda alto/ancho/fondo por SKU (no hizo falta una
      tabla aparte: `medidas.json` se sustituye por ese índice). `sesion.js`
      corrige la escala solo si el modelo se desvía más de un 10 %. `mk-ropa.js`
      sigue reescalando para el riel, así que la tienda no cambia de aspecto.
- [x] **`ar/sesion.js`** (≈380 líneas):
      - `renderer.xr.enabled = true`; `XRSession` con
        `requiredFeatures: ['hit-test', 'dom-overlay']` y
        `optionalFeatures: ['light-estimation', 'anchors']`.
      - `session.requestHitTestSource({ space: viewerSpace })` + `XRFrame.getHitTestResults`
        → retícula (`RingGeometry` + anillo pulsante) sobre la superficie detectada.
      - `local-floor` como reference space para que la prenda quede de pie en el suelo.
      - Colocar al tocar: `hitPose.transform` → `Object3D.matrix` del grupo de la prenda.
      - Gestos: `select` para colocar; `selectstart/selectmove` con dos manos para
        escalar y girar; botón "recolocar" y "quitar".
      - `session.requestLightProbe()` opcional → intensidad de `AmbientLight` según
        el entorno (si no está, luz fija neutra).
      - `session.end` → `renderer.xr.enabled = false`, restaurar cámara/controles y
        devolver el canvas a la tienda (no recargar la página).
- [x] **Botón AR propio.** Ojo: en three.js `ARButton` solo existe como módulo ESM
      (`examples/jsm/webxr/ARButton.js`); **no hay versión global** `THREE.ARButton`
      en ninguna release (comprobado: r128, r140 y r147 dan 404 en `examples/js/`).
      Como el proyecto usa `<script>` globales, el botón se escribe a mano: pide
      `navigator.xr.requestSession('immersive-ar', …)` y se estiliza como los chips
      existentes (`glass chip`), sin el gris por defecto.
- [x] **Pantalla de espera** mientras se abre la sesión ("apunta al suelo") y
      mensaje claro si el permiso de cámara se deniega.

**Riesgos:** el hit-test manual en r128 es la parte delicada; conviene aislarlo en
`sesion.js` y probarlo primero con un cubo antes de meter prendas. `dom-overlay`
es necesario para los botones HTML dentro de la sesión.

**Criterio de aceptación:** en Android con ARCore, pulsar AR abre la cámara, la
retícula se pega al suelo, al tocar aparece el modelo con su tamaño real (una
camiseta mide ~70 cm de alto contra una referencia conocida), se puede girar y
escalar, y al salir la tienda sigue usable sin recargar.

---

### Fase 2.5 — Gestor de cámara compartido (`ar/camara.js`)

Todo lo que rodea a `getUserMedia` estaba duplicado en el espejo y en el espejo
de medidas, con un mensaje de error distinto en cada copia. Ahora vive en un
módulo único que resuelve los fallos reales de cámara en web:

- **Contexto seguro**: sin https ni localhost el aviso lo dice tal cual; no se
  pide la cámara para morir con «error desconocido».
- **Cadena de restricciones**: 1280×1280 → 720×1280 → `facingMode` → `{video:true}`.
  Muchos Android devuelven `OverconstrainedError` en la primera combinación y
  funcionan en la última; sin la cadena el panel quedaba sin imagen.
- **Cambio frontal/trasera** por `facingMode`, confirmado en
  `track.getSettings()` (el navegador puede devolver otra cámara de la pedida),
  con vuelta a la anterior si la nueva falla.
- **Conexión al `<video>`**: `playsinline`, `muted` y espera a `loadedmetadata`
  antes de `play()`. En iOS, sin `playsinline` el vídeo se abre a pantalla
  completa y el panel se queda negro.
- **Errores en español por tipo** (`NotAllowedError`, `NotFoundError`,
  `NotReadableError`, `SecurityError`, `AbortError`) y **reintento sin cerrar el
  panel** en el espejo de medidas.
- **Corte externo**: si el sistema detiene la pista (otra app usa la cámara, se
  revoca el permiso), el panel lo explica en vez de congelarse en el último
  fotograma. `pagehide` suelta la cámara para apagar el LED.
- **Sin respuesta**: `getUserMedia` no siempre rechaza; sin cámara y sin
  prompt visible la promesa se queda pendiente y el panel se quedaba en
  «Preparando la cámara…». Un límite de 20 s (`VRAR.camara.esperaMax`) lo
  convierte en mensaje + reintento, y apaga el stream si llega tarde. El margen
  es amplio a propósito: en frío, una webcam UVC de portátil tarda 10–12 s.

**Criterio de aceptación:** cualquier fallo de cámara produce un mensaje que
nombra la causa y al menos una salida (reintentar o seguir con foto).

---

### Fase 2.6 — Identificación del cuerpo (`ar/cuerpo.js`)

Antes de girar una prenda hace falta saber dónde está el cuerpo y hacia dónde
mira. `cuerpo.js` convierte los 33 landmarks de pose en una lectura estable:
presencia, caja, centro, ancho de hombros en píxeles, `roll` (inclinación de la
línea de hombros), `yaw` (0 de frente, ±π de espaldas) y estado `frente` /
`giro` / `perfil` / `espalda`.

Decisiones que importan:

- **Frente/espalda por orden en x de los hombros**, no por el producto cruzado
  hombro–cadera: ese producto se anula justo en la pose natural (las dos líneas
  horizontales) y dejaba la señal muerta. De cara, el hombro izquierdo de la
  persona cae a la derecha de la imagen; al girarse, se invierte.
- **`yaw` por ancho proyectado**: el ancho de hombros se normaliza por el alto
  del torso (así vale a cualquier distancia) y se compara con el máximo visto
  (`acos(ancho/ref)`). El hemisferio lo decide la señal anterior, porque de
  espaldas el ancho vuelve a crecer.
- **Corrección de proporción**: los landmarks vienen normalizados por eje; sin
  multiplicar la x por `ancho/alto` del vídeo, ángulos y distancias dependen de
  la forma del fotograma.
- **Suavizado exponencial** (α 0,28 en yaw/escala, 0,45 en roll) y calibración
  automática en los primeros 20 fotogramas.
- **Sin coste extra de modelo**: `analizar()` recibe los landmarks de un
  detector que ya existe (el del espejo). Sólo las páginas sin detector usan
  `iniciar(video)`, que crea el `PoseLandmarker` completo y emite `vrar:cuerpo`
  (~10 Hz) para que cualquier modelo 3D se suscriba.

Consumo actual: el probador en vivo gira/voltea la prenda con esa lectura, y
`/ar-probador.html` suma el `yaw` del cuerpo a la rotación del GLB 3D.

---

### Fase 2.7 — Prendas 3D deformables (`ar/prenda.js`)

Las prendas del catálogo son GLB estáticos: la sudadera de referencia
(`models/hoodie.glb`) trae 313 557 vértices, 499 932 triángulos, seis
primitivas por el límite de 65 535 índices y **ni un solo hueso, peso o
animación**. Para que se doble con el cuerpo hay que construirle el esqueleto
en tiempo de carga.

Qué hace `prenda.js`:

1. **Fusiona** las primitivas en una geometría con índice de 32 bits y hornea
   la matriz raíz de Sketchfab (que trae el modelo con la Z hacia arriba).
2. **Normaliza** alto = 1, centrada en X/Z y base en y = 0, para que las
   proporciones del esqueleto no dependan de la escala del artista (`hoodie`
   viene a ~2× el tamaño real).
3. **Esqueleto de reposo** de 9 huesos (pelvis, pecho, cuello, brazo y
   antebrazo por lado, cadera por lado) con proporciones medidas en la caja de
   la propia prenda: hombros al 76 % del alto, bajo en y = 0. La silueta del
   modelo (continua de arriba abajo, más ancha en el bajo) dice que las mangas
   caen pegadas al torso, no abiertas en T.
4. **Pesos** por distancia a cada segmento (cápsulas), 4 huesos por vértice
   normalizados, con caída `1/(d−radio+ε)³`. Al ser una función continua de la
   posición no hay costuras entre zonas, y no hace falta suavizar la malla.
   355 ms para los 313 k vértices.
5. **Pose por fotograma**: cada hueso gira para alinear su dirección de reposo
   con la del segmento real (`worldLandmarks` en metros). El giro se ancla en
   la articulación **de la prenda**.

La decisión que costó una iteración: la primera versión **trasladaba** cada
articulación al punto del cuerpo. Como los hombros de la persona quedan más
juntos que los de la prenda, la manga se hundía por debajo del bajo (el puño
acababa en y = −0,15). Anclando sólo el giro, el cuerpo aporta direcciones y la
prenda conserva su longitud: se dobla como tela en vez de encogerse.

Convenciones que hay que respetar (cada una rompió algo):

- `worldLandmarks` de MediaPipe trae la **Y hacia abajo**: se invierte.
- El vídeo se muestra en espejo: la x se invierte para pasar a espacio de
  pantalla, y con ella el hombro izquierdo de la persona cae en −x.
- El eje de hombros se proyecta a XZ para el yaw (sólo giro alrededor de Y),
  suavizado, para que inclinarse no se cancele.

Alcance: skinning lineal por segmentos, **no** simulación de tela. Sigue al
cuerpo y se dobla con él; no genera arrugas, colisiones ni peso. Para una
prenda con mangas abiertas o vuelo habría que añadir huesos de falda y un
paso de suavizado de pesos.

Página de prueba: `/ar-cuerpo.html` (webcam + deslizador de pose sintética
para ver la deformación sin persona delante).

#### Detección del torso sin caderas

Antes de colocar nada hay que reconocer el torso. `cuerpo.js` exigía hombros
y caderas visibles a la vez, así que con una webcam de escritorio (la persona
entra de cintura para arriba) no detectaba nada. Ahora **los hombros bastan**:
si las caderas se salen del cuadro, la pelvis se estima a 1,1 × el ancho de
hombros por debajo del cuello y la lectura se marca `parcial`. El `yaw` se
sigue sacando del eje de hombros en metros, que no necesita las caderas.

Sobre entrenar el detector: **no hace falta ni es viable en este proyecto**.
El modelo de MediaPipe ya viene entrenado con miles de personas anotadas
(BlazePose); lo que se ajusta son los umbrales. Un detector propio exigiría
dataset etiquetado, entrenamiento en Python/GPU y convertir el resultado a un
formato que cargue `tasks-vision`, y no mejoraría el caso de uso.

Para comprobarlo sobre imágenes reales está `/ar-torso-test.html`: pasa el
detector por fotografías de cuerpo entero (muestras de Wikimedia Commons, con
CORS abierto) y por las que se suelten o se peguen por URL, ymuestra la visibilidad de hombros y caderas, el modo (completo/parcial) y el cuadro del
torso.

#### Seguimiento de las mangas

Las mangas se mueven con el brazo de la persona: los huesos `brazo` y
`antebrazo` se alinean cada fotograma con el segmento hombro→codo→muñeca.
Medido con la pose sintética (media de 40 vértices por hueso, peso dominante
≥ 0,85): con el brazo a 90° la manga sube 0,155 en el brazo y 0,547 en el
antebrazo; a 140°, 0,216 y 0,762, con el pecho en 0,005 y el codo de la prenda
viajando de (−0,19; 0,46) a (−0,39; 0,99). Levantar la manga izquierda no mueve
la derecha.

El seguimiento lleva dos defensas, porque en cámara real los landmarks del
brazo tiemblan y desaparecen cuando el brazo sale del encuadre:

- **Suavizado por hueso (EMA 0,4)**: el brazo pasa de 0° a 140° en unos diez
  fotogramas sin saltos.
- **Visibilidad mínima 0,45**: si el codo o la muñeca dejan de verse, se
  conserva la última dirección buena. Con landmarks corruptos (coordenadas de
  ±4 m y visibilidad 0,1) la manga se queda quieta —desplazamiento máximo
  0,000— en vez de girar hacia una posición inventada, y vuelve a seguir en
  cuanto el detector los da por buenos.

El panel del probador muestra los grados de cada manga (`izq 81°/83°`) y avisa
cuando un brazo está fuera de cuadro. También muestra el ángulo del puño, pero
en la pose sintética ese valor no informa: los landmarks de la mano (19 y 20)
no se pilotan, así que el puño se comprobó moviendo el índice en la prueba de
inclinación, no leyendo el HUD.

#### Huesos: jerarquía y puño

El GLB de la sudadera no trae esqueleto (`skins: 0`), así que los huesos los
genera `prenda.js` en memoria a partir de las proporciones de la propia prenda.
Son 11 y están enlazados: pelvis → pecho → cuello, pecho → brazo → antebrazo →
puño, pelvis → cadera. Cada hueso hereda el giro y la articulación de su padre,
así que al levantar el brazo el codo de la manga sube con el hombro en vez de
quedarse clavado en el punto de reposo (antes cada hueso giraba sobre su propio
punto de reposo y la manga se partía por el codo).

Los huesos de puño (`manoL`, `manoR`) salen de la muñeca hacia el índice
(landmarks 19 y 20) y mueven el bajo de la manga con la mano: girar la mano 60°
con el brazo a 90° desplaza el puño 0,101 mientras el resto de la manga se
queda en 0,003. Para que no arrastren el bajo de la sudadera, que en reposo
queda a la misma altura, sólo pesan en la manga (`|x| ≥ 0,21`).

#### Tercer eje: pronación y cintura

La dirección del hueso sólo usa dos ejes. El tercero, el giro sobre el propio
hueso, sale del cuerpo:

- **Pronación del antebrazo y del puño**: se mide una vez en el eje de la mano
  (normal de la palma, puntos 15/17/19 y 16/18/20) y se aplica igual al
  antebrazo y al puño. Medido con la muñeca girada 60°: la palma gira 59,5° y
  el puño de la manga 82,5° en el mismo sentido (el extra viene del pequeño
  cambio de dirección del puño en esa prueba).
- **Plano del codo**: la manga del brazo gira con la normal hombro→codo→muñeca,
  que es el eje de flexión; al doblar el codo la manga rota con el antebrazo.
- **Cintura**: si los hombros apuntan a un lado y las caderas a otro, la pelvis
  toma el giro de las caderas y el pecho lo anula para seguir a los hombros.
  Medido con las caderas giradas 30° y los hombros quietos: la pelvis gira
  29,1° (su línea de referencia en reposo ya mide 5,3°) y el pecho no cambia.

Todo se calibra con la primera lectura buena de cada hueso, se limita a ±90°
(±25° la cintura) y se suaviza con una EMA de 0,25, para que el giro acompañe
al cuerpo sin vibrar ni retorcerse cuando la mano sale del cuadro. Es un giro
estimado a partir de landmarks, no una medición de la muñeca: si la mano no se
ve, la manga conserva el último giro bueno.

#### Clavículas: articulación del hombro

Los brazos ya se doblaban en el codo (brazo → antebrazo → puño), pero el hombro
estaba clavado en el reposo: el brazo colgaba directo del pecho, así que
encogerse de hombros o subir uno no movía la manga.

Se añaden dos huesos de clavícula (pecho → clavícula → brazo, 13 huesos en
total) que van del centro del pecho al hombro real. Su dirección sale del punto
medio de los hombros al landmark de cada hombro, así que al encogerse de
hombros la clavícula gira y el brazo entero se desplaza con ella.

Para que la clavícula no arrastre el torso, sus pesos se limitan a la zona del
hombro (|x| ≥ 0,12 y de y ≥ 0,56 hacia arriba); el resto lo siguen los huesos
del pecho.

Medido con pose sintética (hombro y brazo 5 cm más arriba):

- el hombro de la prenda sube de y = 0,760 a 0,783 y el codo pasa de
  (−0,19; 0,457) a (−0,154; 0,479), con la manga del brazo desplazada 0,052;
- codo doblado hasta apuntar a la cámara (90°): el antebrazo de la manga se
  mueve 0,226 y la manga del brazo sólo 0,021, con la articulación del codo
  quieta en (−0,19; 0,457; 0).

#### Levantar los brazos

El deslizador de prueba se paraba a 100° y sólo repintaba si el navegador
daba fotogramas: con la página sin composición (`document.hidden` en falso pero
0 fps medidos) mover el control no cambiaba nada en pantalla, así que parecía
que la prenda no levantaba los brazos. Ahora el pintado vive en una función que
llaman tanto el bucle como los controles, y el recorrido llega a 150°.

Al subir el brazo, la manga acompaña (el punto medio de la manga izquierda se
desplaza 0,153 / 0,292 / 0,377 unidades con el brazo a 45° / 90° / 135°), pero
la costura del hombro —donde la manga nace pegada al torso— se estira: las
aristas de 2 mm que cruzan ese borde pasan de 1,0× a 6,0× de mediana y 21,8× en
el percentil 90, porque a un lado mandan los huesos del brazo y al otro los del
torso. Ensanchar la mezcla de pesos en esa zona (de 2 a 7,5 cm, sólo por encima
del codo) baja el estiramiento de 6,5× a 6,0× de mediana y de 22,9× a 21,8× en
el p90. También probé una rampa que atenúa el peso del brazo sobre el hombro:
empeoró (7,7× de mediana), así que se retiró.

Queda como límite: con skinning lineal sobre una malla soldada, el hombro se
arruga en vez de generar tela. Para que subir el brazo se vea limpio hace falta
geometría en la sisa (malla preparada en Blender) o un hueso de hombro con
volumen, no sólo pesos.

#### Ladeo lateral

El giro vertical de la malla (`rotation.y`) y el eje caderas→hombros que usan
los huesos del torso no contienen la inclinación de la línea de hombros: si la
persona sube un hombro o se echa a un lado, la sudadera se quedaba recta.

Ahora el pecho gira sobre el eje que mira a la cámara con el ángulo de la línea
de hombros, medido en el espacio de la prenda (el yaw ya está descontado). La
pelvis no gira, así el bajo se queda plano, que es lo que hace un torso real.
Medido: hombros inclinados 20° → la línea de hombros de la prenda pasa de 0,0°
a 20,0° (el hombro derecho sube de 0,760 a 0,809 y el izquierdo baja de 0,760 a
0,679); inclinados 35° → 25,0°, que es el tope. El bajo no se mueve (8,6° →
8,9°, el mismo ruido de medición que en reposo).

Se suaviza con la misma EMA de 0,25 y se congela cuando la línea de hombros
queda casi vertical en pantalla (perfil), donde el ángulo deja de ser fiable.

En reposo los huesos valen la identidad: medido, el torso se queda en 0,000 y
las mangas en 0,016–0,058 (la manga de reposo cae 8,5° inclinada hacia dentro y
el brazo sintético cae recto). Sigue siendo skinning lineal con 13 huesos: no
hay huesos por dedo ni simulación de tela, y las caderas siguen giráindose hacia
abajo aunque la prenda sea una sudadera (el bajo se mueve 0,18 incluso en
reposo, comportamiento anterior a este cambio).

---

### Fase 3 — Probador AR "espejo" (10–14 h)

Verse la prenda puesta en tiempo real con la cámara frontal. Es lo que más se
parece a "realidad aumentada" para el usuario y no depende de WebXR, así que
funciona también en iPhone.

- [x] **`ar/espejo.js`**:
      - `VRAR.camara.abrir({ facing: 'user' })` → `<video>` de fondo; el botón
        de cambio de cámara usa `VRAR.camara.cambiar()` y el espejo se activa
        solo en la frontal (la trasera no se dibuja invertida).
      - Pose con **MediaPipe Tasks Vision** (`PoseLandmarker`, CDN + WASM) para
        anclar hombros/cadera/cabeza/tobillo según la categoría.
      - **Anclaje por cara** (gafas, sombrero, joyas): se usan los ojos
        (landmarks 2 y 5) y las orejas (7 y 8) en vez de los hombros, con la
        escala derivada de la distancia interpupilar (≈63 mm; una montura mide
        ≈140 mm, de ahí el factor 2,2). Antes las gafas se dibujaban con el
        ancho de hombros y a una altura fija (20 % del lienzo).
      - **Sin cara no se inventa nada:** si la visibilidad de los ojos baja de
        0,5 (pelo, perfil, fuera de cuadro) la prenda no se dibuja y el panel
        pide ponerse de frente.
      - **Recorte por alfa:** al cargar el PNG se calcula su caja visible y se
        dibuja solo esa parte. Así el tamaño depende de la montura real y no
        del margen transparente que traiga el archivo.
      - **Proyección con `object-cover`:** el vídeo escala y recorta para llenar
        la pantalla, así que los landmarks se reproyectan con esa misma escala
        y desplazamiento. Mapearlos como si el vídeo se estirara al lienzo
        desplazaba la prenda en paneles verticales. La captura usa la misma
        transformación al componer el PNG.
      - **Desvío consciente:** la prenda se superpone como **PNG** (las fotos del
        catálogo tienen fondo transparente), no como `.glb` sobre una máscara.
        Se evita el coste y el riesgo de la segmentación en v1; el resultado no
        tiene oclusión del cuerpo, que queda como mejora posterior.
      - Anclaje por caja + dos sliders (tamaño/altura) para corregir a mano.
- [x] **Botón "Probar en cámara"** en la tarjeta y en el probador existente
      (junto a `tryonTabPhoto`, como tercera pestaña "En vivo").
- [x] **Captura y compartir**: `canvas.toBlob()` → descarga / `navigator.share`.
- [x] **Sin cámara o permiso denegado** → cae a la pestaña Foto actual
      (`POST /api/ai/tryon`), sin callejón sin salida.

**Riesgo:** rendimiento en móviles de gama media. Presupuesto: 30 fps con
`ImageSegmenter` en `GPU` delegate y render a 720p; si no llega, bajar a 480p y
avisar. Medir antes de prometer.

**Criterio de aceptación:** en iPhone y Android, la prenda sigue los hombros al
moverse sin temblar de forma notoria, y la captura sale con la prenda compuesta.

---

### Fase 4 — Cierre: medición, accesibilidad y demo (4–6 h)

- [x] **Analítica**: `ar_open` / `ar_qr` / `ar_place` / `ar_session_start` /
      `ar_tryon_live` / `ar_capture` / `ar_share`, con `sku` y `modo`, vía
      `POST /api/vr/ar/evento` (queda en el log del servidor).
- [x] **Accesibilidad**: botón con `aria-label` y `aria-hidden` cuando no
      aplica, diálogos con `role="dialog"` + `aria-modal`, cierre con `Escape` y
      foco al botón de cerrar. La retícula es estática (no hay movimiento que
      reducir).
- [ ] **Guion de demo** (3 min) para la defensa: ficha → Ver en AR → colocar →
      girar → probador en vivo → captura. Pendiente de pasar al
      `Guia_Demostracion_6_Puntos_Examen_Parcial_VivaModa.docx` (el flujo ya está
      descrito en la matriz de pruebas).
- [x] **Matriz de pruebas** documentada en
      [AR-MATRIZ-DE-PRUEBAS.md](AR-MATRIZ-DE-PRUEBAS.md): Android+ARCore, iPhone
      Quick Look, Android sin ARCore, iPhone sin cámara, escritorio.

---

### Fase 5 — Espejo de medidas (medición antropométrica con la cámara)

Apartado nuevo del probador: mide **busto, cintura, cadera y hombros en cm**, más
un **volumen aproximado del tronco**, usando la misma cámara y el mismo tipo de
modelo que el espejo, pero con la escala resuelta.

- [x] **`ar/medidas.js`**:
      - `VRAR.camara` + `PoseLandmarker` **full** con
        `outputSegmentationMasks: true` (el `lite` del espejo desplaza caderas y
        silueta justo donde se mide).
      - **Cambio de cámara** en la cabecera: frontal para medirte tú, trasera
        para que te mida otra persona.
      - **Reintento de permiso**: un `NotAllowedError` no cierra el panel; deja
        el motivo escrito y convierte el botón en «Reintentar cámara».
      - **Escala**: la persona declara su estatura; la máscara da su altura en
        píxeles (coronilla→pies) y de ahí sale `px/cm`.
      - **Líneas anatómicas**: busto al 35 % y cintura al 69 % del tramo
        hombro→cadera; cadera un 5 % por debajo de la referencia ósea.
      - **Anchos**: mediana del ancho de la silueta en una banda de ±1,2 % de la
        altura (menos ruido de borde que una sola fila).
      - **Contornos**: cada sección se modela como elipse con una relación
        profundidad/ancho por zona (0,72 busto · 0,74 cintura · 0,78 cadera) y
        perímetro de Ramanujan. Es una **aproximación**, no una medida de sastre.
      - **Volumen**: suma de troncos de cono entre las cuatro secciones → litros
        del tronco (sin cabeza ni extremidades).
      - **Rechazo activo** (no mide si no se puede medir): cabeza o pies fuera de
        cuadro, persona demasiado lejos, de lado, brazos pegados al cuerpo
        (fusionan la silueta e inflan cintura/cadera) o anchos imposibles.
      - **Calibración opcional**: si el cliente escribe su cintura real con cinta,
        se corrige la escala de todo el conjunto (es el error dominante).
      - **Confianza** 0–0,92 según visibilidad de hombros/caderas, encuadre,
        separación de brazos, número de lecturas y estabilidad (dispersión).
- [x] **Persistencia**: `user_measurements` (migración `005`) vía
      `POST /api/vr/medidas`. Sin sesión no se guarda en servidor: el dato queda
      en el dispositivo y la respuesta es `guardado: false` (medirse no exige
      registro). `GET /api/vr/medidas` devuelve la última, con
      `Cache-Control: private, no-store` y filtrada por `user_id`.
- [x] **Enlace con lo que ya existía**: tras guardar se llama a
      `POST /api/ai/size` para sugerir talla; las medidas sirven además a
      `classifyBodyShape()` (perfil de silueta del estilista).
- [x] **Pestaña «Medidas (AR)»** en el probador de la tienda VR, junto a
      «En vivo».

**Riesgos:** el ancho frontal no determina el perímetro (de ahí las constantes de
profundidad); la ropa holgada y los brazos pegados son la primera causa de error;
una sola vista no permite volumen real (haría falta malla 3D o segunda vista).

**Criterio de aceptación:** con cuerpo entero en cuadro y estatura declarada, las
tres cifras quedan dentro de ±6 cm de la cinta métrica en 5 de 7 personas, y con
la cintura real como referencia dentro de ±4 cm.

---

### Fase 6 — Vitrina AR: piezas fijas sobre una plataforma

El probador pone la prenda encima de la persona; esta página hace lo contrario:
con la cámara ya activa, deja **cinco piezas del catálogo apoyadas en una
plataforma** para verlas enteras, una a una, y consultar su ficha sin salir de la
vista de cámara.

- [x] **`backend/public/ar-vitrina.html`** (página suelta, mismo trío que el
      probador: Tailwind por CDN, `three@0.128.0` y `GLTFLoader` de
      `examples/js`; sin bundler).
- [x] **Piezas**: `camiseta.glb`, `zapatos.glb`, `gafas-sol.glb` y `bolso.glb`
      (Poly Pizza, CC BY 4.0) más `HOOD+UP+.glb` (sudadera con capucha, aportada
      al proyecto sin licencia declarada), cada una con el SKU real del catálogo
      (`VM-CAB-8850`, `VM-DAM-SH39598728`, `VM-DAM-SH36041801`,
      `VM-DAM-SH41122801`, `VM-CAB-SH39952822`). La sudadera no trae materiales
      ni texturas en el archivo, así que se dibuja con el material blanco por
      defecto de three.js y su ficha no atribuye autor.
- [x] **Acceso desde la tienda**: las prendas con modelo 3D llevan un botón
      «Ver en AR» —en la tarjeta del catálogo y en la ficha de producto— que abre
      `ar-vitrina.html?pieza=<id>` con esa pieza ya seleccionada. El mapa
      SKU → pieza vive en `common.js` (`VM.arDeSku`) para que las tarjetas y la
      ficha pregunten lo mismo; una prenda sin malla no muestra el botón, y así
      no se promete una experiencia que no existe.
- [x] **Plataforma**: cilindro de 1,02 de radio con aro rosa de marca y una
      sombra radial pintada en un `CanvasTexture`. El pivote de la pieza gira
      sobre la cara superior (y = 0), así que la base del objeto siempre queda
      apoyada.
- [x] **Encaje genérico** (`encajar()`): caja envolvente → se escala a 1,15 en su
      dimensión mayor, se centra en horizontal y se apoya en y = 0. Los cinco
      modelos vienen con escalas incompatibles (la camiseta mide 5,4× la altura
      del bolso) y así se ven del mismo tamaño. La normalización se guarda en
      `userData.vmEncajado` para no acumular escalas al cambiar de pieza.  - [x] **Una a una**: selector inferior con las cinco piezas (y teclas 1–5).
      Los modelos se cargan en caché al elegirlos, así que volver a uno ya visto
      es instantáneo.
- [x] **Interacción**: arrastre con puntero (yaw libre, cabeceo limitado a
      ±0,5 rad), rueda y botones ＋/− para acercar, botón ⏸ para el giro
      automático lento, y flechas del teclado.
- [x] **Datos al costado**: botón «🏷️ Datos del producto» junto al selector que
      abre una ficha con **tipo de tela** (`details.composition`), **cómo
      lavarla y cuidarla** (`details.care`), calce y origen, traídos de
      `GET /api/products/:sku`. Si el catálogo no responde, la ficha lo dice en
      vez de inventar datos.
- [x] **Cámara**: `getUserMedia` con espejo como fondo; si se deniega, se explica
      el motivo y el botón pasa a «Reintentar». Sin cámara la plataforma se ve
      igual sobre un degradado de estudio, así que la página no queda en blanco.
- [x] **Enlace**: el probador (`ar-cuerpo.html`) lleva a la vitrina desde su
      cabecera, y la vitrina vuelve al probador.
- [x] **Prenda desde la bolsa**: el probador lee el carrito —`GET /api/cart` con
      sesión de cliente, `vm_cart_guest` si no— y ofrece en un selector las
      prendas que llevan mangas (camiseta y sudadera, una opción por SKU con su
      talla). Zapatos, gafas y bolso se derivan a la vitrina porque el esqueleto
      es de torso y mangas. Con la bolsa vacía prueba la sudadera de ejemplo, y
      `?sku=` o `?pieza=` entran directo a una prenda.

**Riesgos:** la plataforma está fija a la pantalla, no anclada a la mesa real
(no hay seguimiento de plano: eso pediría WebXR o hit-test); por eso el texto
pide poner la cámara «a la altura de la mesa». Los modelos son de malla simple:
se ven enteros y giran, pero no simulan tela.

**Criterio de aceptación:** con la cámara concedida, las cinco piezas se ven
completas sobre el disco, se cambia entre ellas sin recargar y la ficha muestra
tela y cuidado reales de cada SKU.

---

## 4. Archivos nuevos y tocados

```
backend/public/js/pages/vr-store/ar/
  capacidades.js     detección + analítica (nuevo)
  camara.js          permisos, cadena de restricciones y cambio (nuevo)
  cuerpo.js          identificación y orientación del cuerpo (nuevo)
  prenda.js          esqueleto y deformación de prendas GLB (nuevo)
  quicklook.js       USDZ + Scene Viewer + QR (nuevo)
  ui.js              botón de la tarjeta + hoja ?ar=<sku> (nuevo)
  sesion.js          WebXR immersive-ar + hit-test (nuevo)
  espejo.js          cámara + pose + captura (nuevo)
  medidas.js         espejo de medidas: silueta → cm (nuevo)

backend/public/js/pages/vr-store/interaccion.js   botón en la tarjeta
backend/public/js/pages/vr-store/core.js          pausa del render mientras dura la RA
backend/public/js/pages/vr-store/probador.js      pestaña "En vivo"
backend/src/routes/vr.js                          GET /api/vr/ar/:sku, /qr.png, /evento, /medidas
backend/src/schemas/vr.js                         validación zod de las medidas
backend/db/migrations/005_user_measurements.sql   tabla user_measurements
backend/src/config.js                             HTTPS_CERT / HTTPS_KEY
backend/src/server.js                             MIME .usdz, HTTPS opcional
backend/tools/modelos3d/generar_modelos.py        export USDZ opcional (--usdz)
backend/public/models/generated/*.usdz            artefactos (pendientes de Blender con USD)
backend/public/ar-vitrina.html                     vitrina AR: 5 piezas sobre plataforma
../frontends/tienda-vr/code.html                  <script> de los módulos ar/* + botón

No hizo falta `estilos.css` (todo va en estilos inline como el resto de la
tienda) ni `medidas.json` (las medidas reales ya están en `index.json`).
```

Verificación y limitaciones: [AR-MATRIZ-DE-PRUEBAS.md](AR-MATRIZ-DE-PRUEBAS.md).

## 5. Orden de trabajo sugerido (5 sesiones)

| Sesión | Entregable | Verificación |
|---|---|---|
| 1 | Fase 0 completa | detección correcta en 3 dispositivos |
| 2 | Fase 1 (USDZ + botón + QR) | Quick Look real en iPhone |
| 3 | Fase 2 con cubo de prueba | retícula estable, colocación fiable |
| 4 | Fase 2 con prendas + escala real | medida comprobada con cinta |
| 5 | Fase 3 espejo + captura | 30 fps en gama media |
| 6 | Fase 5 espejo de medidas | ±6 cm contra cinta en 7 personas |

## 6. Lo que hay que decidir antes de la sesión 3

1. **¿Qué se coloca en RA?** ¿Solo el producto suelto, o la prenda puesta en un
   maniquí? El maniquí es más vendedor pero pesa 5–10× más.
2. **¿La RA sustituye al probador IA o convive?** Recomendación: conviven, porque
   el probador IA da resultado fotorrealista y la RA da interactividad.
3. **¿Se modela ropa con simulación de tela?** Fuera de alcance: requiere
   cloth sim por prenda (Houdini/Marvelous) y multiplica el peso. Las prendas
   rígidas ya venden la idea en demo.

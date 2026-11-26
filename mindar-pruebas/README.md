# Banco de pruebas · MindAR

Carpeta aparte para probar [MindAR](https://hiukim.github.io/mind-ar-js-doc/) sin tocar
la lente AR de la tienda ni el backend. Nada de aquí se sirve desde `backend/`.

## Arrancar

```bash
cd "proyecto 1/mindar-pruebas"
node servidor.js            # http://localhost:3300
PORT=3400 node servidor.js  # otro puerto
```

Sin dependencias: sólo Node y el navegador. Abre siempre por `http://localhost:…`:
`getUserMedia` no funciona desde `file://`.

## Si no arranca la cámara

La prueba de cuerpo pide el stream con un corte de **6 s**: si el navegador no
contesta (permiso bloqueado o contenedor incrustado que no responde al aviso), en
vez de quedarse colgada dice qué origen está bloqueado y deja reintentar sin
recargar. Además, si `LIVE_STREAM` no llama ni una vez al callback en 4 s, pasa
solo a modo `VIDEO` y sondea cuadro a cuadro con el mismo detector; si responde
(con o sin cuerpo delante) se queda en `LIVE_STREAM`.

Las dos páginas consultan el permiso antes de pedir el stream, así que dicen al
instante qué pasa en vez de quedarse en «preparando»:

- **«La cámara está bloqueada para este sitio»** — el navegador tiene el permiso en
  `denied`. Ábrelo en el candado de la barra de direcciones, ponlo en permitir y
  recarga. Con el permiso denegado `getUserMedia` no rechaza, se cuelga.
  Ojo: el permiso se guarda **por origen**. `localhost:3300` y `localhost:3301`
  (o `127.0.0.1`) son sitios distintos para el navegador; permitir uno no permite
  el otro. Si aparece denegado en un puerto nuevo sin haberlo negado nunca, es que
  el navegador tiene la cámara bloqueada de forma global.
- **«La cámara está ocupada por otro programa o pestaña»** — pasa con las webcams
  UVC, que admiten un solo cliente. Cierra Zoom, Meet o la pestaña que la tenga.

La página suelta el stream al salir (`pagehide`) para no dejar la cámara pillada.

## Qué hay

| Ruta | Prueba | Necesita |
| --- | --- | --- |
| `/` | Portada con las dos pruebas y la lista de qué medir | — |
| `/rostro/` | Face tracking con un par de gafas de three.js sobre el puente de la nariz | Cámara |
| `/imagen/` | Image tracking sobre una tarjeta; admite tu propio `.mind` | Cámara y una tarjeta a la vista |
| `/cuerpo/` | Camiseta con textura UV, anclas múltiples, malla de huesos y oclusor de brazos | Cámara, o «Probar sin cámara» |

`rostro/` trae controles para mover y escalar el objeto sin recargar, y una casilla
para ver la malla facial que está usando el modelo. `imagen/` viene apuntando a la
tarjeta pública de ejemplo y acepta arrastrar tu `.mind` compilado, o
`?mind=../targets/mis-objetivos.mind`.

## La prueba de cuerpo no es MindAR

MindAR sólo trae dos módulos: **rostro** e **imagen**. No hay seguimiento de cuerpo,
así que `/cuerpo/` usa **MediaPipe PoseLandmarker** (33 puntos, el mismo modelo y la
misma versión que `ar-lens/`) y dibuja con three.js encima del vídeo. Ahí están los
tres ejemplos que se pidieron:

- **Textura UV** — una malla de 12 × 16 quads entre hombros y caderas cuyas UV no se
  mueven; la textura (una camiseta con estampado dibujada en un canvas) se deforma
  con el cuerpo porque lo que cambian son los vértices.
- **Anclas múltiples** — sombrero en la nariz, hombreras en los hombros, pulseras en
  las muñecas y tobillos en los tobillos: siete objetos a la vez, cada uno con su
  punto y su visibilidad.
- **Oclusión** — cápsulas de los cuatro segmentos de brazo que sólo escriben
  profundidad (`colorWrite: false`). La medalla flota detrás: si el brazo pasa por
  delante, desaparece.

Los tres se pueden apagar por separado en el panel, y «Probar sin cámara» dibuja una
pose sintética para revisar la escena sin permiso de cámara.

El cuerpo de perfil lo rompía la escala: salía del **ancho de hombros proyectado**,
que se desploma al girar (de perfil los dos hombros caen casi en la misma vertical).
Ahora la unidad de cuerpo es `max(ancho de hombros, 0.9 × largo del torso)`, con el
largo del torso medido entre hombro medio y cadera media, que no depende del giro.
Además cada punto aporta su `z` del modelo, y esa profundidad ordena los brazos y
las piernas: el lado cercano pasa por delante de la camiseta y el lejano queda
detrás. `giroCuerpo` (1 de frente, 0,55 de perfil) estrecha el torso para que no
parezca un cartón girado. El botón **«Pose de perfil»** prueba ese caso sin cámara.

Medido sobre `cuerpo/prueba.mp4` (30 cuadros alrededor del segundo 30, la persona
girándose): el ancho de hombros proyectado baja hasta **5 px**, así que la escala
antigua habría encogido la escena a esa medida; con el torso como respaldo la
escala se queda entre **66 y 237 px**. En la pose sintética de perfil, 14 px de
hombros frente a 152 px de torso dan una escala de 137 px (antes, 14).

La **malla densa** es una superficie continua con topología fija, como la malla facial
de MindAR: 15 tubos de sección elíptica (torso, cuello, cabeza y tres por extremidad)
que dan **650 vértices y 1.008 triángulos** con sus UV. Se recalcula cada cuadro con
los puntos ya filtrados, así que hereda el suavizado y la histéresis. Tres aspectos:
piel (sombreada), textura UV y alambre.

La profundidad de cada tubo no sale de la z de MediaPipe, que es ruidosa, sino del
**mapa de Depth Anything V2** que ya usa la lente: 192 px, ~350 ms por mapa, tres mapas
por segundo, muestreado en el centro de cada parte y suavizado. Mientras no hay mapa
fresco se usa la z de los 33 puntos. Con eso el cuerpo tiene volumen y un perfil se
ordena solo: el brazo cercano pasa por delante de la camiseta y el lejano queda detrás.

El **relieve** va por vértice, no por parte: la cara de cada tubo que mira a la
cámara toma la profundidad del mapa en *su* píxel, así que la superficie se adelanta
donde el cuerpo se adelanta (pecho, tripa, hombro) y se hunde donde se hunde, en vez
de ser un tubo de radio fijo. Se suaviza en el tiempo (el mapa llega a 3 mapas/s) y se
acota a un tercio de la unidad de cuerpo hacia delante y algo menos hacia atrás. La
camiseta hace lo mismo punto a punto. Como la geometría no traía normales, ahora se
calculan cada cuadro (`computeVertexNormals`): sin ellas el material estándar no puede
sombrear el relieve y el volumen no se vería. El HUD lo resume en `relieve ±N px` y
se consulta con `prueba.relieve()` (`medio`, `maximo`, `vertices`).

El mismo mapa sirve de **oclusor real**: cada fragmento de la malla y de la camiseta
compara la profundidad del mapa en su píxel con la de su propio tubo —las dos en la
unidad 0..1 del mapa, así que no hay que calibrar metros— y se descarta si lo real
está más cerca. Con eso una mano, una silla o una botella que pasen por delante tapan
la prenda en vez de quedar detrás de ella. Se enciende y apaga con «oclusión real» y
el umbral se ajusta desde la consola con `prueba.oclusionReal.umbral(0.06)`: subirlo
tapa menos, bajarlo recorta de más en los bordes.

`modelos/depth-dav2-192.onnx` es un enlace al ONNX int8 de `ar-lens/modelos/`
(`depth-oclusion-int8.onnx`, 27 MB, no se versiona). Antes se creía que la variante
int8 no servía en el navegador porque contiene `ConvInteger`; se comprobó con
onnxruntime-web 1.20.1 que el backend WASM sí ejecuta ese nodo, así que la lente y
este banco usan ya el modelo ligero. El archivo mantiene su nombre por compatibilidad
con `cuerpo/profundo.js`.

> Una pestaña en segundo plano congela `requestAnimationFrame`, así que el vídeo se
> pausa y la escena deja de actualizarse. Para medir hay un gancho de consola:
> `prueba.cuadro()` dibuja y actualiza un cuadro a mano.

También acepta un vídeo grabado, que es la forma de medir el rastreo real sin cámara:

- «Cargar vídeo» con el selector de archivos, o
- `http://localhost:3300/cuerpo/?video=prueba.mp4` si el clip está en `cuerpo/`.

El vídeo se reproduce en bucle y el detector corre sobre él igual que sobre la cámara.
En `cuerpo/prueba.mp4` hay un enlace (no una copia) a un clip del proyecto; está en
`.gitignore` porque pesa 165 MB.

## Estabilidad del seguimiento

`/cuerpo/` no se queda en «detectar y dibujar»; lleva cinco cosas para que el
seguimiento aguante en tiempo real:

| Pieza | Qué hace |
| --- | --- |
| `LIVE_STREAM` con la cámara | MediaPipe procesa por su cuenta y descarta los cuadros atrasados: no bloquea el dibujo. Con un archivo se usa `VIDEO`, que sí procesa todos los fotogramas en orden. Ojo: en `tasks-vision` 0.10.14 no existe `detectForStream` y la opción `resultCallback` no se lee; el callback va en cada `detectForVideo(video, sello, callback)` |
| Filtro **One Euro** por punto | Suaviza mucho cuando el punto está quieto y poco cuando se mueve. Se puede apagar con la casilla «suavizado temporal» para comparar |
| Histéresis + aguante | Un punto entra con visibilidad ≥ 0,5, sale con < 0,3 y sobrevive 300 ms perdido, así no parpadean las anclas |
| Escala por mediana | El ancho de hombros sale de la mediana de los últimos 12 cuadros: la camiseta y las anclas dejan de «respirar» |
| Cámara y render | `frameRate: { ideal: 30, max: 60 }`, buffer de la camiseta en `DynamicDrawUsage` y sin recalcular su esfera envolvente cada cuadro |

El HUD muestra **±px**: es el temblor del hombro, medido como la desviación típica de
la segunda diferencia de su posición, de forma que el movimiento de la persona no
cuenta. Con el mismo clip (720 × 1600, 47 fps): **±21 px sin filtro** y **±0,1–0,2 px
con filtro**, mientras el hombro sigue recorriendo 114 px en 1,4 s de movimiento real.
Los parámetros del filtro son `minCutoff = 3`, `beta = 0,12`, `dCutoff = 1`; subir
`minCutoff` quita retardo y bajarlo quita temblor.

## Versiones y por qué

- **mind-ar 1.2.5** (última publicada), cargado desde jsDelivr como módulo ES.
- **three 0.160.0** desde unpkg por `importmap`. MindAR dejó de traer su propia copia
  desde la 1.2.0 y **exige three ≥ r137**, así que aquí no vale el `r128` clásico
  que usan `frontends/*/code.html` y `ar-lens/`. Ese es el motivo principal de que
  esta carpeta esté separada: convivir con las dos versiones obliga a aislar la escena.
- Sin bundler y sin `npm install`: importmap y tres archivos estáticos.

## Compilar tus propias imágenes

MindAR no rastrea PNG/JPG directamente: necesita un `.mind` con los descriptores.

1. Abre el compilador oficial: <https://hiukim.github.io/mind-ar-js-doc/tools/compile>.
2. Sube las imágenes (funcionan mejor con mucho contraste, sin transparencias y
   con al menos 600 px de lado). Cada imagen es un objetivo y su índice es el que
   usa `addAnchor(0)`, `addAnchor(1)`…
3. Descarga `targets.mind`, guárdalo en `mindar-pruebas/targets/` y ábrelo con
   `http://localhost:3300/imagen/?mind=../targets/targets.mind`, o cárgalo con el
   botón «Cargar .mind».

## Probar en el móvil

El teléfono no puede abrir `localhost` de tu portátil, y por la red local `http://`
no da permiso de cámara. Opciones: un túnel HTTPS
(`cloudflared tunnel --url http://localhost:3300`) o publicarla en cualquier hosting
con HTTPS. `HOST=0.0.0.0 node servidor.js` sirve para diagnosticar, pero la cámara
seguirá bloqueada por contexto inseguro.

## Por qué no se integra en la tienda

- La tienda carga three `r128` como script clásico; MindAR pide módulos ES y
  three ≥ r137.
- La CSP de `backend/src/middleware/security.js` fija los orígenes de script
  permitidos; añadir MindAR implica sumar su CDN y el de three.
- La lente actual ya resuelve cara y cuerpo con MediaPipe sobre el mismo vídeo,
  sin cargar un segundo detector. MindAR sólo aportaría algo distinto si se
  quisiera rastrear una **imagen impresa** (catálogo, escaparate, póster).

## Limitaciones conocidas

- MindAR 1.2.5 todavía escribe `renderer.outputEncoding`, retirado en three r152:
  la consola muestra un aviso (`Property .outputEncoding has been removed`) y el
  render sigue funcionando. Es del bundle, no de estas páginas.
- iOS Safari: el vídeo necesita un gesto del usuario; por eso la cámara sólo
  arranca al pulsar el botón.
- Con poca luz o perfil, el rostro se pierde; las gafas se quedan en la última
  pose hasta que vuelve a detectarlo.
- El `.mind` cargado desde un archivo se libera al recargar; no se guarda.

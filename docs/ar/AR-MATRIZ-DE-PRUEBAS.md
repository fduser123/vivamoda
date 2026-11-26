# Matriz de pruebas — Realidad Aumentada

Acompaña a [PLAN-REALIDAD-AUMENTADA.md](PLAN-REALIDAD-AUMENTADA.md). Aquí está
qué se probó, **cómo** y qué queda pendiente de un dispositivo real. Lo que está
en «verificado» se comprobó en esta máquina el 19/10/2026; lo demás es criterio
de aceptación, no resultado.

## 1. Preparar un móvil para probar

WebXR y la cámara exigen **contexto seguro**. Hay dos caminos y ninguno requiere
cambiar el código:

```bash
# A) Android por USB, sin certificados (localhost cuenta como seguro)
adb reverse tcp:3000 tcp:3000
# abrir en Chrome Android: http://localhost:3000/tienda-virtual-realidad

# B) Cualquier móvil de la red, con HTTPS (mkcert)
cd backend
mkcert -install
mkcert -cert-file cert.pem -key-file key.pem 192.168.1.50 localhost
HTTPS_CERT=cert.pem HTTPS_KEY=key.pem npm start
# abrir https://192.168.1.50:3000/tienda-virtual-realidad
```

Sin HTTPS, `navigator.xr` no existe y la tienda muestra el QR en vez de prometer
una sesión que el navegador va a rechazar.

## 2. Matriz por dispositivo

| Dispositivo | Detección esperada (`capacidades.js`) | Acción del botón | Qué debe pasar |
|---|---|---|---|
| Android + Chrome + ARCore | `webxr` | «Colocar en mi espacio» | Sesión inmersiva: retícula en el suelo, tocar coloca, botones giran/escalan, ✕ vuelve a la tienda sin recargar |
| Android sin ARCore / sin Chrome | `sceneviewer` | «Ver en tu espacio» | Se abre Scene Viewer con el `.glb`; si falta ARCore, cae a la ficha (`browser_fallback_url`) |
| iPhone / iPad (Safari) | `quicklook` | «Ver en mi espacio» | AR Quick Look ancla el `.usdz` a escala 1:1. **Solo si el SKU tiene `.usdz`**; si no, el botón no aparece |
| Escritorio (Chrome/Firefox/Safari) | `visor` | «Ver en AR (QR)» | Modal con QR de `?ar=<sku>`; al escanearlo se abre la hoja de RA en el móvil |
| Cualquiera por `http://` no-localhost | `visor` (`motivo: contexto-inseguro`) | «Ver en AR (QR)» | Aviso de que hace falta https en la hoja del QR |
| Prenda sin `.glb` en `index.json` | — | El botón no se muestra | Ni se anuncia RA de lo que no tiene modelo |

## 3. Casos funcionales

### 3.1 Servidor y modelo

- [x] `GET /api/vr/ar/:sku` devuelve `glb`, `usdz`, `medidas` y `disponible`.
- [x] SKU inexistente → `404` con `code: SKU_NOT_FOUND`.
- [x] `GET /api/vr/ar/:sku/qr.png` → `image/png` 480×480 con la URL de la ficha.
- [x] `.glb` se sirve como `model/gltf-binary`, con `Access-Control-Allow-Origin: *`.
- [ ] `.usdz` se sirve como `model/vnd.usdz+zip` (el MIME está configurado; falta
      un `.usdz` real, ver limitaciones).
- [x] `POST /api/vr/ar/evento` acepta el beacon y responde `204`
      (`sendBeacon` manda `text/plain`, así que el cuerpo puede llegar vacío: no
      se usa para nada crítico).

### 3.2 Tarjeta de producto (escritorio, verificado)

- [x] Al abrir una prenda con modelo aparece «Ver en AR (QR)» con
      `aria-label="<prenda> · Ver en AR (QR)"`.
- [x] Al abrir una prenda sin modelo el botón queda `hidden` + `aria-hidden`.
- [x] Clic → modal «Ver en tu espacio» con QR cargado (naturalWidth 480) y URL
      `…/tienda-virtual-realidad?ar=<sku>`.
- [x] Cerrar con ✕, con clic en el fondo y con `Escape`.
- [x] `?ar=<sku>` abre la hoja con nombre, etiqueta y explicación del modo;
      en escritorio avisa de que hay que abrirlo en el móvil.

### 3.3 WebXR (Android + ARCore)

- [ ] La sesión se pide en el mismo gesto del clic (si se espera al `.glb`,
      Chrome devuelve `NotAllowedError`).
- [ ] La retícula se pega al suelo y desaparece al colocar.
- [ ] La prenda apoya en el suelo y mira a la persona.
- [ ] Botones ⟲ ⟳ − + y «Centrar» funcionan; ✕ termina la sesión.
- [ ] Al salir, la tienda vuelve a renderizar (`VRStore.pausado = false`) y
      responde a los controles sin recargar.
- [ ] Cámara denegada → toast «Permiso de cámara denegado», sin pantalla negra.

### 3.4 Probador en vivo (`espejo.js`)

- [x] La pestaña «En vivo (AR)» del probador muestra el nombre de la prenda.
- [x] Pulsar «Abrir cámara» cierra el probador 3D y abre el espejo.
- [x] El detector de pose de MediaPipe carga desde CDN y arranca el grafo.
- [x] Con la webcam de esta máquina detecta la postura y el estado pasa a
      «Coloca la prenda con los controles».
- [x] Cerrar libera la cámara (`srcObject = null`) y detiene los tracks.
- [x] Permiso denegado (simulado con `NotAllowedError`) → toast y **vuelta al
      probador en la pestaña Foto**, sin callejón sin salida.
- [x] El botón «Cambiar de cámara» usa `VRAR.camara.cambiar()`: con un stream
      sintético pasa a `environment` con `espejo: false` y vuelve a `user`.
- [x] **Gafas (`VM-ACC-EXT155`, PNG transparente)**: con la cámara real se
      dibujan sobre la línea de los ojos, centradas (cx ≈ 0,40 del lienzo) y
      con la inclinación de los ojos; el estado pasa a «Gafas colocadas».
- [x] El anclaje lee el tipo del **nombre** del producto, porque la `category`
      del catálogo es «Accesorios» para todas las gafas.
- [x] Con los ojos ocultos o la cara de perfil (`visibility < 0,5`) no se pinta
      la montura: el panel pide ponerse de frente.
- [ ] Revisar a ojo, con una persona real en cuadro, que la montura queda sobre
      las pupilas y no un poco alta/baja; el factor 2,2 y el deslizador de
      tamaño son los mandos para corregirlo.
- [ ] En un móvil real con el cuerpo entero en cuadro, la prenda sigue los
      hombros al moverse. (En la webcam de escritorio solo entra la cara: el
      anclaje se calcula, pero la prenda queda fuera del encuadre.)
- [ ] «Capturar» descarga/comparte un PNG con la prenda compuesta.

### 3.5 Espejo de medidas (`medidas.js`)

- [x] La pestaña «Medidas (AR)» aparece en el probador y abre el espejo.
- [x] El módulo se registra (`VRAR.medidas.abrir` existe) sin errores de consola.
- [x] `POST /api/vr/medidas` sin sesión → `200 {guardado:false, motivo:'anonimo'}`
      (el dato se queda en el dispositivo).
- [x] `POST` con sesión → `201`, fila en `user_measurements`.
- [x] `GET` con sesión devuelve la última y el compañero de otro usuario no la ve.
- [x] `Cache-Control: private, no-store` en la lectura.
- [x] Cuerpo inválido (`height: 10`, `confidence: 5`) → `400 VALIDACION`; los
      campos desconocidos se descartan.
- [x] Permiso de cámara denegado → el panel **no se cierra**, muestra el motivo y
      deja la calculadora de tallas disponible.
- [ ] Medir con cuerpo entero en un móvil real y comparar con cinta métrica
      (busto, cintura, cadera). Sin dispositivo con cámara en esta máquina.
- [ ] Repetibilidad: dos mediciones seguidas deben diferir < 2 cm.
- [ ] Con brazos pegados al cuerpo, la app debe **rechazar** la medición
      (`brazos-pegados`), no devolver una cifra inflada.

### 3.6d Detección de torso sin caderas (`cuerpo.js`, `/ar-torso-test.html`)

- [x] Antes: hombros y caderas obligatorios → con las caderas fuera de cuadro
      devolvía `null` y no colocaba prenda. Ahora los hombros bastan.
- [x] Hombros visibles y caderas a 0,04/0,03: `hay: true`, `parcial: true`,
      `giro: 'frente'`, `altoTorso 0,469` (con caderas reales 0,42).
- [x] `colocar()` con torso parcial: escala 4,4 y posición finitas; no NaN.
- [x] Fotografías reales (`/ar-torso-test.html`, Wikimedia Commons): **3 de 4**
      con torso detectado y hombros/caderas al 0,99–1,00 de visibilidad,
      incluida una de perfil (`giro: 'giro'`).
- [x] La que falla es un plano abierto (persona pequeña respecto al encuadre):
      el modelo trabaja a 256 px internos y el sujeto desaparece. No es un
      fallo del umbral, es un límite de escala.
- [ ] Con cámara real: confirmar que el modo parcial no oscila entre completo y
      parcial cuando las caderas entran y salen del borde inferior.

### 3.6e Mangas siguiendo los brazos (`prenda.js`)

- [x] Brazo sintético a 90/140°: media de desplazamiento 0,155/0,216 en el
      brazo y 0,547/0,762 en el antebrazo (40 vértices por hueso, peso
      dominante ≥ 0,85).
- [x] El torso no se mueve en la misma prueba (pecho 0,006 a 140°): la manga
      no arrastra el cuerpo.
- [x] Brazo perdido (codo y muñeca con visibilidad 0,08–0,12 y coordenadas de
      ±4 m): desplazamiento máximo 0,000; la manga conserva la última pose.
- [x] Recuperado el brazo, vuelve a seguir: 131° con el objetivo a 140°.
- [x] HUD del probador con el deslizador a 70°: `Mangas: izq 61°/63° · der
      61°/63°` (el deslizador marca 70° y el hueso de reposo está 8° inclinado),
      y `· un brazo fuera` cuando falta un landmark.
- [ ] Con persona real: el brazo no debe quedarse atrás al bajarlo rápido desde
      arriba (la EMA de 0,4 converge en ~0,1 s a 60 fps).

### 3.6f Esqueleto con jerarquía y puño (11 huesos; +2 clavículas en 3.6i)

- [x] El GLB sigue sin skins (`skins: 0`): los huesos se generan en memoria.
- [x] Jerarquía: al subir el brazo, la articulación del codo viaja con el
      hombro — de (−0,19; 0,46) en reposo a (−0,49; 0,76) a 90° y (−0,39;
      0,99) a 140°.
- [x] Pose de reposo = identidad: torso 0,000; mangas 0,018–0,061 (la manga
      de reposo está 8,5° inclinada hacia dentro).
- [x] Puño: girar la mano 60° con el brazo a 90° mueve el bajo de la manga
      0,101 y el resto del antebrazo 0,003.
- [x] El hueso de puño sólo pesa en la manga: sus vértices con peso ≥ 0,3
      están en |x| 0,21–0,27 e y 0,003–0,173, nunca en el bajo del cuerpo.
- [x] HUD: incluye el ángulo del puño. En la pose sintética ese valor es ruido
      (los landmarks 19/20 no se pilotan); el puño se verificó con la prueba de
      inclinación de mano, no leyendo el HUD.
- [ ] Pendiente: las caderas siguen girándose hacia abajo en la sudadera; el
      bajo se mueve 0,18 incluso en reposo (anterior a este cambio).

### 3.6j Levantar los brazos (`prenda.js` + `ar-cuerpo.html`)

- [x] El deslizador de prueba llega a 150° y repinta al moverse sin depender de
      requestAnimationFrame (probado en una carga con 0 fps: cada movimiento
      aplica la pose y actualiza el panel).
- [x] Pose sintética a 45°, 90° y 150°: el panel marca brazo izquierdo/derecho
      21°/52°, 32°/76° y 55°/117°. La diferencia entre lados viene del ladeo de
      hombros que añade la propia pose de prueba, no del seguimiento del brazo.
- [x] La manga acompaña: el punto medio de la manga izquierda se desplaza 0,153
      / 0,292 / 0,377 unidades con el brazo a 45° / 90° / 135°.
- [x] Costura del hombro a 90°: aristas de 2 mm pasan de 1,0× a 6,0× de mediana
      (21,8× en p90) con la mezcla ancha, frente a 6,5× (22,9×) con la de 2 cm.
- [x] Rampa de peso del brazo sobre el hombro: probada y descartada, empeoraba
      la costura (7,7× de mediana).
- [ ] Con persona real: confirmar que subir los brazos por encima de la cabeza
      no deja el hombro arrugado ni la manga metida en el torso.

### 3.6i Clavículas: articulación del hombro (`prenda.js`)

- [x] 13 huesos: pecho → clavícula → brazo → antebrazo → puño.
- [x] Encogerse de hombros (hombro y brazo 5 cm más arriba): el hombro de la
      prenda sube de y 0,760 a 0,783, el codo pasa de (−0,19; 0,457) a
      (−0,154; 0,479) y la manga del brazo se desplaza 0,052.
- [x] Codo doblado 90°: antebrazo de la manga 0,226 frente a 0,021 de la manga
      del brazo; la articulación del codo no se mueve.
- [x] Los pesos de la clavícula se limitan a |x| ≥ 0,12 e y ≥ 0,56: domina sólo
      el hombro (2–4 vértices con peso ≥ 0,85) y el pecho no se mueve.
- [ ] Con persona real: confirmar que subir mucho los hombros no levanta también
      el cuello de la sudadera.

### 3.6h Ladeo lateral (`prenda.js`)

- [x] Hombros inclinados 20°: la línea de hombros de la prenda pasa de 0,0° a
      20,0° (hombro derecho 0,760 → 0,809; izquierdo 0,760 → 0,679).
- [x] Hombros inclinados 35°: se aplica el tope de 25°.
- [x] El bajo no se ladea: línea de la pelvis 8,6° → 8,9° (referencia en reposo).
- [x] De perfil (eje de hombros casi vertical) se conserva el último ladeo bueno.
- [ ] Con persona real: comprobar que el ladeo no se come el giro de la prenda
      cuando la persona se echa a un lado y gira a la vez.

### 3.6g Tercer eje: pronación y cintura (`prenda.js`)

- [x] Pronación: con la muñeca girada 60° (landmarks 17/19 rotados sobre el eje
      del antebrazo) la palma gira 59,5° y el puño de la manga 82,5° en el mismo
      sentido: el giro no va invertido.
- [x] El antebrazo y el puño usan el mismo ángulo, medido en el eje de la mano
      (antes cada hueso lo medía en su eje y el puño giraba 81° frente a 60°).
- [x] Cintura: caderas giradas 30° con los hombros quietos → la pelvis gira
      29,1° (base en reposo 5,3°) y el pecho no se mueve. Tope de 25° aplicado.
- [x] Plano del codo: la manga del brazo gira con la normal hombro→codo→muñeca.
- [x] Mano fuera de cuadro: el giro conserva el último valor bueno, igual que la
      dirección.
- [ ] Con persona real: comprobar que la pronación no exagera (el tope de 90°
      puede quedarse corto al girar el antebrazo con el brazo en alto).

### 3.6c Prenda deformable (`prenda.js`) — `/ar-cuerpo.html`

Probado con poses sintéticas (no hay persona en cuadro en esta máquina) y con
sondas de vértice: se busca el vértice más cercano a un punto anatómico y se
compara su posición tras aplicar la pose.

- [x] Carga: 6 primitivas fusionadas, 313 557 vértices, pesos calculados en
      ~355 ms, `skinIndex`/`skinWeight` a 4 huesos.
- [x] Pesos coherentes: pecho → `pecho` 0,97; bajo centro →
      `pelvis`/`caderaL`/`caderaR`; puño → `antebrazoL` 0,98.
- [x] Brazos a 100°: el puño sube de y 0,082 a 0,254 y se queda en su lado
      (x −0,171 → −0,312); desplazamiento 0,222. Manga alta 0,197.
- [x] El torso no se mueve al levantar los brazos (pecho 0,001; bajo 0,000).
- [x] Torso inclinado 25°: pecho 0,050, puño 0,110, bajo 0,031 → la prenda
      acompaña la inclinación.
- [x] Corregido: la primera versión trasladaba articulaciones y hundía la manga
      bajo el bajo (puño en y = −0,153). Ahora sólo rota.
- [x] `node --check` de `prenda.js` y del JS inline de `ar-cuerpo.html`.
- [x] Asimetría: un solo brazo a 90° mueve su puño 0,204 y el contrario 0,000
      (sin contaminación cruzada).
- [x] Ambos brazos a 140°: puños 0,272 y 0,269; pecho 0,001.
- [x] Integridad de pesos en 428 vértices muestreados: suma 1,000–1,000 y
      nunca más de 4 huesos por vértice.
- [x] Sin NaN ni valores no finitos en 1 500 vértices por pose; el mayor
      módulo de coordenada se queda en ~1,0 (nada se dispara).
- [x] Coste de `aplicar()`: 0,01 ms por fotograma (9 huesos; el skinning de
      los 313 k vértices lo hace la GPU).
- [x] Giro del cuerpo: `yaw` sigue 0,52 → 1,05 → 1,57 → 2,09 → 2,62 → 3,14
      (30° a 180°) y **la manga va con su hombro** en los seis ángulos.
- [x] Fallo encontrado y corregido en la segunda pasada: la prenda no giraba
      con la persona (`dPecho: 0` al darse la vuelta) porque las rotaciones de
      los huesos son relativas a la prenda. Se añadió `rotation.y = −yaw`; el
      signo se fijó con el invariante manga↔hombro (el positivo iba al revés).
- [x] `cuerpo.js` sin regresión tras exponer `landmarks`/`worldLandmarks`:
      frente → `frente`, espalda → `espalda`.
- [ ] Con persona real de cuerpo entero: comprobar que la prenda no se separa
      del torso al girar 180° y que el puño no atraviesa la manga al subir el
      brazo muy por encima de la cabeza.

### 3.6b Cuerpo y orientación (`cuerpo.js`)

Probado con landmarks sintéticos (esta máquina no tiene una persona en cuadro),
que es suficiente para la geometría porque la entrada es exactamente un array de
33 puntos:

- [x] Pose de frente: `frente: true`, `giro: 'frente'`, `yaw ≈ 0`, `roll ≈ 0`.
- [x] Pose girada ~45° (ancho de hombros reducido a la mitad): `giro: 'giro'`
      y `|yaw| ≈ 1,05 rad`.
- [x] Pose de espaldas (hombros con el orden en x invertido): `frente: false`,
      `giro: 'espalda'`, `|yaw| ≈ π`.
- [x] Hombros inclinados 10°: `roll ≈ 0,17 rad` con el signo correcto.
- [x] Hombros o caderas con `visibility < 0,5` → `analizar()` devuelve `null`
      (no se inventa un cuerpo).
- [x] `vrar:cuerpo` se emite a ~10 Hz y `alCambiar()` devuelve la baja.
- [x] `/ar-probador.html` (200) carga `cuerpo.js` y suma `yaw` del cuerpo a la
      rotación del GLB; su JS inline pasa `node --check`.
- [ ] En `/ar-probador.html` con cámara real: girar el torso y ver que el
      modelo acompaña sin saltos al pasar por el perfil.
- [ ] Con una persona real: comprobar que el `yaw` no salta al cruzar ±90° y
      que la prenda no "parpadea" entre cara y espalda (histéresis pendiente).

### 3.6 Gestor de cámara (`camara.js`)

Esta máquina no tiene cámara, así que se probó con un stream sintético
(`canvas.captureStream(25)`), que ejercita el mismo camino que `getUserMedia`.

- [x] `VRAR.camara.abrir()` devuelve `facing: 'user'`, `espejo: true` y conecta
      un `<video>` con `readyState 4` y 720×1280.
- [x] `conectar()` deja `playsinline` y `muted` puestos (lo que necesita iOS).
- [x] `cambiar()` pasa a `environment`/`espejo:false` y vuelve a `user`.
- [x] `abrir()` con `NotAllowedError` conserva el `name` y devuelve el mensaje
      en español («Permiso de cámara denegado…»).
- [x] Permiso denegado en el espejo de medidas: el panel sigue abierto, explica
      el motivo y el botón pasa a «Reintentar cámara»; al concederlo, la cámara
      vuelve sin cerrar el panel.
- [x] Con la webcam real («USB2.0 HD UVC WebCam», 1280×720): el panel abre,
      `readyState 4`, el detector arranca y el estado pasa a pedir el encuadre
      completo («Que se vean tus pies»).
- [x] La primera apertura en frío tarda 10–12 s; por eso el límite del
      vigilante es de 20 s (`VRAR.camara.esperaMax`), no de 12 s.
- [x] Con el límite rebajado a 1,5 s, el panel muestra «El navegador no
      respondió al pedido de cámara» y habilita «Reintentar cámara», en vez de
      quedarse en «Preparando…».
- [x] Cerrar cualquiera de los dos paneles detiene los tracks (`ended`).
- [x] Sin excepciones en consola durante apertura, cambio y cierre.
- [ ] Con dos cámaras físicas (móvil), comprobar que el cambio no deja el vídeo
      girado 90° ni el overlay desalineado.
- [ ] Conceder el permiso desde el candado 🔒 sin recargar y comprobar que el
      reintento engancha (en Chrome suele exigir recarga; el panel lo apunta).

### 3.6k Probador AR con pose sintética (2026-11-02)

Sin cámara ni persona en cuadro: la pose de prueba del probador
(`poseSintetica`, en `ar-cuerpo.html`) entra por el mismo `prenda.aplicar()` que
usa MediaPipe, así que mide la cadena completa salvo el detector. Chromium de
escritorio, `/ar-cuerpo.html` en local: 313.557 vértices, 13 huesos. Cada pose se
aplicó 12 veces para que la EMA de dirección converja, como haría la cámara a
~11 Hz; con una sola aplicación los ángulos salen a mitad de camino.

- [x] El deslizador ámbar mueve la manga de forma monótona: el vértice del puño
      se desplaza 0,119 / 0,313 / 0,495 unidades con el brazo a 45° / 90° / 150°.
      El HUD marca 21°/52°, 50°/113° y 89°/166° (izquierdo/derecho).
- [x] El torso apenas acompaña: el vértice del pecho se mueve 0,031 / 0,049 /
      0,049. El bajo sí se mueve más (0,078 / 0,110 / 0,132): es la cadera
girándose hacia abajo que ya estaba pendiente en 3.6f.
- [x] Giro del cuerpo: con los hombros rotados 40° sobre el eje vertical,
`prenda.ultimo.yaw` converge a −39,8° y la malla toma el valor contrario
(medido antes: yaw −14° → `rotation.y` +14°).
- [x] Brazo fuera de cuadro (codo y muñeca con visibilidad 0,1 y coordenadas de
±4 m): el puño se mueve 0,008 y el hueso queda con `vis: false`; la manga
conserva la última pose en vez de saltar.
- [x] Tamaño: 50 / 100 / 160 % dan escala 1,56 / 3,116 / 4,987 (lineal).
- [x] Altura: −60 / +60 dan y −0,912 / +0,286, es decir ±0,6 unidades (±36 cm).
- [x] Consola del navegador: sin errores; solo el aviso de Tailwind por CDN.
- [ ] **Hallazgo**: con el deslizador de pose a 0° y sin cámara, los controles de
tamaño y altura no mueven la prenda (escala 3,118 → 3,118 con el tamaño al
160 %). `pintar()` solo llama a `colocar()` cuando hay pose, así que sin cuerpo
no hay nada que recolocar; los valores se guardan y se aplican en cuanto
aparece una pose.
- [ ] Sin cámara real: la cadena MediaPipe → `cuerpo.js` → `prenda.js` sigue sin
probarse con una persona delante.

### 3.6l Probador conectado a la bolsa (`ar-cuerpo.html`)

El probador ya no prueba solo la sudadera de ejemplo: lee la bolsa y ofrece lo
que se puede probar sobre el cuerpo.

- [x] Invitado sin bolsa: el selector muestra «🧥 Sudadera de ejemplo» y una nota
      que invita a añadir ropa; carga `/models/hoodie.glb` (313.557 vértices).
- [x] Invitado con bolsa (`vm_cart_guest` con camiseta M, zapatillas 42 y la
      camiseta otra vez en L): el selector ofrece una sola opción
      «👕 Camiseta · talla M» (una por SKU, no por talla), la nota avisa de que
      las zapatillas se ven en la vitrina AR y, al elegirla, carga
      `/models/camiseta.glb` (6.783 vértices) y el título pasa a «camiseta 3D que
      sigue tu cuerpo».
- [x] Recarga completa con la bolsa ya llena: arranca directamente con la
      camiseta, una sola malla en escena (la anterior se libera) y sin errores en
      consola.
- [x] Los nombres que el carrito de invitado no guarda se piden a
      `/api/products/:sku`; la bolsa del cliente se lee de `GET /api/cart`.
- [x] Al cambiar de prenda se conservan tamaño, altura y pose: sólo se recalcula
      el encaje con la última lectura conocida.
- [x] Entrada directa con `?sku=VM-CAB-8850` o `?pieza=camiseta`.
- [ ] La rama de cliente con sesión está revisada en el código pero no probada en
      ejecución: no hay cuenta de cliente con la que iniciar sesión en la prueba.
- [ ] Zapatos, gafas y bolso no se prueban sobre el cuerpo (el esqueleto es de
      torso y mangas): se derivan a la vitrina AR.

### 3.7 Vitrina AR de piezas fijas (`ar-vitrina.html`)

Probado en el navegador de esta máquina, sirviendo la página desde
`http://127.0.0.1:3102` (no se concedió permiso de cámara: eso queda en la lista
de pendientes).

- [x] `GET /ar-vitrina.html` → 200 y su `<script>` inline pasa `node --check`.
- [x] Los cinco `.glb` se piden por XHR y devuelven 200; la consola no registra
excepciones (solo el aviso conocido de Tailwind por CDN).
- [x] Encaje medido con la caja envolvente de cada pieza ya normalizada (base en
y = 0, que es la cara de la plataforma):

  | Pieza | x | y | z | Mallas |
  |---|---|---|---|---|
  | Camiseta | −0,56 … 0,56 | 0 … 1,15 | −0,21 … 0,21 | 6 |
  | Zapatos | −0,52 … 0,52 | 0 … 0,51 | −0,57 … 0,57 | 1 |
  | Gafas | −0,57 … 0,57 | 0 … 0,34 | −0,43 … 0,43 | 2 |
  | Bolso | −0,15 … 0,15 | 0 … 1,15 | −0,32 … 0,32 | 2 |
  | Sudadera | −0,58 … 0,58 | 0 … 0,93 | −0,17 … 0,17 | 1 |

- [x] La sudadera (`HOOD+UP+.glb`, 1,1 MB) declara 1 malla, 1 nodo y **0
materiales / 0 texturas**: three.js le aplica su `MeshStandardMaterial` blanco
por defecto, así que se ve entera y gira pero sin color propio de prenda. Su
ficha no atribuye autor (la tabla de `models/ATTRIBUTIONS.md` lo deja por
confirmar) y el nodo se llama `HOOD UP`.
- [x] Botón «Ver en AR»: en la ficha de `VM-CAB-8850` aparece un único enlace
(`data-vm-ar`) a `/ar-vitrina.html?pieza=camiseta`; `VM.arDeSku` resuelve los
5 SKU con modelo y devuelve `null` para uno sin malla (`VM-DAM-ATELIER`), de
modo que esa ficha no muestra el botón.
- [x] `ar-vitrina.html?pieza=<id|sku>` abre la vitrina con esa pieza
seleccionada, y sin parámetro abre la primera: sirve 200 y su JS inline pasa
`node --check`.
- [x] Cambiar de pieza con el selector mantiene **una sola** malla en el pivote
(`pivote.children.length === 1`) y no acumula escala (el alto sigue en 1,15 al
volver a la camiseta).
- [x] El botón «Datos del producto» abre la ficha y `aria-expanded` pasa a
`true`; el texto contiene nombre, precio, SKU, las dos composiciones y los
cuatro cuidados. Con `GET /api/products/VM-CAB-8850` y los otros cuatro SKU la
respuesta trae `details.composition` (2) y `details.care` (4).
- [x] El probador `ar-cuerpo.html` sigue sirviendo 200 tras añadir el enlace a la
vitrina en su cabecera, y su JS inline pasa `node --check`.
- [ ] Con permiso de cámara concedido: comprobar que el vídeo se ve de fondo, que
la plataforma no se mueve al mover la cabeza y que el botón «Quitar cámara»
libera el track.
- [ ] En un móvil: que la ficha ocupe el ancho completo, que el arrastre no haga
scroll de la página y que el encuadre vertical (FOV 52) no recorte el bolso.
- [ ] Con la mesa real: la plataforma está fija a la pantalla, así que se mueve
con la cámara; verificar que el texto de ayuda basta para que no parezca que
flota.

## 4. Verificación automatizada / de consola (19/10/2026)

```bash
cd backend
node --check public/js/pages/vr-store/ar/*.js      # sintaxis de los 6 módulos
node --check src/routes/vr.js && node --check src/server.js
npm start                                          # servidor en :3000

curl -s localhost:3000/api/vr/ar/VM-DAM-8840       # 200 + medidas reales
curl -s -o /tmp/qr.png -w '%{http_code} %{content_type}\n' \
     localhost:3000/api/vr/ar/VM-DAM-8840/qr.png   # 200 image/png
curl -sI localhost:3000/models/generated/VM-DAM-8840.glb | grep -i content-type
```

En el navegador (panel Preview) se comprobó además: `deteccion.modo === 'visor'`,
`preparar()` produce `rel="ar"` + href `.usdz` en modo quicklook, produce el
`intent://` de Scene Viewer en Android, y `actualizar()` oculta el botón para un
SKU inexistente.

## 5. Capturas

- Botón de RA en la tarjeta (escritorio): `capturas/ar-boton-tarjeta.png`
- Modal de QR con la ficha del móvil: `capturas/ar-qr-escritorio.png`
- Probador en vivo con la cámara real de esta máquina:
  `capturas/ar-espejo-en-vivo.png`

## 6. Limitaciones conocidas

1. **Sin `.usdz` en esta máquina.** El exportador está implementado
   (`npm run models:3d:usdz`), pero la compilación de Blender instalada
   (4.0.2 de Debian) no incluye USD y no tiene `bpy.ops.wm.usdz_export`. Con un
   Blender oficial 4.0+ se generan los `.usdz`; hasta entonces el botón de
   iPhone no aparece (que es lo correcto: no prometer Quick Look sin archivo).
2. **El espejo superpone la foto PNG de la prenda, no el `.glb`.** Las fotos del
   catálogo tienen fondo transparente, así que el resultado es limpio, pero no
   hay simulación de tela ni oclusión del cuerpo. La segmentación de persona
   (MediaPipe `ImageSegmenter`) queda como mejora posterior.
3. **Nada de esto se probó en hardware real**: no hay Android con ARCore ni
   iPhone en esta máquina. Las filas sin marcar son criterios de aceptación.
4. **El QR apunta al host de la petición.** Si el servidor se abre por
   `localhost` en el portátil, el móvil que escanea no puede resolver
   `localhost`: hay que abrir la tienda por la IP de la red (o usar
   `adb reverse`) para que el QR sea útil.

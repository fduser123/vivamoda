/* ============================================================
   RA · CALZADO 3D  (probador de zapatos)
   ------------------------------------------------------------
   `lente.js` ya sabe leer el cuerpo con PoseLandmarker. Este
   módulo pone un .glb de zapato en cada pie con esos puntos:
   talón (29/30), puntera (31/32) y tobillo (27/28).

   Cómo se coloca (todo en píxeles de la lente):

   - Cada modelo se normaliza al cargarlo: se hornean sus
     transformaciones, se recorta el zapato que sobra en los
     modelos que traen el par, y se deja el largo sobre X, la
     suela en y = 0 y el largo = 1. Así el chip sólo decide un
     factor y la escala de la persona manda.
   - El largo en píxeles sale de una escala en px/m que no depende
     de que el pie esté escorzado: ancho de cadera en metros
     (worldLandmarks) contra el mismo ancho en píxeles y, si el
     torso no entra en cuadro, la espinilla (≈0,42 m). El zapato
     mide 0,29 m.
   - El giro es el del talón → puntera, ya pasado al espacio
     de la capa: el vídeo va espejado y esta capa se compone
     FUERA del espejo, así que la x se refleja (x = ancho − x)
     y el ángulo se calcula con las dos componentes negadas.
   - La cámara es ortográfica en píxeles, igual que la de las
     prendas, y se ve el zapato de perfil: el ancho del modelo
     queda hacia la cámara.
   - El pie que apunta a la cámara se ve corto y el zapato se
     acorta con él en el eje de la suela. La medida se suaviza
     (90 ms) y sobrevive 220 ms a la pérdida de un pie, y el
     zapato del pie más cercano se pinta delante usando la z de
     worldLandmarks.

   Alcance honesto: no hay oclusión (si te tapas el pie con la
   mano, el zapato sigue encima), el pie no se deforma y los
   landmarks de pie del modelo «lite» son bastantes gruesos.
   El zapato se orienta en el plano de la imagen: no se corrige
   el escorzo de un pie que apunta a la cámara.
   ============================================================ */
(function () {
  'use strict';

  const VRAR = (window.VRAR = window.VRAR || {});
  if (VRAR.calzado) return;

  const TRES_CDN = 'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js';
  const TRES_LOADER = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js';

  const piezas = new Map();    // url → { grupo, lados, alto, ancho }
  const enCurso = new Map();   // url → promesa en vuelo
  const fallos = new Set();    // modelos que ya fallaron: no se reintentan por cuadro
  let tres = null;
  let visible = null;
  let ultimoPintado = 0;
  let cercaIzq = true;   // qué zapato se pinta delante (con histéresis)
  let util = null;      // vectores, matriz y cuaternión reutilizados por pintar

  // Medida suavizada de cada pie. Los landmarks de pie son los más ruidosos del
  // modelo «lite»: sin memoria, el zapato tiembla y da saltos de tamaño cuando
  // el detector cambia de persona o pierde un pie un fotograma.
  const suave = { izq: null, der: null };
  const ESPERA = 220;   // ms que se mantiene el zapato con el pie ya perdido
  const MEMORIA = 90;   // ms de la media exponencial de posición y giro
  const MEDIDA = 300;   // ms de la media del largo: la escala no debe temblar

  function cargarScript(src) {
    return new Promise((resolve, reject) => {
      const etiqueta = document.createElement('script');
      etiqueta.src = src;
      etiqueta.onload = () => resolve();
      etiqueta.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
      document.head.appendChild(etiqueta);
    });
  }

  function crearEscena(ancho, alto) {
    if (!window.THREE) return;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(ancho, alto, false);

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x33303a, 1.15));
    const sol = new THREE.DirectionalLight(0xffffff, 0.85);
    sol.position.set(0.5, 1.1, 2.6);
    scene.add(sol);
    const relleno = new THREE.DirectionalLight(0xffffff, 0.35);
    relleno.position.set(-1.5, 0.4, 2.2);
    scene.add(relleno);

    // Ortográfica en píxeles: el 0 está arriba y la y crece hacia arriba.
    const camera = new THREE.OrthographicCamera(0, ancho, 0, -alto, -1000, 1000);
    camera.position.z = 10;

    tres = { renderer, scene, camera, ancho, alto };
    visible = null;
  }

  function ajustar(ancho, alto) {
    if (!tres) return crearEscena(ancho, alto);
    if (tres.ancho === ancho && tres.alto === alto) return;
    tres.renderer.setSize(ancho, alto, false);
    tres.camera.left = 0;
    tres.camera.right = ancho;
    tres.camera.top = 0;
    tres.camera.bottom = -alto;
    tres.camera.updateProjectionMatrix();
    tres.ancho = ancho;
    tres.alto = alto;
  }

  /** Pasa cada malla a un grupo plano con sus transformaciones ya dentro de la geometría. */
  function hornear(escena) {
    escena.updateMatrixWorld(true);
    const mallas = [];
    escena.traverse((hijo) => {
      if (hijo.isMesh && hijo.geometry) mallas.push(hijo);
    });

    const plano = new THREE.Group();
    for (const malla of mallas) {
      const geo = malla.geometry.clone();
      geo.applyMatrix4(malla.matrixWorld);
      malla.geometry = geo;
      plano.add(malla);
    }
    return { plano, mallas };
  }

  /**
   * Devuelve una geometría con sólo las caras de un lado del plano
   * `eje = medio` (para los modelos que traen el par).
   *
   * Se pasa a no indexada a propósito: quedarse con un subconjunto del índice
   * deja en el buffer los vértices descartados y `computeBoundingBox` los
   * sigue midiendo, así que la caja salía con el par entero y el zapato se
   * escalaba a la mitad. `toNonIndexed()` compacta a lo que de verdad se pinta.
   */
  function recortar(geo, eje, medio) {
    const pos = geo.attributes.position;
    const lee = (i) => (eje === 'x' ? pos.getX(i) : pos.getZ(i));
    const indice = geo.index ? geo.index.array : null;
    const caras = indice ? indice.length / 3 : pos.count / 3;
    const dentro = [];
    for (let t = 0; t < caras; t++) {
      const a = indice ? indice[t * 3] : t * 3;
      const b = indice ? indice[t * 3 + 1] : t * 3 + 1;
      const c = indice ? indice[t * 3 + 2] : t * 3 + 2;
      const lado = (lee(a) < medio ? 1 : 0) + (lee(b) < medio ? 1 : 0) + (lee(c) < medio ? 1 : 0);
      if (lado >= 2) dentro.push(a, b, c);
    }

    const conIndice = geo.clone();
    conIndice.setIndex(dentro);
    const limpia = conIndice.toNonIndexed();
    conIndice.dispose();
    limpia.computeBoundingBox();
    limpia.computeBoundingSphere();
    return limpia;
  }

  function caja(plano) {
    return new THREE.Box3().setFromObject(plano);
  }

  function transformar(plano, matriz) {
    for (const hijo of plano.children) hijo.geometry.applyMatrix4(matriz);
  }

  /**
   * Deja la pieza con el largo sobre X, la suela en y = 0, centrada y con
   * largo 1. `conf.mitad` ('x' o 'z') recorta el zapato que sobra en los
   * modelos que traen el par y `conf.giro` corrige la puntera de los que
   * vienen mirando al otro lado.
   */
  function normalizar(plano, mallas, conf) {
    if (conf.mitad) {
      const inicial = caja(plano);
      const eje = conf.mitad === 'x' ? 'x' : 'z';
      const medio = (inicial.min[eje] + inicial.max[eje]) / 2;
      for (const malla of mallas) malla.geometry = recortar(malla.geometry, eje, medio);
    }

    if (conf.giro) transformar(plano, new THREE.Matrix4().makeRotationY(conf.giro));

    // El largo tiene que caer sobre X: la capa se gira sobre el plano de la
    // imagen (rotation.z) y lo que queda hacia la cámara es el ancho.
    let actual = caja(plano);
    let tam = actual.getSize(new THREE.Vector3());
    if (tam.z > tam.x) transformar(plano, new THREE.Matrix4().makeRotationY(Math.PI / 2));

    actual = caja(plano);
    tam = actual.getSize(new THREE.Vector3());
    const largo = Math.max(tam.x, 1e-6);
    transformar(plano, new THREE.Matrix4().makeTranslation(
      -(actual.min.x + actual.max.x) / 2,
      -actual.min.y,
      -(actual.min.z + actual.max.z) / 2,
    ));
    transformar(plano, new THREE.Matrix4().makeScale(1 / largo, 1 / largo, 1 / largo));

    actual = caja(plano);
    tam = actual.getSize(new THREE.Vector3());
    return { alto: tam.y, ancho: tam.z };
  }

  /** Carga un .glb y lo deja listo para los dos pies. */
  function cargar(url, conf) {
    const cfg = conf || {};
    if (piezas.has(url)) return Promise.resolve(piezas.get(url));
    if (fallos.has(url)) return Promise.resolve(null);
    if (enCurso.has(url)) return enCurso.get(url);

    const promesa = (async () => {
      if (!window.THREE) await cargarScript(TRES_CDN);
      if (!window.THREE) throw new Error('three.js no respondió');
      if (!window.THREE.GLTFLoader) await cargarScript(TRES_LOADER);

      const gltf = await new Promise((resolver, rechazar) => {
        new THREE.GLTFLoader().load(url, resolver, undefined, rechazar);
      });

      const { plano, mallas } = hornear(gltf.scene);
      const medida = normalizar(plano, mallas, cfg);

      plano.traverse((hijo) => {
        if (!hijo.isMesh) return;
        const materiales = Array.isArray(hijo.material) ? hijo.material : [hijo.material];
        for (const material of materiales) {
          if (!material) continue;
          material.side = THREE.DoubleSide;
          material.needsUpdate = true;
        }
      });

      const grupo = new THREE.Group();
      const lados = { izq: plano, der: plano.clone() };
      grupo.add(lados.izq, lados.der);

      const pieza = { grupo, lados, alto: medida.alto, ancho: medida.ancho };
      piezas.set(url, pieza);
      return pieza;
    })()
      .catch((err) => {
        console.warn('[lente] calzado 3D', url, (err && err.message) || err);
        fallos.add(url);
        return null;
      })
      .finally(() => enCurso.delete(url));

    enCurso.set(url, promesa);
    return promesa;
  }

  /**
   * Coloca los dos zapatos con las métricas de los pies y pinta su WebGL.
   * `pies` = { izq, der } con `{ ok, x, y, giro, acorta, z, largo }` en píxeles
   * de la imagen sin espejar. Devuelve true si hay algo que componer.
   */
  function pintar(conf, pies, escala, ancho, alto) {
    if (!conf || !conf.url) return false;
    const pieza = piezas.get(conf.url);
    if (!pieza) {
      cargar(conf.url, conf);
      return false;
    }

    ajustar(ancho, alto);
    if (!tres) return false;

    if (!pieza.grupo.parent) tres.scene.add(pieza.grupo);
    if (visible !== pieza.grupo) {
      if (visible) visible.visible = false;
      pieza.grupo.visible = true;
      visible = pieza.grupo;
    }

    const factor = (conf.largo || 1) * (escala || 1);
    const ahora = performance.now();
    const dt = Math.min(Math.max(ahora - (ultimoPintado || ahora), 0), 100);
    ultimoPintado = ahora;
    const seguir = 1 - Math.exp(-dt / MEMORIA);
    const lento = 1 - Math.exp(-dt / MEDIDA);

    // El zapato del pie más cercano va delante: con dos pies cruzados el orden
    // fijo (izquierdo siempre encima) se veía mal. En worldLandmarks la z
    // menor es la más próxima a la cámara. Se exige una diferencia real para
    // cambiar: con los pies a la misma profundidad la z tiembla y los dos
    // zapatos se turnaban el sitio en cada fotograma.
    const izq = pies && pies.izq;
    const der = pies && pies.der;
    if (izq?.ok && der?.ok && Number.isFinite(izq.z) && Number.isFinite(der.z) && Math.abs(izq.z - der.z) > 0.06) {
      cercaIzq = izq.z <= der.z;
    }

    let hay = false;
    for (const nombre of ['izq', 'der']) {
      const grupo = pieza.lados[nombre];
      const pie = pies && pies[nombre];
      const visto = Boolean(pie && pie.ok);
      let memoria = suave[nombre];

      if (!visto && (!memoria || ahora - memoria.visto > ESPERA)) {
        grupo.visible = false;
        continue;
      }

      if (!memoria || !memoria.listo) {
        // Primer fotograma del pie: se copia tal cual, sin perseguir desde cero.
        memoria = suave[nombre] = {
          x: pie.x, y: pie.y, largo: pie.largo, giro: pie.giro,
          acorta: pie.acorta ?? 1, listo: true, visto: ahora, q: null,
        };
      } else {
        const objetivo = visto ? pie : memoria;
        memoria.x += (objetivo.x - memoria.x) * seguir;
        memoria.y += (objetivo.y - memoria.y) * seguir;
        // El largo se filtra más lento y descarta picos: cuando el detector
        // cambia de persona o duda del tobillo, la escala se dispara un
        // fotograma y el zapato daba saltos de tamaño.
        const salto = Math.abs(pie.largo - memoria.largo) / Math.max(memoria.largo, 1);
        if (visto && salto < 0.45) memoria.largo += (pie.largo - memoria.largo) * lento;
        memoria.giro += ((objetivo.giro ?? 0) - memoria.giro) * seguir;
        memoria.acorta += ((objetivo.acorta ?? 1) - memoria.acorta) * seguir;
        memoria.visto = ahora;
      }

      // Orientación 3D: el zapato se gira como el pie, así que según el ángulo
      // de la cámara enseña el perfil, la pala o el talón, y su textura queda
      // del lado que toca. Sin base (pie muy de canto o sin mundo) se vuelve al
      // giro en el plano de antes.
      if (visto && pie.base) {
        util = util || {
          f: new THREE.Vector3(),
          u: new THREE.Vector3(),
          r: new THREE.Vector3(),
          m: new THREE.Matrix4(),
          q: new THREE.Quaternion(),
        };
        util.f.fromArray(pie.base.f);
        util.u.fromArray(pie.base.u);
        util.r.fromArray(pie.base.r);
        util.m.makeBasis(util.f, util.u, util.r);
        util.q.setFromRotationMatrix(util.m);
        if (!memoria.q) memoria.q = util.q.clone();
        else memoria.q.slerp(util.q, seguir);
      } else if (visto) {
        memoria.q = null;
      }

      grupo.visible = true;
      const largo = Math.max(8, memoria.largo * factor);
      // Con base 3D el escorzo lo resuelve la orientación; sin ella, se acorta
      // el largo en el eje de la suela (el alto y el ancho no).
      const acorta = memoria.q ? 1 : memoria.acorta;
      grupo.scale.set(largo * acorta, largo, largo);
      // El vídeo va espejado y esta capa se compone sin espejo: la x se refleja.
      const cerca = nombre === 'izq' ? cercaIzq : !cercaIzq;
      const prof = Math.max(3, (pieza.ancho || 0.35) * largo * 0.6);
      grupo.position.set(ancho - memoria.x, -memoria.y, cerca ? prof : -prof);
      if (memoria.q) grupo.quaternion.copy(memoria.q);
      else grupo.rotation.set(0, 0, memoria.giro);
      hay = true;
    }

    tres.renderer.render(tres.scene, tres.camera);
    return hay;
  }

  /** Canvas WebGL donde quedó el calzado, para componerlo sobre la lente. */
  function lienzo() {
    return tres ? tres.renderer.domElement : null;
  }

  // `piezas` queda expuesto para depurar medidas desde la consola, igual que
  // `Lente.estado` en la página.
  VRAR.calzado = { cargar, pintar, lienzo, piezas };
})();

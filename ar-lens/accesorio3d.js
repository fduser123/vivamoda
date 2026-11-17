/* ============================================================
   RA · ACCESORIO 3D  (gafas, collares y piezas del catálogo)
   ------------------------------------------------------------
   Los filtros de cara del Lente son dibujos en canvas 2D. Este
   módulo añade la otra vía: un .glb real colocado sobre los puntos
   del rostro, con volumen y luz, para que el accesorio parezca
   puesto y no pintado.

   Cómo se coloca (todo en píxeles de la lente):

   - El modelo se normaliza al cargarlo: centro geométrico en el
     origen y ancho 1. Así el chip sólo decide cuántos «anchos de
     cara» ocupa (`ancho`) y a qué altura cae (`dy`).
   - El anclaje sale de `metricas()` de lente.js: los ojos para las
     gafas (`centro`) y la barbilla para el collar (`barbilla`).
     `d` es la distancia entre las esquinas externas de los ojos y
     sirve de escala, así que el accesorio crece con la cara y no
     con la resolución del vídeo.
   - La escena es una cámara ortográfica en píxeles, igual que la
     de las prendas. El vídeo va espejado en el canvas de la lente
     y esta capa se compone FUERA del espejo, así que la x se
     refleja aquí (x = ancho − x).
   - El giro en z sale de la inclinación de la línea de los ojos.

   Alcance honesto: no hay oclusión (si te tapas la cara con la
   mano, las gafas siguen encima) ni pose 3D de la cabeza: se
   corrige posición, escala e inclinación, no el giro lateral.
   ============================================================ */
(function () {
  'use strict';

  const VRAR = (window.VRAR = window.VRAR || {});
  if (VRAR.accesorio) return;

  const TRES_CDN = 'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js';
  const TRES_LOADER = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js';

  const piezas = new Map();    // url → { grupo }
  const enCurso = new Map();   // url → promesa en vuelo
  const fallos = new Set();    // modelos que ya fallaron: no se reintentan por cuadro
  let tres = null;
  let visible = null;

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

  /** Carga un .glb y lo deja normalizado (centrado, ancho 1). */
  function cargar(url) {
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

      const objeto = gltf.scene;
      const caja = new THREE.Box3().setFromObject(objeto);
      const tam = caja.getSize(new THREE.Vector3());
      const centro = caja.getCenter(new THREE.Vector3());
      objeto.position.sub(centro);

      objeto.traverse((hijo) => {
        if (!hijo.isMesh) return;
        const materiales = Array.isArray(hijo.material) ? hijo.material : [hijo.material];
        for (const material of materiales) {
          if (!material) continue;
          material.side = THREE.DoubleSide;
          material.needsUpdate = true;
        }
      });

      // La normalización va en un grupo interno: el externo queda libre para
      // escalar al tamaño de la cara sin perder el centrado.
      const interno = new THREE.Group();
      interno.add(objeto);
      interno.scale.setScalar(1 / Math.max(tam.x, tam.z, 1e-6));

      const grupo = new THREE.Group();
      grupo.add(interno);

      const pieza = { grupo, tam };
      piezas.set(url, pieza);
      return pieza;
    })()
      .catch((err) => {
        console.warn('[lente] accesorio 3D', url, (err && err.message) || err);
        fallos.add(url);
        return null;
      })
      .finally(() => enCurso.delete(url));

    enCurso.set(url, promesa);
    return promesa;
  }

  /**
   * Coloca el accesorio con la métrica del rostro y lo pinta en su WebGL.
   * Devuelve true si hay algo que componer en el canvas de la lente.
   */
  function pintar(conf, M, escala, ancho, alto) {
    if (!conf || !conf.url || !M) return false;

    const pieza = piezas.get(conf.url);
    if (!pieza) {
      cargar(conf.url);
      return false;
    }

    ajustar(ancho, alto);
    if (!tres) return false;

    if (visible !== pieza.grupo) {
      if (visible) tres.scene.remove(visible);
      tres.scene.add(pieza.grupo);
      visible = pieza.grupo;
    }

    const d = Math.max(M.d || 0, 8);
    const enCuello = conf.ancla === 'cuello';
    const base = enCuello ? M.barbilla : M.centro;
    if (!base) return false;

    const x = base.x + (conf.dx || 0) * d;
    const y = base.y + (enCuello ? 0.28 : 0) * d + (conf.dy || 0) * d;

    const factorGiro = conf.giroFactor ?? (enCuello ? 0.35 : 1);
    const giro = factorGiro * (M.ang || 0);

    pieza.grupo.scale.setScalar(d * (conf.ancho || 1.3) * (escala || 1));
    // El vídeo va espejado y esta capa se compone sin espejo: la x se refleja.
    pieza.grupo.position.set(ancho - x, -y, 0);
    pieza.grupo.rotation.set(0, conf.giroY || 0, giro);

    tres.renderer.render(tres.scene, tres.camera);
    return true;
  }

  /** Canvas WebGL donde quedó el accesorio, para componerlo sobre la lente. */
  function lienzo() {
    return tres ? tres.renderer.domElement : null;
  }

  VRAR.accesorio = { cargar, pintar, lienzo };
})();

/* ============================================================
   EXHIBIDOR · COLECCIÓN 3D
   ------------------------------------------------------------
   Mesa curatorial cerca de la entrada de la tienda MK: siete
   piezas descargadas / del catálogo, normalizadas por su caja
   envolvente y colocadas sobre peanas. La mesa se elige dentro
   del suelo libre que ya calcula mk-scenario.
   ============================================================ */
VRStore.part('exhibidor-modelos', function (S, g) {
  const FY = (S.MK && S.MK.floorY) || 0.30;
  const piezas = (window.VM_EXHIBICION && window.VM_EXHIBICION.piezas || []).slice(0, 7);
  const giros = [];
  const etiquetas = [];
  let cartelBase = null;
  let busquedaGroup = null;
  const cargador = new THREE.GLTFLoader();
  const ancho = 4.3;
  const fondo = 0.9;
  const alto = 0.82;
  let montado = false;

  // El grupo debe tener un hijo desde el primer fotograma: S.build solo
  // añade a la escena los grupos no vacíos al terminar el constructor.
  const base = new THREE.Group();
  base.name = 'exhibidor-modelos';
  g.add(base);

  function cargar(pieza, destino) {
    cargador.load(pieza.archivo, (gltf) => {
      const raiz = gltf.scene;
      if (pieza.rotX) raiz.rotation.x = pieza.rotX;
      if (pieza.rotY) raiz.rotation.y = pieza.rotY;
      const caja = new THREE.Box3().setFromObject(raiz);
      if (caja.isEmpty()) return;
      const tam = new THREE.Vector3();
      const centro = new THREE.Vector3();
      caja.getSize(tam);
      caja.getCenter(centro);
      const mayor = Math.max(tam.x, tam.y, tam.z) || 1;
      const k = (pieza.alturaVR || 0.4) / mayor;
      raiz.scale.setScalar(k);
      raiz.position.set(-centro.x * k, -caja.min.y * k, -centro.z * k);
      raiz.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      });
      const giro = new THREE.Group();
      giro.add(raiz);
      destino.add(giro);
      giros.push(giro);
      // Si la búsqueda ya está activa, la mesa muestra su propia selección:
      // la pieza base se carga igualmente para poder restaurarla al limpiar.
      if (String(S.busqueda || '').trim()) giro.visible = false;
    }, undefined, () => {});
  }

  function libre(x, z, yaw) {
    if (!S.mkNav || !S.mkNav.ready) return true;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (const lx of [-ancho / 2, 0, ancho / 2]) {
      for (const lz of [-fondo / 2, 0, fondo / 2]) {
        const px = x + lx * c + lz * s;
        const pz = z - lx * s + lz * c;
        if (S.mkNav.hits(px, pz, 0.18)) return false;
      }
    }
    return true;
  }

  function elegirSitio(MK) {
    // Primero los muros laterales: la mesa queda fuera del pasillo y de los
    // rieles; si el modelo del local deja poco hueco, se prueba la entrada.
    const candidatos = [
      { x: MK.maxX - 1.35, z: MK.cz - 0.9, yaw: -Math.PI / 2 },
      { x: MK.maxX - 1.35, z: MK.cz + 0.7, yaw: -Math.PI / 2 },
      { x: MK.minX + 1.35, z: MK.cz - 0.9, yaw: Math.PI / 2 },
      { x: MK.cx, z: MK.maxZ - 1.35, yaw: 0 },
    ];
    return candidatos.find((c) => libre(c.x, c.z, c.yaw)) || candidatos[3];
  }

  function construir() {
    if (montado || !piezas.length || !S.MK) return;
    const MK = S.MK;
    const sitio = elegirSitio(MK);
    const x = sitio.x;
    const z = sitio.z;
    const yaw = sitio.yaw;
    montado = true;
    base.position.set(x, FY, z);
    base.rotation.y = yaw;

    busquedaGroup = new THREE.Group();
    busquedaGroup.name = 'exhibidor-busqueda';
    busquedaGroup.visible = false;
    base.add(busquedaGroup);

    const madera = S.mat(0x2b2333, { roughness: 0.5, metalness: 0.2 });
    const cuerpo = new THREE.Mesh(
      new THREE.BoxGeometry(ancho - 0.22, alto - 0.12, fondo - 0.16),
      S.mat(0x18121e, { roughness: 0.62, metalness: 0.12 }),
    );
    cuerpo.position.y = (alto - 0.12) / 2;
    cuerpo.castShadow = true;
    cuerpo.receiveShadow = true;
    base.add(cuerpo);

    const tapa = new THREE.Mesh(new THREE.BoxGeometry(ancho, 0.12, fondo), madera);
    tapa.position.y = alto;
    tapa.castShadow = true;
    tapa.receiveShadow = true;
    base.add(tapa);

    const zocalo = new THREE.Mesh(new THREE.BoxGeometry(ancho - 0.5, 0.08, fondo - 0.2), madera);
    zocalo.position.y = 0.04;
    base.add(zocalo);

    const cartel = S.textSprite('COLECCIÓN 3D', {
      bg: 'rgba(20,12,22,0.94)',
      border: 'rgba(143,123,255,0.95)',
      size: 36,
      scale: [3.1, 0.72, 1],
      lines: ['COLECCIÓN 3D', '7 piezas · descarga directa'],
    });
    cartel.position.set(0, 2.55, -0.02);
    base.add(cartel);
    cartelBase = cartel;

    const paso = 0.52;
    piezas.forEach((pieza, i) => {
      const px = (i - (piezas.length - 1) / 2) * paso;
      const soporte = new THREE.Group();
      soporte.position.set(px, alto + 0.06, 0);
      base.add(soporte);

      const peana = new THREE.Mesh(
        new THREE.CylinderGeometry(0.105, 0.125, 0.08, 16),
        S.mat(0x4b3a58, { roughness: 0.4, metalness: 0.35 }),
      );
      peana.position.y = 0.04;
      peana.castShadow = true;
      soporte.add(peana);

      const destino = new THREE.Group();
      destino.position.y = 0.08;
      soporte.add(destino);
      cargar(pieza, destino);

      const etiqueta = S.textSprite(pieza.categoria, {
        bg: 'rgba(20,12,22,0.86)',
        border: 'rgba(143,123,255,0.72)',
        size: 18,
        scale: [0.46, 0.14, 1],
      });
      etiqueta.position.set(px, alto + 0.03, fondo / 2 + 0.03);
      base.add(etiqueta);
      etiquetas.push(etiqueta);
    });

    const credito = S.textSprite('Sketchfab · CC-BY 4.0', {
      bg: 'rgba(20,12,22,0.8)',
      border: 'rgba(201,162,39,0.65)',
      size: 18,
      scale: [1.85, 0.3, 1],
    });
    credito.position.set(0, alto - 0.4, fondo / 2 + 0.04);
    base.add(credito);

    for (const lado of [-1, 1]) {
      const luz = new THREE.PointLight(lado < 0 ? 0xc9b8ff : 0xffd7c2, 0.9, 6.5, 2);
      luz.position.set(lado * 2.2, alto + 1.45, 0.35);
      base.add(luz);
    }

    // La mesa ocupa suelo: que el avatar no la atraviese.
    if (S.mkNav && S.mkNav.blockers) {
      const lateral = Math.abs(Math.cos(yaw)) > 0.5;
      const spanX = lateral ? ancho : fondo;
      const spanZ = lateral ? fondo : ancho;
      S.mkNav.blockers.push({
        x1: x - spanX / 2,
        x2: x + spanX / 2,
        z1: z - spanZ / 2,
        z2: z + spanZ / 2,
      });
    }

    S.addAnimate((dt) => {
      giros.forEach((o) => { o.rotation.y += dt * 0.16; });
      if (busquedaGroup && busquedaGroup.visible) {
        busquedaGroup.children.forEach((o) => {
          if (o.userData.exhibidorBusqueda) o.rotation.y += dt * 0.16;
        });
      }
    });

    // La mesa curatorial también es un exhibidor: si hay búsqueda activa,
    // sustituye temporalmente las siete piezas por clones del tipo buscado.
    S.rebuildExhibidor = function () {
      if (!busquedaGroup) return;
      const q = String(S.busqueda || '').trim();
      const items = q && S.vitrinaActual ? S.vitrinaActual().slice(0, 7) : [];

      for (let i = busquedaGroup.children.length - 1; i >= 0; i--) {
        busquedaGroup.remove(busquedaGroup.children[i]);
      }
      const mostrarBase = () => {
        busquedaGroup.visible = false;
        giros.forEach((o) => { o.visible = true; });
        etiquetas.forEach((o) => { o.visible = true; });
        if (cartelBase) cartelBase.visible = true;
      };

      if (!q || !items.length || !window.VM_MODELOS) {
        mostrarBase();
        return;
      }

      giros.forEach((o) => { o.visible = false; });
      etiquetas.forEach((o) => { o.visible = false; });
      if (cartelBase) cartelBase.visible = false;
      busquedaGroup.visible = true;

      const titulo = S.textSprite('Colección 3D', {
        bg: 'rgba(20,12,22,0.94)',
        border: 'rgba(143,123,255,0.95)',
        size: 26,
        scale: [3.1, 0.64, 1],
        lines: [
          `BÚSQUEDA · ${q.slice(0, 28).toUpperCase()}`,
          `${items.length} coincidencia${items.length === 1 ? '' : 's'} · modelos 3D`,
        ],
      });
      titulo.position.set(0, 2.55, -0.02);
      busquedaGroup.add(titulo);

      for (let i = 0; i < 7; i++) {
        const prod = items[i % items.length];
        const tipo = VM_MODELOS.tipoDeProducto(prod);
        const clon = tipo ? VM_MODELOS.crear(tipo, { alto: 0.34 }) : null;
        if (!clon) continue;
        const giro = new THREE.Group();
        giro.position.set((i - 3) * 0.52, 0.96, 0);
        giro.userData.exhibidorBusqueda = true;
        giro.add(clon);
        busquedaGroup.add(giro);
      }
    };

    console.info(`[TiendaVR] exhibidor 3D: 7 piezas en (${x.toFixed(1)}, ${z.toFixed(1)}) yaw ${yaw.toFixed(2)}`);
    if (S.rebuildExhibidor) S.rebuildExhibidor();
  }

  if (S.mkNav && S.mkNav.ready) construir();
  else window.addEventListener('mk:zones', construir, { once: true });
});

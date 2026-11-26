/* ============================================================
   RA · PRENDA  (deformación de prendas 3D con el cuerpo)
   ------------------------------------------------------------
   Las prendas del catálogo son GLB estáticos: triángulos sin
   huesos, sin pesos y sin animaciones. Para que una sudadera
   acompañe el movimiento hay que darle un esqueleto.

   Lo que hace este módulo, sin Blender y sin bundler:

   1. Fusiona las mallas del GLB en una sola geometría (los GLB de
      Sketchfab vienen troceados por el límite de 65 535 índices).
   2. La normaliza: alto = 1, centrada en X/Z, base en y = 0.
   3. Construye un esqueleto humanoide de reposo con proporciones
      sacadas de la propia prenda (hombros al 76% del alto, mangas
      cayendo pegadas al cuerpo, bajo en y = 0).
   4. Calcula pesos de skinning por distancia a cada segmento de
      hueso (cápsulas): 4 huesos por vértice, normalizados. La
      función es continua, así que no hay costuras entre zonas.
   5. Por fotograma, gira cada hueso para alinear su dirección de
      reposo con la del segmento real del cuerpo.

   Por qué sólo rotaciones: la primera versión trasladaba cada
   articulación al punto del cuerpo. Con una prenda cuyas mangas
   caen pegadas al torso, los hombros del cuerpo quedan más juntos
   que los de la prenda y la manga se hundía por debajo del bajo.
   Anclando el giro en la articulación de la prenda, el cuerpo
   aporta direcciones y la prenda conserva su longitud: se dobla
   como tela, no se encoge.

   Los 13 huesos forman una jerarquía (pelvis → pecho → clavícula →
   brazo → antebrazo → mano), no una lista suelta: cada uno hereda el giro y
   la posición del padre, así al levantar el brazo el codo de la manga
   sube con el hombro y la manga no se parte por la mitad. Los huesos
   de mano (puño) hacen que el final de la manga siga la inclinación de
   la mano.

   Cada hueso usa los tres ejes: la dirección se resuelve con el cuerpo
   (2 ejes) y el giro sobre el propio hueso sale de la normal de la
   palma, del plano del codo y de la torsión entre hombros y caderas.
   Todo se calibra con la primera lectura buena y se suaviza con una
   EMA, para que el giro acompañe al cuerpo sin vibrar.

   Las mangas siguen a los brazos: cada fotograma se alinean con el
   segmento hombro→codo→muñeca de la persona, así que levantar o doblar
   el brazo arrastra la manga. Para que no tiemblen ni peguen saltos
   cuando el brazo sale del encuadre, cada dirección se suaviza con una
   EMA y, si el codo o la muñeca dejan de verse, se conserva la última
   dirección buena en lugar de aceptar un landmark inventado.

   Alcance honesto: es skinning lineal por segmentos, no una
   simulación de tela. La prenda sigue al cuerpo y se dobla con él,
   pero no genera arrugas, colisiones ni peso.
   ============================================================ */
(function () {
  'use strict';

  const VRAR = (window.VRAR = window.VRAR || {});
  if (VRAR.prenda) return;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* Seguimiento de brazos: por debajo de esta visibilidad el codo o la muñeca
     no son de fiar (MediaPipe los sigue inventando cuando el brazo sale del
     cuadro) y conviene conservar la última dirección buena. */
  const VIS_BRAZO = 0.45;
  const SUAVE_DIR = 0.4;      // EMA de las direcciones de brazo y antebrazo
  /* Tercer eje: giro de la manga sobre sí misma (pronación). Sale de la normal
     de la palma y del plano del codo; el tope evita que una mano mal detectada
     retuerza la manga entera. */
  const GIRO_MAX = Math.PI / 2;
  const SUAVE_GIRO = 0.25;
  const CINTURA_MAX = (25 * Math.PI) / 180;   // hombros vs caderas
  /* Ladeo lateral: la línea de hombros deja de ser horizontal cuando alguien se
     echa a un lado o sube un hombro. El eje caderas→hombros no lleva ese dato,
     así que el pecho gira sobre su eje frontal. */
  const LADEO_MAX = (25 * Math.PI) / 180;
  const EJE_FRENTE = new THREE.Vector3(0, 0, 1);
  const ES_BRAZO = { brazoL: 1, antebrazoL: 1, manoL: 1, brazoR: 1, antebrazoR: 1, manoR: 1 };

  /* Esqueleto de reposo en unidades normalizadas (alto de la prenda = 1,
     base del bajo en y = 0). L/R se refieren a la persona.
     `padre` da la jerarquía: el orden importa, cada hueso va después del
     suyo porque el recorrido de la pose es en una sola pasada. */
  const HUESOS = [
    { id: 'pelvis', padre: null, p0: [0, 0.22, 0], p1: [0, 0.50, 0] },
    { id: 'pecho', padre: 'pelvis', p0: [0, 0.50, 0], p1: [0, 0.78, 0] },
    { id: 'cuello', padre: 'pecho', p0: [0, 0.78, 0], p1: [0, 0.90, 0] },
    // Clavícula: la articulación del hombro. Va del centro del pecho al hombro
    // y de ella cuelga el brazo, así encogerse de hombros o subir uno desplaza
    // la manga entera en vez de dejarla clavada en el reposo.
    { id: 'hombroL', padre: 'pecho', p0: [-0.02, 0.76, 0], p1: [-0.19, 0.76, 0] },
    { id: 'brazoL', padre: 'hombroL', p0: [-0.19, 0.76, 0], p1: [-0.235, 0.46, 0] },
    { id: 'antebrazoL', padre: 'brazoL', p0: [-0.235, 0.46, 0], p1: [-0.27, 0.16, 0] },
    // Puño: del final de la manga hacia abajo, para que el bajo de la manga
    // siga la inclinación de la mano.
    { id: 'manoL', padre: 'antebrazoL', p0: [-0.26, 0.26, 0], p1: [-0.285, 0.045, 0] },
    { id: 'hombroR', padre: 'pecho', p0: [0.02, 0.76, 0], p1: [0.19, 0.76, 0] },
    { id: 'brazoR', padre: 'hombroR', p0: [0.19, 0.76, 0], p1: [0.235, 0.46, 0] },
    { id: 'antebrazoR', padre: 'brazoR', p0: [0.235, 0.46, 0], p1: [0.27, 0.16, 0] },
    { id: 'manoR', padre: 'antebrazoR', p0: [0.26, 0.26, 0], p1: [0.285, 0.045, 0] },
    { id: 'caderaL', padre: 'pelvis', p0: [0, 0.24, 0], p1: [-0.30, 0.04, 0] },
    { id: 'caderaR', padre: 'pelvis', p0: [0, 0.24, 0], p1: [0.30, 0.04, 0] },
  ];

  /* Esqueletos por tipo de prenda. Una camisa o una camiseta de tronco superior
     no necesitan más que dos huesos de torso (pelvis y pecho: doblez y torsión
     de la cintura) y uno por manga, que arranca en el hombro y gira con el
     brazo; la manga larga añade el antebrazo. Fuera quedan `cuello`,
     `hombroL/R` (la clavícula sólo servía para encogerse de hombros) y
     `caderaL/R` (existen para que una prenda con perneras siga el muslo; en una
     camisa meten peso de pierna en el faldón y arrastran el bajo hacia las
     caderas). Tampoco `manoL/R`, que retorcían la bocamanga al girar la mano.
     El chip decide cuál se monta con `cargar(url, { huesos })`; sin lista se
     sigue montando el esqueleto entero (13 huesos), que es lo que necesita un
     pantalón o un vestido largo. */
  const HUESOS_TRONCO = ['pelvis', 'pecho', 'brazoL', 'brazoR'];
  const HUESOS_MANGA_LARGA = [...HUESOS_TRONCO, 'antebrazoL', 'antebrazoR'];

  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

  // Distancia punto-segmento sin allocaciones: se llama millones de veces
  // al calcular pesos (313k vértices × los huesos activos).
  function distSeg(px, py, pz, a, b) {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const apx = px - a.x, apy = py - a.y, apz = pz - a.z;
    const den = abx * abx + aby * aby + abz * abz;
    let t = den > 1e-12 ? (apx * abx + apy * aby + apz * abz) / den : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /** Une las mallas del GLB en una geometría con un solo índice. */
  function fusionar(raiz) {
    const pos = [], nor = [], uv = [], idx = [];
    let base = 0;
    raiz.updateMatrixWorld(true);
    raiz.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      const m = o.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(m);
      const v = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m);
        pos.push(v.x, v.y, v.z);
        if (N) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); }
        else nor.push(0, 1, 0);
        if (U) uv.push(U.getX(i), U.getY(i)); else uv.push(0, 0);
      }
      if (g.index) {
        const a = g.index.array;
        for (let i = 0; i < a.length; i++) idx.push(a[i] + base);
      } else {
        for (let i = 0; i < P.count; i++) idx.push(i + base);
      }
      base += P.count;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    return geo;
  }

  /**
   * Carga un GLB de prenda y devuelve un objeto con la malla lista para
   * deformarse. `opciones.radio` ajusta la influencia de cada hueso.
   */
  async function cargar(url, opciones) {
    const opt = Object.assign({ radio: 0.10 }, opciones || {});
    const gltf = await new Promise((res, rej) => new THREE.GLTFLoader().load(url, res, undefined, rej));

    // `opciones.huesos` limita el esqueleto a ese subconjunto, en el orden de
    // HUESOS. Si el padre de un hueso no está en la lista, se suelta (padre
    // nulo) para que no herede un giro que ya no existe.
    const activos = opt.huesos && opt.huesos.length
      ? HUESOS.filter((h) => opt.huesos.includes(h.id)).map((h) =>
          opt.huesos.includes(h.padre) || h.padre === null ? h : { ...h, padre: null })
      : HUESOS;

    let material = null;
    gltf.scene.traverse((o) => { if (o.isMesh && !material) material = o.material; });
    const geo = fusionar(gltf.scene);

    // Normalizar: alto 1, base en y=0, centrada en X/Z.
    geo.computeBoundingBox();
    const caja = geo.boundingBox, tam = new THREE.Vector3();
    caja.getSize(tam);
    const alto = tam.y || 1;
    const m = new THREE.Matrix4()
      .makeTranslation(-(caja.min.x + caja.max.x) / 2, -caja.min.y, -(caja.min.z + caja.max.z) / 2);
    geo.applyMatrix4(m);
    geo.scale(1 / alto, 1 / alto, 1 / alto);
    geo.computeVertexNormals();
    geo.computeBoundingBox();

    // --- Pesos de skinning por distancia a cada segmento ---
    const nVert = geo.attributes.position.count;
    const P = geo.attributes.position;
    const segs = activos.map((h) => ({ a: v3(h.p0), b: v3(h.p1) }));
    const idx4 = new Uint16Array(nVert * 4);
    const pes4 = new Float32Array(nVert * 4);
    const acum = new Float32Array(activos.length);
    const eps = 0.02;
    /* La manga nace pegada al torso: en el hombro la misma superficie la
       comparten huesos del brazo y del torso, y una transición de 2 cm abre la
       costura al levantar el brazo (medido: aristas de 2 mm de la costura se
       estiraban 6,5× de mediana al subirlo a 90°). Ahí el peso se mezcla en
       7,5 cm; del codo para abajo se queda ceñido, que es lo que mantiene la
       manga como un tubo. */
    const EPS_HOMBRO = 0.075;
    const enHombro = (x, y) => y > 0.62 && Math.abs(x) > 0.10;
    // Los huesos de puño acaban a la altura del bajo, así que por distancia
    // también "pillarían" el delantal de la sudadera. Se limitan a la manga:
    // fuera de |x| ≥ 0,21 no pesan nada (los del cuerpo se quedan con el resto).
    const esMano = activos.map((h) => h.id === 'manoL' || h.id === 'manoR');
    // La clavícula se queda en el hombro: su cápsula cruza el pecho y sin filtro
    // se llevaría medio torso con ella al encogerse de hombros.
    const esHombro = activos.map((h) => h.id === 'hombroL' || h.id === 'hombroR');
    for (let i = 0; i < nVert; i++) {
      const px = P.getX(i), py = P.getY(i), pz = P.getZ(i);
      const fueraDeManga = Math.abs(px) < 0.21;
      const fueraDeHombro = Math.abs(px) < 0.12 || py < 0.56;
      const e = enHombro(px, py) ? EPS_HOMBRO : eps;
      for (let h = 0; h < segs.length; h++) {
        if (fueraDeManga && esMano[h]) { acum[h] = 0; continue; }
        if (fueraDeHombro && esHombro[h]) { acum[h] = 0; continue; }
        const d = Math.max(distSeg(px, py, pz, segs[h].a, segs[h].b) - opt.radio, 0);
        acum[h] = 1 / Math.pow(d + e, 3);
      }
      let i0 = 0, i1 = 1, i2 = 2, i3 = 3;
      if (acum[i1] > acum[i0]) { const t = i0; i0 = i1; i1 = t; }
      if (acum[i2] > acum[i1]) { const t = i1; i1 = i2; i2 = t; }
      if (acum[i1] > acum[i0]) { const t = i0; i0 = i1; i1 = t; }
      if (acum[i3] > acum[i2]) { const t = i2; i2 = i3; i3 = t; }
      if (acum[i2] > acum[i1]) { const t = i1; i1 = i2; i2 = t; }
      if (acum[i1] > acum[i0]) { const t = i0; i0 = i1; i1 = t; }
      for (let h = 4; h < acum.length; h++) {
        if (acum[h] > acum[i3]) {
          if (acum[h] > acum[i0]) { i3 = i2; i2 = i1; i1 = i0; i0 = h; }
          else if (acum[h] > acum[i1]) { i3 = i2; i2 = i1; i1 = h; }
          else if (acum[h] > acum[i2]) { i3 = i2; i2 = h; }
          else i3 = h;
        }
      }
      const suma = acum[i0] + acum[i1] + acum[i2] + acum[i3] || 1;
      idx4[i * 4] = i0; idx4[i * 4 + 1] = i1; idx4[i * 4 + 2] = i2; idx4[i * 4 + 3] = i3;
      pes4[i * 4] = acum[i0] / suma; pes4[i * 4 + 1] = acum[i1] / suma;
      pes4[i * 4 + 2] = acum[i2] / suma; pes4[i * 4 + 3] = acum[i3] / suma;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx4, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(pes4, 4));

    // --- Huesos y pose de reposo ---
    const huesos = activos.map((h) => {
      const b = new THREE.Bone();
      b.name = h.id;
      b.userData.p0 = v3(h.p0);
      b.userData.p1 = v3(h.p1);
      b.matrixAutoUpdate = false;   // los colocamos a mano cada fotograma
      b.userData.padre = h.padre;
      // En reposo el delta es la identidad (la geometría ya está en reposo).
      b.matrixWorld.identity();
      return b;
    });
    // La geometría ya está en pose de reposo, así que la inversa de bind es la
    // identidad y el skinMatrix de cada hueso es directamente su delta
    // (T(p_articulación)·R·T(−p0)).
    const inversas = huesos.map(() => new THREE.Matrix4());
    const esqueleto = new THREE.Skeleton(huesos, inversas);

    const malla = new THREE.SkinnedMesh(geo, material || new THREE.MeshStandardMaterial({ color: 0x8a8f99 }));
    malla.name = 'prenda';
    malla.bind(esqueleto, new THREE.Matrix4());
    malla.frustumCulled = false;

    const estado = { ultimo: null, aplicados: 0, yaw: 0, yawCad: 0, cintura: 0, ladeo: 0, escala: 1, valido: false };
    const dirSuaves = {};     // última dirección buena por hueso de brazo
    const giroSuave = {};     // último giro (tercer eje) por hueso
    const giroBase = {};      // cero del giro: primera lectura buena

    const qRest = new THREE.Quaternion();
    const qCurr = new THREE.Quaternion();
    const qPadre = new THREE.Quaternion();
    const qInv = new THREE.Quaternion();
    const qLocal = new THREE.Quaternion();
    const qEje = new THREE.Quaternion();
    const dirRest = new THREE.Vector3();
    const dirLocal = new THREE.Vector3();
    const pJoint = new THREE.Vector3();
    const acumQ = {};   // giro acumulado por hueso
    const acumM = {};   // delta (skinMatrix) acumulada por hueso
    const mDelta = new THREE.Matrix4();
    const mInv0 = new THREE.Matrix4();
    const uno = new THREE.Vector3(1, 1, 1);
    const ry = new THREE.Matrix4();

    /**
     * Sitúa los huesos con la pose de la persona.
     * @param {Array} world worldLandmarks de MediaPipe (metros, Y hacia abajo)
     */
    function aplicar(world) {
      if (!world || world.length < 25) return false;

      // A espacio de pantalla/espejo: la imagen se muestra en espejo, así que
      // -x; y ojo, MediaPipe manda la Y hacia abajo y la prenda la quiere arriba.
      const crudo = (i) => new THREE.Vector3(-world[i].x, -world[i].y, world[i].z);
      const cadera = crudo(23).add(crudo(24)).multiplyScalar(0.5);
      const hombros = crudo(11).add(crudo(12)).multiplyScalar(0.5);
      const arriba = hombros.clone().sub(cadera);
      if (arriba.length() < 0.05) return false;
      arriba.normalize();

      // Yaw del cuerpo por el eje de hombros, suavizado (evita giros bruscos).
      const eje = crudo(12).sub(crudo(11));
      if (Math.hypot(eje.x, eje.z) > 1e-5) {
        let d = Math.atan2(eje.z, eje.x) - estado.yaw;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        estado.yaw += d * 0.35;
      }
      ry.makeRotationY(-estado.yaw);            // del cuerpo a los ejes de la prenda
      const aPrenda = (v) => v.clone().applyMatrix4(ry);
      const direccion = (a, b, alt) => {
        const d = aPrenda(b.clone().sub(a));
        if (d.lengthSq() < 1e-9) d.copy(alt);
        return d.normalize();
      };

      // Un landmark con poca visibilidad no es una dirección: MediaPipe sigue
      // devolviendo una posición plausible aunque el brazo esté fuera del
      // cuadro. Se usa sólo si el detector lo considera fiable.
      const vis = (i) => {
        const p = world[i];
        if (!p) return false;
        return typeof p.visibility !== 'number' || p.visibility >= VIS_BRAZO;
      };

      // EMA por hueso: el objetivo se persigue sin saltos y, si el brazo se
      // pierde, se mantiene la última dirección buena.
      const seguir = (clave, ok, objetivo, alt) => {
        const previo = dirSuaves[clave];
        if (!ok) return previo ? previo.clone() : alt.clone();
        if (!previo) {
          dirSuaves[clave] = objetivo.clone();
          return objetivo.clone();
        }
        const mezcla = previo.clone().lerp(objetivo, SUAVE_DIR);
        // Un giro de casi 180° pasa por el vector nulo: mejor saltar directo.
        if (mezcla.lengthSq() < 0.04) mezcla.copy(objetivo);
        dirSuaves[clave] = mezcla.normalize();
        return mezcla.clone();
      };

      const cuelloPunto = hombros.clone().add(arriba.clone().multiplyScalar(0.10));
      const arribaPrenda = aPrenda(arriba.clone()).normalize();
      const abajo = arribaPrenda.clone().negate();
      // Si un tramo se pierde, el siguiente hereda su dirección: la manga se
      // queda recta en vez de doblarse hacia un landmark inventado.
      const brazoL = seguir('brazoL', vis(11) && vis(13), direccion(crudo(11), crudo(13), abajo), abajo);
      const antebrazoL = seguir('antebrazoL', vis(13) && vis(15), direccion(crudo(13), crudo(15), abajo), brazoL);
      const brazoR = seguir('brazoR', vis(12) && vis(14), direccion(crudo(12), crudo(14), abajo), abajo);
      const antebrazoR = seguir('antebrazoR', vis(14) && vis(16), direccion(crudo(14), crudo(16), abajo), brazoR);
      // Clavícula: del centro de los hombros al hombro real. Es la articulación
      // del hombro; el brazo cuelga de ella, así que la manga se desplaza con
      // el hombro sin tocar la dirección del brazo.
      const clavL = () => aPrenda(new THREE.Vector3(-1, 0, 0));
      const clavR = () => aPrenda(new THREE.Vector3(1, 0, 0));
      const hombroL = seguir('hombroL', vis(11) && vis(12), direccion(hombros, crudo(11), clavL()), clavL());
      const hombroR = seguir('hombroR', vis(11) && vis(12), direccion(hombros, crudo(12), clavR()), clavR());

      const dirs = {
        pelvis: arribaPrenda,
        pecho: arribaPrenda,
        cuello: direccion(cuelloPunto, crudo(0), arribaPrenda),
        hombroL: hombroL,
        brazoL: brazoL,
        antebrazoL: antebrazoL,
        // Puño: de la muñeca al índice (19/20), con la misma puerta de
        // visibilidad; si la mano no se ve, el bajo de la manga sigue recto.
        manoL: seguir('manoL', vis(15) && vis(19), direccion(crudo(15), crudo(19), antebrazoL), antebrazoL),
        hombroR: hombroR,
        brazoR: brazoR,
        antebrazoR: antebrazoR,
        manoR: seguir('manoR', vis(16) && vis(20), direccion(crudo(16), crudo(20), antebrazoR), antebrazoR),
        caderaL: abajo,
        caderaR: abajo,
      };

      /* ---------- Tercer eje: giro sobre el propio hueso ---------- */
      // "Frente" del cuerpo en el espacio de la prenda: es el cero del giro,
      // así que la manga se retuerce con el torso y no con la cámara.
      const frente = aPrenda(new THREE.Vector3(0, 0, 1)).normalize();

      // Normal de la palma (muñeca → índice y muñeca → meñique). Se descarta
      // si los puntos no son creíbles: con el brazo fuera de cuadro MediaPipe
      // devuelve posiciones absurdas que retorcerían la manga.
      const palma = (mun, idx, men) => {
        if (!(vis(mun) && vis(idx) && vis(men))) return null;
        const a = crudo(idx).sub(crudo(mun)), b = crudo(men).sub(crudo(mun));
        if (a.length() < 0.02 || a.length() > 0.30) return null;
        if (b.length() < 0.02 || b.length() > 0.30) return null;
        const n = new THREE.Vector3().crossVectors(a, b);
        return n.lengthSq() < 1e-6 ? null : n.normalize();
      };
      // Normal del plano hombro→codo→muñeca: eje de flexión del codo. Es lo que
      // hace girar la manga del brazo cuando el codo se dobla.
      const planoBrazo = (hom, codo, mun) => {
        if (!(vis(hom) && vis(codo) && vis(mun))) return null;
        const a = crudo(codo).sub(crudo(hom)), b = crudo(mun).sub(crudo(codo));
        if (a.length() < 0.02 || b.length() < 0.02) return null;
        const n = new THREE.Vector3().crossVectors(a, b);
        return n.lengthSq() < 1e-6 ? null : n.normalize();
      };
      // Ángulo con signo de `v` alrededor de `eje`, con `frente` como cero.
      const anguloAlrededor = (v, eje) => {
        const p1 = v.clone().addScaledVector(eje, -v.dot(eje));
        const p2 = frente.clone().addScaledVector(eje, -frente.dot(eje));
        if (p1.lengthSq() < 1e-8 || p2.lengthSq() < 1e-8) return null;
        p1.normalize(); p2.normalize();
        const c = new THREE.Vector3().crossVectors(p1, p2).dot(eje);
        return Math.atan2(c, p1.dot(p2));
      };
      /** Giro suavizado y calibrado con la primera lectura buena de ese hueso. */
      const giroDe = (clave, v, eje, signo) => {
        const a = v ? anguloAlrededor(v, eje) : null;
        if (a === null) return giroSuave[clave] || 0;
        if (giroBase[clave] === undefined) giroBase[clave] = a;   // cero en la 1ª pose
        let d = (a - giroBase[clave]) * signo;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        d = clamp(d, -GIRO_MAX, GIRO_MAX);
        const prev = giroSuave[clave] || 0;
        giroSuave[clave] = prev + (d - prev) * SUAVE_GIRO;
        return giroSuave[clave];
      };

      const palmaL = palma(15, 19, 17), palmaR = palma(16, 20, 18);
      const planoL = planoBrazo(11, 13, 15), planoR = planoBrazo(12, 14, 16);
      // La pronación se mide una vez, en el eje de la mano, y se aplica igual
      // al antebrazo y al puño: si cada hueso la calculase en su propio eje, el
      // bajo de la manga giraría más que la mano (medido: 81° frente a 60°).
      const giroL = giroDe('giroL', palmaL, dirs.manoL, 1);
      const giroR = giroDe('giroR', palmaR, dirs.manoR, -1);
      const giros = {
        // Brazo: gira con el plano del codo (se dobla hacia delante → rota).
        brazoL: giroDe('brazoL', planoL, dirs.brazoL, 1),
        brazoR: giroDe('brazoR', planoR, dirs.brazoR, -1),
        antebrazoL: giroL,
        antebrazoR: giroR,
        manoL: giroL,
        manoR: giroR,
      };

      // Cintura: hombros y caderas pueden apuntar a lados distintos. La malla ya
      // gira con los hombros, así que se le devuelve ese giro a la pelvis (que
      // sigue a las caderas) y se anula en el pecho (que sigue a los hombros).
      if (vis(23) && vis(24)) {
        const ejeCad = crudo(24).sub(crudo(23));
        if (Math.hypot(ejeCad.x, ejeCad.z) > 1e-4) {
          let d = Math.atan2(ejeCad.z, ejeCad.x) - estado.yawCad;
          while (d > Math.PI) d -= 2 * Math.PI;
          while (d < -Math.PI) d += 2 * Math.PI;
          estado.yawCad += d * 0.35;
        }
      }
      let dc = estado.yawCad - estado.yaw;
      while (dc > Math.PI) dc -= 2 * Math.PI;
      while (dc < -Math.PI) dc += 2 * Math.PI;
      dc = clamp(dc, -CINTURA_MAX, CINTURA_MAX);
      estado.cintura += (dc - estado.cintura) * SUAVE_GIRO;

      // Ladeo lateral: ángulo de la línea de hombros respecto a la horizontal,
      // medido en el espacio de la prenda (el yaw ya está descontado). De
      // perfil el eje se acorta hasta casi desaparecer y el ángulo deja de ser
      // fiable, así que se conserva el último ladeo bueno.
      let ladeoObjetivo = estado.ladeo;
      if (vis(11) && vis(12)) {
        const d = aPrenda(crudo(12).clone().sub(crudo(11))).normalize();
        if (Math.abs(d.x) > 0.15) ladeoObjetivo = Math.atan2(d.y, d.x);
      }
      estado.ladeo += (clamp(ladeoObjetivo, -LADEO_MAX, LADEO_MAX) - estado.ladeo) * SUAVE_GIRO;

      // Recorrido jerárquico en una pasada (los huesos van en orden padre→hijo).
      // El giro de un hueso se aplica en el sistema ya girado de su padre, y
      // su articulación se traslada con ese mismo giro: así el codo de la
      // manga sube con el hombro en vez de quedarse clavado en el reposo.
      const grados = {};
      for (const hueso of huesos) {
        const objetivo = dirs[hueso.name];
        const padre = hueso.userData.padre;
        if (padre && acumQ[padre]) {
          qPadre.copy(acumQ[padre]);
          pJoint.copy(hueso.userData.p0).applyMatrix4(acumM[padre]);
        } else {
          qPadre.identity();
          pJoint.copy(hueso.userData.p0);
        }
        dirRest.copy(hueso.userData.p1).sub(hueso.userData.p0).normalize();
        if (objetivo && objetivo.lengthSq() > 1e-9) {
          if (ES_BRAZO[hueso.name]) {
            grados[hueso.name] = Math.round(Math.acos(clamp(dirRest.dot(objetivo), -1, 1)) * 180 / Math.PI);
          }
          // El objetivo se lleva al sistema del padre para que, tras heredar
          // su giro, la dirección mundial acabe siendo la del cuerpo.
          qInv.copy(qPadre).invert();
          dirLocal.copy(objetivo).applyQuaternion(qInv).normalize();
          qLocal.setFromUnitVectors(dirRest, dirLocal);
        } else {
          qLocal.identity();
        }
        // Tercer eje: giro sobre el propio hueso. No cambia la dirección, sólo
        // cómo queda retorcida la manga alrededor del brazo.
        let giroEje = giros[hueso.name] || 0;
        // Cintura: la pelvis toma el giro de las caderas y el pecho lo anula
        // para seguir a los hombros. El signo es negativo porque girar la
        // geometría local φ deja su eje en α − φ (convenio de three.js).
        if (hueso.name === 'pelvis') giroEje = -estado.cintura;
        else if (hueso.name === 'pecho') giroEje = estado.cintura;
        if (giroEje) {
          qEje.setFromAxisAngle(dirRest, giroEje);
          qLocal.multiply(qEje);
        }
        // Ladeo lateral: el pecho gira sobre el eje que mira a la cámara, así
        // los hombros se inclinan con la persona; el bajo (pelvis) se queda
        // plano, que es lo que hace un torso real al echarse a un lado.
        if (hueso.name === 'pecho' && Math.abs(estado.ladeo) > 1e-4) {
          qEje.setFromAxisAngle(EJE_FRENTE, estado.ladeo);
          qLocal.multiply(qEje);
        }
        qCurr.copy(qPadre).multiply(qLocal);
        acumQ[hueso.name] = qCurr.clone();
        // Delta del hueso: gira sobre su articulación y la lleva a p_joint. En
        // reposo vale la identidad, y el hijo se sitúa aplicándosela a su p0.
        mInv0.makeTranslation(-hueso.userData.p0.x, -hueso.userData.p0.y, -hueso.userData.p0.z);
        mDelta.compose(pJoint, qCurr, uno).multiply(mInv0);
        acumM[hueso.name] = mDelta.clone();
        hueso.matrixWorld.copy(mDelta);
        hueso.matrixWorldNeedsUpdate = false;
      }
      esqueleto.update();
      // Estado por fotograma: la página lo usa para decir cuánto está siguiendo
      // cada manga y avisar cuando un brazo se sale del encuadre.
      estado.ultimo = {
        yaw: estado.yaw,
        brazos: {
          L: { brazo: grados.brazoL || 0, codo: grados.antebrazoL || 0, mano: grados.manoL || 0, vis: vis(11) && vis(13) },
          R: { brazo: grados.brazoR || 0, codo: grados.antebrazoR || 0, mano: grados.manoR || 0, vis: vis(12) && vis(14) },
        },
        /* Giro sobre el propio eje, en grados (0 = sin retorcer) y torsión de
           la cintura (hombros respecto a caderas). */
        giroL: Math.round(((giros.manoL || 0) * 180) / Math.PI),
        giroR: Math.round(((giros.manoR || 0) * 180) / Math.PI),
        cintura: Math.round((estado.cintura * 180) / Math.PI),
        ladeo: Math.round((estado.ladeo * 180) / Math.PI),
        aplicados: estado.aplicados + 1,
        t: Date.now(),
      };
      estado.aplicados++;
      estado.valido = true;
      return true;
    }

    /** Posición deformada de un vértice (para pruebas y diagnóstico). */
    function posicionPiel(i) {
      const Pg = geo.attributes.position, S = geo.attributes.skinIndex, W = geo.attributes.skinWeight;
      const v = new THREE.Vector3().fromBufferAttribute(Pg, i);
      const out = new THREE.Vector3();
      const tmp = new THREE.Vector3();
      // BufferAttribute expone getX/getY/getZ/getW, no getComponent.
      const comp = (at, j, k) => (k === 0 ? at.getX(j) : k === 1 ? at.getY(j) : k === 2 ? at.getZ(j) : at.getW(j));
      for (let k = 0; k < 4; k++) {
        const w = comp(W, i, k);
        if (!w) continue;
        const b = huesos[comp(S, i, k)];
        // matrixWorld ya es el delta completo (boneInverse = identidad).
        tmp.copy(v).applyMatrix4(b.matrixWorld);
        out.addScaledVector(tmp, w);
      }
      return out;
    }

    return {
      malla, esqueleto, huesos, geometria: geo, material,
      aplicar, posicionPiel,
      get ultimo() { return estado.ultimo; },
      get aplicados() { return estado.aplicados; },
      get valido() { return estado.valido; },
      get vertices() { return nVert; },
    };
  }

  VRAR.prenda = { cargar, HUESOS, HUESOS_TRONCO, HUESOS_MANGA_LARGA };
})();

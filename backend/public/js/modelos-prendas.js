/* ============================================================
   MODELOS REALES · siete piezas de Sketchfab (CC-BY 4.0)
   ------------------------------------------------------------
   Carga única, normalización por caja envolvente y clones con
   geometría/materiales compartidos. Lo usan /tienda-virtual-realidad
   y /ambientes-tienda para rieles, baldas y exibidores.

   Los archivos están en /models/exhibidores/sketchfab/*.glb y fueron
   decimados + texturas reducidas con backend/tools/modelos3d/
   sketchfab_pipeline.py. No se descargan de Sketchfab en tiempo de
   ejecución.
   ============================================================ */
window.VM_MODELOS = (function () {
  'use strict';
  if (!window.THREE) return null;

  const BASE = '/models/exhibidores/sketchfab/';
  const DEFS = {
    vestido: {
      archivo: 'vestido-blanco.glb', nombre: 'White Evening Gown Dress',
      autor: 'Style3D CG', objetivo: { alto: 1.18, ancho: 0.62 },
    },
    camisa: {
      archivo: 'camisa-formal.glb', nombre: 'Realistic Dress Shirt',
      autor: 'MotionStudioArts', objetivo: { alto: 0.54, ancho: 0.78 },
    },
    chaqueta: {
      archivo: 'chaqueta-denim.glb', nombre: 'Modern Denim Jacket',
      autor: 'OsvaldoOrtega', objetivo: { alto: 0.48, ancho: 0.80 },
    },
    pantalon: {
      archivo: 'pantalon.glb', nombre: 'pants',
      autor: 'MalahovaVladislava', objetivo: { alto: 0.98, ancho: 0.48 },
    },
    zapatos: {
      archivo: 'zapatillas-beige.glb', nombre: 'beige cute Sneakers',
      autor: 'biea5930', objetivo: { mayor: 0.30 },
    },
    bolso: {
      archivo: 'bolso-simple.glb', nombre: 'Simple Handbag (Mockup Asset) GameReady',
      autor: 'kane_sk06', objetivo: { mayor: 0.30 },
    },
    collar: {
      archivo: 'collar-oro.glb', nombre: 'Gold necklace / chain',
      autor: 'Mckai', objetivo: { mayor: 0.24 },
    },
  };

  const CATEGORIA = {
    'vestidos': 'vestido',
    'vestidos de noche': 'vestido',
    'fiesta': 'vestido',
    'traje de bano': 'vestido',
    'blusas y tops': 'camisa',
    'blusas': 'camisa',
    'camiseria': 'camisa',
    'camisas': 'camisa',
    'ropa interior': 'camisa',
    'joyeria': 'collar',
    'accesorios': 'bolso',
    'bolsos': 'bolso',
    'calzado': 'zapatos',
    'relojes': null,
    'sastreria': 'chaqueta',
    'oficina': 'chaqueta',
    'abrigos': 'chaqueta',
    'chaquetas': 'chaqueta',
    'pantalones': 'pantalon',
    'deportivo': 'camisa',
    'athleisure': 'camisa',
    'streetwear': 'chaqueta',
    'urbano': 'chaqueta',
    'ropa exterior': 'chaqueta',
    'conjuntos': 'chaqueta',
    'casual': 'camisa',
  };

  const cache = new Map();
  const vuelos = new Map();
  const variantes = new Map();
  let precarga = null;

  const normal = (s) => String(s == null ? '' : s)
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();

  function cargar(tipo) {
    if (cache.has(tipo)) return Promise.resolve(cache.get(tipo));
    if (vuelos.has(tipo)) return vuelos.get(tipo);
    const def = DEFS[tipo];
    if (!def) return Promise.resolve(null);

    const promesa = new Promise((resolve) => {
      const loader = new THREE.GLTFLoader();
      loader.load(BASE + def.archivo, (gltf) => {
        try {
          const raiz = gltf.scene;
          const caja = new THREE.Box3().setFromObject(raiz);
          if (caja.isEmpty()) { resolve(null); return; }
          const tam = new THREE.Vector3();
          const centro = new THREE.Vector3();
          caja.getSize(tam);
          caja.getCenter(centro);
          const mayor = Math.max(tam.x, tam.y, tam.z) || 1;
          const k = 1 / mayor;
          raiz.scale.setScalar(k);
          raiz.position.set(-centro.x * k, -caja.min.y * k, -centro.z * k);
          raiz.updateMatrixWorld(true);

          raiz.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.receiveShadow = true;
            o.frustumCulled = false;
            if (o.geometry) {
              o.geometry.userData = o.geometry.userData || {};
              o.geometry.userData.vmCompartida = true;
            }
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((m) => {
              if (!m) return;
              m.userData = m.userData || {};
              m.userData.vmCompartida = true;
              m.userData.vmTipo = tipo;
            });
          });

          const dims = tam.clone().multiplyScalar(k);
          const dato = {
            tipo,
            def,
            molde: raiz,
            dims,
            alto: dims.y,
            ancho: dims.x,
            fondo: dims.z,
          };
          cache.set(tipo, dato);
          resolve(dato);
        } catch (err) {
          console.warn('[VM_MODELOS] no se pudo normalizar', tipo, err.message);
          resolve(null);
        }
      }, undefined, (err) => {
        console.warn('[VM_MODELOS] no se pudo cargar', tipo, err && err.message);
        resolve(null);
      });
    });

    vuelos.set(tipo, promesa);
    return promesa;
  }

  function precargar() {
    if (!precarga) {
      precarga = Promise.all(Object.keys(DEFS).map(cargar)).then(() => {
        const ok = Object.keys(DEFS).filter((t) => cache.has(t));
        console.info(`[VM_MODELOS] ${ok.length}/7 modelos listos: ${ok.join(', ')}`);
        return ok;
      });
    }
    return precarga;
  }

  function varianteMaterial(material, tinte, clave) {
    const id = material.uuid + '|' + clave;
    if (variantes.has(id)) return variantes.get(id);
    let clon;
    try { clon = material.clone(); } catch (e) { return material; }
    if (clon.color) clon.color = clon.color.clone().multiply(tinte);
    clon.userData = Object.assign({}, material.userData, {
      vmCompartida: true,
      vmVariante: clave,
    });
    variantes.set(id, clon);
    return clon;
  }

  /**
   * Crea una copia ya escalada. `alto`, `ancho`, `fondo` o `mayor` son
   * medidas reales en metros; la base queda en y=0 y el centro en x=z=0.
   */
  function crear(tipo, opciones) {
    const opts = opciones || {};
    const dato = cache.get(tipo);
    if (!dato) return null;

    const grupo = dato.molde.clone(true);
    if (opts.color != null) {
      const tinte = new THREE.Color(opts.color).lerp(new THREE.Color(0xffffff), 0.38);
      const clave = new THREE.Color(opts.color).getHexString();
      grupo.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        o.material = mats.map((m) => (m ? varianteMaterial(m, tinte, clave) : m));
      });
    }

    let k = 1;
    if (opts.alto) k = Math.min(k, opts.alto / (dato.dims.y || 1));
    if (opts.ancho) k = Math.min(k, opts.ancho / (dato.dims.x || 1));
    if (opts.fondo) k = Math.min(k, opts.fondo / (dato.dims.z || 1));
    if (opts.mayor) {
      k = Math.min(k, opts.mayor / Math.max(dato.dims.x, dato.dims.y, dato.dims.z));
    }
    if (opts.escala) k *= opts.escala;
    grupo.scale.setScalar(k);

    const rotX = opts.rotX != null ? opts.rotX : (dato.def.rotX || 0);
    const rotY = opts.rotY != null ? opts.rotY : 0;
    grupo.rotation.set(rotX, rotY, 0);
    grupo.updateMatrixWorld(true);

    // Recolocar la base en y=0 y centrar en x/z DESPUÉS de rotar y escalar.
    const caja = new THREE.Box3().setFromObject(grupo);
    if (!caja.isEmpty()) {
      const centro = new THREE.Vector3();
      caja.getCenter(centro);
      grupo.position.x -= centro.x;
      grupo.position.y -= caja.min.y;
      grupo.position.z -= centro.z;
      grupo.updateMatrixWorld(true);
      const tam = new THREE.Vector3();
      caja.getSize(tam);
      grupo.userData.vmAlto = tam.y;
      grupo.userData.vmAncho = tam.x;
      grupo.userData.vmFondo = tam.z;
    }
    grupo.userData.vmTipo = tipo;
    grupo.userData.vmObjetivo = dato.def.objetivo;
    return grupo;
  }

  function tipoDeCategoria(categoria) {
    const clave = normal(categoria);
    return Object.prototype.hasOwnProperty.call(CATEGORIA, clave) ? CATEGORIA[clave] : null;
  }

  function tipoDeProducto(prod) {
    if (!prod) return 'camisa';
    const texto = normal([prod.name, prod.category, prod.color, prod.emoji].join(' '));
    if (/calzado|zapato|zapatilla|sneaker|stiletto|sandalia|bota/.test(texto)) return 'zapatos';
    if (/bolso|clutch|cartera|mochila|\bbag\b/.test(texto)) return 'bolso';
    if (/collar|necklace|joya|gargantilla|pulsera/.test(texto)) return 'collar';
    if (/pantalon|jean|short/.test(texto)) return 'pantalon';
    if (/vestido|dress|gala|noche|fiesta/.test(texto)) return 'vestido';
    if (/chaqueta|abrigo|blazer|bomber|jacket|sastrer|traje|conjunto|hoodie|sudadera/.test(texto)) return 'chaqueta';
    if (/camisa|blusa|top|oxford|shirt|camiser/.test(texto)) return 'camisa';
    return tipoDeCategoria(prod.category) || 'camisa';
  }

  function objetivo(tipo) {
    const def = DEFS[tipo];
    return def ? Object.assign({}, def.objetivo) : null;
  }

  return {
    BASE,
    DEFS,
    cargar,
    precargar,
    crear,
    tipoDeCategoria,
    tipoDeProducto,
    objetivo,
    get listo() { return Object.keys(DEFS).every((t) => cache.has(t)); },
    get cargados() { return Array.from(cache.keys()); },
  };
})();

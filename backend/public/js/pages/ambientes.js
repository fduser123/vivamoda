// =====================================================================
// VivaModa · Ambientes 3D por categoría  (/ambientes-tienda)
// ---------------------------------------------------------------------
// Dos modos sobre el mismo decorado de TRES PAREDES (fondo + laterales,
// frente abierto):
//
//   · Ambiente  → un solo cubículo de la categoría elegida, orbitable.
//   · Pasillo   → los 26 cubículos en un mercado: 13 a cada lado de una
//                 avenida central, con columnas, dinteles, coronación,
//                 pérgola con lámparas, alfombra, bancos, jardineras y
//                 dos portales de cierre para que no se vea hueco.
//
// Cada set expone sus COLISIONES en `userData.colisiones` (rectángulos
// en el plano XZ) y su zona caminable en `userData.limites`, listas
// para el avatar con WASD que se montará después. `VivaAmbientes.colisiona()`
// resuelve círculo contra rectángulo.
// =====================================================================
window.VivaAmbientes = (function () {
  'use strict';

  // Medidas del decorado en metros. El frente queda abierto en z = +fondo/2.
  const SET = { ancho: 10, fondo: 8, alto: 3.6, grosor: 0.18 };

  // ── Catálogo: 26 categorías reales (GET /api/categories) ────────────
  const CATEGORIAS = [
    // Damas
    { id: 'vestidos', nombre: 'Vestidos', genero: 'Damas', total: 9, morfo: 'ropa', acento: 0xd6103c, pared: '#f3e7e3', suelo: '#cba98a' },
    { id: 'vestidos-de-noche', nombre: 'Vestidos de Noche', genero: 'Damas', total: 1, morfo: 'ropa', acento: 0xd4af37, pared: '#2c1f2b', suelo: '#4b3742', oscuro: true },
    { id: 'fiesta', nombre: 'Fiesta', genero: 'Damas', total: 1, morfo: 'ropa', acento: 0xc026a3, pared: '#f0e4ef', suelo: '#b79ca8' },
    { id: 'blusas-y-tops', nombre: 'Blusas y Tops', genero: 'Damas', total: 5, morfo: 'ropa', acento: 0xe0708f, pared: '#f6eee9', suelo: '#d3b49a' },
    { id: 'blusas', nombre: 'Blusas', genero: 'Damas', total: 2, morfo: 'ropa', acento: 0xc96a83, pared: '#f5eee9', suelo: '#d0b298' },
    { id: 'joyeria', nombre: 'Joyería', genero: 'Damas', total: 83, morfo: 'joyas', acento: 0xc9a227, pared: '#efe7dc', suelo: '#8d7a63' },
    { id: 'accesorios', nombre: 'Accesorios', genero: 'Damas · Caballeros · Niños', total: 105, morfo: 'accesorios', acento: 0xa8703f, pared: '#efe6dc', suelo: '#b99b7c' },
    { id: 'bolsos', nombre: 'Bolsos', genero: 'Damas · Caballeros · Niños', total: 53, morfo: 'bolsos', acento: 0x8c5a3c, pared: '#eae1d6', suelo: '#a98763' },
    { id: 'calzado', nombre: 'Calzado', genero: 'Damas · Caballeros', total: 18, morfo: 'calzado', acento: 0x2b2b33, pared: '#eeebe7', suelo: '#8f8073' },
    { id: 'relojes', nombre: 'Relojes', genero: 'Damas · Caballeros · Niños', total: 10, morfo: 'relojes', acento: 0x2f4a63, pared: '#eceae6', suelo: '#7d6f61' },
    { id: 'ropa-interior', nombre: 'Ropa Interior', genero: 'Damas · Caballeros', total: 7, morfo: 'ropa', acento: 0xc98f9a, pared: '#f7efec', suelo: '#d8c3b4' },
    { id: 'traje-de-bano', nombre: 'Traje de Baño', genero: 'Damas', total: 2, morfo: 'bano', acento: 0x12b3c9, pared: '#eaf4f2', suelo: '#cbb99f' },

    // Caballeros
    { id: 'camiseria', nombre: 'Camisería', genero: 'Caballeros', total: 5, morfo: 'ropa', acento: 0x2f5d8a, pared: '#eeede8', suelo: '#b0916d' },
    { id: 'camisas', nombre: 'Camisas', genero: 'Caballeros', total: 3, morfo: 'ropa', acento: 0x3f6d8c, pared: '#efeee9', suelo: '#b3936f' },
    { id: 'sastreria', nombre: 'Sastrería', genero: 'Damas · Caballeros', total: 2, morfo: 'ropa', acento: 0x1f2a3a, pared: '#e9e6e0', suelo: '#7a6549' },
    { id: 'oficina', nombre: 'Oficina', genero: 'Damas', total: 1, morfo: 'ropa', acento: 0x46536b, pared: '#ecebe7', suelo: '#9b8b78' },
    { id: 'casual', nombre: 'Casual', genero: 'Damas · Caballeros', total: 11, morfo: 'ropa', acento: 0xc98a4b, pared: '#f2ebe1', suelo: '#c2a17c' },
    { id: 'abrigos', nombre: 'Abrigos', genero: 'Damas', total: 2, morfo: 'ropa', acento: 0x6b4f3a, pared: '#eee8e0', suelo: '#8d7256' },
    { id: 'chaquetas', nombre: 'Chaquetas', genero: 'Caballeros', total: 2, morfo: 'ropa', acento: 0x3a4a3f, pared: '#ebe9e3', suelo: '#94806a' },
    { id: 'pantalones', nombre: 'Pantalones', genero: 'Damas · Caballeros', total: 3, morfo: 'ropa', acento: 0x414a57, pared: '#edece8', suelo: '#9c8a75' },
    { id: 'deportivo', nombre: 'Deportivo', genero: 'Damas · Caballeros', total: 4, morfo: 'deportivo', acento: 0x12a37a, pared: '#ecefec', suelo: '#8fa08f' },
    { id: 'athleisure', nombre: 'Athleisure', genero: 'Caballeros', total: 1, morfo: 'deportivo', acento: 0x1f7f9c, pared: '#e9efef', suelo: '#8d9c9c' },

    // Niños
    { id: 'streetwear', nombre: 'Streetwear', genero: 'Niños', total: 1, morfo: 'infantil', acento: 0x6c4bd6, pared: '#efeaf8', suelo: '#c3b4d8' },
    { id: 'urbano', nombre: 'Urbano', genero: 'Niños', total: 1, morfo: 'infantil', acento: 0x3b6bd6, pared: '#e9eef8', suelo: '#b4c0d8' },
    { id: 'ropa-exterior', nombre: 'Ropa Exterior', genero: 'Niños', total: 1, morfo: 'infantil', acento: 0x4a7a53, pared: '#eef3ec', suelo: '#b6c6ae' },
    { id: 'conjuntos', nombre: 'Conjuntos', genero: 'Niños', total: 1, morfo: 'infantil', acento: 0xe8734a, pared: '#f8eee8', suelo: '#dcbfa8' },
  ];

  // Semilla fija: las prendas y los pliegues caen siempre igual dentro del
  // mismo ambiente, así las capturas y las revisiones son reproducibles.
  let semilla = 20261106;
  function azar() {
    semilla = (semilla * 1664525 + 1013904223) % 4294967296;
    return semilla / 4294967296;
  }

  // Los ambientes de joyería llevan focos propios; en el pasillo se apagan
  // porque 26 copias de esos focos reventarían el límite de luces.
  let conLuces = true;

  // ── Texturas procedurales (sin archivos externos) ───────────────────
  function lienzo(ancho, alto, pintar) {
    const c = document.createElement('canvas');
    c.width = ancho;
    c.height = alto;
    pintar(c.getContext('2d'), ancho, alto);
    return c;
  }

  function textura(canvas, rx, ry) {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx || 1, ry || 1);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 8;
    return t;
  }

  function texturaYeso() {
    return textura(lienzo(256, 256, (g, w, h) => {
      g.fillStyle = '#f6f3f0';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = `rgba(${azar() > 0.5 ? '255,255,255' : '90,80,74'},${0.03 + azar() * 0.05})`;
        g.fillRect(azar() * w, azar() * h, 1 + azar() * 2, 1 + azar() * 2);
      }
      for (let i = 0; i < 9; i++) {
        g.fillStyle = `rgba(90,80,74,${0.02 + azar() * 0.02})`;
        g.fillRect(azar() * w, 0, 1 + azar() * 3, h);
      }
    }), 3, 1.6);
  }

  function texturaMadera() {
    return textura(lienzo(512, 512, (g, w, h) => {
      g.fillStyle = '#e9dfd3';
      g.fillRect(0, 0, w, h);
      const tabla = 64;
      for (let y = 0; y < h; y += tabla) {
        g.fillStyle = `rgba(110,88,66,${0.04 + azar() * 0.07})`;
        g.fillRect(0, y, w, tabla);
        g.fillStyle = 'rgba(80,60,44,0.42)';
        g.fillRect(0, y, w, 2);
        for (let i = 0; i < 6; i++) {
          g.strokeStyle = `rgba(96,72,50,${0.05 + azar() * 0.07})`;
          g.lineWidth = 1 + azar() * 1.4;
          g.beginPath();
          const y0 = y + 6 + azar() * (tabla - 12);
          g.moveTo(0, y0);
          g.bezierCurveTo(w * 0.33, y0 + (azar() - 0.5) * 7, w * 0.66, y0 + (azar() - 0.5) * 7, w, y0 + (azar() - 0.5) * 4);
          g.stroke();
        }
        if (azar() > 0.6) {
          const nx = azar() * w;
          const ny = y + 10 + azar() * (tabla - 20);
          g.strokeStyle = 'rgba(90,66,46,0.28)';
          g.lineWidth = 1.2;
          g.beginPath();
          g.ellipse(nx, ny, 4 + azar() * 5, 2 + azar() * 3, azar(), 0, Math.PI * 2);
          g.stroke();
        }
      }
    }), 3, 2.4);
  }

  function texturaAlfombra(css) {
    return textura(lienzo(256, 256, (g, w, h) => {
      g.fillStyle = css;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.26)';
      g.lineWidth = 6;
      g.strokeRect(14, 14, w - 28, h - 28);
      g.strokeStyle = 'rgba(255,255,255,0.14)';
      g.lineWidth = 2;
      g.strokeRect(26, 26, w - 52, h - 52);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(0,0,0,${0.02 + azar() * 0.05})`;
        g.fillRect(azar() * w, azar() * h, 2, 2);
      }
    }), 1, 1);
  }

  function texturaLetrero(tema) {
    const acento = '#' + new THREE.Color(tema.acento).getHexString();
    return textura(lienzo(1024, 256, (g, w, h) => {
      g.fillStyle = tema.oscuro ? '#120c14' : '#1b1018';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = tema.oscuro ? 'rgba(212,175,55,0.5)' : 'rgba(201,162,39,0.45)';
      g.lineWidth = 4;
      g.strokeRect(16, 16, w - 32, h - 32);
      g.fillStyle = '#f7f1ea';
      g.font = '700 78px "Plus Jakarta Sans", Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const marca = 'VIVAMODA';
      const paso = 42;
      let x = w / 2 - (marca.length * paso) / 2 + paso / 2;
      for (const letra of marca) {
        g.fillText(letra, x, 92);
        x += paso;
      }
      g.fillStyle = acento;
      g.fillRect(w / 2 - 120, 146, 240, 3);
      g.fillStyle = 'rgba(247,241,234,0.9)';
      g.font = '600 40px "Plus Jakarta Sans", Arial, sans-serif';
      g.fillText(tema.nombre.toUpperCase(), w / 2, 196);
    }), 1, 1);
  }

  // Placa de la fachada de cada cubículo en el pasillo.
  function texturaPlaca(tema) {
    const acento = '#' + new THREE.Color(tema.acento).getHexString();
    return textura(lienzo(768, 128, (g, w, h) => {
      g.fillStyle = '#1a1219';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = acento;
      g.lineWidth = 3;
      g.strokeRect(7, 7, w - 14, h - 14);
      g.fillStyle = '#f7f1ea';
      g.font = '700 40px "Plus Jakarta Sans", Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(tema.nombre.toUpperCase(), w / 2, h / 2 - 6);
      g.fillStyle = acento;
      g.fillRect(w / 2 - 70, h - 26, 140, 3);
    }), 1, 1);
  }

  function texturaMercado() {
    return textura(lienzo(1024, 192, (g, w, h) => {
      g.fillStyle = '#160f16';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(201,162,39,0.55)';
      g.lineWidth = 4;
      g.strokeRect(14, 14, w - 28, h - 28);
      g.fillStyle = '#f7f1ea';
      g.font = '700 62px "Plus Jakarta Sans", Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('MERCADO VIVAMODA', w / 2, 78);
      g.fillStyle = 'rgba(201,162,39,0.9)';
      g.font = '600 26px "Plus Jakarta Sans", Arial, sans-serif';
      g.fillText('26 BOUTIQUES · PASILLO CENTRAL', w / 2, 140);
    }), 1, 1);
  }

  function crearMateriales(tema) {
    const acento = new THREE.Color(tema.acento);
    return {
      yeso: new THREE.MeshStandardMaterial({ map: texturaYeso(), color: new THREE.Color(tema.pared), roughness: 0.94, metalness: 0 }),
      zocalo: new THREE.MeshStandardMaterial({ color: tema.oscuro ? 0x1d1720 : 0x8a7668, roughness: 0.6, metalness: 0.08 }),
      madera: new THREE.MeshStandardMaterial({ map: texturaMadera(), color: new THREE.Color(tema.suelo), roughness: 0.72, metalness: 0.03 }),
      maderaOscura: new THREE.MeshStandardMaterial({ color: new THREE.Color(tema.suelo).multiplyScalar(0.62), roughness: 0.68 }),
      metal: new THREE.MeshStandardMaterial({ color: 0xb6a598, roughness: 0.34, metalness: 0.72 }),
      laton: new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.3, metalness: 0.8 }),
      lino: new THREE.MeshStandardMaterial({ color: tema.oscuro ? 0x33272f : 0xf7f2ec, roughness: 0.9 }),
      acento: new THREE.MeshStandardMaterial({ color: acento, roughness: 0.55 }),
      acentoSuave: new THREE.MeshStandardMaterial({ color: acento.clone().lerp(new THREE.Color(0xffffff), 0.62), roughness: 0.82 }),
      secundario: new THREE.MeshStandardMaterial({ color: new THREE.Color(tema.acento).offsetHSL(0.45, -0.1, -0.05), roughness: 0.6 }),
      maniqui: new THREE.MeshStandardMaterial({ color: tema.oscuro ? 0xb9a99c : 0xd8c6b7, roughness: 0.52, metalness: 0.02 }),
      cristal: new THREE.MeshStandardMaterial({ color: 0xdfe8ea, roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.32 }),
      oscuro: new THREE.MeshStandardMaterial({ color: 0x1b1018, roughness: 0.7 }),
    };
  }

  function caja(ancho, alto, fondo, material, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(ancho, alto, fondo), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  function cilindro(r1, r2, alto, material, x, y, z, seg) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, alto, seg || 16), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // Caché de materiales por color: al fusionar el pasillo, cada material
  // distinto es una llamada de dibujo, así que conviene no crear uno por
  // prenda. Se reinicia en cada set (los materiales se liberan al salir).
  let cacheTela = new Map();

  function tela(color) {
    const clave = String(color);
    if (!cacheTela.has(clave)) {
      cacheTela.set(clave, new THREE.MeshStandardMaterial({ color, roughness: 0.87 }));
    }
    return cacheTela.get(clave);
  }

  // Copia exacta de uno de los siete GLB reales. El módulo compartido
  // normaliza la pieza y devuelve una copia con geometría compartida; si
  // todavía no está cargada, el ambiente conserva su forma procedural.
  function modeloDe(tipo, opciones) {
    return (window.VM_MODELOS && tipo)
      ? window.VM_MODELOS.crear(tipo, opciones || {})
      : null;
  }

  function tipoDeTema(tema) {
    return window.VM_MODELOS
      ? window.VM_MODELOS.tipoDeCategoria(tema && tema.id)
      : null;
  }

  // ── Piezas reutilizables ────────────────────────────────────────────
  function crearSuelo(mat) {
    const g = new THREE.Group();
    g.name = 'suelo';
    const suelo = new THREE.Mesh(new THREE.PlaneGeometry(SET.ancho + 0.4, SET.fondo + 0.4), mat.madera);
    suelo.rotation.x = -Math.PI / 2;
    suelo.receiveShadow = true;
    g.add(suelo);
    const plato = caja(SET.ancho + 0.4, 0.12, SET.fondo + 0.4, mat.zocalo, 0, -0.061, 0);
    plato.castShadow = false;
    g.add(plato);
    return g;
  }

  function crearParedFondo(tema, mat) {
    const g = new THREE.Group();
    g.name = 'pared-fondo';
    const z = -SET.fondo / 2;
    const cara = z + SET.grosor / 2;

    g.add(caja(SET.ancho, SET.alto, SET.grosor, mat.yeso, 0, SET.alto / 2, z));
    g.add(caja(SET.ancho, 0.15, 0.06, mat.zocalo, 0, 0.075, cara + 0.03));
    g.add(caja(SET.ancho, 0.09, 0.08, mat.yeso, 0, SET.alto - 0.12, cara + 0.04));

    for (const x of [-3.2, 0, 3.2]) {
      g.add(caja(0.2, SET.alto, 0.055, mat.yeso, x, SET.alto / 2, cara + 0.028));
    }

    const mapa = texturaLetrero(tema);
    const letrero = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.8),
      new THREE.MeshStandardMaterial({ map: mapa, emissiveMap: mapa, emissive: 0xffffff, emissiveIntensity: tema.oscuro ? 0.6 : 0.3, roughness: 0.5, metalness: 0.1 })
    );
    letrero.position.set(0, 2.78, cara + 0.06);
    g.add(letrero);

    return g;
  }

  function crearParedLateral(tema, mat, lado) {
    const g = new THREE.Group();
    g.name = lado < 0 ? 'pared-izquierda' : 'pared-derecha';
    const x = (lado * SET.ancho) / 2;
    const cara = x - (lado * SET.grosor) / 2;

    g.add(caja(SET.grosor, SET.alto, SET.fondo, mat.yeso, x, SET.alto / 2, 0));
    g.add(caja(0.06, 0.15, SET.fondo, mat.zocalo, cara - lado * 0.03, 0.075, 0));
    g.add(caja(0.08, 0.09, SET.fondo, mat.yeso, cara - lado * 0.04, SET.alto - 0.12, 0));
    for (const z of [-2.1, 0.4]) {
      g.add(caja(0.055, SET.alto, 0.2, mat.yeso, cara - lado * 0.028, SET.alto / 2, z));
    }

    return g;
  }

  function crearCercha(mat) {
    const g = new THREE.Group();
    g.name = 'cercha';
    const y = SET.alto + 0.34;
    const z = SET.fondo / 2 - 0.16;

    const viga = cilindro(0.05, 0.05, SET.ancho + 0.5, mat.metal, 0, y, z, 14);
    viga.rotation.z = Math.PI / 2;
    g.add(viga);
    const viga2 = cilindro(0.032, 0.032, SET.ancho + 0.5, mat.metal, 0, y - 0.26, z, 12);
    viga2.rotation.z = Math.PI / 2;
    g.add(viga2);

    for (let i = 0; i < 8; i++) {
      const d = cilindro(0.014, 0.014, 0.34, mat.metal, -4.2 + i * 1.2 + 0.6, y - 0.13, z, 8);
      d.rotation.z = i % 2 ? 0.72 : -0.72;
      g.add(d);
    }

    for (const s of [-1, 1]) {
      g.add(cilindro(0.05, 0.05, y, mat.metal, s * (SET.ancho / 2 + 0.16), y / 2, z, 14));
      g.add(cilindro(0.16, 0.2, 0.05, mat.metal, s * (SET.ancho / 2 + 0.16), 0.025, z, 18));
    }

    for (const x of [-3.1, 0, 3.1]) {
      g.add(cilindro(0.012, 0.012, 0.3, mat.metal, x, y - 0.44, z, 8));
      const cuerpo = cilindro(0.11, 0.13, 0.26, mat.oscuro, x, y - 0.66, z, 18);
      cuerpo.rotation.x = 0.5;
      g.add(cuerpo);
      const lente = new THREE.Mesh(
        new THREE.CircleGeometry(0.1, 20),
        new THREE.MeshStandardMaterial({ color: 0xfff3dd, emissive: 0xffe6c4, emissiveIntensity: 2.2, roughness: 0.4 })
      );
      lente.position.set(x, y - 0.76, z - 0.07);
      lente.rotation.x = Math.PI - 0.5;
      g.add(lente);
    }

    return g;
  }

  function crearAlfombra(tema, x, z, ancho, fondo) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(ancho, fondo),
      new THREE.MeshStandardMaterial({ map: texturaAlfombra('#' + new THREE.Color(tema.acento).multiplyScalar(0.7).getHexString()), roughness: 0.98 })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.008, z);
    m.receiveShadow = true;
    return m;
  }

  function crearPlanta(mat, x, z) {
    const g = new THREE.Group();
    g.name = 'planta';
    g.position.set(x, 0, z);
    const maceta = cilindro(0.24, 0.18, 0.42, mat.zocalo, 0, 0.21, 0, 24);
    g.add(maceta);
    const verde = new THREE.MeshStandardMaterial({ color: 0x4a6b52, roughness: 0.92 });
    for (let i = 0; i < 7; i++) {
      const hoja = new THREE.Mesh(new THREE.SphereGeometry(0.2 + azar() * 0.14, 12, 10), verde);
      hoja.position.set((azar() - 0.5) * 0.45, 0.55 + azar() * 0.55, (azar() - 0.5) * 0.45);
      hoja.scale.y = 0.72 + azar() * 0.5;
      hoja.castShadow = true;
      g.add(hoja);
    }
    g.add(cilindro(0.016, 0.02, 0.6, new THREE.MeshStandardMaterial({ color: 0x5c6b4a, roughness: 0.9 }), 0, 0.62, 0, 8));
    return g;
  }

  function crearManiqui(tema, mat, x, z, giro, escala) {
    const g = new THREE.Group();
    g.name = 'maniqui';
    g.position.set(x, 0, z);
    g.rotation.y = giro || 0;
    if (escala) g.scale.setScalar(escala);

    g.add(cilindro(0.32, 0.36, 0.05, mat.metal, 0, 0.025, 0, 32));
    g.add(cilindro(0.05, 0.05, 0.62, mat.metal, 0, 0.35, 0, 16));

    const torso = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.02, 0), new THREE.Vector2(0.2, 0.04), new THREE.Vector2(0.235, 0.2),
      new THREE.Vector2(0.255, 0.44), new THREE.Vector2(0.235, 0.66), new THREE.Vector2(0.17, 0.83),
      new THREE.Vector2(0.07, 0.88), new THREE.Vector2(0.03, 0.9),
    ], 32), mat.maniqui);
    torso.position.y = 0.62;
    torso.castShadow = true;
    g.add(torso);

    g.add(cilindro(0.035, 0.04, 0.1, mat.metal, 0, 1.57, 0, 12));
    const remate = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), mat.laton);
    remate.position.y = 1.65;
    g.add(remate);

    const vestido = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.26, 0), new THREE.Vector2(0.29, 0.22), new THREE.Vector2(0.28, 0.42),
      new THREE.Vector2(0.24, 0.58), new THREE.Vector2(0.16, 0.66), new THREE.Vector2(0.1, 0.7),
    ], 32), new THREE.MeshStandardMaterial({ color: tema.acento, roughness: 0.82, side: THREE.DoubleSide }));
    vestido.position.y = 0.72;
    g.add(vestido);

    return g;
  }

  function prendaColgada(color, escala) {
    const g = new THREE.Group();
    const e = escala || 1;
    const t = tela(color);
    const cuerpo = caja(0.3 * e, 0.74 * e, 0.05 * e, t, 0, -0.37 * e, 0);
    cuerpo.rotation.z = (azar() - 0.5) * 0.04;
    g.add(cuerpo);
    g.add(caja(0.36 * e, 0.1 * e, 0.055 * e, t, 0, 0.02 * e, 0));
    const gancho = new THREE.Mesh(new THREE.TorusGeometry(0.04 * e, 0.007 * e, 6, 14, Math.PI * 1.4), new THREE.MeshStandardMaterial({ color: 0xb6a598, metalness: 0.7, roughness: 0.35 }));
    gancho.position.y = 0.09 * e;
    g.add(gancho);
    return g;
  }

  function crearRiel(tema, mat, opts) {
    const { x = 0, z = 0, giro = 0, largo = 1.6, alto = 1.72, n = 6, escala = 1 } = opts || {};
    const g = new THREE.Group();
    g.name = 'riel';
    g.position.set(x, 0, z);
    g.rotation.y = giro;

    for (const s of [-1, 1]) {
      g.add(cilindro(0.026, 0.026, alto, mat.metal, (s * largo) / 2, alto / 2, 0, 14));
      const pata = cilindro(0.022, 0.022, 0.58, mat.metal, (s * largo) / 2, 0.03, 0, 12);
      pata.rotation.z = Math.PI / 2;
      g.add(pata);
    }
    const barra = cilindro(0.02, 0.02, largo, mat.metal, 0, alto, 0, 14);
    barra.rotation.z = Math.PI / 2;
    g.add(barra);

    const paleta = [tema.acento, 0x2f3a4d, 0xd9c7a3, 0x6d7f6a, 0x8c5a3c, 0x4b41e1];
    const tipo = tipoDeTema(tema);
    const base = tipo && window.VM_MODELOS ? window.VM_MODELOS.objetivo(tipo) : null;
    for (let i = 0; i < n; i++) {
      const color = paleta[(i + Math.floor(azar() * 2)) % paleta.length];
      const x = -largo / 2 + 0.14 + (i * (largo - 0.28)) / Math.max(1, n - 1);
      let clon = null;
      if (base) {
        // El ancho se limita para que seis prendas seguidas no se pisen;
        // la altura conserva la proporción real del modelo.
        clon = modeloDe(tipo, {
          alto: base.alto * escala,
          ancho: Math.min(base.ancho || 0.6, 0.50) * escala,
          color: i % 4 === 0 ? null : color,
        });
      }
      if (clon) {
        const altoClon = clon.userData.vmAlto || 0.8;
        const p = new THREE.Group();
        p.name = 'prenda';
        p.position.set(x, alto - 0.10 - altoClon, 0);
        p.rotation.y = (azar() - 0.5) * 0.16;
        clon.rotation.y = (azar() - 0.5) * 0.10;
        p.add(clon);
        const gancho = new THREE.Mesh(
          new THREE.TorusGeometry(0.032 * escala, 0.005 * escala, 6, 12, Math.PI * 1.3),
          mat.metal,
        );
        gancho.position.y = altoClon + 0.035 * escala;
        gancho.rotation.z = Math.PI * 0.18;
        p.add(gancho);
        g.add(p);
      } else {
        const p = prendaColgada(color, escala);
        p.position.set(x, alto - 0.14, 0);
        g.add(p);
      }
    }
    return g;
  }

  function crearMostrador(mat, tema, x, z, ancho, giro) {
    const g = new THREE.Group();
    g.name = 'mostrador';
    g.position.set(x || 0, 0, z || 0);
    g.rotation.y = giro || 0;
    const a = ancho || 2.4;
    g.add(caja(a, 0.82, 1.0, mat.lino, 0, 0.41, 0));
    g.add(caja(a + 0.12, 0.07, 1.12, mat.madera, 0, 0.86, 0));
    g.add(caja(a - 0.1, 0.05, 0.9, mat.zocalo, 0, 0.025, 0));
    return g;
  }

  function crearBanco(mat, x, z, giro) {
    const g = new THREE.Group();
    g.name = 'banco';
    g.position.set(x, 0, z);
    g.rotation.y = giro || 0;
    g.add(caja(1.1, 0.09, 0.42, mat.madera, 0, 0.42, 0));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        g.add(cilindro(0.024, 0.024, 0.42, mat.metal, sx * 0.48, 0.21, sz * 0.15, 10));
      }
    }
    return g;
  }

  function crearPodio(mat, x, z, alto) {
    const g = new THREE.Group();
    g.name = 'podio';
    g.position.set(x, 0, z);
    const h = alto || 0.55;
    g.add(cilindro(0.42, 0.46, h, mat.lino, 0, h / 2, 0, 32));
    g.add(cilindro(0.44, 0.44, 0.05, mat.acento, 0, h + 0.02, 0, 32));
    return g;
  }

  // Etiqueta frontal de la colección: placa de canvas, sin cargar fuentes.
  function etiquetaExhibidor(pieza) {
    const c = lienzo(640, 160, (g, w, h) => {
      g.fillStyle = '#17121f';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.18)';
      g.lineWidth = 3;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.textAlign = 'center';
      g.fillStyle = '#c9a227';
      g.font = '700 25px "Plus Jakarta Sans", Arial, sans-serif';
      g.fillText(pieza.categoria.toUpperCase(), w / 2, 48);
      g.fillStyle = '#ffffff';
      g.font = '700 32px "Plus Jakarta Sans", Arial, sans-serif';
      g.fillText(pieza.nombre, w / 2, 94);
      g.fillStyle = 'rgba(255,255,255,0.52)';
      g.font = '500 20px "Plus Jakarta Sans", Arial, sans-serif';
      g.fillText(pieza.credito, w / 2, 130);
    });
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 8;
    return new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.3),
      new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }),
    );
  }

  // Carga y normaliza una pieza para que quepa en su peana, sin depender
  // de la escala original del archivo (los GLB vienen en unidades distintas).
  function cargarPiezaExhibidor(pieza, soporte, grupo) {
    if (!THREE.GLTFLoader) return;
    const cargador = new THREE.GLTFLoader();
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
      const k = (pieza.altura || 0.9) / mayor;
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
      soporte.add(giro);
      if (grupo.userData.giros) grupo.userData.giros.push(giro);
    }, undefined, () => {});
  }

  function crearVitrina(mat, tema, x, z, giro) {
    const g = new THREE.Group();
    g.name = 'vitrina';
    g.position.set(x, 0, z);
    g.rotation.y = giro || 0;
    g.add(caja(0.92, 0.9, 0.6, mat.maderaOscura, 0, 0.45, 0));
    g.add(caja(0.86, 0.62, 0.54, mat.cristal, 0, 1.21, 0));
    g.add(caja(0.92, 0.06, 0.6, mat.maderaOscura, 0, 1.54, 0));
    const luz = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.02, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xfff4e2, emissive: 0xffe9c6, emissiveIntensity: 2.4 })
    );
    luz.position.set(0, 1.48, 0);
    g.add(luz);
    return g;
  }

  // ── Productos en miniatura ──────────────────────────────────────────
  function matSec(color) {
    const clave = 'sec-' + color;
    if (!cacheTela.has(clave)) {
      cacheTela.set(clave, new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.72), roughness: 0.6 }));
    }
    return cacheTela.get(clave);
  }

  function zapato(mat, color) {
    const g = new THREE.Group();
    const t = tela(color);
    g.add(caja(0.26, 0.03, 0.1, t, 0, 0.015, 0));
    g.add(caja(0.19, 0.07, 0.095, t, -0.02, 0.065, 0));
    g.add(caja(0.1, 0.025, 0.09, t, 0.06, 0.075, 0));
    g.add(caja(0.03, 0.05, 0.03, t, -0.11, 0.05, 0));
    return g;
  }

  function bolso(tema, color) {
    const g = new THREE.Group();
    const t = tela(color);
    g.add(caja(0.26, 0.2, 0.1, t, 0, 0.1, 0));
    g.add(caja(0.26, 0.06, 0.105, matSec(color), 0, 0.2, 0));
    const asa = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.009, 8, 18, Math.PI), matSec(color));
    asa.position.set(0, 0.22, 0);
    asa.rotation.y = Math.PI / 2;
    g.add(asa);
    g.add(caja(0.04, 0.02, 0.012, new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.8, roughness: 0.3 }), 0.08, 0.2, 0.055));
    return g;
  }

  function reloj(mat) {
    const g = new THREE.Group();
    const correa = new THREE.MeshStandardMaterial({ color: 0x2a2228, roughness: 0.55 });
    g.add(caja(0.035, 0.1, 0.008, correa, 0, 0.085, 0));
    g.add(caja(0.035, 0.1, 0.008, correa, 0, -0.085, 0));
    const cajaR = cilindro(0.045, 0.045, 0.012, mat.laton, 0, 0, 0, 24);
    cajaR.rotation.x = Math.PI / 2;
    g.add(cajaR);
    const esfera = new THREE.Mesh(new THREE.CircleGeometry(0.036, 24), new THREE.MeshStandardMaterial({ color: 0xf7f3ec, roughness: 0.4 }));
    esfera.position.z = 0.007;
    g.add(esfera);
    return g;
  }

  function joya(mat) {
    const g = new THREE.Group();
    const oro = new THREE.MeshStandardMaterial({ color: 0xd8b45a, metalness: 0.9, roughness: 0.25 });
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.004, 6, 24, Math.PI * 1.25), oro);
    collar.rotation.z = Math.PI * 0.125;
    g.add(collar);
    const colgante = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), new THREE.MeshStandardMaterial({ color: 0xe8f3ff, metalness: 0.6, roughness: 0.1, transparent: true, opacity: 0.9 }));
    colgante.position.y = -0.075;
    g.add(colgante);
    const aro = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.005, 8, 18), oro);
    aro.position.set(0.12, 0.01, 0);
    g.add(aro);
    return g;
  }

  // ── Ambientes por tipo de producto ──────────────────────────────────
  function ambienteRopa(tema, mat) {
    const g = new THREE.Group();
    g.name = 'ambiente-ropa';
    g.add(crearAlfombra(tema, 0, 0.9, 4.4, 3.2));
    g.add(crearMostrador(mat, tema, 0, -0.2, 2.4));
    g.add(crearManiqui(tema, mat, -2.75, 1.3, 0.42));
    g.add(crearManiqui(tema, mat, 2.75, 1.3, -0.42));
    g.add(crearRiel(tema, mat, { x: -3.3, z: 2.4, giro: 0.12, largo: 1.9, n: 6 }));
    g.add(crearRiel(tema, mat, { x: 3.3, z: 2.4, giro: -0.12, largo: 1.9, n: 6 }));
    g.add(crearPlanta(mat, -4.1, 3.2));
    for (const lado of [-1, 1]) {
      const x = lado * (SET.ancho / 2 - 0.22);
      for (const y of [1.5, 1.05]) {
        g.add(caja(0.34, 0.055, 2.0, mat.madera, x - lado * 0.19, y, -1.9));
        for (let i = 0; i < 4; i++) {
          const c = [tema.acento, 0x2f3a4d, 0xd9c7a3, 0x6d7f6a][(i + lado + 6) % 4];
          g.add(caja(0.3, 0.075, 0.36, tela(c), x - lado * 0.19, y + 0.065, -2.55 + i * 0.42));
        }
      }
    }
    return g;
  }

  function ambienteCalzado(tema, mat) {
    const g = new THREE.Group();
    g.name = 'ambiente-calzado';
    g.add(crearAlfombra(tema, 0, 1.2, 4.0, 2.6));
    g.add(crearBanco(mat, 0, 1.4));
    g.add(crearMostrador(mat, tema, 2.6, -0.6, 1.6, -0.35));

    const x = -SET.ancho / 2 + 0.3;
    for (let nivel = 0; nivel < 4; nivel++) {
      const y = 0.55 + nivel * 0.62;
      const balda = caja(0.5, 0.05, 4.2, mat.madera, x, y, -0.6);
      balda.rotation.z = -0.12;
      g.add(balda);
      for (let i = 0; i < 9; i++) {
        const color = [0x2b2b33, 0xb08a6a, 0xd8d2c6, 0x7a3b4a][(i + nivel) % 4];
        const par = modeloDe('zapatos', { mayor: 0.30, color });
        if (par) {
          const soporte = new THREE.Group();
          soporte.position.set(x + 0.16, y + 0.05, -2.45 + i * 0.44);
          soporte.rotation.y = Math.PI / 2;
          soporte.add(par);
          g.add(soporte);
        } else {
          const parFb = zapato(mat, color);
          parFb.position.set(x + 0.16, y + 0.045, -2.45 + i * 0.44);
          parFb.rotation.y = Math.PI / 2;
          g.add(parFb);
          const par2 = zapato(mat, color);
          par2.position.set(x + 0.16, y + 0.045, -2.32 + i * 0.44);
          par2.rotation.y = Math.PI / 2;
          g.add(par2);
        }
      }
    }

    for (const y of [0.5, 1.0, 1.5]) {
      g.add(caja(1.8, 0.06, 0.4, mat.madera, 3.3, y, -2.9));
      for (let i = 0; i < 3; i++) {
        g.add(caja(0.36, 0.22, 0.28, tela(0x8b7355), 2.6 + i * 0.55, y + 0.14, -2.9));
      }
    }
    g.add(crearManiqui(tema, mat, -3.4, 2.4, 0.6));
    return g;
  }

  function ambienteBolsos(tema, mat) {
    const g = new THREE.Group();
    g.name = 'ambiente-bolsos';
    g.add(crearAlfombra(tema, 0, 1.1, 4.2, 2.8));
    g.add(crearMostrador(mat, tema, 0, 0.2, 2.2));

    const z = -SET.fondo / 2 + 0.42;
    for (let fila = 0; fila < 2; fila++) {
      for (let col = 0; col < 3; col++) {
        const x0 = -3.0 + col * 1.35;
        const y0 = 1.05 + fila * 0.95;
        g.add(caja(1.2, 0.05, 0.5, mat.madera, x0, y0, z));
        g.add(caja(0.05, 0.9, 0.5, mat.madera, x0 - 0.58, y0 + 0.45, z));
        g.add(caja(0.05, 0.9, 0.5, mat.madera, x0 + 0.58, y0 + 0.45, z));
        const color = [0x8c5a3c, 0x2f2f38, 0xc9a227, 0x7a3b4a, 0x50604f, 0xd9c7a3][(fila * 3 + col) % 6];
        const b = modeloDe('bolso', { mayor: 0.24, color });
        if (b) {
          const soporte = new THREE.Group();
          soporte.position.set(x0, y0 + 0.04, z);
          soporte.add(b);
          g.add(soporte);
          const b2 = modeloDe('bolso', {
            mayor: 0.20,
            color: [0x50604f, 0xd9c7a3, 0x2f2f38, 0x8c5a3c][col % 4],
          });
          if (b2) {
            const soporte2 = new THREE.Group();
            soporte2.position.set(x0 + 0.34, y0 + 0.04, z);
            soporte2.add(b2);
            g.add(soporte2);
          }
        } else {
          const bFb = bolso(tema, color);
          bFb.position.set(x0, y0 + 0.04, z);
          g.add(bFb);
          const b2 = bolso(tema, [0x50604f, 0xd9c7a3, 0x2f2f38, 0x8c5a3c][col % 4]);
          b2.position.set(x0 + 0.34, y0 + 0.04, z);
          b2.scale.setScalar(0.85);
          g.add(b2);
        }
      }
    }

    for (const [px, color] of [[-2.6, 0x2f2f38], [2.6, 0x8c5a3c]]) {
      g.add(crearPodio(mat, px, 2.1, 0.62));
      const b = modeloDe('bolso', { mayor: 0.34, color });
      if (b) {
        const soporte = new THREE.Group();
        soporte.position.set(px, 0.70, 2.1);
        soporte.add(b);
        g.add(soporte);
      } else {
        const bFb = bolso(tema, color);
        bFb.position.set(px, 0.7, 2.1);
        bFb.scale.setScalar(1.15);
        g.add(bFb);
      }
    }
    g.add(crearPlanta(mat, -4.2, 3.2));
    return g;
  }

  function ambienteJoyas(tema, mat) {
    const g = new THREE.Group();
    g.name = 'ambiente-joyas';
    g.add(crearAlfombra(tema, 0, 1.0, 4.0, 2.8));
    g.add(crearMostrador(mat, tema, 0, -0.4, 2.6));

    for (const x of [-1.55, 0, 1.55]) {
      g.add(crearVitrina(mat, tema, x, 1.15, 0));
      for (let i = 0; i < 3; i++) {
        const j = modeloDe('collar', { mayor: 0.16 });
        if (j) {
          const soporte = new THREE.Group();
          soporte.position.set(x - 0.26 + i * 0.26, 1.02, 1.15);
          soporte.add(j);
          g.add(soporte);
        } else {
          const jFb = joya(mat);
          jFb.position.set(x - 0.26 + i * 0.26, 1.02, 1.15);
          jFb.scale.setScalar(0.9);
          g.add(jFb);
        }
      }
    }

    for (const [x, color] of [[-2.9, 0xe8f3ff], [2.9, 0xf3e6c8]]) {
      g.add(cilindro(0.16, 0.3, 0.42, mat.maniqui, x, 1.42, -SET.fondo / 2 + 0.5, 24));
      g.add(cilindro(0.24, 0.3, 0.06, mat.laton, x, 1.2, -SET.fondo / 2 + 0.5, 24));
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.006, 6, 26), new THREE.MeshStandardMaterial({ color: 0xd8b45a, metalness: 0.9, roughness: 0.25 }));
      collar.position.set(x, 1.45, -SET.fondo / 2 + 0.55);
      collar.rotation.x = Math.PI / 2;
      g.add(collar);
      const gema = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.1, transparent: true, opacity: 0.92 }));
      gema.position.set(x, 1.36, -SET.fondo / 2 + 0.58);
      g.add(gema);
    }

    if (conLuces) {
      for (const x of [-1.55, 1.55]) {
        const foco = new THREE.SpotLight(0xfff0d2, 1.6, 5, 0.5, 0.6, 1.4);
        foco.position.set(x, SET.alto - 0.2, 1.15);
        foco.target.position.set(x, 0.9, 1.15);
        g.add(foco);
        g.add(foco.target);
      }
    }
    return g;
  }

  function ambienteRelojes(tema, mat) {
    const g = new THREE.Group();
    g.name = 'ambiente-relojes';
    g.add(crearAlfombra(tema, 0, 1.0, 3.8, 2.6));
    g.add(crearMostrador(mat, tema, 0, -0.5, 2.2));

    for (const [x, alto] of [[-1.5, 3], [0, 3], [1.5, 3]]) {
      g.add(caja(0.78, alto, 0.4, mat.maderaOscura, x, alto / 2, -SET.fondo / 2 + 0.36));
      for (let i = 0; i < 5; i++) {
        const y = 0.55 + i * 0.56;
        g.add(caja(0.7, 0.03, 0.32, mat.laton, x, y, -SET.fondo / 2 + 0.4));
        const r = reloj(mat);
        r.position.set(x - 0.2, y + 0.06, -SET.fondo / 2 + 0.42);
        g.add(r);
        const r2 = reloj(mat);
        r2.position.set(x + 0.2, y + 0.06, -SET.fondo / 2 + 0.42);
        g.add(r2);
      }
      const luz = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.02, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xfff4e2, emissive: 0xffe9c6, emissiveIntensity: 2.2 })
      );
      luz.position.set(x, alto - 0.1, -SET.fondo / 2 + 0.4);
      g.add(luz);
    }

    g.add(crearVitrina(mat, tema, 2.9, 1.2, -0.3));
    const r = reloj(mat);
    r.position.set(2.9, 1.04, 1.2);
    g.add(r);
    g.add(crearManiqui(tema, mat, -3.0, 1.9, 0.5));
    return g;
  }

  function ambienteAccesorios(tema, mat) {
    const g = new THREE.Group();
    g.name = 'ambiente-accesorios';
    g.add(crearAlfombra(tema, 0, 1.0, 4.0, 2.8));
    g.add(crearMostrador(mat, tema, 0, 0.3, 2.6));

    const z = -SET.fondo / 2 + 0.2;
    g.add(caja(4.2, 1.7, 0.06, mat.madera, 0, 1.75, z));
    const colores = [tema.acento, 0x2f3a4d, 0xd9c7a3, 0x6d7f6a, 0x7a3b4a, 0x50604f];
    for (let i = 0; i < 10; i++) {
      const x = -1.85 + (i % 5) * 0.92;
      const y = 2.35 - Math.floor(i / 5) * 0.75;
      g.add(cilindro(0.012, 0.012, 0.06, mat.laton, x, y + 0.18, z + 0.06, 8));
      const tipo = i % 3 === 0 ? 'collar' : 'bolso';
      const accesorio = modeloDe(tipo, { mayor: 0.20, color: colores[i % colores.length] });
      if (accesorio) {
        const soporte = new THREE.Group();
        soporte.position.set(x, y - 0.12, z + 0.12);
        soporte.add(accesorio);
        g.add(soporte);
      } else {
        const panuelo = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.5, 4, 4), new THREE.MeshStandardMaterial({ color: colores[i % colores.length], roughness: 0.92, side: THREE.DoubleSide }));
        panuelo.position.set(x, y - 0.09, z + 0.07);
        panuelo.rotation.z = (azar() - 0.5) * 0.08;
        g.add(panuelo);
      }
    }

    for (let i = 0; i < 4; i++) {
      const aro = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 8, 22), tela(colores[i]));
      aro.position.set(-0.9 + i * 0.6, 0.95, 0.3);
      aro.rotation.x = Math.PI / 2;
      g.add(aro);
    }
    g.add(crearPlanta(mat, 4.0, 3.0));
    return g;
  }

  function ambienteBano(tema, mat) {
    const g = new THREE.Group();
    g.name = 'ambiente-bano';
    g.add(crearAlfombra(tema, 0, 1.0, 4.0, 2.8));
    g.add(crearPodio(mat, 0, 1.0, 0.5));
    g.add(crearManiqui(tema, mat, 0, 1.0, 0.3));

    for (let i = 0; i < 4; i++) {
      const rollo = cilindro(0.09, 0.09, 0.34, tela([0xf7f2ec, tema.acento, 0xd9c7a3, 0x6d7f6a][i]), -2.6 + i * 0.4, 0.12, 2.6, 18);
      rollo.rotation.z = Math.PI / 2;
      g.add(rollo);
    }
    g.add(caja(0.9, 0.4, 0.6, mat.madera, 3.3, 0.2, 2.4));

    const biombo = new THREE.Group();
    biombo.name = 'biombo';
    for (let i = 0; i < 3; i++) {
      const hoja = caja(0.05, 1.9, 0.62, mat.maderaOscura, 0.02, 0.95, i * 0.6);
      hoja.rotation.z = 0.06;
      biombo.add(hoja);
    }
    biombo.position.set(4.3, 0, -0.4);
    g.add(biombo);

    g.add(crearPlanta(mat, -4.2, 3.1));
    g.add(crearPlanta(mat, 4.2, 3.2));
    return g;
  }

  function ambienteDeportivo(tema, mat) {
    const g = new THREE.Group();
    g.name = 'ambiente-deportivo';
    g.add(crearAlfombra(tema, 0, 1.2, 4.4, 3.0));
    g.add(crearManiqui(tema, mat, -1.6, 1.0, 0.2));
    g.add(crearBanco(mat, 1.8, 1.5, 0.12));

    for (const y of [0.6, 1.15, 1.7]) {
      g.add(caja(3.2, 0.05, 0.42, mat.madera, 0, y, -SET.fondo / 2 + 0.34));
      for (let i = 0; i < 6; i++) {
        const color = [tema.acento, 0xf0f0ec, 0x2b2b33, 0x8b9b8a][(i + Math.floor(y)) % 4];
        const s = modeloDe('zapatos', { mayor: 0.24, color });
        if (s) {
          const soporte = new THREE.Group();
          soporte.position.set(-1.3 + i * 0.52, y + 0.05, -SET.fondo / 2 + 0.36);
          soporte.add(s);
          g.add(soporte);
        } else {
          const sFb = zapato(mat, color);
          sFb.position.set(-1.3 + i * 0.52, y + 0.045, -SET.fondo / 2 + 0.36);
          sFb.scale.setScalar(0.95);
          g.add(sFb);
        }
      }
    }

    g.add(crearRiel(tema, mat, { x: 2.9, z: -1.2, giro: -0.2, largo: 1.6, n: 5 }));
    g.add(crearPlanta(mat, -4.1, 3.0));
    return g;
  }

  function ambienteInfantil(tema, mat) {
    const g = new THREE.Group();
    g.name = 'ambiente-infantil';
    g.add(crearAlfombra(tema, 0, 1.2, 4.2, 3.0));

    const colores = [tema.acento, 0xf6c85f, 0x6ec1e4, 0x9ad29a, 0xe58fb0];
    const estanteria = new THREE.Group();
    estanteria.name = 'estanteria';
    for (let i = 0; i < 5; i++) {
      const x = -2.0 + i * 1.0;
      estanteria.add(caja(0.86, 0.72, 0.5, mat.madera, x, 0.36, -SET.fondo / 2 + 0.42));
      estanteria.add(caja(0.74, 0.6, 0.06, tela(colores[i]), x, 0.36, -SET.fondo / 2 + 0.68));
    }
    g.add(estanteria);

    g.add(crearManiqui(tema, mat, -1.8, 1.6, 0.3, 0.72));
    g.add(crearRiel(tema, mat, { x: 2.2, z: 0.2, giro: -0.15, largo: 1.4, alto: 1.3, n: 4, escala: 0.8 }));

    const peluche = new THREE.Group();
    peluche.name = 'peluche';
    peluche.position.set(2.2, 0, 2.4);
    const cuerpo = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 16), tela(0xc99a6b));
    cuerpo.position.y = 0.3;
    cuerpo.scale.set(1, 1.15, 0.9);
    peluche.add(cuerpo);
    const cabeza = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 16), tela(0xc99a6b));
    cabeza.position.y = 0.72;
    peluche.add(cabeza);
    for (const s of [-1, 1]) {
      const oreja = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), tela(0xb98a5e));
      oreja.position.set(s * 0.14, 0.85, 0);
      peluche.add(oreja);
      const ojo = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), mat.oscuro);
      ojo.position.set(s * 0.07, 0.75, 0.16);
      peluche.add(ojo);
    }
    g.add(peluche);
    return g;
  }

  const MORFOS = {
    ropa: ambienteRopa,
    calzado: ambienteCalzado,
    bolsos: ambienteBolsos,
    joyas: ambienteJoyas,
    relojes: ambienteRelojes,
    accesorios: ambienteAccesorios,
    bano: ambienteBano,
    deportivo: ambienteDeportivo,
    infantil: ambienteInfantil,
  };

  function temaPorId(id) {
    return CATEGORIAS.find((c) => c.id === id) || CATEGORIAS[0];
  }

  // ── Colisiones ─────────────────────────────────────────────────────
  // Cada mobiliario que ocupa suelo se registra como rectángulo XZ. Los
  // grupos con estos nombres son los que bloquean el paso; el resto
  // (estantes altos, prendas colgadas, letreros) queda fuera a propósito.
  const SOLIDOS = new Set(['maniqui', 'riel', 'mostrador', 'podio', 'vitrina', 'banco', 'planta', 'peluche', 'estanteria', 'biombo']);

  function colisionesDeSet(set) {
    set.updateMatrixWorld(true);
    const cajas = [];
    const b = new THREE.Box3();

    set.traverse((o) => {
      if (!o.name || !SOLIDOS.has(o.name)) return;
      b.setFromObject(o);
      if (b.isEmpty()) return;
      cajas.push({ minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z });
    });

    // Paredes
    cajas.push({ minX: -SET.ancho / 2, maxX: SET.ancho / 2, minZ: -SET.fondo / 2, maxZ: -SET.fondo / 2 + SET.grosor });
    cajas.push({ minX: -SET.ancho / 2, maxX: -SET.ancho / 2 + SET.grosor, minZ: -SET.fondo / 2, maxZ: SET.fondo / 2 });
    cajas.push({ minX: SET.ancho / 2 - SET.grosor, maxX: SET.ancho / 2, minZ: -SET.fondo / 2, maxZ: SET.fondo / 2 });

    // Postes de la cercha en el frente
    for (const s of [-1, 1]) {
      const x = s * (SET.ancho / 2 + 0.16);
      cajas.push({ minX: x - 0.2, maxX: x + 0.2, minZ: SET.fondo / 2 - 0.36, maxZ: SET.fondo / 2 });
    }

    return cajas;
  }

  // Círculo (avatar) contra rectángulo.
  function colisiona(cajas, x, z, radio) {
    const r = radio || 0.32;
    for (const c of cajas) {
      const cx = Math.max(c.minX, Math.min(x, c.maxX));
      const cz = Math.max(c.minZ, Math.min(z, c.maxZ));
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < r * r) return c;
    }
    return null;
  }

  // ── Utilidades del pasillo ──────────────────────────────────────────
  function transformarColisiones(cajas, matriz) {
    const v = new THREE.Vector3();
    return cajas.map((c) => {
      const puntos = [[c.minX, c.minZ], [c.maxX, c.minZ], [c.minX, c.maxZ], [c.maxX, c.maxZ]];
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of puntos) {
        v.set(x, 0, z).applyMatrix4(matriz);
        minX = Math.min(minX, v.x);
        maxX = Math.max(maxX, v.x);
        minZ = Math.min(minZ, v.z);
        maxZ = Math.max(maxZ, v.z);
      }
      return { minX, maxX, minZ, maxZ };
    });
  }

  function liberar(objeto) {
    if (!objeto) return;
    objeto.traverse((o) => {
      if (o.geometry && !(o.geometry.userData && o.geometry.userData.vmCompartida)) {
        o.geometry.dispose();
      }
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      mats.forEach((m) => {
        if (!m) return;
        if (m.userData && m.userData.vmCompartida) return;
        ['map', 'emissiveMap', 'normalMap', 'roughnessMap'].forEach((k) => {
          if (m[k] && m[k].dispose) m[k].dispose();
        });
        m.dispose();
      });
    });
  }

  // Une las mallas estáticas por material: 26 cubículos completos no pueden
  // costar 4.000 llamadas de dibujo en el pasillo.
  function fusionarEn(raiz) {
    const utils = THREE.BufferGeometryUtils;
    if (!utils || !utils.mergeBufferGeometries) return false;
    raiz.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(raiz.matrixWorld).invert();
    const porMaterial = new Map();
    const sobrantes = [];

    raiz.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material) || !o.geometry) return;
      // Los GLB de VM_MODELOS ya comparten geometría entre cubículos: se
      // dejan como clones (baratos) en vez de fusionarlos 26 veces.
      if (o.geometry.userData && o.geometry.userData.vmCompartida) return;
      let geo = o.geometry.clone();
      if (geo.index) geo = geo.toNonIndexed();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      if (!porMaterial.has(o.material)) porMaterial.set(o.material, []);
      porMaterial.get(o.material).push(geo);
      sobrantes.push(o);
    });

    if (!sobrantes.length) return false;
    sobrantes.forEach((o) => {
      if (o.parent) o.parent.remove(o);
      // Los GLB de VM_MODELOS comparten geometría: liberarla aquí rompería
      // las copias de los demás cubículos.
      if (o.geometry && !(o.geometry.userData && o.geometry.userData.vmCompartida)) {
        o.geometry.dispose();
      }
    });

    porMaterial.forEach((geos, material) => {
      const geo = utils.mergeBufferGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!geo) return;
      const malla = new THREE.Mesh(geo, material);
      malla.castShadow = true;
      malla.receiveShadow = true;
      raiz.add(malla);
    });
    return true;
  }

  // ── Set completo de una categoría, reutilizable ─────────────────────
  function construirSet(categoria, opciones) {
    const tema = typeof categoria === 'string' ? temaPorId(categoria) : (categoria || CATEGORIAS[0]);
    const opts = opciones || {};
    semilla = 20261106;
    cacheTela = new Map();
    conLuces = opts.luces !== false;
    const mat = crearMateriales(tema);

    const set = new THREE.Group();
    set.name = 'set-tienda';
    set.userData.categoria = tema.id;

    set.add(crearSuelo(mat));
    set.add(crearParedFondo(tema, mat));
    set.add(crearParedLateral(tema, mat, -1));
    set.add(crearParedLateral(tema, mat, 1));
    set.add(crearCercha(mat));

    const ambiente = (MORFOS[tema.morfo] || ambienteRopa)(tema, mat);
    set.add(ambiente);

    set.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });

    // Colisiones y zona caminable, en coordenadas locales del set.
    set.userData.colisiones = colisionesDeSet(set);
    set.userData.limites = { minX: -SET.ancho / 2 + 0.45, maxX: SET.ancho / 2 - 0.45, minZ: -SET.fondo / 2 + 0.45, maxZ: SET.fondo / 2 - 0.2 };

    conLuces = true;
    return set;
  }

  // ── Exibidor curatorial: siete piezas sobre peanas ──────────────────
  function construirExhibidor() {
    const tema = {
      id: 'exhibicion-3d', nombre: 'Colección 3D', genero: '7 piezas', total: 7,
      morfo: 'ropa', acento: 0x8f7bff, pared: '#181320', suelo: '#2d2434', oscuro: true,
    };
    semilla = 20261106;
    cacheTela = new Map();
    conLuces = true;
    const mat = crearMateriales(tema);

    const g = new THREE.Group();
    g.name = 'exhibicion-3d';
    g.userData.categoria = 'exhibicion-3d';
    g.userData.giros = [];
    g.add(crearSuelo(mat));
    g.add(crearParedFondo(tema, mat));
    g.add(crearParedLateral(tema, mat, -1));
    g.add(crearParedLateral(tema, mat, 1));
    g.add(crearCercha(mat));
    g.add(crearAlfombra(tema, 0, 0.9, 7.6, 3.2));

    const piezas = (window.VM_EXHIBICION && window.VM_EXHIBICION.piezas || []).slice(0, 7);
    piezas.forEach((pieza, i) => {
      const x = (i - 3) * 1.28;
      const z = 0.78 - Math.abs(i - 3) * 0.26;
      const podio = crearPodio(mat, x, z, 0.62);
      podio.name = 'podio';
      g.add(podio);

      const soporte = new THREE.Group();
      soporte.position.set(x, 0.64, z);
      g.add(soporte);

      const etiqueta = etiquetaExhibidor(pieza);
      etiqueta.position.set(x, 0.35, z + 0.45);
      g.add(etiqueta);
      cargarPiezaExhibidor(pieza, soporte, g);
    });

    for (const [x, z, color] of [[-3.7, 2.5, 0xc9b8ff], [3.7, 2.5, 0xffd7c2]]) {
      const luz = new THREE.PointLight(color, 1.2, 8, 2);
      luz.position.set(x, 3.1, z);
      g.add(luz);
    }
    g.add(crearPlanta(mat, -4.3, 3.1));
    g.add(crearPlanta(mat, 4.3, 3.1));

    g.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    g.userData.colisiones = colisionesDeSet(g);
    g.userData.limites = {
      minX: -SET.ancho / 2 + 0.45, maxX: SET.ancho / 2 - 0.45,
      minZ: -SET.fondo / 2 + 0.45, maxZ: SET.fondo / 2 - 0.2,
    };
    return g;
  }

  // ── Modo pasillo: los 26 cubículos en un mercado ────────────────────
  const MERCADO = { escala: 0.7, separacion: 7.7, carril: 2.4, porLado: 13 };

  function construirMercado() {
    const { escala, separacion, carril, porLado } = MERCADO;
    const largo = porLado * separacion;
    const mitad = largo / 2;
    const mat = crearMateriales({ nombre: 'Mercado', pared: '#f2ece4', suelo: '#b7a189', acento: 0xc9a227 });

    const g = new THREE.Group();
    g.name = 'mercado';
    const colisiones = [];

    // Suelo y alfombra corrida del pasillo
    const suelo = new THREE.Mesh(new THREE.PlaneGeometry(34, largo + 22), mat.madera);
    suelo.rotation.x = -Math.PI / 2;
    suelo.receiveShadow = true;
    g.add(suelo);

    const mapaAlfombra = texturaAlfombra('#6e1e33');
    mapaAlfombra.repeat.set(1.6, 24);
    const alfombra = new THREE.Mesh(new THREE.PlaneGeometry(carril * 1.8, largo + 4), new THREE.MeshStandardMaterial({ map: mapaAlfombra, roughness: 0.98 }));
    alfombra.rotation.x = -Math.PI / 2;
    alfombra.position.y = 0.012;
    alfombra.receiveShadow = true;
    g.add(alfombra);

    // Cubículos: 13 a la izquierda y 13 a la derecha, mirando al pasillo
    CATEGORIAS.forEach((tema, i) => {
      const lado = i < porLado ? -1 : 1;
      const fila = i < porLado ? i : i - porLado;
      const z = (fila - (porLado - 1) / 2) * separacion;
      const x = lado * (carril + (SET.fondo * escala) / 2);
      const giro = lado < 0 ? Math.PI / 2 : -Math.PI / 2;

      const mod = construirSet(tema, { luces: false });
      fusionarEn(mod);
      mod.scale.setScalar(escala);
      mod.rotation.y = giro;
      mod.position.set(x, 0, z);
      mod.updateMatrixWorld(true);
      mod.userData.categoria = tema.id;
      g.add(mod);

      const matriz = new THREE.Matrix4().compose(
        new THREE.Vector3(x, 0, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, giro, 0)),
        new THREE.Vector3(escala, escala, escala)
      );
      transformarColisiones(mod.userData.colisiones || [], matriz).forEach((c) => colisiones.push(c));

      // Placa con el nombre sobre la fachada
      const mapa = texturaPlaca(tema);
      const placa = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 0.42),
        new THREE.MeshStandardMaterial({ map: mapa, emissiveMap: mapa, emissive: 0xffffff, emissiveIntensity: 0.32, roughness: 0.55 })
      );
      placa.position.set(lado * 2.59, 3.0, z);
      placa.rotation.y = lado < 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(placa);
    });

    // Columnas en los frentes de los cubículos
    for (const lado of [-1, 1]) {
      for (let j = 0; j <= porLado; j++) {
        const z = (j - porLado / 2) * separacion;
        const x = lado * (carril + 0.12);
        g.add(caja(0.3, 3.3, 0.3, mat.lino, x, 1.65, z));
        g.add(caja(0.44, 0.16, 0.44, mat.laton, x, 3.38, z));
        g.add(caja(0.5, 0.2, 0.5, mat.zocalo, x, 0.1, z));
        colisiones.push({ minX: x - 0.25, maxX: x + 0.25, minZ: z - 0.25, maxZ: z + 0.25 });
      }
    }

    // Dintel, coronación y remate que tapan el aire sobre los cubículos
    for (const lado of [-1, 1]) {
      const x = lado * (carril + 0.42);
      g.add(caja(0.44, 0.5, largo + 1.5, mat.lino, x, 3.0, 0));
      g.add(caja(0.58, 0.13, largo + 1.6, mat.laton, x, 3.31, 0));
      g.add(caja(0.5, 0.07, largo + 1.5, mat.maderaOscura, x, 2.73, 0));
    }

    // Pérgola simétrica: un travesaño por cada pareja de columnas espejadas
    // (0↔13, 2↔11, 4↔9, 6↔7), así las lámparas quedan a la misma distancia
    // del centro por ambos lados.
    const pergos = [];
    const zColumna = (j) => (j - porLado / 2) * separacion;
    function travesaño(z) {
      g.add(caja(6.0, 0.16, 0.26, mat.maderaOscura, 0, 3.62, z));
      for (const lx of [-1.7, 0, 1.7]) {
        g.add(cilindro(0.02, 0.02, 0.34, mat.laton, lx, 3.4, z, 8));
        g.add(cilindro(0.13, 0.2, 0.18, mat.laton, lx, 3.2, z, 18));
        const bombilla = new THREE.Mesh(
          new THREE.SphereGeometry(0.075, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xfff2d8, emissive: 0xffdca8, emissiveIntensity: 2.4 })
        );
        bombilla.position.set(lx, 3.1, z);
        g.add(bombilla);
      }
      pergos.push(z);
    }
    for (let j = 0; j <= (porLado - 1) / 2; j += 2) {
      travesaño(zColumna(j));
      travesaño(zColumna(porLado - j));
    }

    // Portales de cierre en los dos extremos
    for (const s of [-1, 1]) {
      const z = s * (mitad + 1.7);
      g.add(caja(7.2, 4.4, 0.3, mat.lino, -5.4, 2.2, z));
      g.add(caja(7.2, 4.4, 0.3, mat.lino, 5.4, 2.2, z));
      g.add(caja(3.6, 1.45, 0.3, mat.lino, 0, 3.67, z));
      g.add(caja(0.16, 2.9, 0.36, mat.laton, -1.8, 1.45, z));
      g.add(caja(0.16, 2.9, 0.36, mat.laton, 1.8, 1.45, z));
      g.add(caja(3.8, 0.16, 0.36, mat.laton, 0, 2.95, z));

      const mapa = texturaMercado();
      const cartel = new THREE.Mesh(
        new THREE.PlaneGeometry(6.4, 1.2),
        new THREE.MeshStandardMaterial({ map: mapa, emissiveMap: mapa, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.6 })
      );
      cartel.position.set(0, 3.66, z - s * 0.18);
      cartel.rotation.y = s > 0 ? Math.PI : 0;
      g.add(cartel);

      colisiones.push({ minX: -9, maxX: -1.8, minZ: z - 0.2, maxZ: z + 0.2 });
      colisiones.push({ minX: 1.8, maxX: 9, minZ: z - 0.2, maxZ: z + 0.2 });
    }

    // Jardineras y bancos en espejo: mismo par a ambos lados del pasillo y
    // a la misma distancia del centro (z y −z).
    const jardineras = [];
    for (const z of [-37.5, -12.5, 12.5, 37.5]) {
      for (const x of [-1.5, 1.5]) {
        g.add(crearPlanta(mat, x, z));
        colisiones.push({ minX: x - 0.36, maxX: x + 0.36, minZ: z - 0.36, maxZ: z + 0.36 });
        jardineras.push([x, z]);
      }
    }

    const bancos = [];
    for (const z of [-21, 21]) {
      for (const lado of [-1, 1]) {
        const x = lado * 1.6;
        g.add(crearBanco(mat, x, z, Math.PI / 2));
        colisiones.push({ minX: x - 0.42, maxX: x + 0.42, minZ: z - 0.75, maxZ: z + 0.75 });
        bancos.push([x, z]);
      }
    }

    g.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });

    g.userData.colisiones = colisiones;
    g.userData.limites = { minX: -carril + 0.45, maxX: carril - 0.45, minZ: -mitad + 2, maxZ: mitad - 2 };
    g.userData.modo = 'mercado';
    g.userData.cubiculos = CATEGORIAS.length;
    g.userData.largo = largo;
    g.userData.adornos = { jardineras, bancos, pergos };
    return g;
  }

  // ── Escena de la página ─────────────────────────────────────────────
  const VISTAS = {
    ambiente: {
      frontal: { pos: [0, 1.85, 9.2], target: [0, 1.55, 0] },
      angulo: { pos: [7.2, 3.4, 8.4], target: [0, 1.5, -0.6] },
      detalle: { pos: [1.4, 1.5, 3.1], target: [0, 1.25, -0.6] },
    },
    exhibicion: {
      frontal: { pos: [0, 1.8, 9.2], target: [0, 1.35, 0] },
      angulo: { pos: [7.0, 3.2, 8.2], target: [0, 1.25, -0.2] },
      detalle: { pos: [1.2, 1.45, 3.2], target: [0, 1.2, 0.2] },
    },
    mercado: {
      frontal: { pos: [0, 2.6, 58], target: [0, 1.9, 0] },
      angulo: { pos: [40, 34, 62], target: [0, 1.2, 0] },
      detalle: { pos: [0.9, 2.0, 5.4], target: [5.0, 1.6, 0] },
    },
  };

  function montar(canvas, categoriaInicial) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const escena = new THREE.Scene();
    escena.background = new THREE.Color(0x141016);

    const camara = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 600);
    camara.position.set(...VISTAS.ambiente.frontal.pos);

    const controles = new THREE.OrbitControls(camara, canvas);
    controles.target.set(...VISTAS.ambiente.frontal.target);
    controles.enableDamping = true;
    controles.dampingFactor = 0.06;
    controles.minDistance = 1.4;
    controles.maxDistance = 300;
    controles.maxPolarAngle = Math.PI * 0.495;
    controles.minPolarAngle = 0.25;

    const estudio = new THREE.Mesh(new THREE.CircleGeometry(220, 64), new THREE.MeshStandardMaterial({ color: 0x1d1620, roughness: 0.98 }));
    estudio.rotation.x = -Math.PI / 2;
    estudio.position.y = -0.13;
    estudio.receiveShadow = true;
    escena.add(estudio);

    const hemi = new THREE.HemisphereLight(0xfff4e8, 0x40343a, 0.62);
    escena.add(hemi);

    const clave = new THREE.DirectionalLight(0xfff1e2, 1.15);
    clave.position.set(4.5, 7.5, 9.5);
    clave.castShadow = true;
    const tamSombra = window.innerWidth < 760 ? 1024 : 2048;
    clave.shadow.mapSize.set(tamSombra, tamSombra);
    clave.shadow.camera.left = -12;
    clave.shadow.camera.right = 12;
    clave.shadow.camera.top = 12;
    clave.shadow.camera.bottom = -12;
    clave.shadow.camera.near = 1;
    clave.shadow.camera.far = 40;
    clave.shadow.bias = -0.0006;
    clave.shadow.normalBias = 0.02;
    escena.add(clave);

    for (const [x, intensidad] of [[-2.6, 1.7], [2.6, 1.5]]) {
      const foco = new THREE.SpotLight(0xffd9bd, intensidad, 16, 0.62, 0.55, 1.1);
      foco.position.set(x, SET.alto + 0.1, 2.6);
      foco.target.position.set(x * 0.7, 1.5, -SET.fondo / 2 + 0.2);
      escena.add(foco);
      escena.add(foco.target);
    }

    const relleno = new THREE.PointLight(0xbfd4ff, 0.45, 18, 2);
    relleno.position.set(-6.5, 2.6, 5.5);
    escena.add(relleno);

    // ── Estado de la vista ───────────────────────────────────────────
    let modo = 'ambiente';
    let actual = null;
    let cajasDebug = null;
    let verColisiones = false;
    let categoriaActual = categoriaInicial || CATEGORIAS[0].id;
    // La búsqueda no cambia la categoría elegida hasta que se confirma; la
    // vista previa usa estas variables para poder restaurarla.
    let categoriaBase = categoriaActual;
    let previewTemaId = null;
    let previewTimer = null;

    const chips = document.getElementById('vm-cat-chips');
    const nombreHud = document.getElementById('vm-cat-nombre');
    const metaHud = document.getElementById('vm-cat-meta');
    const botonesModo = Array.from(document.querySelectorAll('[data-modo]'));
    const botonCol = document.getElementById('vm-colisiones');
    const botonExhibicion = document.getElementById('vm-exhibicion');

    function fijarCamara(v) {
      camara.position.set(...v.pos);
      controles.target.set(...v.target);
      controles.update();
      renderer.render(escena, camara);
    }

    function irAVistaPos(v) {
      const pos = new THREE.Vector3(...v.pos);
      const objetivo = new THREE.Vector3(...v.target);
      if (document.hidden) {
        camara.position.copy(pos);
        controles.target.copy(objetivo);
        controles.update();
        renderer.render(escena, camara);
        return;
      }
      destino = { pos, target: objetivo };
    }

    let destino = null;
    function irAVista(nombre) {
      const tabla = VISTAS[modo] || VISTAS.ambiente;
      irAVistaPos(tabla[nombre] || tabla.frontal);
    }

    function actualizarChips(tema) {
      if (!chips) return;
      Array.from(chips.querySelectorAll('[data-categoria]')).forEach((b) => {
        const activo = b.dataset.categoria === tema.id;
        b.setAttribute('aria-pressed', String(activo));
        b.style.background = activo ? '#' + new THREE.Color(tema.acento).getHexString() : 'transparent';
        b.style.color = activo ? '#fff' : 'rgba(255,255,255,0.72)';
      });
    }

    function limpiarEscena() {
      pintarColisiones();
      if (actual) {
        escena.remove(actual);
        liberar(actual);
        actual = null;
      }
    }

    function pintarColisiones() {
      if (cajasDebug) {
        escena.remove(cajasDebug);
        liberar(cajasDebug);
        cajasDebug = null;
      }
      if (!verColisiones || !actual) return;
      const cajas = actual.userData.colisiones || [];
      const grupo = new THREE.Group();
      grupo.name = 'debug-colisiones';
      const material = new THREE.LineBasicMaterial({ color: 0x2bffb2 });
      cajas.forEach((c) => {
        const ancho = Math.max(0.02, c.maxX - c.minX);
        const fondo = Math.max(0.02, c.maxZ - c.minZ);
        const geo = new THREE.BoxGeometry(ancho, 1.1, fondo);
        const lineas = new THREE.LineSegments(new THREE.EdgesGeometry(geo), material);
        lineas.position.set((c.minX + c.maxX) / 2, 0.55, (c.minZ + c.maxZ) / 2);
        grupo.add(lineas);
        geo.dispose();
      });
      cajasDebug = grupo;
      escena.add(grupo);
    }

    function enfocarModulo(tema) {
      const i = CATEGORIAS.findIndex((c) => c.id === tema.id);
      if (i < 0) return;
      const lado = i < MERCADO.porLado ? -1 : 1;
      const fila = i < MERCADO.porLado ? i : i - MERCADO.porLado;
      const z = (fila - (MERCADO.porLado - 1) / 2) * MERCADO.separacion;
      irAVistaPos({ pos: [lado * 1.1, 2.0, z + 4.4], target: [lado * 5.2, 1.5, z] });
    }

    function aplicarCategoria(id, esPreview) {
      if (modo === 'exhibicion') {
        modo = 'ambiente';
        botonesModo.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === 'ambiente')));
        if (botonExhibicion) botonExhibicion.setAttribute('aria-pressed', 'false');
      }
      const tema = temaPorId(id);
      if (esPreview) {
        previewTemaId = tema.id;
      } else {
        previewTemaId = null;
        categoriaBase = tema.id;
      }
      categoriaActual = tema.id;
      actualizarChips(tema);
      document.documentElement.style.setProperty('--vm-acento', '#' + new THREE.Color(tema.acento).getHexString());

      if (modo === 'mercado') {
        nombreHud.textContent = tema.nombre;
        const i = CATEGORIAS.findIndex((c) => c.id === tema.id);
        metaHud.textContent = `Cubículo ${i + 1} de ${CATEGORIAS.length} · ${tema.genero}`;
        enfocarModulo(tema);
        return tema;
      }

      limpiarEscena();
      actual = construirSet(tema);
      escena.add(actual);
      pintarColisiones();
      nombreHud.textContent = tema.nombre;
      metaHud.textContent = `${tema.genero} · ${tema.total} ${tema.total === 1 ? 'producto' : 'productos'}`;
      return tema;
    }

    function aplicarModo(nuevo) {
      modo = nuevo === 'mercado' ? 'mercado' : 'ambiente';
      botonesModo.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === modo)));
      if (botonExhibicion) botonExhibicion.setAttribute('aria-pressed', 'false');
      limpiarEscena();

      if (modo === 'mercado') {
        actual = construirMercado();
        escena.add(actual);
        pintarColisiones();
        nombreHud.textContent = 'Mercado VivaModa';
        metaHud.textContent = `${CATEGORIAS.length} cubículos · ${MERCADO.porLado} por lado · ${Math.round(MERCADO.porLado * MERCADO.separacion)} m de pasillo`;
        document.documentElement.style.setProperty('--vm-acento', '#c9a227');
        fijarCamara(VISTAS.mercado.frontal);
      } else {
        aplicarCategoria(categoriaActual);
        fijarCamara(VISTAS.ambiente.frontal);
      }
    }

    function aplicarExhibidor() {
      modo = 'exhibicion';
      botonesModo.forEach((b) => b.setAttribute('aria-pressed', 'false'));
      if (botonExhibicion) botonExhibicion.setAttribute('aria-pressed', 'true');
      limpiarEscena();
      actual = construirExhibidor();
      escena.add(actual);
      pintarColisiones();
      nombreHud.textContent = 'Colección 3D';
      metaHud.textContent = '7 piezas · descarga directa · licencias libres';
      document.documentElement.style.setProperty('--vm-acento', '#8f7bff');
      if (chips) {
        Array.from(chips.querySelectorAll('[data-categoria]')).forEach((b) => {
          b.setAttribute('aria-pressed', 'false');
          b.style.background = 'transparent';
          b.style.color = 'rgba(255,255,255,0.72)';
        });
      }
      fijarCamara(VISTAS.exhibicion.frontal);
    }

    if (botonExhibicion) botonExhibicion.addEventListener('click', aplicarExhibidor);

    if (chips && !chips.children.length) {
      CATEGORIAS.forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.categoria = c.id;
        b.textContent = c.nombre;
        b.title = `${c.nombre} · ${c.genero} · ${c.total} productos`;
        b.setAttribute('aria-pressed', 'false');
        b.className = 'vm-chip shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold whitespace-nowrap';
        b.addEventListener('click', () => aplicarCategoria(c.id));
        chips.appendChild(b);
      });
    }

    // ── Buscador: producto → categoría → cubículo ────────────────────
    // El catálogo real (GET /api/products) da el nombre del producto y su
    // categoría; el mapa por nombre normalizado lleva al cubículo de esa
    // clasificación dentro del pasillo.
    const entrada = document.getElementById('vm-buscar');
    const lista = document.getElementById('vm-buscar-lista');
    let productos = [];

    const normalizar = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const temaPorNombre = new Map(CATEGORIAS.map((c) => [normalizar(c.nombre), c]));

    fetch('/api/products?limit=500')
      .then((r) => r.json())
      .then((d) => {
        productos = (d.items || d.products || []).filter((p) => p && p.name && p.category);
      })
      .catch(() => { productos = []; });

    function categoriaDeProducto(p) {
      return temaPorNombre.get(normalizar(p.category)) || null;
    }

    function resultados(texto) {
      const q = normalizar(texto);
      if (!q) return [];
      const categorias = CATEGORIAS
        .filter((c) => normalizar(c.nombre).includes(q))
        .map((c) => ({ tipo: 'categoria', tema: c, etiqueta: c.nombre }));
      const listaProd = productos
        .filter((p) => normalizar(p.name).includes(q) || normalizar(p.category).includes(q))
        .slice(0, 10)
        .map((p) => ({ tipo: 'producto', producto: p, tema: categoriaDeProducto(p), etiqueta: p.name }));
      return listaProd.concat(categorias).slice(0, 8);
    }

    function irA(tema, producto) {
      if (!tema) return;
      clearTimeout(previewTimer);
      previewTimer = null;
      if (modo !== 'mercado') aplicarModo('mercado');
      aplicarCategoria(tema.id);
      if (producto) {
        nombreHud.textContent = tema.nombre;
        metaHud.textContent = `${producto.name} · ${tema.nombre}`;
      }
      if (entrada) entrada.value = producto ? producto.name : tema.nombre;
      if (lista) {
        lista.classList.add('hidden');
        lista.innerHTML = '';
        if (entrada) entrada.setAttribute('aria-expanded', 'false');
      }
    }

    function limpiarPreview() {
      clearTimeout(previewTimer);
      previewTimer = null;
      if (previewTemaId == null) return;
      const base = categoriaBase;
      previewTemaId = null;
      aplicarCategoria(base);
    }

    // Anticipa la categoría del primer resultado mientras se escribe. En el
    // ambiente reconstruye el set (los clones de los siete modelos cambian);
    // en el mercado acerca la cámara al cubículo que corresponde.
    function predecirBusqueda() {
      if (!entrada) return;
      const texto = entrada.value;
      const q = normalizar(texto);
      if (!q) {
        limpiarPreview();
        return;
      }
      const items = resultados(texto);
      const elegido = items.find((it) => it.tema && it.tipo === 'producto') || items.find((it) => it.tema);
      if (!elegido) {
        limpiarPreview();
        return;
      }
      if (elegido.tema.id === previewTemaId) {
        if (metaHud) metaHud.textContent = `Vista previa · ${texto.trim()}`;
        return;
      }
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => {
        if (!entrada || entrada.value !== texto) return;
        aplicarCategoria(elegido.tema.id, true);
        if (nombreHud) nombreHud.textContent = `Vista previa · ${elegido.tema.nombre}`;
        if (metaHud) metaHud.textContent = `Buscando “${texto.trim()}” · ${elegido.tema.genero}`;
      }, 180);
    }

    function pintarLista(items) {
      if (!lista) return;
      lista.innerHTML = '';
      if (!items.length) {
        lista.classList.add('hidden');
        if (entrada) entrada.setAttribute('aria-expanded', 'false');
        return;
      }
      items.forEach((it) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'option');
        b.className = 'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-[12px] font-semibold text-white/85 transition-colors hover:bg-white/10';
        const izq = document.createElement('span');
        izq.className = 'min-w-0 truncate';
        izq.textContent = it.etiqueta;
        const der = document.createElement('span');
        der.className = 'shrink-0 text-[10px] font-bold uppercase tracking-widest';
        der.textContent = it.tema ? it.tema.nombre : 'Sin cubículo';
        der.style.color = it.tema ? '#' + new THREE.Color(it.tema.acento).getHexString() : 'rgba(255,255,255,0.35)';
        b.append(izq, der);
        b.addEventListener('click', () => irA(it.tema, it.tipo === 'producto' ? it.producto : null));
        lista.appendChild(b);
      });
      lista.classList.remove('hidden');
      if (entrada) entrada.setAttribute('aria-expanded', 'true');
    }

    if (entrada) {
      entrada.addEventListener('input', () => {
        const items = resultados(entrada.value);
        pintarLista(items);
        predecirBusqueda();
      });
      entrada.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          clearTimeout(previewTimer);
          previewTimer = null;
          const primero = resultados(entrada.value)[0];
          if (primero) irA(primero.tema, primero.tipo === 'producto' ? primero.producto : null);
        }
        if (e.key === 'Escape') {
          if (entrada.value) {
            entrada.value = '';
            limpiarPreview();
          }
          lista.classList.add('hidden');
          entrada.setAttribute('aria-expanded', 'false');
          entrada.blur();
        }
      });
      document.addEventListener('click', (e) => {
        if (!lista || lista.contains(e.target) || e.target === entrada) return;
        lista.classList.add('hidden');
        entrada.setAttribute('aria-expanded', 'false');
      });
    }

    const botonesVista = Array.from(document.querySelectorAll('[data-vista]'));
    botonesVista.forEach((b) => b.addEventListener('click', () => {
      botonesVista.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      irAVista(b.dataset.vista);
    }));

    botonesModo.forEach((b) => b.addEventListener('click', () => aplicarModo(b.dataset.modo)));

    if (botonCol) {
      botonCol.addEventListener('click', () => {
        verColisiones = !verColisiones;
        botonCol.setAttribute('aria-pressed', String(verColisiones));
        pintarColisiones();
      });
    }

    const relojAnim = new THREE.Clock();
    let vivo = true;

    function ajustar() {
      const ancho = window.innerWidth;
      const alto = window.innerHeight;
      camara.aspect = ancho / alto;
      camara.updateProjectionMatrix();
      renderer.setSize(ancho, alto, false);
    }
    window.addEventListener('resize', ajustar);

    function animar() {
      if (!vivo) return;
      requestAnimationFrame(animar);
      const dt = Math.min(relojAnim.getDelta(), 0.05);

      if (destino) {
        const k = 1 - Math.pow(0.0016, dt);
        camara.position.lerp(destino.pos, k);
        controles.target.lerp(destino.target, k);
        if (camara.position.distanceTo(destino.pos) < 0.02) destino = null;
      }

      controles.update();
      if (actual && actual.userData.giros) {
        actual.userData.giros.forEach((o) => { o.rotation.y += dt * 0.18; });
      }
      renderer.render(escena, camara);
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        vivo = false;
      } else if (!vivo) {
        vivo = true;
        relojAnim.getDelta();
        animar();
      }
    });

    aplicarCategoria(categoriaActual);
    ajustar();
    animar();

    return {
      escena, camara, controles, renderer,
      get set() { return actual; },
      get modo() { return modo; },
      irAVista,
      aplicarCategoria,
      aplicarModo,
      aplicarExhibidor,
      fijarCamara,
      irAProducto(nombre) {
        const clave = normalizar(nombre);
        const p = productos.find((x) => normalizar(x.name) === clave) || productos.find((x) => normalizar(x.name).includes(clave));
        if (!p) return null;
        const tema = categoriaDeProducto(p);
        if (!tema) return null;
        irA(tema, p);
        return { producto: p.name, categoria: tema.id };
      },
      resultadosBusqueda: (texto) => resultados(texto).map((r) => r.etiqueta),
      colisiona: (x, z, radio) => (actual ? colisiona(actual.userData.colisiones || [], x, z, radio) : null),
      limites: () => (actual ? actual.userData.limites : null),
      destruir() {
        vivo = false;
        window.removeEventListener('resize', ajustar);
        controles.dispose();
        renderer.dispose();
      },
      estadisticas() {
        let mallas = 0;
        escena.traverse((o) => { if (o.isMesh) mallas++; });
        return {
          modo,
          categoria: actual ? (actual.userData.categoria || null) : null,
          cubiculos: actual ? (actual.userData.cubiculos || 0) : 0,
          colisiones: actual ? (actual.userData.colisiones || []).length : 0,
          mallas,
          llamadas: renderer.info.render.calls,
          triangulos: renderer.info.render.triangles,
        };
      },
    };
  }

  // ── Arranque de la página (solo si existe el canvas del set) ─────────
  const api = {
    construirSet, construirMercado, montar, iniciar, colisiona, liberar,
    VISTAS, SET, MERCADO, CATEGORIAS, visor: null,
  };

  let arrancando = false;

  function iniciar() {
    const canvas = document.getElementById('vm-set');
    if (!canvas) return null;
    if (api.visor) return api.visor;
    if (arrancando) return null;

    const arrancar = () => {
      if (api.visor) return api.visor;
      api.visor = montar(canvas, canvas.dataset.categoria || undefined);
      arrancando = false;
      // El velo se retira con temporizador, no con rAF: en una pestaña en
      // segundo plano rAF no corre y el velo se quedaría tapando la escena.
      const cargando = document.getElementById('vm-set-cargando');
      if (cargando) {
        cargando.style.opacity = '0';
        cargando.style.pointerEvents = 'none';
        setTimeout(() => cargando.remove(), 520);
      }
      return api.visor;
    };

    arrancando = true;
    // Los siete GLB se comparten entre todos los cubículos: se cargan una
    // sola vez antes de construir el set para que los clones sean baratos.
    if (window.VM_MODELOS && window.VM_MODELOS.precargar) {
      window.VM_MODELOS.precargar()
        .catch((err) => console.warn('[ambientes] modelos 3D no disponibles:', err))
        .then(arrancar);
      return null;
    }
    return arrancar();
  }

  window.VivaAmbientes = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
  return api;
})();

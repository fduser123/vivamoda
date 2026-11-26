/**
 * lente · filtros de cara y probador de ropa en el navegador
 *
 * Dos modelos de MediaPipe Tasks Vision sobre el mismo video: FaceLandmarker
 * (478 puntos del rostro) para las lentes y PoseLandmarker (33 puntos del
 * cuerpo) para las prendas. Todo se convierte a píxeles del canvas y se dibuja
 * en 2D sobre la imagen espejada. Sin backend: nada sale de esta pestaña.
 */

const MP_VERSION = '0.10.14';
const MP_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const MP_MODELO = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const MP_MODELO_POSE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

// Prendas 3D descargadas de Sketchfab (CC BY 4.0). El rig de `prenda3d.js`
// fusiona la malla, crea el esqueleto y la deforma con el cuerpo.
const TRES_CDN = 'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js';
const TRES_LOADER = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js';

const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ */
/* utilidades geométricas                                              */
/* ------------------------------------------------------------------ */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const entre = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function rectRedondeado(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function estrella(ctx, x, y, r, puntas = 4, giro = 0) {
  ctx.beginPath();
  for (let i = 0; i < puntas * 2; i++) {
    const radio = i % 2 === 0 ? r : r * 0.34;
    const a = giro + (i * Math.PI) / puntas;
    const px = x + Math.cos(a) * radio;
    const py = y + Math.sin(a) * radio;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/* ------------------------------------------------------------------ */
/* lentes                                                              */
/* ------------------------------------------------------------------ */

function lenteVisor(ctx, M, t, escala) {
  const D = M.d * escala;
  const w = D * 2.55;
  const h = D * 0.95;
  const pulso = 0.7 + 0.3 * Math.sin(t * 2.1);

  ctx.save();
  ctx.translate(M.centro.x, M.centro.y - D * 0.05);
  ctx.rotate(M.ang);

  ctx.shadowColor = `rgba(70, 232, 202, ${0.5 * pulso})`;
  ctx.shadowBlur = 30;
  const relleno = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  relleno.addColorStop(0, 'rgba(50, 224, 194, 0.05)');
  relleno.addColorStop(0.28, 'rgba(50, 224, 194, 0.4)');
  relleno.addColorStop(0.5, 'rgba(158, 255, 238, 0.55)');
  relleno.addColorStop(0.72, 'rgba(50, 224, 194, 0.4)');
  relleno.addColorStop(1, 'rgba(50, 224, 194, 0.05)');
  rectRedondeado(ctx, -w / 2, -h / 2, w, h, h * 0.34);
  ctx.fillStyle = relleno;
  ctx.fill();
  ctx.shadowBlur = 0;

  // barrido y scanlines dentro del visor
  ctx.save();
  ctx.clip();
  const barrido = -h / 2 + ((t * 0.5) % 1) * h;
  const brillo = ctx.createLinearGradient(0, barrido - 18, 0, barrido + 18);
  brillo.addColorStop(0, 'rgba(255,255,255,0)');
  brillo.addColorStop(0.5, 'rgba(196, 255, 246, 0.55)');
  brillo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = brillo;
  ctx.fillRect(-w / 2, barrido - 18, w, 36);

  ctx.strokeStyle = 'rgba(8, 58, 52, 0.16)';
  ctx.lineWidth = 1;
  for (let y = -h / 2 + 4; y < h / 2; y += 6) {
    ctx.beginPath();
    ctx.moveTo(-w / 2, y);
    ctx.lineTo(w / 2, y);
    ctx.stroke();
  }
  ctx.restore();

  // marco
  ctx.strokeStyle = 'rgba(198, 255, 244, 0.85)';
  ctx.lineWidth = Math.max(1.6, D * 0.02);
  rectRedondeado(ctx, -w / 2, -h / 2, w, h, h * 0.34);
  ctx.stroke();

  // marcas de HUD en las esquinas
  ctx.strokeStyle = 'rgba(198, 255, 244, 0.55)';
  ctx.lineWidth = Math.max(1.2, D * 0.014);
  const m = D * 0.16;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * (w / 2 - m * 1.6), sy * h * 0.32);
      ctx.lineTo(sx * (w / 2 - m * 0.5), sy * h * 0.32);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function lenteGafas(ctx, M, t, escala) {
  const D = M.d * escala;
  const ancho = D * 0.7;
  const alto = D * 0.5;
  const separacion = D * 0.54;

  ctx.save();
  ctx.translate(M.centro.x, M.centro.y);
  ctx.rotate(M.ang);

  const dibujarLente = (cx) => {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, 0, ancho, alto, 0, 0, TAU);
    const cristal = ctx.createLinearGradient(cx - ancho, -alto, cx + ancho, alto);
    cristal.addColorStop(0, 'rgba(70, 36, 92, 0.82)');
    cristal.addColorStop(0.55, 'rgba(26, 17, 34, 0.62)');
    cristal.addColorStop(1, 'rgba(96, 56, 40, 0.74)');
    ctx.fillStyle = cristal;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.rotate(-0.42);
    const brillo = ctx.createLinearGradient(-ancho, 0, ancho * 0.4, 0);
    brillo.addColorStop(0, 'rgba(255, 255, 255, 0)');
    brillo.addColorStop(0.5, 'rgba(255, 255, 255, 0.34)');
    brillo.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = brillo;
    ctx.fillRect(-ancho * 2, -alto * 2, ancho * 0.6, alto * 4);
    ctx.restore();

    ctx.strokeStyle = 'rgba(24, 18, 22, 0.95)';
    ctx.lineWidth = Math.max(2.4, D * 0.034);
    ctx.stroke();
    ctx.restore();
  };

  dibujarLente(-separacion);
  dibujarLente(separacion);

  // puente
  ctx.beginPath();
  ctx.moveTo(-separacion + ancho * 0.94, -alto * 0.16);
  ctx.quadraticCurveTo(0, -alto * 0.62, separacion - ancho * 0.94, -alto * 0.16);
  ctx.strokeStyle = 'rgba(24, 18, 22, 0.95)';
  ctx.lineWidth = Math.max(2.2, D * 0.03);
  ctx.stroke();

  // patillas hacia las sienes
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * (separacion + ancho * 0.9), -alto * 0.2);
    ctx.quadraticCurveTo(dir * (separacion + ancho * 1.35), -alto * 0.1, dir * (separacion + ancho * 1.7), alto * 0.05);
    ctx.strokeStyle = 'rgba(24, 18, 22, 0.9)';
    ctx.lineWidth = Math.max(1.8, D * 0.024);
    ctx.stroke();
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* medidas del cuerpo                                                  */
/* ------------------------------------------------------------------ */

/**
 * PoseLandmarker entrega 33 puntos normalizados con `visibility`. Aquí se pasan
 * a píxeles del canvas y se derivan las medidas que necesita una prenda: ancho
 * de hombros, largo del torso y cuánto se ha girado el cuerpo.
 */
function metricasCuerpo(enc, lm) {
  const p = (i) => ({ x: enc.x + lm[i].x * enc.w, y: enc.y + lm[i].y * enc.h });
  const ver = (i) => lm[i]?.visibility ?? 1;

  const hombroA = p(11);
  const hombroB = p(12);
  const codoA = p(13);
  const codoB = p(14);
  const munecaA = p(15);
  const munecaB = p(16);
  const caderaA = p(23);
  const caderaB = p(24);
  const rodillaA = p(25);
  const rodillaB = p(26);
  const nariz = p(0);

  const cuello = entre(hombroA, hombroB, 0.5);
  const caderaMed = entre(caderaA, caderaB, 0.5);
  const rodillaMed = entre(rodillaA, rodillaB, 0.5);

  const ancho = Math.max(dist(hombroA, hombroB), 16);
  const anchoCadera = dist(caderaA, caderaB);
  const hombrosOk = ver(11) > 0.5 && ver(12) > 0.5 && ancho > 22;
  const caderasOk = ver(23) > 0.35 && ver(24) > 0.35 && anchoCadera > ancho * 0.35;
  const rodillasOk = ver(25) > 0.35 && ver(26) > 0.35;
  const alto = caderasOk ? Math.max(dist(cuello, caderaMed), ancho * 0.75) : ancho * 1.3;

  // La nariz se sale del centro de los hombros cuando el torso gira.
  const giro = clamp((nariz.x - cuello.x) / (ancho * 0.62), -1, 1);

  // Al espejar la imagen, el hombro "A" puede caer a cualquiera de los lados:
  // se normaliza el ángulo para que la prenda nunca salga cabeza abajo.
  let ang = Math.atan2(hombroB.y - hombroA.y, hombroB.x - hombroA.x);
  if (ang > Math.PI / 2) ang -= Math.PI;
  if (ang < -Math.PI / 2) ang += Math.PI;

  return {
    hombroA, hombroB, codoA, codoB, munecaA, munecaB,
    caderaA, caderaB, rodillaA, rodillaB, nariz,
    cuello, caderaMed, rodillaMed,
    ancho, anchoPrenda: ancho * (1 - Math.abs(giro) * 0.2), anchoCadera, alto, giro, ang,
    hombrosOk, caderasOk, rodillasOk,
  };
}

/**
 * Pies en píxeles de la imagen (sin espejar) para el probador de calzado.
 *
 * El largo del zapato no se mide con el pie: si apuntas la cámara a los pies,
 * el pie se ve escorzado y el zapato saldría diminuto. Se saca una escala en
 * px/m de una medida del cuerpo (cadera en 3D, espinilla, hombros) y se le da
 * al zapato su medida real, 0,29 m. El giro sí sale del talón → puntera.
 */
const v3 = {
  resta: (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z],
  punto: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norma: (v) => Math.hypot(v[0], v[1], v[2]),
  unitario: (v) => {
    const n = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / n, v[1] / n, v[2] / n];
  },
  cruz: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
};

/**
 * Base ortonormal del pie para colocar el zapato en 3D.
 *
 * Sin esto el zapato sólo gira en el plano de la imagen: con la cámara alta
 * enseña el perfil cuando debería enseñar la pala, y la textura no cuadra con
 * el ángulo. Con el larguero talón → puntera y la espinilla (tobillo → rodilla)
 * como "arriba" del pie se arma la base del zapato: el largo hacia la puntera,
 * la suela en el plano del suelo y el ancho hacia el lado que toca.
 *
 * El mundo de MediaPipe va con x a la derecha, y hacia abajo y z hacia el fondo
 * (más negativo = más cerca). La capa 3D es x derecha, y arriba, z hacia la
 * cámara, así que se niegan y y z al pasar la base.
 */
function baseDePie(mundo, talon, puntera, tobillo, rodilla) {
  if (!mundo || !mundo[talon] || !mundo[puntera] || !mundo[tobillo] || !mundo[rodilla]) return null;
  const adelante = v3.resta(mundo[puntera], mundo[talon]);
  const arriba = v3.resta(mundo[rodilla], mundo[tobillo]);
  if (v3.norma(adelante) < 0.03 || v3.norma(arriba) < 0.06) return null;

  const f = v3.unitario(adelante);
  // La espinilla no es perpendicular al pie: se le quita la parte paralela.
  const proyeccion = v3.punto(arriba, f);
  const u = v3.unitario([arriba[0] - f[0] * proyeccion, arriba[1] - f[1] * proyeccion, arriba[2] - f[2] * proyeccion]);
  if (!Number.isFinite(u[0]) || v3.norma(u) < 0.5) return null;
  const r = v3.cruz(f, u);
  if (!Number.isFinite(r[0])) return null;

  // A la capa: y arriba (se niega) y z hacia la cámara (se niega).
  const capa = (v) => [v[0], -v[1], -v[2]];
  return { f: capa(f), u: capa(u), r: capa(r) };
}

function metricasPies(enc, lm, mundo) {
  const p = (i) => ({ x: enc.x + lm[i].x * enc.w, y: enc.y + lm[i].y * enc.h });
  const ver = (i) => lm[i]?.visibility ?? 1;
  const metros = (a, b) => (mundo ? Math.hypot(mundo[b].x - mundo[a].x, mundo[b].y - mundo[a].y, mundo[b].z - mundo[a].z) : 0);

  // Escala en px/m, de la medida más fiable a la menos. El ancho de cadera en
  // 3D manda cuando el torso entra en cuadro, pero en el probador de calzado lo
  // normal es encuadrar sólo pies y piernas: la espinilla (rodilla → tobillo,
  // ≈0,42 m) es el respaldo que de verdad está a la vista, y el pie queda al
  // final porque escorzado miente hacia abajo.
  let pxPorMetro = 0;
  if (mundo && ver(23) > 0.4 && ver(24) > 0.4) {
    const ancho = metros(23, 24);
    if (ancho > 0.03) pxPorMetro = dist(p(23), p(24)) / ancho;
  }
  const espinilla = (rodilla, tobillo) => (
    ver(rodilla) > 0.4 && ver(tobillo) > 0.4 ? dist(p(rodilla), p(tobillo)) / 0.42 : 0
  );
  if (!pxPorMetro) pxPorMetro = espinilla(25, 27) || espinilla(26, 28);
  if (!pxPorMetro && mundo && ver(11) > 0.4 && ver(12) > 0.4) {
    const ancho = metros(11, 12);
    if (ancho > 0.05) pxPorMetro = dist(p(11), p(12)) / ancho;
  }
  // Con sólo los pies en cuadro puede faltar hasta la rodilla: el pie es el
  // único largo a mano. Escorzado se queda corto, así que este respaldo peca de
  // zapato pequeño, nunca de gigante.
  const empeine = (talon, puntera) => (
    ver(talon) > 0.4 && ver(puntera) > 0.4 ? dist(p(talon), p(puntera)) / 0.22 : 0
  );
  if (!pxPorMetro) pxPorMetro = empeine(29, 31) || empeine(30, 32);
  // Respaldo: un ancho de hombros adulto ronda 0,42 m.
  if (!pxPorMetro) pxPorMetro = Math.max(dist(p(11), p(12)), 40) / 0.42;

  const pie = (talon, puntera, tobillo, rodilla) => {
    // El zapato se pinta sobre una pierna real, no sobre puntos adivinados: en
    // un primer plano de pies el detector coloca los pies con 0,2 de confianza
    // y cualquier escala es ruido.
    if (ver(talon) <= 0.4 || ver(puntera) <= 0.4 || ver(tobillo) <= 0.4 || ver(rodilla) <= 0.4) return { ok: false };
    const a = p(talon);
    const b = p(puntera);
    if (dist(a, b) < 6) return { ok: false };
    const centro = entre(a, b, 0.5);
    // La capa 3D se compone fuera del espejo: el vector se pasa con las dos
    // componentes negadas (x espejada, y hacia arriba).
    let giro = Math.atan2(a.y - b.y, a.x - b.x);
    // El largo del zapato es una línea, no una flecha: -170° y 10° son lo mismo.
    if (giro > Math.PI / 2) giro -= Math.PI;
    if (giro < -Math.PI / 2) giro += Math.PI;
    // Pies apuntando a la cámara: el pie se ve escorzado, el ángulo proyectado
    // salta a ±90° y el zapato se dibujaría de pie. Cuando el pie se ve muy
    // corto se deja casi de frente, con una apertura mínima hacia su lado; si
    // se ve de verdad (de perfil o en diagonal) manda el ángulo medido, con
    // tope de ±34°.
    const escorzo = dist(a, b) / Math.max(0.24 * pxPorMetro, 1);
    const apertura = (giro >= 0 ? 1 : -1) * 0.12;
    giro = escorzo < 0.55 ? apertura : clamp(giro, -0.6, 0.6);
    // Un pie que apunta a la cámara se ve corto: si el zapato se dibuja con su
    // largo real, sale como una tabla de perfil. Se acorta en el eje de la
    // suela (el alto no se toca), que es lo que hace la perspectiva. El 0,9
    // descuenta que talón → puntera ya se ve algo más corto que el zapato.
    const acorta = clamp(escorzo / 0.9, 0.5, 1);
    // Con base 3D el escorzo lo resuelve la propia orientación del zapato.
    const base = baseDePie(mundo, talon, puntera, tobillo, rodilla);
    return {
      ok: true,
      x: centro.x,
      y: centro.y,
      giro,
      acorta: base ? 1 : acorta,
      base,
      // Extremos del pie en píxeles: sirven para recortar el zapato cuando el
      // otro pie o una mano pasan por delante.
      a,
      b,
      // La z de mundo sirve para pintar delante el zapato del pie más cercano.
      z: mundo?.[talon]?.z,
      largo: 0.29 * pxPorMetro,
    };
  };

  const izq = pie(29, 31, 27, 25);
  const der = pie(30, 32, 28, 26);
  return { izq, der, pxPorMetro, ok: izq.ok || der.ok };
}

/**
 * ¿El resultado trae una pierna como para probar calzado?
 *
 * Se mide con clips reales y el corte es amplio: en un cuerpo bien encuadrado
 * rodilla, tobillo, talón y puntera pasan de 0,69 de visibilidad; en un primer
 * plano de pies el modelo «lite» inventa el cuerpo entero (hombros con 0,99)
 * y deja los pies en 0,16–0,23, con caderas de 4–16 cm. Sin una rodilla y un
 * tobillo de verdad no se pinta nada, porque el zapato saldría con una escala
 * de cientos de píxeles por metro.
 */
function piernasEnCuadro(lm) {
  const ver = (i) => lm[i]?.visibility ?? 0;
  const lado = (rodilla, tobillo, talon, puntera) => ver(rodilla) > 0.4 && ver(tobillo) > 0.4
    && ver(talon) > 0.4 && ver(puntera) > 0.4;
  return lado(25, 27, 29, 31) || lado(26, 28, 30, 32);
}

/** Recorta la foto de prueba al cuerpo para que la prenda no salga diminuta. */
function recorteCuerpo(img, puntos) {
  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  for (const p of puntos) {
    if ((p.visibility ?? 1) < 0.35) continue;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (maxX <= minX || maxY <= minY) return null;

  const ancho = img.naturalWidth || img.width;
  const alto = img.naturalHeight || img.height;
  const x0 = Math.max(0, (minX - 0.16) * ancho);
  const x1 = Math.min(ancho, (maxX + 0.16) * ancho);
  const y0 = Math.max(0, (minY - 0.1) * alto);
  const y1 = Math.min(alto, (maxY + 0.06) * alto);
  if (x1 - x0 < 40 || y1 - y0 < 40) return null;

  const k = Math.min(1, 900 / (x1 - x0));
  const recorte = document.createElement('canvas');
  recorte.width = Math.round((x1 - x0) * k);
  recorte.height = Math.round((y1 - y0) * k);
  recorte.getContext('2d').drawImage(img, x0, y0, x1 - x0, y1 - y0, 0, 0, recorte.width, recorte.height);
  return recorte;
}

/* ------------------------------------------------------------------ */
/* piezas de ropa                                                      */
/* ------------------------------------------------------------------ */

/** Silueta de un torso: cuello, hombros con pendiente, costados y bajo curvo. */
function contornoTorso(ctx, g) {
  const hw = g.w / 2;
  ctx.beginPath();
  ctx.moveTo(-hw, g.hombroY);
  ctx.quadraticCurveTo(-hw * 0.62, -g.cuelloAlto, -g.cuello, 0);
  ctx.quadraticCurveTo(0, g.cuelloHondo, g.cuello, 0);
  ctx.quadraticCurveTo(hw * 0.62, -g.cuelloAlto, hw, g.hombroY);
  ctx.bezierCurveTo(hw * 1.04, g.alto * 0.32, g.cintura, g.alto * 0.66, g.bajo, g.alto * 0.97);
  ctx.quadraticCurveTo(0, g.alto + g.bajoHondo, -g.bajo, g.alto * 0.97);
  ctx.bezierCurveTo(-g.cintura, g.alto * 0.66, -hw * 1.04, g.alto * 0.32, -hw, g.hombroY);
  ctx.closePath();
}

/** Rellena la silueta con luz lateral, sombra de contacto y caída de luz. */
function volumenCuerpo(ctx, g, pal) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.3)';
  ctx.shadowBlur = g.w * 0.06;
  ctx.shadowOffsetY = g.w * 0.015;

  const lateral = ctx.createLinearGradient(-g.w / 2, 0, g.w / 2, 0);
  lateral.addColorStop(0, pal.claro);
  lateral.addColorStop(0.38, pal.base);
  lateral.addColorStop(0.78, pal.base);
  lateral.addColorStop(1, pal.oscuro);
  ctx.fillStyle = lateral;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const vertical = ctx.createLinearGradient(0, 0, 0, g.alto);
  vertical.addColorStop(0, 'rgba(255, 255, 255, 0.13)');
  vertical.addColorStop(0.42, 'rgba(255, 255, 255, 0)');
  vertical.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
  ctx.fillStyle = vertical;
  ctx.fill();
  ctx.restore();
}

/** Manga: tubo de hombro a codo/muñeca con punta redonda y luz cilíndrica. */
function manga(ctx, desde, hasta, rA, rB, pal) {
  const dx = hasta.x - desde.x;
  const dy = hasta.y - desde.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const ax = desde.x - ux * rA * 0.5;
  const ay = desde.y - uy * rA * 0.5;
  const mx = (ax + hasta.x) / 2;
  const my = (ay + hasta.y) / 2;

  ctx.beginPath();
  ctx.moveTo(ax + nx * rA, ay + ny * rA);
  ctx.quadraticCurveTo(mx + nx * rA * 1.03, my + ny * rA * 1.03, hasta.x + nx * rB, hasta.y + ny * rB);
  ctx.quadraticCurveTo(hasta.x + ux * rB * 1.45, hasta.y + uy * rB * 1.45, hasta.x - nx * rB, hasta.y - ny * rB);
  ctx.quadraticCurveTo(mx - nx * rA * 0.97, my - ny * rA * 0.97, ax - nx * rA, ay - ny * rA);
  ctx.quadraticCurveTo(ax - ux * rA * 0.5 - nx * rA * 0.25, ay - uy * rA * 0.5 - ny * rA * 0.25, ax + nx * rA, ay + ny * rA);
  ctx.closePath();

  const luz = ctx.createLinearGradient(desde.x + nx * rA, desde.y + ny * rA, desde.x - nx * rA, desde.y - ny * rA);
  luz.addColorStop(0, pal.claro);
  luz.addColorStop(0.55, pal.base);
  luz.addColorStop(1, pal.oscuro);
  ctx.fillStyle = luz;
  ctx.fill();
  ctx.strokeStyle = pal.borde;
  ctx.lineWidth = Math.max(1, rA * 0.06);
  ctx.stroke();
}

/** Botón redondo con brillo. */
function boton(ctx, x, y, r, color, brillo = 'rgba(255,255,255,0.45)') {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.34, r * 0.34, 0, TAU);
  ctx.fillStyle = brillo;
  ctx.fill();
}

/** Dos pliegues suaves que siguen el costado para que la tela no sea un bloque. */
function pliegues(ctx, g, tinte = 'rgba(0, 0, 0, 0.10)') {
  ctx.save();
  ctx.strokeStyle = tinte;
  ctx.lineWidth = Math.max(1, g.w * 0.009);
  ctx.lineCap = 'round';
  for (const i of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(i * g.w * 0.17, g.alto * 0.34);
    ctx.quadraticCurveTo(i * g.w * 0.27, g.alto * 0.64, i * g.w * 0.21, g.alto * 0.9);
    ctx.stroke();
  }
  ctx.restore();
}

/** Sombra que el mentón proyecta sobre el cuello de la prenda. */
function sombraMenton(ctx, g) {
  const sombra = ctx.createRadialGradient(0, g.cuelloHondo * 0.1, 0, 0, g.cuelloHondo * 0.1, g.w * 0.3);
  sombra.addColorStop(0, 'rgba(62, 46, 26, 0.32)');
  sombra.addColorStop(1, 'rgba(62, 46, 26, 0)');
  ctx.fillStyle = sombra;
  ctx.beginPath();
  ctx.ellipse(0, g.cuelloHondo * 0.45, g.w * 0.26, g.w * 0.14, 0, 0, TAU);
  ctx.fill();
}

const PAL_CAMISETA = { claro: '#f8f2e6', base: '#eee5d3', oscuro: '#c9bc9e', borde: 'rgba(116, 99, 72, 0.34)', costura: 'rgba(116, 99, 72, 0.28)', detalle: '#ff5d3d' };

function prendaCamiseta(ctx, P, t, escala) {
  const w = P.anchoPrenda * 1.02 * escala;
  const alto = P.alto * escala;
  const pal = PAL_CAMISETA;
  const g = { w, alto, cintura: w * 0.465, bajo: w * 0.45, cuello: w * 0.155, cuelloAlto: w * 0.045, cuelloHondo: w * 0.085, hombroY: w * 0.018, bajoHondo: w * 0.05 };

  // mangas cortas
  for (const [hombro, codo] of [[P.hombroA, P.codoA], [P.hombroB, P.codoB]]) {
    const largo = dist(hombro, codo) || 1;
    manga(ctx, hombro, entre(hombro, codo, Math.min(0.45, (w * 0.4) / largo)), w * 0.165, w * 0.15, pal);
  }

  ctx.save();
  ctx.translate(P.cuello.x, P.cuello.y);
  ctx.rotate(P.ang);

  contornoTorso(ctx, g);
  volumenCuerpo(ctx, g, pal);
  sombraMenton(ctx, g);

  // cuello de canalé
  ctx.beginPath();
  ctx.moveTo(-g.cuello, 0);
  ctx.quadraticCurveTo(0, g.cuelloHondo, g.cuello, 0);
  ctx.strokeStyle = 'rgba(255, 93, 61, 0.9)';
  ctx.lineWidth = Math.max(2, w * 0.026);
  ctx.lineCap = 'round';
  ctx.stroke();

  // costuras de los hombros
  ctx.save();
  ctx.setLineDash([w * 0.03, w * 0.045]);
  ctx.strokeStyle = pal.costura;
  ctx.lineWidth = Math.max(1, w * 0.006);
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * g.cuello * 1.04, g.hombroY + w * 0.02);
    ctx.quadraticCurveTo(dir * w * 0.34, g.hombroY + w * 0.06, dir * (w / 2 - w * 0.014), g.hombroY + w * 0.05);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();

  // dobladillo
  ctx.beginPath();
  ctx.moveTo(-g.bajo, alto * 0.955);
  ctx.quadraticCurveTo(0, alto + g.bajoHondo - w * 0.014, g.bajo, alto * 0.955);
  ctx.strokeStyle = pal.costura;
  ctx.lineWidth = Math.max(1, w * 0.007);
  ctx.stroke();

  // emblema al pecho
  ctx.save();
  ctx.translate(-w * 0.19, alto * 0.3);
  ctx.rotate(-0.1);
  estrella(ctx, 0, 0, w * 0.045, 5, -Math.PI / 2);
  ctx.fillStyle = pal.detalle;
  ctx.fill();
  ctx.restore();

  pliegues(ctx, g);
  ctx.restore();
}

const PAL_SUDADERA = { claro: '#c1beb8', base: '#a8a49e', oscuro: '#7a7671', borde: 'rgba(48, 45, 40, 0.38)', costura: 'rgba(58, 54, 48, 0.32)', detalle: '#ff5d3d' };

function prendaHoodie(ctx, P, t, escala) {
  const w = P.anchoPrenda * 1.05 * escala;
  const alto = P.alto * 1.02 * escala;
  const pal = PAL_SUDADERA;
  const g = { w, alto, cintura: w * 0.48, bajo: w * 0.475, cuello: w * 0.16, cuelloAlto: w * 0.05, cuelloHondo: w * 0.1, hombroY: w * 0.02, bajoHondo: w * 0.04 };

  // mangas largas hasta la muñeca
  for (const [hombro, codo, muneca] of [[P.hombroA, P.codoA, P.munecaA], [P.hombroB, P.codoB, P.munecaB]]) {
    manga(ctx, hombro, entre(codo, muneca, 0.92), w * 0.18, w * 0.125, pal);
  }

  ctx.save();
  ctx.translate(P.cuello.x, P.cuello.y);
  ctx.rotate(P.ang);

  // capucha detrás del cuello
  const capucha = w * 0.34;
  ctx.beginPath();
  ctx.moveTo(-capucha, w * 0.03);
  ctx.bezierCurveTo(-capucha * 1.06, -w * 0.37, capucha * 1.06, -w * 0.37, capucha, w * 0.03);
  ctx.quadraticCurveTo(0, w * 0.16, -capucha, w * 0.03);
  ctx.closePath();
  const telaCapucha = ctx.createLinearGradient(-capucha, -w * 0.32, capucha, w * 0.12);
  telaCapucha.addColorStop(0, '#c8c5bf');
  telaCapucha.addColorStop(0.5, '#a5a19b');
  telaCapucha.addColorStop(1, '#6f6b66');
  ctx.fillStyle = telaCapucha;
  ctx.fill();
  ctx.strokeStyle = pal.borde;
  ctx.lineWidth = Math.max(1, w * 0.008);
  ctx.stroke();

  contornoTorso(ctx, g);
  volumenCuerpo(ctx, g, pal);
  sombraMenton(ctx, g);

  // banda de canalé en el cuello
  ctx.beginPath();
  ctx.moveTo(-g.cuello, 0);
  ctx.quadraticCurveTo(0, g.cuelloHondo * 0.9, g.cuello, 0);
  ctx.strokeStyle = 'rgba(72, 68, 62, 0.55)';
  ctx.lineWidth = Math.max(2, w * 0.028);
  ctx.lineCap = 'round';
  ctx.stroke();

  // cordones
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * w * 0.055, w * 0.04);
    ctx.quadraticCurveTo(dir * w * 0.075, w * 0.17, dir * w * 0.058, w * 0.27);
    ctx.strokeStyle = '#efe9dd';
    ctx.lineWidth = Math.max(1.5, w * 0.014);
    ctx.lineCap = 'round';
    ctx.stroke();
    boton(ctx, dir * w * 0.058, w * 0.285, w * 0.016, pal.detalle);
  }

  // bolsillo canguro
  ctx.beginPath();
  ctx.moveTo(-w * 0.29, alto * 0.6);
  ctx.lineTo(-w * 0.26, alto * 0.8);
  ctx.quadraticCurveTo(0, alto * 0.82 + w * 0.02, w * 0.26, alto * 0.8);
  ctx.lineTo(w * 0.29, alto * 0.6);
  ctx.strokeStyle = 'rgba(52, 48, 43, 0.42)';
  ctx.lineWidth = Math.max(1.2, w * 0.009);
  ctx.stroke();

  // cinta del bajo
  ctx.beginPath();
  ctx.moveTo(-g.bajo * 0.97, alto * 0.88);
  ctx.quadraticCurveTo(0, alto * 0.88 + w * 0.035, g.bajo * 0.97, alto * 0.88);
  ctx.strokeStyle = 'rgba(52, 48, 43, 0.35)';
  ctx.stroke();
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = Math.max(1, w * 0.006);
  for (let x = -g.bajo * 0.9; x <= g.bajo * 0.9; x += w * 0.055) {
    ctx.beginPath();
    ctx.moveTo(x, alto * 0.895);
    ctx.lineTo(x, alto * 0.985);
    ctx.stroke();
  }
  ctx.restore();

  pliegues(ctx, g);
  ctx.restore();
}

const PAL_DENIM = { claro: '#5d7ca3', base: '#42607f', oscuro: '#2a4055', borde: 'rgba(18, 30, 42, 0.5)', costura: '#e3aa63', detalle: '#c98b4b' };

function prendaVaqueros(ctx, P, t, escala) {
  const w = P.anchoPrenda * 1.05 * escala;
  const alto = P.alto * 1.02 * escala;
  const pal = PAL_DENIM;
  const g = { w, alto, cintura: w * 0.49, bajo: w * 0.48, cuello: w * 0.15, cuelloAlto: w * 0.05, cuelloHondo: w * 0.1, hombroY: w * 0.02, bajoHondo: w * 0.03 };

  for (const [hombro, codo, muneca] of [[P.hombroA, P.codoA, P.munecaA], [P.hombroB, P.codoB, P.munecaB]]) {
    manga(ctx, hombro, entre(codo, muneca, 0.9), w * 0.185, w * 0.135, pal);
  }

  ctx.save();
  ctx.translate(P.cuello.x, P.cuello.y);
  ctx.rotate(P.ang);

  contornoTorso(ctx, g);
  volumenCuerpo(ctx, g, pal);
  sombraMenton(ctx, g);

  // canesú: costura horizontal sobre el pecho
  ctx.save();
  ctx.setLineDash([w * 0.026, w * 0.03]);
  ctx.strokeStyle = pal.costura;
  ctx.lineWidth = Math.max(1, w * 0.007);
  ctx.beginPath();
  ctx.moveTo(-w * 0.47, alto * 0.2);
  ctx.quadraticCurveTo(0, alto * 0.14, w * 0.47, alto * 0.2);
  ctx.stroke();
  ctx.restore();

  // solapas del cuello
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * w * 0.14, -w * 0.005);
    ctx.lineTo(dir * w * 0.2, alto * 0.17);
    ctx.lineTo(dir * w * 0.035, alto * 0.15);
    ctx.closePath();
    const cuello = ctx.createLinearGradient(0, 0, dir * w * 0.2, alto * 0.17);
    cuello.addColorStop(0, pal.claro);
    cuello.addColorStop(1, pal.oscuro);
    ctx.fillStyle = cuello;
    ctx.fill();
    ctx.strokeStyle = pal.borde;
    ctx.lineWidth = Math.max(1, w * 0.006);
    ctx.stroke();
  }

  // tapeta central con botones de cobre
  ctx.fillStyle = 'rgba(24, 38, 52, 0.4)';
  ctx.fillRect(-w * 0.045, 0, w * 0.09, alto * 0.97);
  ctx.save();
  ctx.setLineDash([w * 0.022, w * 0.026]);
  ctx.strokeStyle = pal.costura;
  ctx.lineWidth = Math.max(1, w * 0.007);
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * w * 0.055, 0);
    ctx.lineTo(dir * w * 0.055, alto * 0.96);
    ctx.stroke();
  }
  ctx.restore();
  for (let i = 1; i <= 3; i++) boton(ctx, 0, alto * (0.16 + i * 0.22), w * 0.022, '#c98b4b');

  // bolsillos al pecho con solapa
  for (const dir of [-1, 1]) {
    const x0 = dir * w * 0.15;
    const x1 = dir * w * 0.34;
    const y0 = alto * 0.27;
    const y1 = alto * 0.42;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y0);
    ctx.lineTo(x1, y1);
    ctx.quadraticCurveTo((x0 + x1) / 2, y1 + w * 0.03, x0, y1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(18, 32, 46, 0.18)';
    ctx.fill();
    ctx.save();
    ctx.setLineDash([w * 0.02, w * 0.024]);
    ctx.strokeStyle = pal.costura;
    ctx.lineWidth = Math.max(1, w * 0.006);
    ctx.stroke();
    ctx.restore();
    boton(ctx, dir * (w * 0.245), y0 + w * 0.03, w * 0.014, '#c98b4b');
  }

  // bajo y puños con costura ámbar
  ctx.save();
  ctx.setLineDash([w * 0.024, w * 0.026]);
  ctx.strokeStyle = pal.costura;
  ctx.lineWidth = Math.max(1, w * 0.007);
  ctx.beginPath();
  ctx.moveTo(-g.bajo * 0.97, alto * 0.92);
  ctx.quadraticCurveTo(0, alto * 0.92 + w * 0.03, g.bajo * 0.97, alto * 0.92);
  ctx.stroke();
  ctx.restore();

  pliegues(ctx, g, 'rgba(0, 0, 0, 0.12)');
  ctx.restore();
}

const PAL_BLAZER = { claro: '#4b4c58', base: '#34353f', oscuro: '#1d1e26', borde: 'rgba(8, 8, 12, 0.55)', costura: 'rgba(240, 238, 230, 0.18)', detalle: '#ff5d3d' };

function prendaBlazer(ctx, P, t, escala) {
  const w = P.anchoPrenda * 1.06 * escala;
  const alto = P.alto * 1.02 * escala;
  const pal = PAL_BLAZER;
  const g = { w, alto, cintura: w * 0.5, bajo: w * 0.5, cuello: w * 0.12, cuelloAlto: w * 0.05, cuelloHondo: w * 0.2, hombroY: w * 0.025, bajoHondo: w * 0.03 };

  for (const [hombro, codo, muneca] of [[P.hombroA, P.codoA, P.munecaA], [P.hombroB, P.codoB, P.munecaB]]) {
    manga(ctx, hombro, entre(codo, muneca, 0.92), w * 0.19, w * 0.14, pal);
  }

  ctx.save();
  ctx.translate(P.cuello.x, P.cuello.y);
  ctx.rotate(P.ang);

  // camisa interior
  ctx.beginPath();
  ctx.moveTo(-w * 0.16, 0);
  ctx.lineTo(w * 0.16, 0);
  ctx.lineTo(w * 0.09, alto * 0.74);
  ctx.lineTo(-w * 0.09, alto * 0.74);
  ctx.closePath();
  ctx.fillStyle = '#15151c';
  ctx.fill();

  contornoTorso(ctx, g);
  volumenCuerpo(ctx, g, pal);

  // solapas de raso
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * w * 0.15, -w * 0.01);
    ctx.lineTo(dir * w * 0.04, alto * 0.46);
    ctx.lineTo(dir * w * 0.33, alto * 0.48);
    ctx.lineTo(dir * w * 0.42, 0);
    ctx.closePath();
    const raso = ctx.createLinearGradient(0, 0, dir * w * 0.4, alto * 0.46);
    raso.addColorStop(0, '#5a5b69');
    raso.addColorStop(0.5, '#3b3c47');
    raso.addColorStop(1, '#23242c');
    ctx.fillStyle = raso;
    ctx.fill();
    ctx.strokeStyle = pal.borde;
    ctx.lineWidth = Math.max(1, w * 0.006);
    ctx.stroke();
  }

  // botón y bolsillo con pañuelo
  boton(ctx, w * 0.02, alto * 0.56, w * 0.026, '#c9c4b6');
  ctx.beginPath();
  ctx.moveTo(-w * 0.38, alto * 0.6);
  ctx.lineTo(-w * 0.2, alto * 0.6);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.lineWidth = Math.max(1.4, w * 0.012);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-w * 0.34, alto * 0.595);
  ctx.lineTo(-w * 0.3, alto * 0.52);
  ctx.lineTo(-w * 0.26, alto * 0.595);
  ctx.closePath();
  ctx.fillStyle = pal.detalle;
  ctx.fill();

  // cierre del bajo
  ctx.beginPath();
  ctx.moveTo(-g.bajo * 0.98, alto * 0.93);
  ctx.quadraticCurveTo(0, alto * 0.93 + w * 0.025, g.bajo * 0.98, alto * 0.93);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.lineWidth = Math.max(1, w * 0.007);
  ctx.stroke();

  pliegues(ctx, g, 'rgba(0, 0, 0, 0.14)');
  ctx.restore();
}

const PAL_VESTIDO = { claro: '#e59a76', base: '#cd7253', oscuro: '#9a4c34', borde: 'rgba(80, 30, 18, 0.4)', costura: 'rgba(255, 240, 230, 0.22)', detalle: '#f7d9c4' };

function prendaVestido(ctx, P, t, escala) {
  const w = P.anchoPrenda * 0.98 * escala;
  const alto = P.alto * escala;
  const pal = PAL_VESTIDO;

  for (const [hombro, codo] of [[P.hombroA, P.codoA], [P.hombroB, P.codoB]]) {
    const largo = dist(hombro, codo) || 1;
    manga(ctx, hombro, entre(hombro, codo, Math.min(0.4, (w * 0.34) / largo)), w * 0.145, w * 0.125, pal);
  }

  ctx.save();
  ctx.translate(P.cuello.x, P.cuello.y);
  ctx.rotate(P.ang);

  const cinturaY = alto * 0.86;
  const faldaAncho = Math.max(P.anchoCadera * 0.5, w * 0.42) * 1.5;
  const faldaAlto = (P.rodillasOk ? Math.max(dist(P.caderaMed, P.rodillaMed) * 0.9, alto * 0.5) : alto * 0.75) * escala;

  // falda con vuelo
  ctx.beginPath();
  ctx.moveTo(-w * 0.4, cinturaY * 0.9);
  ctx.bezierCurveTo(-w * 0.46, cinturaY + faldaAlto * 0.34, -faldaAncho * 0.86, cinturaY + faldaAlto * 0.72, -faldaAncho, cinturaY + faldaAlto);
  ctx.quadraticCurveTo(-faldaAncho * 0.5, cinturaY + faldaAlto + w * 0.07, 0, cinturaY + faldaAlto);
  ctx.quadraticCurveTo(faldaAncho * 0.5, cinturaY + faldaAlto + w * 0.07, faldaAncho, cinturaY + faldaAlto);
  ctx.bezierCurveTo(faldaAncho * 0.86, cinturaY + faldaAlto * 0.72, w * 0.46, cinturaY + faldaAlto * 0.34, w * 0.4, cinturaY * 0.9);
  ctx.closePath();
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = w * 0.06;
  const tela = ctx.createLinearGradient(-faldaAncho, cinturaY, faldaAncho, cinturaY + faldaAlto);
  tela.addColorStop(0, pal.claro);
  tela.addColorStop(0.45, pal.base);
  tela.addColorStop(1, pal.oscuro);
  ctx.fillStyle = tela;
  ctx.fill();
  ctx.restore();

  // pliegues verticales del vuelo
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.13)';
  ctx.lineWidth = Math.max(1, w * 0.01);
  for (const i of [-2, -1, 1, 2]) {
    ctx.beginPath();
    ctx.moveTo(i * w * 0.13, cinturaY + w * 0.02);
    ctx.quadraticCurveTo(i * w * 0.22, cinturaY + faldaAlto * 0.6, i * faldaAncho * 0.34, cinturaY + faldaAlto * 0.96);
    ctx.stroke();
  }

  // cuerpo ceñido
  const g = { w, alto: cinturaY * 0.98, cintura: w * 0.4, bajo: w * 0.42, cuello: w * 0.17, cuelloAlto: w * 0.055, cuelloHondo: w * 0.12, hombroY: w * 0.02, bajoHondo: w * 0.02 };
  contornoTorso(ctx, g);
  volumenCuerpo(ctx, g, pal);
  sombraMenton(ctx, g);

  // cinturón anudado
  ctx.beginPath();
  ctx.moveTo(-w * 0.42, cinturaY * 0.9);
  ctx.quadraticCurveTo(0, cinturaY * 0.9 + w * 0.02, w * 0.42, cinturaY * 0.9);
  ctx.strokeStyle = 'rgba(90, 38, 24, 0.75)';
  ctx.lineWidth = Math.max(2, w * 0.05);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(w * 0.22, cinturaY * 0.92, w * 0.045, w * 0.035, -0.2, 0, TAU);
  ctx.fillStyle = '#f0c9b4';
  ctx.fill();

  // escote
  ctx.beginPath();
  ctx.moveTo(-g.cuello, 0);
  ctx.quadraticCurveTo(0, g.cuelloHondo, g.cuello, 0);
  ctx.strokeStyle = 'rgba(255, 236, 226, 0.55)';
  ctx.lineWidth = Math.max(1.5, w * 0.016);
  ctx.stroke();

  pliegues(ctx, g, 'rgba(90, 38, 24, 0.12)');
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* registro de lentes                                                  */
/* ------------------------------------------------------------------ */

const icono = (cuerpo) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${cuerpo}</svg>`;

const FILTROS = [
  {
    id: 'ninguno',
    nombre: 'Sin filtro',
    nota: 'Tu cara tal cual, sin capas encima.',
    dibujar: null,
    icono: icono('<circle cx="12" cy="12" r="8.5"/><path d="M7 7l10 10"/>'),
  },
  {
    id: 'visor',
    nombre: 'Visor neón',
    nota: 'Una banda de luz sobre los ojos, con barrido y esquinas de HUD.',
    dibujar: lenteVisor,
    icono: icono('<rect x="2.6" y="8.4" width="18.8" height="7.2" rx="3.2"/><path d="M6 15.6v2.6M18 15.6v2.6"/>'),
  },
  {
    id: 'gafas3d',
    nombre: 'Gafas 3D',
    nota: 'Modelo real del catálogo sobre los ojos: tiene volumen, así que se ve de cerca como unas gafas puestas.',
    accesorio: { url: './modelos/gafas-sol.glb', ancla: 'ojos', ancho: 1.36, dy: -0.03 },
    dibujar: lenteGafas,
    icono: icono('<circle cx="6.5" cy="13" r="3.6"/><circle cx="17.5" cy="13" r="3.6"/><path d="M10.1 12.4c1.2-1 2.6-1 3.8 0M2.6 11L1 9.6M21.4 11L23 9.6"/>'),
  },
  {
    id: 'gafas-clasicas',
    nombre: 'Gafas clásicas',
    nota: 'Montura redonda del catálogo en 3D, apoyada en el puente de la nariz y siguiendo la inclinación de los ojos.',
    accesorio: { url: './modelos/gafas-clasicas.glb', ancla: 'ojos', ancho: 1.3, dy: -0.01 },
    dibujar: lenteGafas,
    icono: icono('<circle cx="6.5" cy="12.5" r="4"/><circle cx="17.5" cy="12.5" r="4"/><path d="M10.5 12c.9-.8 2.1-.8 3 0"/><path d="M2.5 11L1 9.8M21.5 11L23 9.8"/>'),
  },
  {
    id: 'collar3d',
    nombre: 'Collar',
    nota: 'Cadena de oro en 3D sobre la base del cuello; se ensancha con la cara y se ladea con la barbilla.',
    accesorio: { url: './modelos/collar-oro.glb', ancla: 'cuello', ancho: 2.05, dy: 0.9 },
    dibujar: null,
    icono: icono('<path d="M4 4c0 6 3.6 9.6 8 9.6S20 10 20 4"/><circle cx="12" cy="16.6" r="2.4"/>'),
  },
];

/* ------------------------------------------------------------------ */
/* prendas disponibles                                                 */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* prenda 2D moldeable (silueta real)                                  */
/* ------------------------------------------------------------------ */

/**
 * La prenda no se dibuja con medidas fijas: `prenda2d.js` la reconstruye en
 * bandas horizontales y cada banda toma su ancho de la máscara de segmentación
 * del cuerpo, así que se ciñe a la cintura y se abre en la cadera de la persona
 * que está en cámara. Si no hay máscara fresca, usa un perfil antropométrico.
 */
function prendaMoldeable(ctx, P, t, escala) {
  if (window.Prenda2D) return window.Prenda2D.pintar(ctx, P, t, escala);
  return prendaCamiseta(ctx, P, t, escala);
}

/**
 * Polo con la misma medición de silueta que la moldeable: `prenda2d.js` trae su
 * propia ficha (manga corta, cuello camisero, tapeta de botones y bolsillo), así
 * que se ciñe a la cintura y se abre en la cadera igual que la camiseta.
 */
function prendaPolo(ctx, P, t, escala) {
  if (window.Prenda2D?.pintarPolo) return window.Prenda2D.pintarPolo(ctx, P, t, escala);
  return prendaCamiseta(ctx, P, t, escala);
}

/**
 * Prendas 3D del repositorio que está en `pruebas-repos/softwear`, pasadas por
 * `tools/preparar-prendas.mjs`: Draco decodificado, decimadas a 30-50 k
 * triángulos, cuantizadas y con texturas WebP de 1024 px.
 *
 * Van al final de la tira para no mover los atajos de teclado (1-8) ni los ids
 * de los enlaces `?prenda=` que ya existían. `holgura` es cuánto cae la prenda
 * por debajo de la cadera respecto a una camiseta: una gabardina, 1,3.
 */
const ICONO_CAMISETA_3D = icono('<path d="M8.6 3.8L4.2 6.1l1.5 4 2.2-.7V20h8.2V9.4l2.2.7 1.5-4-4.4-2.3a3.4 3.4 0 0 1-6.8 0z"/>');
const ICONO_CHAQUETA_3D = icono('<path d="M8.6 3.8L4.2 6.1l1.5 4 2.2-.7V20h8.2V9.4l2.2.7 1.5-4-4.4-2.3"/><path d="M8.6 3.8L12 6.8l3.4-3"/><path d="M12 6.8V20"/>');
const ICONO_VESTIDO_3D = icono('<path d="M8.8 4L5 6.2l1.4 3.4 1.9-.5V12l-2.6 8h12.6l-2.6-8V9.1l1.9.5L19 6.2 15.2 4z"/><path d="M9 12h6"/>');
const ICONO_ZAPATILLA = icono('<path d="M3 17c0-1.1.8-1.9 1.9-2.1l4-.7 3.4-3.4 3.1.9 1.6 3.1 3.5.8c1 .2 1.6.9 1.6 1.9V18H3z"/><path d="M13 10.8l1.2 2.1"/>');
const ICONO_TACON = icono('<path d="M4 16.4c0-.9.6-1.6 1.5-1.8l8.6-1.9V6.4h3.4l.6 5.8-3 4.2H4z"/><path d="M14.2 16.4h3.2l1.8 2.6h-4"/>');
const ICONO_BOTA = icono('<path d="M8 3.6h4.2v8.9l6.2 2.1c1.3.4 1.9 1.2 1.9 2.4V20H8z"/><path d="M8 15.6h12.3"/>');
const ICONO_SANDALIA = icono('<path d="M4 17.8h16"/><path d="M7 17.8c0-3.9 2-5.9 5-5.9s5 2 5 5.9"/><path d="M9.2 8.4l2.8 1.9 2.8-1.9"/>');

/* Esqueleto de una prenda de tronco superior: sólo torso y mangas. Los nombres
   son los del rig de `prenda3d.js`; el probador le pasa la lista y el rig monta
   únicamente esos huesos (`opciones.huesos`). */
const HUESOS_TRONCO = ['pelvis', 'pecho', 'brazoL', 'brazoR'];
const HUESOS_MANGA_LARGA = [...HUESOS_TRONCO, 'antebrazoL', 'antebrazoR'];

const PRENDAS_SOFTWEAR = [
  // id · nombre · holgura · tipo · manga
  ['basictee', 'Camiseta básica (H)', 1, 'top', 'corta'],
  ['birkbecktee', 'Camiseta Birkbeck', 1, 'top', 'corta'],
  ['polotee', 'Polo (H)', 1, 'top', 'corta'],
  ['soccertee', 'Camiseta de fútbol', 1.05, 'top', 'corta'],
  ['smartshirttop', 'Camisa sport', 1.04, 'top', 'larga'],
  ['nycardigantop', 'Cárdigan NY', 1.1, 'top', 'larga'],
  ['woolvesttop', 'Chaleco de lana', 0.98, 'top', 'corta'],
  ['baseballjacket', 'Cazadora universitaria', 1.12, 'chaqueta', 'larga'],
  ['leatherjacket', 'Chaqueta de cuero', 1.06, 'chaqueta', 'larga'],
  ['puffajacket', 'Plumífero', 1.18, 'chaqueta', 'larga'],
  ['suitjacket', 'Americana', 1.12, 'chaqueta', 'larga'],
  ['oxfordBlouse', 'Blusa Oxford', 1.02, 'top', 'larga'],
  ['sunflowertee', 'Camiseta girasol', 1, 'top', 'corta'],
  ['skylinecroptee', 'Top corto Skyline', 0.82, 'top', 'corta'],
  ['cableknitjumper', 'Jersey de trenza', 1.02, 'top', 'larga'],
  ['mintjacket', 'Chaqueta menta', 1.06, 'chaqueta', 'larga'],
  ['pufferski', 'Anorak de esquí', 1.22, 'chaqueta', 'larga'],
  ['regenttrenchcoat', 'Gabardina Regent', 1.28, 'chaqueta', 'larga'],
  ['suedebikerjacket', 'Chaqueta de ante', 1.04, 'chaqueta', 'larga'],
  ['ysljacket', 'Chaqueta YSL', 1.08, 'chaqueta', 'larga'],
  ['atldress', 'Vestido ATL', 1.32, 'vestido', 'larga'],
  ['azure', 'Vestido Azure', 1.3, 'vestido', 'larga'],
  ['mondriandress', 'Vestido Mondrian', 1.28, 'vestido', 'larga'],
  ['sportsoutfit', 'Conjunto deportivo', 1.2, 'vestido', 'corta'],
].map(([id, nombre, holgura, tipo, manga]) => ({
  id,
  nombre,
      nota: `Prenda 3D del repositorio Softwear, adaptada al rig de tronco (${tipo}, manga ${manga}): sólo pelvis y pecho para el tronco, y brazo${manga === 'larga' ? ' y antebrazo' : ''} para las mangas. El repositorio no declara licencia: úsala sólo en pruebas hasta confirmar derechos.`,
  dibujar: tipo === 'chaqueta' ? prendaBlazer : tipo === 'vestido' ? prendaVestido : prendaCamiseta,
  tres: {
    url: `./modelos/prendas/${id}.glb`,
    holgura,
    huesos: manga === 'larga' ? HUESOS_MANGA_LARGA : HUESOS_TRONCO,
  },
  icono: tipo === 'chaqueta' ? ICONO_CHAQUETA_3D : tipo === 'vestido' ? ICONO_VESTIDO_3D : ICONO_CAMISETA_3D,
}));

/* Calzado: los 22 .glb de zapatos del proyecto, copiados a `modelos/calzado`
   para servirlos junto a la lente.

   - Los 17 `VM-CAL-*` / `VM-DAM-SH*` salen del generador paramétrico del
     catálogo: son mallas de bloque de 200-600 triángulos, no esculturas; el
     nombre es el del producto, la forma es la plantilla del generador.
   - Los otros cinco son de verdad: la sneaker de Khronos (estática y con su
     animación), `zapatos.glb` (Poly), `zapatos-par` y las zapatillas beige de
     Sketchfab.

   `giro` corrige la puntera al cargar (los generados vienen con el tacón
   hacia +Z, así que se les da media vuelta), `mitad` borra el zapato que sobra
   en los tres modelos que traen el par (`x` o `z`: el eje por el que están
   separados) y `largo` es un factor sobre la medida real de 0,29 m. */
const ZAPATOS = [
  ['cal-sneaker-realista', 'Sneaker realista (Khronos)', 'sneaker-realista.glb', 'zapatilla', {}],
  ['cal-beige', 'Zapatillas beige (Sketchfab)', 'zapatillas-beige.glb', 'zapatilla', { mitad: 'x' }],
  ['cal-zapatos-par', 'Par de zapatos (Poly)', 'zapatos-par.glb', 'zapato', { mitad: 'x' }],
  ['cal-zapatos', 'Zapatos clásicos (Poly)', 'zapatos.glb', 'zapato', { mitad: 'z' }],
  ['cal-sneaker-animada', 'Sneaker animada', 'sneaker-animada.glb', 'zapatilla', {}],
  ['cal-8811', 'Stiletto negro 95 mm', 'VM-CAL-8811.glb', 'tacon', { giro: Math.PI }],
  ['cal-9910', 'Sneakers plataforma', 'VM-CAL-9910.glb', 'zapatilla', { giro: Math.PI }],
  ['cal-ext185', 'Zapatillas negras y marrones', 'VM-CAL-EXT185.glb', 'zapatilla', { giro: Math.PI }],
  ['cal-ext186', 'Tacones Calvin Klein', 'VM-CAL-EXT186.glb', 'tacon', { giro: Math.PI }],
  ['cal-ext187', 'Zapatos dorados', 'VM-CAL-EXT187.glb', 'tacon', { giro: Math.PI }],
  ['cal-ext188', 'Zapatos Pampi', 'VM-CAL-EXT188.glb', 'tacon', { giro: Math.PI }],
  ['cal-ext189', 'Zapatos rojos', 'VM-CAL-EXT189.glb', 'tacon', { giro: Math.PI }],
  ['cal-ext88', 'Nike Air Jordan 1', 'VM-CAL-EXT88.glb', 'zapatilla', { giro: Math.PI }],
  ['cal-ext89', 'Nike tacos de béisbol', 'VM-CAL-EXT89.glb', 'zapatilla', { giro: Math.PI }],
  ['cal-ext90', 'Puma Future Rider', 'VM-CAL-EXT90.glb', 'zapatilla', { giro: Math.PI }],
  ['cal-ext91', 'Deportivas Off White', 'VM-CAL-EXT91.glb', 'zapatilla', { giro: Math.PI }],
  ['cal-ext92', 'Deportivas Off White 2', 'VM-CAL-EXT92.glb', 'zapatilla', { giro: Math.PI }],
  ['cal-nike-flex', 'Nike Flex Experience', 'VM-DAM-SH33593076.glb', 'zapatilla', { giro: Math.PI }],
  ['cal-asics', 'Asics Gel Kayano 30', 'VM-DAM-SH39598728.glb', 'zapatilla', { giro: Math.PI }],
  ['cal-sandalias', 'Sandalias de plataforma', 'VM-DAM-SH40278970.glb', 'sandalia', { giro: Math.PI }],
  ['cal-jordan13', 'Jordan 13 Retro Low', 'VM-DAM-SH40427648.glb', 'zapatilla', { giro: Math.PI }],
  ['cal-botines', 'Botines kitten', 'VM-DAM-SH41375404.glb', 'bota', { giro: Math.PI }],
].map(([id, nombre, archivo, tipo, extra]) => ({
  id,
  nombre,
  nota: `Calzado 3D en pruebas: se ancla en talón, puntera y tobillo del cuerpo detectado y se escala con tu medida (0,29 m de zapato). El archivo es modelos/calzado/${archivo}.`,
  tres: { url: `./modelos/calzado/${archivo}`, ...extra },
  icono: tipo === 'tacon' ? ICONO_TACON : tipo === 'bota' ? ICONO_BOTA : tipo === 'sandalia' ? ICONO_SANDALIA : ICONO_ZAPATILLA,
}));

const PRENDAS = [
  {
    id: 'ninguna',
    nombre: 'Sin prenda',
    nota: 'Tu ropa tal cual, sin capas encima.',
    dibujar: null,
    icono: icono('<circle cx="12" cy="12" r="8.5"/><path d="M7 7l10 10"/>'),
  },
  ...PRENDAS_SOFTWEAR,
];

const CATEGORIAS = {
  cara: {
    antetitulo: 'Lente activa',
    ajuste: 'Ajuste al rostro',
    nota: 'Permiso de cámara sólo para esta pestaña. El modelo de rostro (~3,7 MB) y su WASM se descargan del CDN la primera vez.',
    demo: './retrato.jpg',
    demoBoton: 'Probar con un retrato',
    aviso: 'Enciende la cámara para probarte la lente.',
    items: FILTROS,
  },
  ropa: {
    antetitulo: 'Prenda activa',
    ajuste: 'Ajuste a la prenda',
    nota: 'El modelo de cuerpo (~5,5 MB) y su WASM se descargan del CDN la primera vez. Hay prendas 3D de Sketchfab (CC BY 4.0) y del repositorio Softwear (sin licencia declarada: sólo pruebas). Cada GLB se descarga al elegir su chip. Esta pestaña no envía la imagen a ningún sitio.',
    demo: './cuerpo.jpg',
    demoBoton: 'Probar con una foto',
    aviso: 'Enciende la cámara para probarte la prenda.',
    items: PRENDAS,
  },
  calzado: {
    antetitulo: 'Zapato activo',
    ajuste: 'Ajuste al zapato',
    nota: 'El modelo de cuerpo (~5,5 MB) y su WASM se descargan del CDN la primera vez. Se colocan dos zapatos con talón, puntera y tobillo: alcance hasta 22 modelos del catálogo, uno por chip. Cada GLB se descarga al elegir su chip y nada de esta pestaña sale del navegador.',
    demo: './cuerpo.jpg',
    demoBoton: 'Probar con una foto',
    aviso: 'Enciende la cámara y enseña los pies para probarte el zapato.',
    items: ZAPATOS,
  },
};

/* ------------------------------------------------------------------ */
/* estado y elementos                                                  */
/* ------------------------------------------------------------------ */

const $ = (sel) => document.querySelector(sel);

const lienzo = $('#lienzo');
const ctx = lienzo.getContext('2d');
const video = $('#video');
const caja = $('#caja');
const tira = $('#tira');
const aviso = $('#aviso');
const avisoTexto = $('#avisoTexto');
const avisoNota = $('#avisoNota');
const nombreLente = $('#nombreLente');
const notaLente = $('#notaLente');
const textoEstado = $('#textoEstado');
const puntoEstado = $('#puntoEstado');
const medidorFps = $('#medidorFps');
const btnCamara = $('#btnCamara');
const btnRetrato = $('#btnRetrato');
const btnFoto = $('#btnFoto');
const btnGrabar = $('#btnGrabar');
const grabando = $('#grabando');
const grabandoTiempo = $('#grabandoTiempo');
const escalaInput = $('#escala');
const escalaValor = $('#escalaValor');
const antetitulo = $('#antetitulo');
const etiquetaAjuste = $('#etiquetaAjuste');
const pistasCara = $('#pistasCara');
const pistasRopa = $('#pistasRopa');
const pistasCalzado = $('#pistasCalzado');
const notaModelo = $('#notaModelo');
const modoCara = $('#modoCara');
const modoRopa = $('#modoRopa');
const modoCalzado = $('#modoCalzado');

// Enlace directo al probador de ropa: `?modo=ropa` abre la página ya en ropa y
// `?prenda=<id>` elige la prenda (si el id no existe se usa la de siempre).
const parametros = new URLSearchParams(location.search);
const modoPedido = parametros.get('modo');
const categoriaInicial = modoPedido === 'ropa' ? 'ropa' : modoPedido === 'calzado' ? 'calzado' : 'cara';
const prendaPedida = parametros.get('prenda');
const prendaInicial = PRENDAS.some((p) => p.id === prendaPedida) ? prendaPedida : 'basictee';
const zapatoPedido = parametros.get('zapato');
const zapatoInicial = ZAPATOS.some((z) => z.id === zapatoPedido) ? zapatoPedido : ZAPATOS[0].id;

const estado = {
  modo: 'apagado',
  categoria: categoriaInicial,
  filtro: categoriaInicial === 'ropa' ? prendaInicial : categoriaInicial === 'calzado' ? zapatoInicial : 'visor',
  seleccion: { cara: 'visor', ropa: prendaInicial, calzado: zapatoInicial },
  escala: 1,
  stream: null,
  retrato: null,
  detectores: {},
  promesas: {},
  prenda3d: null,
  prendas3d: {},
  cargando3d: null,
  mundoCuerpo: null,
  tres: null,
  rostro: false,
  cuerpo: false,
  piesOk: false,
  oclusionCalzado: false,
  ultimoVisto: 0,
  ultimoCuerpo: 0,
  ultimoTiempoVideo: -1,
  detectando: false,
  grabadora: null,
  temporizadorGrabacion: null,
  inicioGrabacion: 0,
  retratoDetectado: false,
  fps: 0,
  detecciones: 0,
  ventanaFps: 0,
};

let suave = null;
let suaveCuerpo = null;
let gestos = new Map();

const detectorActivo = () => estado.detectores[estado.categoria] || null;

/* ------------------------------------------------------------------ */
/* interfaz                                                            */
/* ------------------------------------------------------------------ */

function pintarTira() {
  tira.replaceChildren();
  for (const item of CATEGORIAS[estado.categoria].items) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.setAttribute('role', 'radio');
    chip.dataset.id = item.id;
    chip.setAttribute('aria-checked', item.id === estado.filtro ? 'true' : 'false');
    chip.setAttribute('aria-label', item.nombre);
    chip.innerHTML = `<span class="chip-icono">${item.icono}</span><span class="chip-nombre">${item.nombre}</span>`;
    chip.addEventListener('click', () => elegirFiltro(item.id));
    tira.appendChild(chip);
  }
}

function elegirFiltro(id) {
  const item = CATEGORIAS[estado.categoria].items.find((f) => f.id === id);
  if (!item) return;
  estado.filtro = id;
  estado.seleccion[estado.categoria] = id;
  nombreLente.textContent = item.nombre;
  notaLente.textContent = item.nota;
  // Un chip con modelo 3D arranca la carga en cuanto se elige; el dibujo 2D
  // queda de respaldo mientras llega el GLB (pintarPrenda3d lo avisa).
  if (item.tres) {
    if (estado.categoria === 'calzado') window.VRAR?.calzado?.cargar(item.tres.url, item.tres);
    else cargarPrenda3d(item.tres);
  }
  for (const chip of tira.querySelectorAll('.chip')) {
    chip.setAttribute('aria-checked', chip.dataset.id === id ? 'true' : 'false');
  }
}

function avisoInicial() {
  mostrarAviso(CATEGORIAS[estado.categoria].aviso, 'Nada se graba ni se envía hasta que pulses foto o clip.');
}

function aplicarCategoria() {
  const cfg = CATEGORIAS[estado.categoria];
  antetitulo.textContent = cfg.antetitulo;
  etiquetaAjuste.textContent = cfg.ajuste;
  notaModelo.textContent = cfg.nota;
  pistasCara.hidden = estado.categoria !== 'cara';
  pistasRopa.hidden = estado.categoria !== 'ropa';
  pistasCalzado.hidden = estado.categoria !== 'calzado';
  modoCara.setAttribute('aria-selected', estado.categoria === 'cara' ? 'true' : 'false');
  modoRopa.setAttribute('aria-selected', estado.categoria === 'ropa' ? 'true' : 'false');
  modoCalzado.setAttribute('aria-selected', estado.categoria === 'calzado' ? 'true' : 'false');
  btnRetrato.textContent = estado.modo === 'retrato' ? 'Quitar la foto' : cfg.demoBoton;

  const activo = cfg.items.find((i) => i.id === estado.filtro);
  if (activo) {
    nombreLente.textContent = activo.nombre;
    notaLente.textContent = activo.nota;
  }

  pintarTira();
  if (estado.modo === 'apagado') avisoInicial();
}

async function cambiarCategoria(cat) {
  if (!CATEGORIAS[cat] || cat === estado.categoria) return;
  estado.categoria = cat;
  estado.filtro = estado.seleccion[cat];
  aplicarCategoria();

  if (estado.modo === 'camara') {
    estado.rostro = false;
    estado.cuerpo = false;
    suave = null;
    suaveCuerpo = null;
    try {
      await cargarDetector();
      await detectorActivo().setOptions({ runningMode: 'VIDEO' });
      decir(cat === 'ropa' ? 'Buscando tu cuerpo…' : cat === 'calzado' ? 'Buscando tus pies…' : 'Buscando tu rostro…');
    } catch (err) {
      console.error('[lente] cambio de modo', err);
    }
  } else if (estado.modo === 'retrato') {
    await cargarDemo(true);
  }
}

escalaInput.addEventListener('input', () => {
  estado.escala = Number(escalaInput.value) / 100;
  escalaValor.textContent = `${escalaInput.value} %`;
});

let ultimoDicho = '';

/** El estado se actualiza también desde el bucle: sólo se toca el DOM si cambia. */
function decir(texto, tono = 'neutro') {
  if (texto === ultimoDicho && puntoEstado.dataset.tono === tono) return;
  ultimoDicho = texto;
  textoEstado.textContent = texto;
  puntoEstado.dataset.tono = tono;
}

function mostrarAviso(texto, nota) {
  avisoTexto.textContent = texto;
  if (nota !== undefined) avisoNota.textContent = nota;
  aviso.hidden = false;
}

function ocultarAviso() {
  aviso.hidden = true;
}

function habilitarCaptura(si) {
  btnFoto.disabled = !si;
  btnGrabar.disabled = !si;
}

/* ------------------------------------------------------------------ */
/* detector de rostro                                                  */
/* ------------------------------------------------------------------ */

function cargarDetector() {
  const cat = estado.categoria;
  if (estado.detectores[cat]) return Promise.resolve(estado.detectores[cat]);
  if (estado.promesas[cat]) return estado.promesas[cat];

  estado.promesas[cat] = (async () => {
    decir(cat === 'cara' ? 'Cargando el modelo de rostro…' : 'Cargando el modelo de cuerpo…');
    const { FilesetResolver, FaceLandmarker, PoseLandmarker } = await import(MP_BUNDLE);
    const vision = await FilesetResolver.forVisionTasks(MP_WASM);

    if (cat === 'ropa' || cat === 'calzado') {
      estado.detectores[cat] = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MP_MODELO_POSE, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numPoses: 1,
        // Máscara de la persona: la prenda moldeable mide con ella la silueta
        // real fila a fila. Sólo se lee cuando ese chip está activo; el calzado
        // no la necesita y se ahorra la transferencia GPU→CPU.
        outputSegmentationMasks: cat === 'ropa',
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.45,
      });
    } else {
      estado.detectores[cat] = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MP_MODELO, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
      });
    }

    return estado.detectores[cat];
  })().catch((err) => {
    estado.promesas[cat] = null;
    throw err;
  });

  return estado.promesas[cat];
}

/* ------------------------------------------------------------------ */
/* cámara y retrato                                                    */
/* ------------------------------------------------------------------ */

function detenerStream() {
  if (!estado.stream) return;
  for (const pista of estado.stream.getTracks()) pista.stop();
  estado.stream = null;
  video.srcObject = null;
}

/**
 * getUserMedia no siempre rechaza: si el navegador deja el permiso pendiente,
 * la promesa se queda colgada y la interfaz congelada. Se limita la espera y,
 * si el stream llega después, se apaga para no dejar la cámara encendida.
 */
function pedirCamara(restricciones, esperaMax = 15000) {
  let abandonado = false;
  const pedido = navigator.mediaDevices.getUserMedia(restricciones);
  pedido.then((stream) => {
    if (abandonado) for (const pista of stream.getTracks()) pista.stop();
  }, () => {});

  const reloj = new Promise((_, rechazar) => {
    setTimeout(() => {
      abandonado = true;
      const err = new Error('El navegador no respondió al permiso de cámara');
      err.name = 'TimeoutError';
      rechazar(err);
    }, esperaMax);
  });

  return Promise.race([pedido, reloj]);
}

/** Si ya hay una fuente en pantalla, el fallo se cuenta sin taparla. */
function falloCamara(titulo, nota, texto) {
  if (estado.modo === 'apagado') mostrarAviso(titulo, nota);
  decir(texto || titulo, 'alerta');
}

async function encenderCamara() {
  if (!navigator.mediaDevices?.getUserMedia) {
    falloCamara('Este navegador no permite la cámara aquí', 'Abre la página en http://localhost:3200 (file:// no cuenta como contexto seguro).', 'Sin cámara disponible');
    return;
  }

  btnCamara.disabled = true;
  decir('Pidiendo permiso de cámara…');

  try {
    detenerStream();
    const stream = await pedirCamara({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    estado.stream = stream;
    video.srcObject = stream;
    await video.play();

    estado.modo = 'camara';
    estado.ultimoTiempoVideo = -1;
    estado.retratoDetectado = false;
    suave = null;
    ocultarAviso();
    habilitarCaptura(true);

    await cargarDetector();
    await detectorActivo().setOptions({ runningMode: 'VIDEO' });
    suaveCuerpo = null;
    window.Prenda2D?.reiniciar();
    estado.rostro = false;
    estado.cuerpo = false;
    decir(estado.categoria === 'ropa' ? 'Buscando tu cuerpo…' : 'Buscando tu rostro…');
    btnCamara.textContent = 'Apagar cámara';
    btnRetrato.textContent = CATEGORIAS[estado.categoria].demoBoton;
  } catch (err) {
    console.error('[lente] cámara', err);
    if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') {
      falloCamara('Permiso de cámara denegado', 'Actívalo en el candado de la barra de direcciones y vuelve a pulsar Encender cámara.', 'Permiso denegado');
    } else if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') {
      falloCamara('No encontramos una cámara', 'Conecta una webcam y recarga la página.', 'Sin cámara');
    } else if (err?.name === 'TimeoutError') {
      falloCamara('El navegador no respondió al permiso', 'Si quedó un cuadro de permiso abierto, acéptalo o ciérralo y vuelve a intentar.', 'Espera agotada');
    } else {
      falloCamara('No se pudo abrir la cámara', 'Revisa que ninguna otra aplicación la esté usando.', 'Error de cámara');
    }
  } finally {
    btnCamara.disabled = false;
    if (estado.modo !== 'camara') btnCamara.textContent = 'Encender cámara';
  }
}

function apagarCamara() {
  detenerStream();
  detenerVideoArchivo();
  estado.modo = 'apagado';
  estado.rostro = false;
  estado.cuerpo = false;
  suave = null;
  suaveCuerpo = null;
  window.Prenda2D?.reiniciar();
  habilitarCaptura(false);
  avisoInicial();
  decir('Cámara apagada');
  btnCamara.textContent = 'Encender cámara';
  btnRetrato.textContent = CATEGORIAS[estado.categoria].demoBoton;
}

function quitarDemo() {
  estado.modo = 'apagado';
  estado.retrato = null;
  estado.rostro = false;
  estado.cuerpo = false;
  estado.retratoDetectado = false;
  suave = null;
  suaveCuerpo = null;
  window.Prenda2D?.reiniciar();
  habilitarCaptura(false);
  avisoInicial();
  decir('Cámara apagada');
  btnRetrato.textContent = CATEGORIAS[estado.categoria].demoBoton;
}

async function cargarDemo(silencioso = false) {
  detenerStream();
  btnRetrato.disabled = true;
  if (!silencioso) decir('Cargando la foto de prueba…');

  try {
    const img = new Image();
    img.src = CATEGORIAS[estado.categoria].demo;
    // `decode()` puede quedarse pendiente en algunos navegadores aunque la
    // imagen ya esté completa (medido en Brave: decode nunca resuelve con una
    // foto de 1280×1707); con `onload` hay píxeles garantizados para dibujar.
    await new Promise((listo, falla) => {
      if (img.complete && img.naturalWidth) {
        listo();
        return;
      }
      img.onload = () => listo();
      img.onerror = () => falla(new Error('No se pudo leer la imagen de prueba'));
    });
    if (!img.naturalWidth) throw new Error('La imagen de prueba llegó vacía');

    const detector = await cargarDetector();
    await detector.setOptions({ runningMode: 'IMAGE' });
    const resultado = detector.detect(img);
    const esRopa = estado.categoria === 'ropa';
    const esPose = esRopa || estado.categoria === 'calzado';

    let fuenteFoto = img;

    if (esPose) {
      const inicial = resultado.landmarks?.[0];
      if (!inicial) throw new Error('La foto de prueba no tiene un cuerpo detectable');

      // La foto de archivo trae mucho jardín alrededor: se acerca al cuerpo y se
      // vuelve a detectar sobre el recorte para que las medidas sigan siendo válidas.
      let puntos = inicial;
      let mundo = resultado.worldLandmarks?.[0] || null;
      let mascara = resultado.segmentationMasks?.[0] || null;
      // El recorte al cuerpo cortaría los pies en el calzado: sólo se usa en ropa.
      const recorte = esRopa ? recorteCuerpo(img, inicial) : null;
      if (recorte) {
        const otra = detector.detect(recorte);
        if (otra.landmarks?.[0]) {
          puntos = otra.landmarks[0];
          mundo = otra.worldLandmarks?.[0] || mundo;
          mascara = otra.segmentationMasks?.[0] || mascara;
          fuenteFoto = recorte;
        }
      }

      estado.mundoCuerpo = mundo;
      suaveCuerpo = puntos.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility ?? 1 }));
      // La foto no se mueve: el perfil medido queda fijo y no caduca.
      if (mascara) window.Prenda2D?.medir(mascara, suaveCuerpo, performance.now(), true);
      estado.cuerpo = true;
      estado.rostro = false;
      suave = null;
      estado.ultimoCuerpo = performance.now();
    } else {
      if (!resultado.faceLandmarks?.length) throw new Error('La foto de prueba no tiene un rostro detectable');
      suave = resultado.faceLandmarks[0].map((p) => ({ x: p.x, y: p.y }));
      gestos = mapaGestos(resultado);
      estado.rostro = true;
      estado.cuerpo = false;
      suaveCuerpo = null;
      estado.ultimoVisto = performance.now();
    }

    estado.retrato = fuenteFoto;
    estado.modo = 'retrato';
    estado.retratoDetectado = true;

    ocultarAviso();
    habilitarCaptura(true);
    decir(esPose ? 'Foto de prueba · sin cámara' : 'Retrato de prueba · sin cámara', 'vivo');
    btnRetrato.textContent = 'Quitar la foto';
  } catch (err) {
    console.error('[lente] foto de prueba', err);
    mostrarAviso('No se pudo cargar la foto de prueba', 'Falta la imagen de prueba junto a esta página, o el modelo no cargó.');
    decir('Foto no disponible', 'alerta');
    estado.modo = 'apagado';
  } finally {
    btnRetrato.disabled = false;
  }
}

async function usarRetrato() {
  if (estado.modo === 'retrato') {
    quitarDemo();
    return;
  }
  await cargarDemo();
}

/**
 * Reproduce un archivo de vídeo como si fuese la cámara. Sirve para repetir
 * una prueba concreta (un clip grabado en el móvil) fotograma a fotograma y
 * medir cómo se deforma la prenda sin depender de una persona delante.
 * Devuelve cuando el primer fotograma ya se está detectando.
 */
async function usarVideo(url, opciones) {
  const opt = Object.assign({ bucle: true }, opciones || {});
  if (!url) throw new Error('falta la ruta del vídeo');

  detenerStream();
  btnCamara.textContent = 'Encender cámara';
  if (!opt.silencioso) decir('Abriendo el vídeo…');

  video.pause();
  video.srcObject = null;
  video.loop = opt.bucle !== false;
  video.muted = true;
  video.src = url;
  await new Promise((listo, falla) => {
    if (video.readyState >= 1 && video.videoWidth) { listo(); return; }
    video.onloadeddata = () => listo();
    video.onerror = () => falla(new Error(`No se pudo abrir el vídeo: ${url}`));
  });
  await video.play();

  estado.modo = 'video';
  estado.ultimoTiempoVideo = -1;
  estado.retratoDetectado = false;
  estado.cuerpo = false;
  estado.rostro = false;
  suave = null;
  suaveCuerpo = null;
  ocultarAviso();
  habilitarCaptura(true);

  await cargarDetector();
  await detectorActivo().setOptions({ runningMode: 'VIDEO' });
  window.Prenda2D?.reiniciar();
  btnRetrato.textContent = CATEGORIAS[estado.categoria].demoBoton;
  decir('Vídeo de prueba · sin cámara', 'vivo');
  return video;
}

/** Suelta el archivo de vídeo y vuelve al estado apagado. */
function detenerVideoArchivo() {
  if (estado.modo !== 'video') return;
  video.pause();
  video.removeAttribute('src');
  video.loop = false;
  video.load();
  estado.modo = 'apagado';
  estado.ultimoTiempoVideo = -1;
  estado.cuerpo = false;
  suaveCuerpo = null;
  avisoInicial();
  decir('Cámara apagada');
}

function mapaGestos(resultado) {
  const mapa = new Map();
  const categorias = resultado.faceBlendshapes?.[0]?.categories || [];
  for (const c of categorias) mapa.set(c.categoryName, c.score);
  return mapa;
}

/* ------------------------------------------------------------------ */
/* detección                                                           */
/* ------------------------------------------------------------------ */

function suavizar(buffer, puntos, dt, salto = 0.12, tau = 52) {
  if (!buffer || buffer.length !== puntos.length) {
    return puntos.map((p) => ({ ...p }));
  }
  const alpha = 1 - Math.exp(-dt / tau);
  for (let i = 0; i < puntos.length; i++) {
    const dx = puntos[i].x - buffer[i].x;
    const dy = puntos[i].y - buffer[i].y;
    // un salto grande es un cuerpo nuevo, no temblor: se pega sin interpolar
    if (Math.abs(dx) + Math.abs(dy) > salto) {
      buffer[i].x = puntos[i].x;
      buffer[i].y = puntos[i].y;
    } else {
      buffer[i].x += dx * alpha;
      buffer[i].y += dy * alpha;
    }
    if (puntos[i].visibility !== undefined) buffer[i].visibility = puntos[i].visibility;
  }
  return buffer;
}

let ultimoInstante = performance.now();

function detectar(ahora) {
  const detector = detectorActivo();
  if (!detector || estado.detectando) return;

  let fuente = null;
  if (estado.modo === 'camara' || estado.modo === 'video') {
    if (video.readyState < 2 || video.videoWidth === 0) return;
    if (video.currentTime === estado.ultimoTiempoVideo) return;
    estado.ultimoTiempoVideo = video.currentTime;
    fuente = video;
  } else if (estado.modo === 'retrato') {
    if (estado.retratoDetectado) return;
    fuente = estado.retrato;
  } else {
    return;
  }

  estado.detectando = true;
  try {
    const resultado = detector.detectForVideo(fuente, ahora);
    const dt = Math.min(ahora - ultimoInstante, 120);
    ultimoInstante = ahora;

    if (estado.categoria === 'ropa' || estado.categoria === 'calzado') {
      const puntos = resultado.landmarks?.[0];
      // Ropa necesita los hombros. Calzado vale también con una pierna: es el
      // encuadre normal de este modo y antes dejaba la pantalla vacía. Los pies
      // solos no cuentan (ver `piernasEnCuadro`).
      const hombros = Boolean(puntos) && (puntos[11]?.visibility ?? 1) > 0.5 && (puntos[12]?.visibility ?? 1) > 0.5;
      const hay = Boolean(puntos) && (estado.categoria === 'calzado' ? hombros || piernasEnCuadro(puntos) : hombros);
      if (hay) {
        suaveCuerpo = suavizar(suaveCuerpo, puntos, dt, 0.2, 64);
        estado.mundoCuerpo = resultado.worldLandmarks?.[0] || estado.mundoCuerpo;
        // La prenda moldeable se mide con la máscara de la persona, que llega
        // en el mismo resultado. Leerla cuesta una transferencia GPU→CPU, así
        // que sólo se pide cuando ese chip está activo.
        if (estado.categoria === 'ropa' && (estado.filtro === 'moldeable' || estado.filtro === 'polo') && resultado.segmentationMasks?.[0]) {
          window.Prenda2D?.medir(resultado.segmentationMasks[0], suaveCuerpo, ahora);
        }
        estado.cuerpo = true;
        estado.ultimoCuerpo = ahora;
        estado.detecciones += 1;
      } else {
        estado.cuerpo = false;
      }
    } else {
      const hayRostro = Boolean(resultado.faceLandmarks?.length);
      if (hayRostro) {
        suave = suavizar(suave, resultado.faceLandmarks[0], dt);
        gestos = mapaGestos(resultado);
        estado.ultimoVisto = ahora;
        estado.detecciones += 1;
      }
      estado.rostro = hayRostro;
    }
  } catch (err) {
    console.warn('[lente] detección', err);
  } finally {
    estado.detectando = false;
  }
}

/* ------------------------------------------------------------------ */
/* métricas del rostro                                                 */
/* ------------------------------------------------------------------ */

function encaje(fuente) {
  const vw = fuente.videoWidth || fuente.naturalWidth || fuente.width || 1;
  const vh = fuente.videoHeight || fuente.naturalHeight || fuente.height || 1;
  const W = lienzo.clientWidth;
  const H = lienzo.clientHeight;
  const s = Math.max(W / vw, H / vh);
  const w = vw * s;
  const h = vh * s;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h, W, H };
}

function metricas(enc, lm) {
  const p = (i) => ({ x: enc.x + lm[i].x * enc.w, y: enc.y + lm[i].y * enc.h });
  const iris = (base) => {
    let x = 0;
    let y = 0;
    let n = 0;
    for (let i = base; i < base + 5; i++) {
      if (lm[i]) { x += lm[i].x; y += lm[i].y; n += 1; }
    }
    return n ? { x: enc.x + (x / n) * enc.w, y: enc.y + (y / n) * enc.h } : null;
  };

  const ojoA = p(33);
  const ojoB = p(263);
  const ojoIA = iris(468) || entre(p(33), p(133), 0.5);
  const ojoIB = iris(473) || entre(p(362), p(263), 0.5);
  const d = Math.max(dist(ojoA, ojoB), 8);
  const centro = entre(ojoIA, ojoIB, 0.5);

  const bocaIzq = p(61);
  const bocaDer = p(291);
  const bocaArriba = p(13);
  const bocaAbajo = p(14);

  const mejillaA = entre(p(205), centro, 0.22);
  const mejillaB = entre(p(425), centro, 0.22);

  return {
    d,
    ang: Math.atan2(ojoIB.y - ojoIA.y, ojoIB.x - ojoIA.x),
    centro,
    ojoIA,
    ojoIB,
    ojoA,
    ojoB,
    frente: p(10),
    barbilla: p(152),
    sienA: p(127),
    sienB: p(356),
    cejaA: p(105),
    cejaB: p(334),
    narizPunta: p(1),
    nariz: p(4),
    alaA: p(129),
    alaB: p(358),
    bocaIzq,
    bocaDer,
    bocaArriba,
    bocaAbajo,
    mejillaA,
    mejillaB,
    gesto: (nombre) => gestos.get(nombre) || 0,
  };
}

/* ------------------------------------------------------------------ */
/* prenda 3D (.glb del catálogo)                                       */
/* ------------------------------------------------------------------ */

/**
 * Copia adaptada de la camiseta del catálogo. `prenda3d.js` es el rig con
 * esqueleto del probador de la tienda: fusiona la malla del .glb, le calcula
 * pesos y la dobla con hombros, codos y muñecas. Aquí se pinta en una escena
 * Three.js en píxeles para poder componerla en el mismo canvas que la lente.
 */

function cargarScript(src) {
  return new Promise((resolve, reject) => {
    const etiqueta = document.createElement('script');
    etiqueta.src = src;
    etiqueta.onload = () => resolve();
    etiqueta.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
    document.head.appendChild(etiqueta);
  });
}

function ajustarCamara3d() {
  const tres = estado.tres;
  const W = lienzo.clientWidth;
  const H = lienzo.clientHeight;
  if (!tres || !W || !H) return;
  tres.renderer.setSize(W, H, false);
  tres.camera.left = 0;
  tres.camera.right = W;
  tres.camera.top = 0;
  tres.camera.bottom = -H;
  tres.camera.updateProjectionMatrix();
  tres.ancho = W;
}

function crearEscena3d() {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a46, 1.1));
  const sol = new THREE.DirectionalLight(0xffffff, 0.8);
  sol.position.set(0.6, 1.2, 2.4);
  scene.add(sol);
  const relleno = new THREE.DirectionalLight(0xffffff, 0.3);
  relleno.position.set(-1.4, 0.6, 2);
  scene.add(relleno);

  // Ortográfica en píxeles: el 0 está arriba y la y crece hacia arriba.
  const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -1000, 1000);
  camera.position.z = 10;

  estado.tres = { renderer, scene, camera };
  ajustarCamara3d();
}

/**
 * Separa las mangas del torso en los pesos de skinning.
 *
 * El rig reparte el peso por distancia a 13 huesos con una mezcla ancha en el
 * hombro (7,5 cm) pensada para que no se abra la costura. En prendas anchas eso
 * deja la manga compartiendo peso con el pecho: al levantar el brazo se mueve
 * media prenda y la manga apenas gira. Aquí, en los vértices que están
 * claramente dentro de la manga manda la cadena del brazo (hombro → codo →
 * mano), con una transición de 5 cm en la sisa para que no se abra ninguna
 * costura. La pose se sigue calculando con el mismo rig: sólo cambian los pesos.
 */
function separarMangas(pieza) {
  const geo = pieza.geometria;
  const pos = geo.attributes.position;
  const indice = geo.attributes.skinIndex;
  const pesos = geo.attributes.skinWeight;
  if (!pieza.pesosBase) {
    pieza.pesosBase = Float32Array.from(pesos.array);
    pieza.indicesBase = indice.array.slice();
  }

  const huesos = pieza.huesos;
  const esBrazo = (n) => /^(brazo|antebrazo|mano)[LR]$/.test(n);
  const seg = [];
  const cadenaBrazo = [];
  const cadenaTorso = [];
  huesos.forEach((h, i) => {
    seg[i] = [h.userData.p0, h.userData.p1];
    (esBrazo(h.name) ? cadenaBrazo : cadenaTorso).push(i);
  });
  // Sin huesos de manga no hay nada que separar (una prenda sin mangas, o el
  // torso de un vestido con el esqueleto recortado).
  if (!cadenaBrazo.length) return 0;

  // Distancia al cuadrado punto-segmento, sin allocaciones.
  const d2 = (x, y, z, a, b) => {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const apx = x - a.x, apy = y - a.y, apz = z - a.z;
    const den = abx * abx + aby * aby + abz * abz;
    let t = den > 1e-12 ? (apx * abx + apy * aby + apz * abz) / den : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
    return dx * dx + dy * dy + dz * dz;
  };
  // En r128 BufferAttribute no tiene getComponent: se lee por eje.
  const lee = (at, i, k) => (k === 0 ? at.getX(i) : k === 1 ? at.getY(i) : k === 2 ? at.getZ(i) : at.getW(i));
  const pon = (at, i, k, v) => (k === 0 ? at.setX(i, v) : k === 1 ? at.setY(i, v) : k === 2 ? at.setZ(i, v) : at.setW(i, v));

  let mangas = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let dBrazo = Infinity, cerca = cadenaBrazo[0];
    for (const h of cadenaBrazo) {
      const d = d2(x, y, z, seg[h][0], seg[h][1]);
      if (d < dBrazo) {
        dBrazo = d;
        cerca = h;
      }
    }
    let dTorso = Infinity;
    for (const h of cadenaTorso) {
      const d = d2(x, y, z, seg[h][0], seg[h][1]);
      if (d < dTorso) dTorso = d;
    }
    // 0 = torso, 1 = manga. Dos señales: estar más cerca de la cadena del brazo
    // que del torso (rampa de 5 cm) y quedar por fuera de la articulación del
    // hombro. La segunda es la que separa las mangas de las chaquetas
    // paramétricas, cajas anchas donde la distancia sola apenas distinguía.
    const mDist = Math.min(1, Math.max(0, (Math.sqrt(dTorso) - Math.sqrt(dBrazo)) / 0.05));
    const mSilueta = Math.min(1, Math.max(0, (Math.abs(x) - 0.19) / 0.08));
    const m = Math.max(mDist, mSilueta);
    if (m < 0.02) continue;

    const w = [0, 0, 0, 0];
    const b = [0, 0, 0, 0];
    let suma = 0;
    let sumaBrazo = 0;
    for (let k = 0; k < 4; k++) {
      b[k] = lee(indice, i, k);
      w[k] = lee(pesos, i, k);
      suma += w[k];
      if (esBrazo(huesos[b[k]].name)) sumaBrazo += w[k];
    }
    if (suma <= 0) continue;

    // Dentro de la manga el objetivo es quedarse sólo con la cadena del brazo:
    // se conserva el reparto suave del rig entre hombro, codo y muñeca, pero se
    // le quita la parte que compartía con el pecho. Si la manga no tenía ni un
    // hueso del brazo entre sus influencias, se le mete el más cercano en el
    // hueco de menor peso (si no, por mucho que se reparta, no gira).
    let objetivo = null;
    if (sumaBrazo > 0) {
      objetivo = w.map((v, k) => (esBrazo(huesos[b[k]].name) ? v / sumaBrazo : 0));
    } else if (m > 0.5) {
      let kmin = 0;
      for (let k = 1; k < 4; k++) if (w[k] < w[kmin]) kmin = k;
      b[kmin] = cerca;
      objetivo = [0, 0, 0, 0];
      objetivo[kmin] = 1;
    }

    let total = 0;
    for (let k = 0; k < 4; k++) {
      if (objetivo) w[k] = w[k] * (1 - m) + objetivo[k] * m;
      total += w[k];
    }
    if (total <= 0) continue;

    for (let k = 0; k < 4; k++) {
      pon(indice, i, k, b[k]);
      pon(pesos, i, k, w[k] / total);
    }
    if (m > 0.5) mangas++;
  }

  pesos.needsUpdate = true;
  indice.needsUpdate = true;
  pieza.mangasSeparadas = mangas;
  return mangas;
}

/** Devuelve los pesos originales del rig (para comparar o depurar). */
function restaurarMangas(pieza) {
  if (!pieza.pesosBase) return false;
  pieza.geometria.attributes.skinWeight.array.set(pieza.pesosBase);
  pieza.geometria.attributes.skinIndex.array.set(pieza.indicesBase);
  pieza.geometria.attributes.skinWeight.needsUpdate = true;
  pieza.geometria.attributes.skinIndex.needsUpdate = true;
  return true;
}

/** Mide la silueta de la prenda: media anchura de torso y altura de hombros. */
function medirPrendaPerfil(pieza) {
  // `prenda3d.js` ya deduce la línea de hombros de la manga real (los GLB
  // vienen en T-pose); esta heurística por bandas era el respaldo.
  if (pieza.hombro != null) return;
  const posiciones = pieza.geometria.attributes.position;
  const bandas = new Array(10).fill(0);
  for (let i = 0; i < posiciones.count; i++) {
    const y = posiciones.getY(i);
    if (y < 0 || y > 1) continue;
    const b = Math.min(9, Math.floor(y * 10));
    bandas[b] = Math.max(bandas[b], Math.abs(posiciones.getX(i)));
  }
  // Referencia de torso para encontrar los hombros: mediana de las bandas con
  // contenido. Sólo se usa dentro de esta función, no para escalar.
  const llenas = bandas.filter((v) => v > 0).sort((a, b) => a - b);
  const torso = llenas[Math.floor(llenas.length / 2)] || 0.23;
  // Hombros: la primera banda desde arriba en la que la manga ensancha la
  // silueta. Sirve para colgar cada prenda de su propia línea de hombros.
  // La línea de hombros no puede caer en el borde superior: en una prenda
  // con las mangas abiertas, esa banda es el ancho de las mangas y no el
  // hombro. Se busca sólo en la zona anatómica; si no hay señal, 0,78.
  pieza.hombro = 0.78;
  for (let b = 9; b >= 0; b--) {
    const nivel = b / 10;
    if (nivel >= 0.6 && nivel <= 0.9 && bandas[b] > torso * 1.3) {
      pieza.hombro = nivel;
      break;
    }
  }
}

/**
 * Carga (o recupera de la caché) una prenda 3D. Acepta la configuración del
 * chip (`{ url, color, holgura }`) o una ruta suelta.
 */
async function cargarPrenda3d(conf) {
  const cfg = typeof conf === 'string' ? { url: conf } : conf;
  const url = cfg.url;
  if (estado.prendas3d[url]) {
    estado.prenda3d = estado.prendas3d[url];
    return estado.prenda3d;
  }
  if (estado.cargando3d === url) return estado.prenda3d;
  estado.cargando3d = url;
  decir('Cargando la prenda 3D…');

  try {
    if (!window.THREE) await cargarScript(TRES_CDN);
    if (!window.THREE?.GLTFLoader) await cargarScript(TRES_LOADER);
    if (!window.VRAR?.prenda) await cargarScript('./prenda3d.js');
    if (!estado.tres) crearEscena3d();

    const pieza = await window.VRAR.prenda.cargar(url, { rotacion: cfg.rotacion, huesos: cfg.huesos });
    const materiales = Array.isArray(pieza.malla.material) ? pieza.malla.material : [pieza.malla.material];
    for (const material of materiales) {
      if (!material) continue;
      material.side = THREE.DoubleSide;
      material.roughness = 0.78;
      material.metalness = 0;
      // Los modelos traen su propia textura; sólo se tiñe si el chip lo pide.
      if (cfg.color) material.color = new THREE.Color(cfg.color);
      material.needsUpdate = true;
    }

    medirPrendaPerfil(pieza);
    if (cfg.mangas !== false) separarMangas(pieza);
    pieza.url = url;
    pieza.cfg = cfg;

    if (estado.prenda3d && estado.prenda3d !== pieza) estado.tres.scene.remove(estado.prenda3d.malla);
    estado.tres.scene.add(pieza.malla);
    estado.prendas3d[url] = pieza;
    estado.prenda3d = pieza;
    decir('Prenda 3D lista', 'vivo');
    return pieza;
  } catch (err) {
    console.error('[lente] prenda 3D', err);
    decir('No se pudo cargar el modelo 3D', 'alerta');
    throw err;
  } finally {
    estado.cargando3d = null;
  }
}

/**
 * Coloca la malla con el cuerpo y la pinta en su WebGL.
 * `prenda` es el chip activo: si su modelo aún no es el cargado, no se pinta
 * (así no aparece un instante la prenda anterior).
 */
function pintarPrenda3d(enc, prenda) {
  const conf = prenda?.tres;
  const pieza = estado.prenda3d;
  const tres = estado.tres;
  const mundo = estado.mundoCuerpo;
  if (!conf || !pieza || pieza.url !== conf.url || !tres || !mundo || !suaveCuerpo) return false;
  if (!pieza.aplicar(mundo)) return false;

  const P = metricasCuerpo(enc, suaveCuerpo);
  if (!P.hombrosOk) return false;

  const hombroX = (P.hombroA.x + P.hombroB.x) / 2;
  const hombroY = (P.hombroA.y + P.hombroB.y) / 2;
  // El rig normaliza cada prenda a alto 1 con la base en y = 0, así que se
  // escala para que caiga de la línea de hombros a un poco por debajo de la
  // cadera, que es donde acaba una chaqueta. `holgura` alarga o acorta cada
  // modelo (la sudadera cae más larga que una camiseta ajustada) y el
  // deslizador de escala multiplica el resultado.
  const largo = (P.caderaMed.y + P.alto * 0.18 - hombroY) * (conf.holgura || 1);
  const s = (largo / (pieza.hombro || 0.8)) * estado.escala;
  // El módulo ya trabaja en espacio espejado (x = 0.5 − x, como el vídeo), así
  // que la x se refleja aquí y el WebGL se compone fuera del scale(-1, 1).
  const W = lienzo.clientWidth;
  pieza.malla.position.set(W - hombroX, -(hombroY + (pieza.hombro || 0.8) * s), 0);
  pieza.malla.scale.setScalar(s);
  // La malla se gira 180° sobre Y respecto a la orientación en que venía, y el
  // seguimiento del giro de la persona va con el signo contrario al de antes:
  // al invertir el frente de la prenda, su x local también cambia de sentido, así
  // que el yaw del cuerpo hay que aplicarlo en positivo para que siga girando
  // con la persona en vez de contra ella.
  pieza.malla.rotation.y = Math.PI + (pieza.ultimo ? pieza.ultimo.yaw : 0);

  if (tres.ancho !== W) ajustarCamara3d();
  tres.renderer.render(tres.scene, tres.camera);
  return true;
}

/* ------------------------------------------------------------------ */
/* pintura                                                             */
/* ------------------------------------------------------------------ */

/** Capa aparte donde se pinta la prenda antes de recortarla por oclusión. */
let capaPrenda = null;

function capaDePrenda(dpr, W, H) {
  if (!capaPrenda) capaPrenda = document.createElement('canvas');
  capaPrenda.width = Math.round(W * dpr);
  capaPrenda.height = Math.round(H * dpr);
  const c = capaPrenda.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, capaPrenda.width, capaPrenda.height);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.save();
  c.translate(W, 0);
  c.scale(-1, 1);
  return c;
}

/** Mediana de profundidad (0 lejos · 1 cerca) a lo largo de un segmento. */
function profundidadTramo(a, b, enc, muestras = 7) {
  const D = window.Profundo;
  if (!D || !a || !b) return null;
  const v = [];
  for (let i = 0; i < muestras; i++) {
    const t = muestras === 1 ? 0 : i / (muestras - 1);
    const d = D.muestrear(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, enc);
    if (d !== null) v.push(d);
  }
  if (!v.length) return null;
  v.sort((x, y) => x - y);
  return v[v.length >> 1];
}

/**
 * Comprueba un tramo con la máscara de parsing. Devuelve true si no hay
 * máscara vigente: en ese caso la decisión sigue siendo solo de profundidad,
 * igual que antes de integrar SCHP.
 */
function tramoConParsing(a, b, enc, tipo, muestras = 5) {
  const PR = window.Parsing;
  if (!PR || !PR.vigente()) return true;
  const probar = tipo === 'brazo' ? PR.esBrazo : PR.esTorso;
  if (typeof probar !== 'function') return true;
  let aciertos = 0;
  for (let i = 0; i < muestras; i++) {
    const t = muestras === 1 ? 0 : i / (muestras - 1);
    if (probar(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, enc)) aciertos += 1;
  }
  return aciertos >= Math.max(1, Math.ceil(muestras / 3));
}

/**
 * Borra la manga donde el brazo pasa por delante del torso.
 *
 * La decisión no es geométrica: se compara la profundidad medida del brazo con
 * la del centro del cuerpo. En el mapa de DA V2 el valor alto es lo cercano,
 * así que el brazo tapa la prenda cuando su mediana supera la del torso.
 * SCHP decide *dónde* se recorta (solo píxeles etiquetados como brazo sobre
 * torso); la profundidad decide *cuándo*. El borrado usa `destination-out`
 * sobre la capa de la prenda, nunca sobre el canvas principal.
 */
function ocluirBrazos(c, P, enc) {
  const D = window.Profundo;
  if (!D || !D.vigente()) return false;
  if (!tramoConParsing(P.cuello, P.caderaMed, enc, 'torso')) return false;

  const torso = profundidadTramo(P.cuello, P.caderaMed, enc);
  if (torso === null) return false;

  // Diferencia mínima de profundidad para considerar que el brazo está delante.
  // 0,10 evita recortar la manga cuando el brazo está al lado del torso (ahí la
  // profundidad es casi la misma); con el brazo cruzado de verdad la diferencia
  // pasa de 0,15.
  const MARGEN = 0.1;
  const radio = Math.max(12, P.ancho * 0.11);
  const lados = [
    [[P.hombroA, P.codoA], [P.codoA, P.munecaA]],
    [[P.hombroB, P.codoB], [P.codoB, P.munecaB]],
  ];

  let ocluido = false;
  for (const tramos of lados) {
    // Sin máscara de parsing se mantiene el comportamiento anterior; con
    // máscara, un tramo que no es brazo no puede recortar la manga.
    if (!tramos.every(([a, b]) => tramoConParsing(a, b, enc, 'brazo'))) continue;
    const valores = tramos
      .map(([a, b]) => profundidadTramo(a, b, enc))
      .filter((v) => v !== null);
    if (!valores.length) continue;
    const brazo = valores.reduce((s, v) => s + v, 0) / valores.length;
    if (brazo <= torso + MARGEN) continue; // el brazo está detrás: no se toca

    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.strokeStyle = 'rgba(0, 0, 0, 1)';
    c.lineWidth = radio * 2;
    c.lineCap = 'round';
    c.shadowColor = 'rgba(0, 0, 0, 1)';
    c.shadowBlur = radio * 0.9; // borde suave: el recorte no se ve a tijera
    for (const [a, b] of tramos) {
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
    }
    c.restore();
    ocluido = true;
  }
  return ocluido;
}

/** Capa donde se copia el zapato para recortarlo por oclusión. */
let capaCalzado = null;

function capaDeCalzado(dpr, W, H) {
  if (!capaCalzado) capaCalzado = document.createElement('canvas');
  capaCalzado.width = Math.round(W * dpr);
  capaCalzado.height = Math.round(H * dpr);
  const c = capaCalzado.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, capaCalzado.width, capaCalzado.height);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  return c;
}

/**
 * Borra del zapato lo que de verdad está delante: el otro pie cuando se cruzan
 * las piernas y la mano o el antebrazo cuando se ponen por delante del pie.
 *
 * El criterio es el mismo que `ocluirBrazos`: el mapa de profundidad de DA V2
 * da 0 en lo lejano y 1 en lo cercano, así que se compara la mediana del tramo
 * del pie con la del otro pie o la de la muñeca. El margen de 0,12 evita
 * recortar cuando están a la misma distancia (pies juntos, mano apoyada al
 * lado); con una pierna cruzada de verdad la diferencia pasa de 0,2.
 *
 * `pies` viene en coordenadas del vídeo (sin espejar) porque así muestrea la
 * profundidad; el borrado se hace en la capa compuesta, que va espejada.
 */
function ocluirCalzado(c, pies, P, enc, ancho) {
  const D = window.Profundo;
  if (!D || !D.vigente()) return false;

  const medido = {};
  for (const nombre of ['izq', 'der']) {
    const pie = pies?.[nombre];
    if (!pie || !pie.ok || !pie.a || !pie.b) continue;
    const prof = profundidadTramo(pie.a, pie.b, enc);
    if (prof !== null) medido[nombre] = { pie, prof };
  }
  const nombres = Object.keys(medido);
  if (!nombres.length) return false;

  const MARGEN = 0.12;
  const espejo = (p) => ({ x: ancho - p.x, y: p.y });
  let borrado = false;

  c.save();
  c.globalCompositeOperation = 'destination-out';
  c.strokeStyle = 'rgba(0, 0, 0, 1)';
  c.fillStyle = 'rgba(0, 0, 0, 1)';
  c.lineCap = 'round';
  c.shadowColor = 'rgba(0, 0, 0, 1)';

  // Trazo ancho y con borde suave, para que el recorte no se vea a tijera.
  const tachar = (a, b, radio) => {
    c.lineWidth = Math.max(6, radio * 2);
    c.shadowBlur = radio * 0.8;
    if (a && b) {
      const A = espejo(a);
      const B = espejo(b);
      c.beginPath();
      c.moveTo(A.x, A.y);
      c.lineTo(B.x, B.y);
      c.stroke();
    } else {
      const A = espejo(a || b);
      c.beginPath();
      c.arc(A.x, A.y, radio, 0, Math.PI * 2);
      c.fill();
    }
    borrado = true;
  };

  // El otro pie por delante: se recorta el zapato lejano donde pasa el cercano.
  for (const nombre of nombres) {
    const otro = medido[nombre === 'izq' ? 'der' : 'izq'];
    if (!otro || otro.prof <= medido[nombre].prof + MARGEN) continue;
    tachar(otro.pie.a, otro.pie.b, Math.max(8, otro.pie.largo * 0.22));
  }

  // Mano o antebrazo por delante del pie más cercano a esa mano.
  if (P) {
    for (const [codo, muneca] of [[P.codoA, P.munecaA], [P.codoB, P.munecaB]]) {
      if (!codo || !muneca) continue;
      const prof = D.muestrear(muneca.x, muneca.y, enc);
      if (prof === null) continue;
      const distancia = (pie) => Math.hypot(pie.x - muneca.x, pie.y - muneca.y);
      const objetivo = nombres
        .map((n) => medido[n])
        .sort((a, b) => distancia(a.pie) - distancia(b.pie))[0];
      if (!objetivo || prof <= objetivo.prof + MARGEN) continue;
      tachar(codo, muneca, Math.max(8, objetivo.pie.largo * 0.2));
    }
  }

  c.restore();
  return borrado;
}

function pintar(ahora) {
  const W = lienzo.clientWidth;
  const H = lienzo.clientHeight;
  if (!W || !H) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const ancho = Math.round(W * dpr);
  const alto = Math.round(H * dpr);
  if (lienzo.width !== ancho || lienzo.height !== alto) {
    lienzo.width = ancho;
    lienzo.height = alto;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, lienzo.width, lienzo.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const fuente = estado.modo === 'camara' || estado.modo === 'video' ? video : estado.modo === 'retrato' ? estado.retrato : null;
  const listoVideo = estado.modo === 'camara' || estado.modo === 'video' ? video.readyState >= 2 && video.videoWidth > 0 : Boolean(fuente);
  if (!fuente || !listoVideo) return;

  const enc = encaje(fuente);
  // La profundidad también hace falta en calzado: decide qué pie (o qué mano)
  // tapa el zapato. Cuesta ~3 inferencias/s del modelo pequeño.
  if ((estado.categoria === 'ropa' || estado.categoria === 'calzado') && window.Profundo) window.Profundo.enviar(fuente, ahora);
  if (estado.categoria === 'ropa' && window.Parsing) {
    window.Parsing.iniciar();
    window.Parsing.enviar(fuente, ahora);
  }
  let hayPrenda3d = false;
  let hayAccesorio3d = false;
  let hayCalzado3d = false;
  let hayCapaPrenda = false;
  let capaCalzadoLista = false;

  // Todo el cuadro se pinta espejado: video y lente comparten el mismo espacio.
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(fuente, enc.x, enc.y, enc.w, enc.h);

  // En la foto de prueba la detección es fija: no caduca. En cámara hay gracia.
  if (estado.categoria === 'ropa') {
    const cuerpoVigente = estado.cuerpo && suaveCuerpo && (estado.modo === 'retrato' || ahora - estado.ultimoCuerpo < 700);
    if (cuerpoVigente) {
      const P = metricasCuerpo(enc, suaveCuerpo);
      if (P.hombrosOk) {
        const prenda = PRENDAS.find((p) => p.id === estado.filtro);
        // Si la prenda tiene modelo 3D cargado, manda el 3D; el dibujo 2D queda
        // como respaldo mientras carga o si el CDN no responde.
        hayPrenda3d = prenda?.tres ? pintarPrenda3d(enc, prenda) : false;
        if (!hayPrenda3d && prenda?.dibujar) {
          // La prenda 2D se pinta en una capa propia con la misma geometría
          // espejada; así la oclusión puede recortarla sin tocar el vídeo.
          const capa = capaDePrenda(dpr, W, H);
          prenda.dibujar(capa, P, ahora / 1000, estado.escala);
          ocluirBrazos(capa, P, enc);
          capa.restore();
          hayCapaPrenda = true;
        }
      }
    }
  } else if (estado.categoria === 'calzado') {
    const cuerpoVigente = estado.cuerpo && suaveCuerpo && (estado.modo === 'retrato' || ahora - estado.ultimoCuerpo < 700);
    if (cuerpoVigente) {
      const pies = metricasPies(enc, suaveCuerpo, estado.mundoCuerpo);
      estado.piesOk = pies.ok;
      const zapato = ZAPATOS.find((z) => z.id === estado.filtro);
      if (pies.ok && zapato?.tres) {
        hayCalzado3d = window.VRAR?.calzado?.pintar(zapato.tres, pies, estado.escala, W, H) || false;
        // Con profundidad vigente, el zapato pasa por una capa 2D para poder
        // recortarlo donde algo real está delante.
        const lienzoZapato = hayCalzado3d ? window.VRAR?.calzado?.lienzo() : null;
        if (lienzoZapato && window.Profundo?.vigente?.()) {
          const capa = capaDeCalzado(dpr, W, H);
          capa.drawImage(lienzoZapato, 0, 0, W, H);
          const P = metricasCuerpo(enc, suaveCuerpo);
          estado.oclusionCalzado = ocluirCalzado(capa, pies, P.hombrosOk ? P : null, enc, W);
          capaCalzadoLista = true;
        }
      }
    }
  } else {
    const vigente = estado.rostro && suave && (estado.modo === 'retrato' || ahora - estado.ultimoVisto < 600);
    if (vigente && suave.length >= 468) {
      const M = metricas(enc, suave);
      const filtro = FILTROS.find((f) => f.id === estado.filtro);
      // Los accesorios del catálogo se pintan en 3D y se componen fuera del
      // espejo, igual que las prendas; el dibujo 2D queda de respaldo mientras
      // carga el modelo o si el CDN no responde.
      if (filtro?.accesorio) {
        hayAccesorio3d = window.VRAR?.accesorio?.pintar(filtro.accesorio, M, estado.escala, W, H) || false;
      }
      if (!hayAccesorio3d && filtro?.dibujar) filtro.dibujar(ctx, M, ahora / 1000, estado.escala);
    }
  }
  ctx.restore();

  // La prenda 3D ya está en espacio de pantalla (sin espejar): se compone tal
  // cual, así queda dentro de la foto y del clip grabado.
  if (hayCapaPrenda && capaPrenda) ctx.drawImage(capaPrenda, 0, 0, W, H);
  if (hayPrenda3d) ctx.drawImage(estado.tres.renderer.domElement, 0, 0, W, H);
  if (hayAccesorio3d) {
    const capa = window.VRAR?.accesorio?.lienzo();
    if (capa) ctx.drawImage(capa, 0, 0, W, H);
  }
  if (hayCalzado3d) {
    const capa = capaCalzadoLista ? capaCalzado : window.VRAR?.calzado?.lienzo();
    if (capa) ctx.drawImage(capa, 0, 0, W, H);
  }

  // sombra suave abajo para que la tira de filtros siempre se lea
  const degradado = ctx.createLinearGradient(0, H * 0.74, 0, H);
  degradado.addColorStop(0, 'rgba(9, 7, 14, 0)');
  degradado.addColorStop(1, 'rgba(9, 7, 14, 0.55)');
  ctx.fillStyle = degradado;
  ctx.fillRect(0, H * 0.74, W, H * 0.26);
}

/* ------------------------------------------------------------------ */
/* bucle                                                               */
/* ------------------------------------------------------------------ */

let ultimoCuadro = performance.now();

function bucle(ahora) {
  requestAnimationFrame(bucle);
  const dt = ahora - ultimoCuadro;
  if (dt > 33) ultimoCuadro = ahora; // pestaña en segundo plano: no acumules

  if (estado.modo === 'camara' || estado.modo === 'retrato' || estado.modo === 'video') {
    detectar(ahora);
  }

  pintar(ahora);

  // fps y estado: el DOM se toca una vez por segundo, no en cada cuadro
  estado.ventanaFps += 1;
  if (!estado.ventanaFps || ahora - (estado.marcaFps || 0) > 1000) {
    estado.marcaFps = ahora;
    estado.fps = estado.detecciones;
    estado.detecciones = 0;
    medidorFps.textContent = estado.modo === 'camara' && estado.fps ? `${estado.fps} fps` : '';
  }

  if (estado.modo === 'camara' && detectorActivo()) {
    if (estado.categoria === 'ropa') {
      if (estado.cuerpo) decir('Cuerpo detectado', 'vivo');
      else decir('Buscando tu cuerpo… entra de frente', 'alerta');
    } else if (estado.categoria === 'calzado') {
      if (estado.cuerpo && estado.piesOk) decir('Pies detectados', 'vivo');
      else if (estado.cuerpo) decir('Te veo, pero no los pies: que entren pies y piernas', 'alerta');
      else decir('Buscando tus pies… aléjate hasta verlos', 'alerta');
    } else if (estado.rostro) decir('Rostro detectado', 'vivo');
    else decir('Buscando tu rostro…', 'alerta');
  }
}

/* ------------------------------------------------------------------ */
/* captura                                                             */
/* ------------------------------------------------------------------ */

const sello = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

function descargar(blob, nombre) {
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(blob);
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 5000);
}

function capturarFoto() {
  if (btnFoto.disabled) return;
  pintar(performance.now());
  lienzo.toBlob((blob) => {
    if (!blob) return;
    descargar(blob, `lente-${estado.filtro}-${sello()}.png`);
  }, 'image/png');

  caja.classList.add('destello');
  setTimeout(() => caja.classList.remove('destello'), 90);
}

function alternarGrabacion() {
  if (estado.grabadora) {
    detenerGrabacion();
    return;
  }
  if (btnGrabar.disabled) return;

  const tipo = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  try {
    const flujo = lienzo.captureStream(30);
    const grabadora = new MediaRecorder(flujo, { mimeType: tipo, videoBitsPerSecond: 6_000_000 });
    const trozos = [];

    grabadora.ondataavailable = (evento) => {
      if (evento.data?.size) trozos.push(evento.data);
    };
    grabadora.onstop = () => {
      const blob = new Blob(trozos, { type: 'video/webm' });
      descargar(blob, `lente-${estado.filtro}-${sello()}.webm`);
      grabando.hidden = true;
      btnGrabar.classList.remove('grabando');
      btnGrabar.setAttribute('aria-label', 'Grabar clip');
      clearInterval(estado.temporizadorGrabacion);
      estado.grabadora = null;
    };

    grabadora.start();
    estado.grabadora = grabadora;
    estado.inicioGrabacion = performance.now();
    grabando.hidden = false;
    btnGrabar.classList.add('grabando');
    btnGrabar.setAttribute('aria-label', 'Detener la grabación');

    const refrescar = () => {
      const segundos = (performance.now() - estado.inicioGrabacion) / 1000;
      grabandoTiempo.textContent = `${segundos.toFixed(1).replace('.', ',')} s`;
    };
    refrescar();
    estado.temporizadorGrabacion = setInterval(refrescar, 100);
    setTimeout(() => {
      if (estado.grabadora) detenerGrabacion();
    }, 8000);
  } catch (err) {
    console.error('[lente] grabación', err);
    decir('Este navegador no permite grabar el canvas', 'alerta');
  }
}

function detenerGrabacion() {
  if (!estado.grabadora) return;
  try {
    estado.grabadora.stop();
  } catch (err) {
    console.warn('[lente] parar grabación', err);
    estado.grabadora = null;
    grabando.hidden = true;
  }
}

/* ------------------------------------------------------------------ */
/* eventos                                                             */
/* ------------------------------------------------------------------ */

btnCamara.addEventListener('click', () => {
  if (estado.modo === 'camara') apagarCamara();
  else encenderCamara();
});

btnRetrato.addEventListener('click', usarRetrato);
modoCara.addEventListener('click', () => cambiarCategoria('cara'));
modoRopa.addEventListener('click', () => cambiarCategoria('ropa'));
modoCalzado.addEventListener('click', () => cambiarCategoria('calzado'));
btnFoto.addEventListener('click', capturarFoto);
btnGrabar.addEventListener('click', alternarGrabacion);

addEventListener('keydown', (evento) => {
  if (evento.target instanceof HTMLInputElement || evento.metaKey || evento.ctrlKey || evento.altKey) return;

  const items = CATEGORIAS[estado.categoria].items;
  const numero = Number(evento.key);
  if (numero >= 1 && numero <= items.length) {
    elegirFiltro(items[numero - 1].id);
    return;
  }
  if (evento.key.toLowerCase() === 'f') capturarFoto();
  if (evento.key.toLowerCase() === 'g') alternarGrabacion();
});

addEventListener('resize', ajustarCamara3d);

addEventListener('pagehide', () => {
  detenerStream();
  detenerGrabacion();
});

// Expuesto para pruebas manuales desde la consola.
window.Lente = {
  estado,
  elegirFiltro,
  cambiarCategoria,
  cargarPrenda3d,
  ZAPATOS,
  Prenda2D: window.Prenda2D,
  Profundo: window.Profundo,
  Parsing: window.Parsing,
  medirPrendaPerfil,
  separarMangas,
  restaurarMangas,
  capturarFoto,
  alternarGrabacion,
  encenderCamara,
  usarRetrato,
  usarVideo,
  detenerVideoArchivo,
  metricas,
  pintar,
  metricasActuales() {
    const fuente = estado.modo === 'camara' || estado.modo === 'video' ? video : estado.modo === 'retrato' ? estado.retrato : null;
    if (!fuente || !suave || !lienzo.clientWidth) return null;
    return metricas(encaje(fuente), suave);
  },
  metricasCuerpoActuales() {
    const fuente = estado.modo === 'camara' || estado.modo === 'video' ? video : estado.modo === 'retrato' ? estado.retrato : null;
    if (!fuente || !suaveCuerpo || !lienzo.clientWidth) return null;
    return metricasCuerpo(encaje(fuente), suaveCuerpo);
  },
  metricasPiesActuales() {
    const fuente = estado.modo === 'camara' || estado.modo === 'video' ? video : estado.modo === 'retrato' ? estado.retrato : null;
    if (!fuente || !suaveCuerpo || !lienzo.clientWidth) return null;
    return metricasPies(encaje(fuente), suaveCuerpo, estado.mundoCuerpo);
  },
  // Para herramientas de `test/`: mide unos landmarks crudos sin pasar por el
  // estado vivo de la página.
  metricasPiesDe(landmarks, mundo) {
    // Vale también con la página apartada del bucle (`estado.modo = 'diag'`),
    // que es como muestrean las herramientas de `test/`.
    const fuente = video && video.videoWidth ? video : estado.retrato || null;
    if (!fuente || !lienzo.clientWidth) return null;
    return metricasPies(encaje(fuente), landmarks, mundo);
  },
};

pintarTira();
aplicarCategoria();
// `?video=<ruta>` (o `?video=` con `&prenda=<id>`) arranca con un clip grabado
// como fuente en lugar de la cámara, para repetir una prueba concreta.
const videoPedido = parametros.get('video');
if (videoPedido) {
  usarVideo(videoPedido).catch((err) => {
    console.error('[lente] vídeo de prueba', err);
    decir('No se pudo abrir el vídeo de prueba', 'alerta');
  });
}
// Un enlace directo a un chip 3D (`?modo=ropa&prenda=<id>`) tiene que descargar
// el GLB sin esperar al clic: en el arranque no se pasa por `elegirFiltro`.
const chipInicial = CATEGORIAS[estado.categoria].items.find((f) => f.id === estado.filtro);
if (chipInicial?.tres) {
  if (estado.categoria === 'calzado') window.VRAR?.calzado?.cargar(chipInicial.tres.url, chipInicial.tres);
  else cargarPrenda3d(chipInicial.tres);
}
if (estado.categoria === 'ropa') {
  document.title = 'Probador de ropa AR · Pruébate prendas con la cámara · VivaModa';
}
if (estado.categoria === 'calzado') {
  document.title = 'Probador de calzado AR · Pruébate zapatos con la cámara · VivaModa';
}
requestAnimationFrame(bucle);

/**
 * prenda2d.js · prenda 2D frontal que se deforma con la silueta real
 *
 * Método distinto al de las prendas dibujadas con medidas fijas y al de las
 * prendas 3D con esqueleto. Aquí el modelo es 2D (paleta, escote, mangas y
 * franjas), pero su forma no está escrita en el código: cada fotograma se
 * reconstruye en 18 bandas horizontales y el ancho de cada banda sale de la
 * máscara de segmentación de la persona (`outputSegmentationMasks` de
 * PoseLandmarker), no de una talla. Así la prenda se ciñe en la cintura, se
 * abre en la cadera, se desplaza si el torso se inclina y se estrecha si la
 * persona se gira.
 *
 * Las medidas se guardan en unidades de ancho de hombros (ancho del tramo /
 * ancho entre los hombros), de modo que no dependen de la resolución ni de la
 * distancia a la cámara. El perfil se suaviza con una media exponencial de
 * 200 ms y, si no hay máscara fresca (más de 1,4 s o persona fuera de cuadro),
 * se usa un perfil antropométrico de respaldo.
 *
 * Todo se dibuja en espacio de imagen sin espejar: el canvas de la lente ya
 * aplica el espejo, igual que con el resto de prendas.
 */
(function (global) {
  'use strict';

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const entre = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const reloj = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  /** Modelo 2D: se describe como datos y el motor lo convierte en bandas. */
  const MODELO = {
    nombre: 'Camiseta moldeable',
    holgura: 1.06,      // tela de más respecto a la silueta medida
    cuello: 0.4,        // ancho del escote, fracción del ancho de hombros
    cuelloHondo: 0.3,   // profundidad del escote, fracción de ese ancho
    manga: 0.45,        // 0 = hombro, 1 = codo
    franjas: [0.33, 0.5, 0.67],
    franjaAlto: 0.06,
    etiqueta: 0.86,
    paleta: {
      claro: '#8aa583',
      base: '#617f66',
      oscuro: '#3b5142',
      borde: 'rgba(24, 38, 28, 0.42)',
      costura: 'rgba(240, 235, 218, 0.26)',
      ribete: '#ece3ce',
      franja: 'rgba(238, 229, 208, 0.68)',
    },
  };

  /** Filas medidas entre la línea de hombros (0) y la cadera (1). */
  const FILAS = [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.84, 1];

  /** Ancho de torso por fila, en anchos de hombros, si no hay máscara. */
  const RESPALDO = [
    [0, 1.0], [0.14, 0.97], [0.28, 0.93], [0.42, 0.89],
    [0.56, 0.87], [0.7, 0.89], [0.84, 0.93], [1.0, 0.97], [1.16, 1.0],
  ];

  const estado = {
    perfil: null,    // [{ v, ancho, off }] medido y suavizado
    visto: 0,        // instante de la última medida
    medido: false,   // alguna vez se pudo medir
    fijo: false,     // foto estática: el perfil no caduca
    muestras: 0,
    reinicios: 0,
    crudo: null,     // últimas lecturas sin suavizar (depuración)
  };

  /* ---------------------------------------------------------------- */
  /* perfil de respaldo                                                */
  /* ---------------------------------------------------------------- */

  function respaldo(v) {
    for (let i = 1; i < RESPALDO.length; i++) {
      const [v0, a0] = RESPALDO[i - 1];
      const [v1, a1] = RESPALDO[i];
      if (v <= v1) {
        const t = (v - v0) / Math.max(v1 - v0, 1e-6);
        return a0 + (a1 - a0) * clamp(t, 0, 1);
      }
    }
    return RESPALDO[RESPALDO.length - 1][1];
  }

  /* ---------------------------------------------------------------- */
  /* medida de la silueta (máscara de segmentación)                    */
  /* ---------------------------------------------------------------- */

  /**
   * Tramo continuo de persona que contiene el centro del cuerpo en una fila.
   * Se toleran huecos pequeños (una correa, una sombra) para no partir el
   * torso en dos.
   */
  function tramoFila(datos, W, H, y, cx, umbral) {
    if (y < 0 || y >= H) return null;
    const base = y * W;
    const dentro = (x) => datos[base + x] > umbral;
    cx = clamp(cx, 0, W - 1);

    if (!dentro(cx)) {
      let hallado = -1;
      for (let d = 1; d < W; d++) {
        if (cx - d >= 0 && dentro(cx - d)) { hallado = cx - d; break; }
        if (cx + d < W && dentro(cx + d)) { hallado = cx + d; break; }
      }
      if (hallado < 0) return null;
      cx = hallado;
    }

    const huecoMax = Math.max(2, Math.round(W * 0.015));
    let x0 = cx;
    let hueco = 0;
    for (let x = cx - 1; x >= 0; x--) {
      if (dentro(x)) { x0 = x; hueco = 0; }
      else if (++hueco > huecoMax) break;
    }

    let x1 = cx;
    hueco = 0;
    for (let x = cx + 1; x < W; x++) {
      if (dentro(x)) { x1 = x; hueco = 0; }
      else if (++hueco > huecoMax) break;
    }

    if (x1 - x0 < W * 0.08) return null;
    return [x0, x1];
  }

  /**
   * Mide la silueta en ocho filas y actualiza el perfil.
   * `lm` son los 33 landmarks normalizados (11/12 hombros, 23/24 caderas).
   * Con `fijo` (foto) el perfil queda congelado y no caduca.
   */
  function medir(mask, lm, ahora = reloj(), fijo = false) {
    if (!mask || !lm || !lm[11] || !lm[12] || !lm[23] || !lm[24]) return false;
    const W = mask.width | 0;
    const H = mask.height | 0;
    if (W < 8 || H < 8) return false;

    let datos = null;
    try {
      datos = mask.hasUint8Array && mask.hasUint8Array()
        ? mask.getAsUint8Array()
        : mask.getAsFloat32Array();
    } catch (err) {
      return false;
    }
    if (!datos || datos.length < W * H) return false;
    const umbral = datos instanceof Float32Array ? 0.5 : 127;

    const hombroA = lm[11];
    const hombroB = lm[12];
    const caderaA = lm[23];
    const caderaB = lm[24];
    const ancho = Math.max(Math.abs(hombroB.x - hombroA.x), 0.02);
    const cHombro = (hombroA.x + hombroB.x) / 2;
    const yHombro = (hombroA.y + hombroB.y) / 2;
    const yCadera = (caderaA.y + caderaB.y) / 2;
    const tramo = Math.max(yCadera - yHombro, ancho * 0.9);
    const centro = Math.round(cHombro * W);

    const anchoPx = ancho * W;
    const brazos = [13, 14, 15, 16, 19, 20, 21, 22]
      .map((i) => lm[i])
      .filter(Boolean);

    const lecturas = [];
    let validas = 0;

    for (const v of FILAS) {
      const yFila = yHombro + tramo * v;
      const fila = Math.round(yFila * H);
      const run = tramoFila(datos, W, H, fila, centro, umbral);
      if (!run) {
        lecturas.push(null);
        continue;
      }

      // Con los brazos pegados al torso, el tramo de persona los incluye y el
      // ancho se dispara. Si una articulación del brazo cae dentro del tramo a
      // esa altura, se corta por su lado interior: ese es el borde real del
      // torso. En la línea de hombros no se corta, ahí el ancho ES el hombro.
      let [x0, x1] = run;
      if (v >= 0.1) {
        for (const b of brazos) {
          if (Math.abs(b.y - yFila) > 0.14) continue;
          const bx = b.x * W;
          if (bx < x0 - anchoPx * 0.06 || bx > x1 + anchoPx * 0.06) continue;
          const r = anchoPx * 0.075;
          if (bx >= (x0 + x1) / 2) x1 = Math.min(x1, bx - r);
          else x0 = Math.max(x0, bx + r);
        }
        // Un corte que deja menos de medio hombro es un falso positivo (brazos
        // cruzados, manos por delante): se vuelve al tramo completo.
        if (x1 - x0 < anchoPx * 0.45) [x0, x1] = run;
      }

      const relacion = (x1 - x0 + 1) / anchoPx;
      if (relacion < 0.28 || relacion > 1.6) {
        lecturas.push(null);
        continue;
      }
      lecturas.push({
        v,
        ancho: clamp(relacion, 0.3, 1.18),
        off: clamp((((x0 + x1) / 2) / W - cHombro) / ancho, -0.1, 0.1),
      });
      validas += 1;
    }

    if (validas < 4) return false;
    estado.crudo = lecturas.map((f) => (f ? { v: f.v, ancho: f.ancho, off: f.off } : null));

    const previo = !fijo && estado.perfil && estado.perfil.length === lecturas.length ? estado.perfil : null;
    const alfa = previo ? 1 - Math.exp(-Math.max(0, ahora - estado.visto) / 200) : 1;

    estado.perfil = lecturas.map((fila, i) => {
      if (!fila) return previo && previo[i] ? { ...previo[i] } : null;
      const antes = previo && previo[i];
      if (!antes) return fila;
      return {
        v: fila.v,
        ancho: antes.ancho + (fila.ancho - antes.ancho) * alfa,
        off: antes.off + (fila.off - antes.off) * alfa,
      };
    });
    estado.visto = ahora;
    estado.medido = true;
    estado.fijo = fijo;
    estado.muestras += 1;
    return true;
  }

  /** Perfil medido interpolado en una fila v (0 = hombros, 1 = cadera). */
  function muestrear(v) {
    const filas = estado.perfil;
    if (!filas) return null;
    let antes = null;
    for (const fila of filas) {
      if (!fila) continue;
      if (fila.v >= v) {
        if (!antes) return { ancho: fila.ancho, off: fila.off };
        const t = (v - antes.v) / Math.max(fila.v - antes.v, 1e-6);
        return {
          ancho: antes.ancho + (fila.ancho - antes.ancho) * t,
          off: antes.off + (fila.off - antes.off) * t,
        };
      }
      antes = fila;
    }
    return antes ? { ancho: antes.ancho, off: antes.off } : null;
  }

  /** Punto del perfil dibujado en una fila v: centro, semiancho y altura. */
  function muestra(puntos, v) {
    const t = clamp(v, 0, 1.16);
    for (let i = 1; i < puntos.length; i++) {
      const a = puntos[i - 1];
      const b = puntos[i];
      if (t <= b.v) {
        const k = (t - a.v) / Math.max(b.v - a.v, 1e-6);
        return {
          x: a.x + (b.x - a.x) * k,
          half: a.half + (b.half - a.half) * k,
          y: a.y + (b.y - a.y) * k,
        };
      }
    }
    return puntos[puntos.length - 1];
  }

  /**
   * Perfil de dibujo: 19 bandas de hombros (0) al bajo (1,16). Si la medida
   * está fresca manda la silueta real; si no, el respaldo antropométrico,
   * corregido por el giro del torso como en las prendas 2D de siempre.
   */
  function perfil(P, escala = 1, modelo = MODELO) {
    const base = Math.max(P.ancho || P.anchoPrenda || 40, 16);
    const alto = Math.max(P.alto || base * 1.3, 1);
    const giroK = 1 - Math.abs(P.giro || 0) * 0.2;
    const fresco = Boolean(estado.perfil) && (estado.fijo || reloj() - estado.visto < 1400);
    const N = 18;
    const salida = [];

    for (let i = 0; i <= N; i++) {
      const v = (i / N) * 1.16;
      const m = fresco ? muestrear(v) : null;
      const relacion = m
        ? m.ancho * (1 + Math.max(0, v - 1) * 0.12)
        : respaldo(v) * giroK;
      salida.push({
        v,
        y: v * alto * escala,
        x: (m ? clamp(m.off, -0.1, 0.1) : 0) * base * escala,
        half: clamp(relacion, 0.3, 1.18) * base * 0.5 * modelo.holgura * escala,
      });
    }
    return salida;
  }

  /* ---------------------------------------------------------------- */
  /* dibujo                                                            */
  /* ---------------------------------------------------------------- */

  /** Encadena puntos con curvas cuadráticas que pasan por los puntos medios. */
  function trazar(ctx, pts) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i < pts.length - 1) {
        const q = pts[i + 1];
        ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }
  }

  /** Manga corta: tubo de hombro a codo con luz cilíndrica y puño. */
  function manga2d(ctx, desde, hasta, rA, rB, pal, banda = 0) {
    const dx = hasta.x - desde.x;
    const dy = hasta.y - desde.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const ax = desde.x - ux * rA * 0.4;
    const ay = desde.y - uy * rA * 0.4;
    const mx = (ax + hasta.x) / 2;
    const my = (ay + hasta.y) / 2;

    ctx.beginPath();
    ctx.moveTo(ax + nx * rA, ay + ny * rA);
    ctx.quadraticCurveTo(mx + nx * rA * 1.04, my + ny * rA * 1.04, hasta.x + nx * rB, hasta.y + ny * rB);
    ctx.quadraticCurveTo(hasta.x + ux * rB * 1.4, hasta.y + uy * rB * 1.4, hasta.x - nx * rB, hasta.y - ny * rB);
    ctx.quadraticCurveTo(mx - nx * rA * 0.98, my - ny * rA * 0.98, ax - nx * rA, ay - ny * rA);
    ctx.quadraticCurveTo(ax - ux * rA * 0.4 - nx * rA * 0.2, ay - uy * rA * 0.4 - ny * rA * 0.2, ax + nx * rA, ay + ny * rA);
    ctx.closePath();

    const luz = ctx.createLinearGradient(desde.x + nx * rA, desde.y + ny * rA, desde.x - nx * rA, desde.y - ny * rA);
    luz.addColorStop(0, pal.claro);
    luz.addColorStop(0.55, pal.base);
    luz.addColorStop(1, pal.oscuro);
    ctx.fillStyle = luz;
    ctx.fill();
    ctx.strokeStyle = pal.borde;
    ctx.lineWidth = Math.max(1, rA * 0.07);
    ctx.stroke();

    // puño: una línea al 92 % del largo deja ver que la manga es corta
    const px = desde.x + dx * 0.92;
    const py = desde.y + dy * 0.92;
    ctx.beginPath();
    ctx.moveTo(px + nx * rB * 0.95, py + ny * rB * 0.95);
    ctx.lineTo(px - nx * rB * 0.95, py - ny * rB * 0.95);
    ctx.strokeStyle = pal.costura;
    ctx.lineWidth = Math.max(1, rA * 0.06);
    ctx.stroke();

    // puño de canalé (polo): remate ancho en el borde de la manga corta
    if (banda > 0) {
      const bx = desde.x + dx * 0.97;
      const by = desde.y + dy * 0.97;
      ctx.beginPath();
      ctx.moveTo(bx + nx * rB, by + ny * rB);
      ctx.lineTo(bx - nx * rB, by - ny * rB);
      ctx.strokeStyle = pal.ribete;
      ctx.lineWidth = Math.max(1.5, banda);
      ctx.lineCap = 'butt';
      ctx.stroke();
    }
  }

  /** Franja horizontal que sigue las curvas del perfil (se deforma con él). */
  function franja(ctx, puntos, v0, v1) {
    const pasos = 4;
    const izq = [];
    const der = [];
    for (let k = 0; k <= pasos; k++) {
      const p = muestra(puntos, v0 + (v1 - v0) * (k / pasos));
      izq.push({ x: p.x - p.half, y: p.y });
      der.push({ x: p.x + p.half, y: p.y });
    }
    ctx.beginPath();
    ctx.moveTo(izq[0].x, izq[0].y);
    for (let k = 1; k < izq.length; k++) ctx.lineTo(izq[k].x, izq[k].y);
    for (let k = der.length - 1; k >= 0; k--) ctx.lineTo(der[k].x, der[k].y);
    ctx.closePath();
  }

  function pintar(ctx, P, t, escala = 1, modelo = MODELO) {
    if (!P || !P.cuello) return false;

    const puntos = perfil(P, escala, modelo);
    const ancho = Math.max(P.ancho || 40, 16) * escala;
    const pal = modelo.paleta;
    const cuello = Math.min(ancho * modelo.cuello, puntos[0].half * 0.7);
    const hondo = ancho * (modelo.hondo ?? 0.085);
    const ultimo = puntos[puntos.length - 1];
    const izq = puntos.map((p) => ({ x: p.x - p.half, y: p.y }));
    const der = puntos.map((p) => ({ x: p.x + p.half, y: p.y }));
    const rManga = puntos[0].half * 0.42;

    // Mangas primero: el torso tapa la costura del hombro.
    const banda = modelo.puno ? rManga * 0.55 : 0;
    if (P.hombroA && P.codoA) manga2d(ctx, P.hombroA, entre(P.hombroA, P.codoA, modelo.manga), rManga, rManga * 0.84, pal, banda);
    if (P.hombroB && P.codoB) manga2d(ctx, P.hombroB, entre(P.hombroB, P.codoB, modelo.manga), rManga, rManga * 0.84, pal, banda);

    ctx.save();
    ctx.translate(P.cuello.x, P.cuello.y);
    ctx.rotate(P.ang || 0);

    // Silueta: escote, costado derecho, bajo y costado izquierdo.
    ctx.beginPath();
    ctx.moveTo(izq[0].x, izq[0].y);
    ctx.quadraticCurveTo(izq[0].x * 0.56, -ancho * 0.018, -cuello, 0);
    ctx.quadraticCurveTo(-cuello * 0.62, hondo, 0, hondo * 1.02);
    ctx.quadraticCurveTo(cuello * 0.62, hondo, cuello, 0);
    ctx.quadraticCurveTo(der[0].x * 0.56, -ancho * 0.018, der[0].x, der[0].y);
    trazar(ctx, der.slice(1));
    ctx.quadraticCurveTo(0, ultimo.y + ancho * 0.06, izq[izq.length - 1].x, izq[izq.length - 1].y);
    trazar(ctx, izq.slice(0, -1).reverse());
    ctx.closePath();

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
    ctx.shadowBlur = ancho * 0.055;
    ctx.shadowOffsetY = ancho * 0.012;
    const lateral = ctx.createLinearGradient(-ancho * 0.56, 0, ancho * 0.56, 0);
    lateral.addColorStop(0, pal.claro);
    lateral.addColorStop(0.34, pal.base);
    lateral.addColorStop(0.72, pal.base);
    lateral.addColorStop(1, pal.oscuro);
    ctx.fillStyle = lateral;
    ctx.fill();
    ctx.restore();

    const vertical = ctx.createLinearGradient(0, 0, 0, ultimo.y);
    vertical.addColorStop(0, 'rgba(255, 255, 255, 0.13)');
    vertical.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
    vertical.addColorStop(1, 'rgba(0, 0, 0, 0.15)');
    ctx.fillStyle = vertical;
    ctx.fill();

    ctx.strokeStyle = pal.borde;
    ctx.lineWidth = Math.max(1, ancho * 0.006);
    ctx.stroke();

    // Detalles recortados por la silueta: se estiran con el cuerpo.
    ctx.save();
    ctx.clip();

    for (const v of modelo.franjas) {
      franja(ctx, puntos, v, v + modelo.franjaAlto);
      ctx.fillStyle = pal.franja;
      ctx.fill();
    }

    ctx.save();
    ctx.setLineDash([ancho * 0.02, ancho * 0.03]);
    ctx.strokeStyle = pal.costura;
    ctx.lineWidth = Math.max(1, ancho * 0.007);
    for (const lado of [izq, der]) {
      ctx.beginPath();
      ctx.moveTo(lado[0].x, lado[0].y);
      for (let i = 1; i < lado.length; i++) ctx.lineTo(lado[i].x, lado[i].y);
      ctx.stroke();
    }
    ctx.restore();

    // bajo con dobladillo
    ctx.beginPath();
    ctx.moveTo(izq[izq.length - 1].x, izq[izq.length - 1].y);
    ctx.quadraticCurveTo(0, ultimo.y + ancho * 0.06, der[der.length - 1].x, der[der.length - 1].y);
    ctx.strokeStyle = pal.costura;
    ctx.lineWidth = Math.max(1, ancho * 0.012);
    ctx.stroke();

    // etiqueta tejida junto al bajo (la camiseta la lleva; el polo, no)
    if (modelo.etiqueta != null) {
      const et = muestra(puntos, modelo.etiqueta);
      const lx = et.x - et.half * 0.66;
      ctx.fillStyle = pal.ribete;
      ctx.fillRect(lx, et.y, ancho * 0.07, ancho * 0.042);
      ctx.strokeStyle = 'rgba(52, 62, 50, 0.5)';
      ctx.lineWidth = Math.max(1, ancho * 0.0035);
      ctx.beginPath();
      ctx.moveTo(lx + ancho * 0.012, et.y + ancho * 0.014);
      ctx.lineTo(lx + ancho * 0.058, et.y + ancho * 0.014);
      ctx.moveTo(lx + ancho * 0.012, et.y + ancho * 0.028);
      ctx.lineTo(lx + ancho * 0.058, et.y + ancho * 0.028);
      ctx.stroke();
    }

    // detalles del modelo (tapeta, botones, bolsillo, aberturas del bajo)
    if (modelo.detalles) {
      modelo.detalles(ctx, { puntos, ancho, pal, cuello, hondo, ultimo, izq, der });
    }
    ctx.restore();

    // cuello por encima del recorte para que se lea siempre: canalé de la
    // camiseta o cuello camisero de dos tapetas en el polo.
    if (modelo.cuelloPolo) {
      cuelloPolo(ctx, { cuello, hondo, ancho, pal });
    } else {
      ctx.beginPath();
      ctx.moveTo(-cuello, 0);
      ctx.quadraticCurveTo(0, hondo, cuello, 0);
      ctx.strokeStyle = pal.ribete;
      ctx.lineWidth = Math.max(2, ancho * 0.032);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.restore();
    return true;
  }

  /* ---------------------------------------------------------------- */
  /* polo                                                              */
  /* ---------------------------------------------------------------- */

  /** Cuello camisero: dos tapetas dobladas sobre el escote, en espejo. */
  function cuelloPolo(ctx, { cuello, hondo, ancho, pal }) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * cuello * 0.42, hondo * 0.1);
      ctx.quadraticCurveTo(s * cuello * 1.05, -hondo * 0.35, s * cuello * 1.15, hondo * 0.05);
      ctx.quadraticCurveTo(s * cuello * 1.02, hondo * 0.95, s * cuello * 0.2, hondo * 1.5);
      ctx.closePath();
      ctx.fillStyle = pal.ribete;
      ctx.fill();
      ctx.strokeStyle = pal.borde;
      ctx.lineWidth = Math.max(1, ancho * 0.008);
      ctx.stroke();

      // pliegue del cuello hacia el hombro
      ctx.beginPath();
      ctx.moveTo(s * cuello * 0.34, hondo * 0.45);
      ctx.quadraticCurveTo(s * cuello * 0.72, hondo * 0.3, s * cuello * 1.0, hondo * 0.3);
      ctx.strokeStyle = pal.costura;
      ctx.lineWidth = Math.max(1, ancho * 0.005);
      ctx.stroke();
    }
  }

  /** Tapeta con tres botones, bolsillo al pecho y aberturas del bajo. */
  function detallesPolo(ctx, { puntos, ancho, pal }) {
    const alto = ancho * 0.34;
    const mitad = Math.max(ancho * 0.042, 3);

    ctx.beginPath();
    ctx.moveTo(-mitad, 0);
    ctx.lineTo(mitad, 0);
    ctx.lineTo(mitad, alto);
    ctx.quadraticCurveTo(0, alto + ancho * 0.03, -mitad, alto);
    ctx.closePath();
    ctx.fillStyle = pal.tapeta;
    ctx.fill();
    ctx.strokeStyle = pal.costura;
    ctx.lineWidth = Math.max(1, ancho * 0.006);
    ctx.stroke();

    for (const f of [0.2, 0.52, 0.84]) {
      const r = Math.max(1.4, ancho * 0.018);
      ctx.beginPath();
      ctx.arc(0, alto * f, r, 0, Math.PI * 2);
      ctx.fillStyle = pal.boton;
      ctx.fill();
      ctx.strokeStyle = 'rgba(14, 34, 48, 0.45)';
      ctx.lineWidth = Math.max(1, r * 0.28);
      ctx.stroke();
    }

    // bolsillo al pecho: en la imagen cae al lado derecho
    const anchoP = ancho * 0.2;
    const altoP = ancho * 0.2;
    const cx = ancho * 0.3;
    const cy = ancho * 0.19;
    ctx.beginPath();
    ctx.moveTo(cx - anchoP / 2, cy);
    ctx.lineTo(cx + anchoP / 2, cy);
    ctx.lineTo(cx + anchoP / 2, cy + altoP * 0.82);
    ctx.quadraticCurveTo(cx, cy + altoP, cx - anchoP / 2, cy + altoP * 0.82);
    ctx.closePath();
    ctx.fillStyle = pal.bolsillo;
    ctx.fill();
    ctx.strokeStyle = pal.costura;
    ctx.lineWidth = Math.max(1, ancho * 0.005);
    ctx.stroke();

    // aberturas del bajo junto a los costados
    const canto = muestra(puntos, 1.0);
    ctx.strokeStyle = pal.costura;
    ctx.lineWidth = Math.max(1, ancho * 0.008);
    for (const s of [-1, 1]) {
      const x = canto.x + s * canto.half * 0.92;
      ctx.beginPath();
      ctx.moveTo(x, canto.y - ancho * 0.05);
      ctx.lineTo(x, canto.y);
      ctx.stroke();
    }
  }

  /** Borra la medida (cambio de fuente, de cámara o de persona). */
  function reiniciar() {
    estado.perfil = null;
    estado.visto = 0;
    estado.medido = false;
    estado.fijo = false;
    estado.muestras = 0;
    estado.reinicios += 1;
  }

  /**
   * Polo: misma mecánica que la camiseta moldeable (el ancho de cada banda sale
   * de la silueta real), con manga corta, cuello camisero de dos tapetas,
   * tapeta con botones, bolsillo al pecho y bajo recto con aberturas.
   */
  const MODELO_POLO = {
    nombre: 'Polo piqué',
    holgura: 1.03,
    cuello: 0.3,
    hondo: 0.072,
    manga: 0.3,          // manga corta: el tubo se corta antes del codo
    puno: true,          // puño de canalé en el borde de la manga
    franjas: [],
    franjaAlto: 0,
    etiqueta: null,
    cuelloPolo: true,
    paleta: {
      claro: '#8fc3dd',
      base: '#4b8cb0',
      oscuro: '#2c6182',
      borde: 'rgba(16, 38, 54, 0.45)',
      costura: 'rgba(240, 248, 252, 0.34)',
      ribete: '#f2f7fb',
      tapeta: 'rgba(38, 86, 118, 0.55)',
      boton: '#eef4f8',
      bolsillo: 'rgba(24, 62, 88, 0.18)',
    },
    detalles: detallesPolo,
  };

  global.Prenda2D = {
    MODELO,
    MODELO_POLO,
    MODELOS: { camiseta: MODELO, polo: MODELO_POLO },
    estado,
    FILAS,
    medir,
    muestrear,
    perfil,
    pintar,
    pintarPolo: (ctx, P, t, escala) => pintar(ctx, P, t, escala, MODELO_POLO),
    reiniciar,
  };
})(typeof window !== 'undefined' ? window : globalThis);

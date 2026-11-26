/* Guía de tallas: tablas por línea + recomendación orientativa */
(function () {
  const body = document.getElementById('sizeBody');
  const lede = document.getElementById('tablaLede');
  const note = document.getElementById('tablaNota');
  const tabs = document.getElementById('sizeTabs');
  const panel = document.getElementById('tablaPanel');
  const calc = document.getElementById('calcForm');
  const out = document.getElementById('calcOut');
  if (!body || !tabs) return;

  const LINEAS = {
    damas: {
      titulo: 'Parte superior femenina',
      cols: ['Talla', 'Pecho', 'Cintura', 'Cadera', 'Equivalencia EU'],
      filas: [
        ['XS', '78–82', '60–64', '86–90', '34'],
        ['S', '82–86', '64–68', '90–94', '36'],
        ['M', '86–90', '68–72', '94–98', '38'],
        ['L', '90–96', '72–78', '98–104', '40'],
        ['XL', '96–102', '78–84', '104–110', '42'],
        ['XXL', '102–110', '84–92', '110–118', '44'],
      ],
    },
    caballeros: {
      titulo: 'Camisa, chaqueta y punto masculino',
      cols: ['Talla', 'Pecho', 'Cintura', 'Cadera', 'Equivalencia EU'],
      filas: [
        ['S', '88–94', '74–80', '92–98', '46'],
        ['M', '94–100', '80–86', '98–104', '48'],
        ['L', '100–106', '86–92', '104–110', '50'],
        ['XL', '106–114', '92–100', '110–118', '52'],
        ['XXL', '114–122', '100–108', '118–126', '54'],
      ],
    },
    ninos: {
      titulo: 'Infantil por edad aproximada',
      cols: ['Talla', 'Estatura', 'Pecho', 'Cintura', 'Cadera'],
      filas: [
        ['4A', '104', '56', '52', '60'],
        ['6A', '116', '60', '54', '64'],
        ['8A', '128', '64', '57', '68'],
        ['10A', '140', '68', '60', '72'],
        ['12A', '152', '74', '64', '78'],
      ],
    },
  };

  // Rangos numéricos para el cálculo (solo damas y caballeros).
  const RANGOS = {
    damas: [
      { talla: 'XS', bust: [78, 82], waist: [60, 64] },
      { talla: 'S', bust: [82, 86], waist: [64, 68] },
      { talla: 'M', bust: [86, 90], waist: [68, 72] },
      { talla: 'L', bust: [90, 96], waist: [72, 78] },
      { talla: 'XL', bust: [96, 102], waist: [78, 84] },
      { talla: 'XXL', bust: [102, 110], waist: [84, 92] },
    ],
    caballeros: [
      { talla: 'S', bust: [88, 94], waist: [74, 80] },
      { talla: 'M', bust: [94, 100], waist: [80, 86] },
      { talla: 'L', bust: [100, 106], waist: [86, 92] },
      { talla: 'XL', bust: [106, 114], waist: [92, 100] },
      { talla: 'XXL', bust: [114, 122], waist: [100, 108] },
    ],
  };

  let linea = 'damas';

  function renderTabla() {
    const cfg = LINEAS[linea];
    lede.textContent = cfg.titulo;
    const head = document.querySelector('#sizeTable thead tr');
    if (head) head.innerHTML = cfg.cols.map((c) => `<th scope="col">${c}</th>`).join('');
    body.innerHTML = cfg.filas.map((f) => `<tr>${f.map((c, i) => (i === 0 ? `<th scope="row" style="text-align:left">${c}</th>` : `<td>${c}</td>`)).join('')}</tr>`).join('');
    note.textContent = linea === 'ninos'
      ? 'La estatura va en centímetros. Si el niño está entre dos edades, elige la talla mayor por comodidad.'
      : 'Las prendas de una misma talla pueden variar ±2 cm según el corte y el tejido.';
    panel.setAttribute('aria-labelledby', `tab-${linea}`);
    if (linea === 'ninos' && out) {
      out.textContent = 'Para infantil usa la estatura: la calculadora funciona con líneas de adulto.';
    }
  }

  function seleccionar(nueva) {
    linea = nueva;
    tabs.querySelectorAll('button[data-linea]').forEach((b) => {
      const on = b.dataset.linea === linea;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    renderTabla();
  }

  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-linea]');
    if (b) seleccionar(b.dataset.linea);
  });
  tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const orden = ['damas', 'caballeros', 'ninos'];
    const i = orden.indexOf(linea);
    const next = orden[(i + (e.key === 'ArrowRight' ? 1 : orden.length - 1)) % orden.length];
    seleccionar(next);
    const btn = tabs.querySelector(`button[data-linea="${next}"]`);
    if (btn) btn.focus();
    e.preventDefault();
  });

  function recomendar(bust, waist) {
    const rangos = RANGOS[linea];
    if (!rangos) return null;
    let best = null;
    let bestScore = Infinity;
    rangos.forEach((r) => {
      const dist = (v, [a, b]) => (v < a ? a - v : v > b ? v - b : 0);
      const score = dist(bust, r.bust) + dist(waist, r.waist);
      if (score < bestScore) { bestScore = score; best = { ...r, exacto: score === 0 }; }
    });
    return best;
  }

  if (calc) {
    calc.addEventListener('submit', (e) => {
      e.preventDefault();
      const bust = Number(document.getElementById('calcBust').value);
      const waist = Number(document.getElementById('calcWaist').value);
      if (!bust || !waist) {
        out.textContent = 'Introduce los dos contornos en centímetros.';
        out.style.color = 'var(--primary)';
        return;
      }
      const r = recomendar(bust, waist);
      if (!r) {
        out.textContent = 'Cambia a Damas o Caballeros para calcular con contornos.';
        out.style.color = 'var(--primary)';
        return;
      }
      out.style.color = 'var(--text-main)';
      out.textContent = r.exacto
        ? `Tu talla es ${r.talla}. Coincide con los dos contornos de la tabla.`
        : `Tu talla más cercana es ${r.talla}; uno de tus contornos cae fuera del rango. Si dudas entre dos, elige la mayor en punto y la menor en tejidos con caída.`;
    });
  }

  seleccionar('damas');
})();

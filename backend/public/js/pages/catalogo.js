/* Catálogo en vivo: render desde /api/products con filtros locales */
(function () {    const { api, fmtMoney, esc, qs, toast, addToCart, refreshCartBadge, paintUserChip, getUser, modelChipHtml, aiChat, aiExtrasHtml, aiTypingHtml } = window.VM;

  // Etiquetas del rango de precio: el mockup las trae en USD.
  const compact = (usd, plus) => `${window.VM.currency.info().symbol}${Math.round(window.VM.currency.convert(usd) / 1000)}k${plus ? '+' : ''}`;
  [['$10k', 10000, false], ['$150k+', 150000, true]].forEach(([label, usd, plus]) => {
    [...document.querySelectorAll('*')].forEach((el) => {
      if (el.children.length === 0 && el.textContent.trim() === label) el.textContent = compact(usd, plus);
    });
  });

  // ---------- ruta → filtros iniciales ----------
  function initialFromPath() {
    const p = location.pathname;
    if (p === '/catalogo-caballeros') return { gender: 'caballeros' };
    if (p === '/catalogo-ninos') return { gender: 'ninos' };
    if (p === '/novedades') return { novedades: true };
    if (p === '/ofertas-flash') return { ofertas: true };
    return {};
  }
  const initial = initialFromPath();

  const state = {
    all: [],
    gender: initial.gender || 'todos',
    categories: [],       // nombres de categoría activos
    q: '',
    size: null,
    maxPrice: 150000,
    priceLimit: 150000,
    sort: 'pop',
    novedades: !!initial.novedades,
    ofertas: !!initial.ofertas,
    view: 'grid',
  };

  // ---------- identidad por sección ----------
  // Cada colección tiene su paleta (ver /css/catalogo-secciones.css) y su
  // propio relato de portada. La ruta manda: /catalogo-caballeros y
  // /catalogo-ninos sirven la misma página pero no deben parecer «Damas».
  const SECCIONES = {
    damas: {
      kicker: 'Nueva Temporada · Damas',
      titulo: 'Texturas que celebran tu <span class="hero-highlight">estilo audaz</span>.',
      lead: 'Vestidos, sastrería suave y punto de temporada en una paleta magenta. Piezas pensadas para mezclar capas y durar más allá de la tendencia.',
      ctas: [
        { label: 'Explorar Damas', href: '#catalogo' },
        { label: 'Colección Caballeros', href: '/catalogo-caballeros' },
        { label: 'Moda Infantil', href: '/catalogo-ninos' },
      ],
    },
    caballeros: {
      kicker: 'Nueva Temporada · Caballeros',
      titulo: 'Sastrería precisa, <span class="hero-highlight">actitud contemporánea</span>.',
      lead: 'Trajes ligeros, camisas oxford y básicos de algodón en azul profundo y tonos arena. Cortes limpios para la oficina, el fin de semana y el viaje.',
      ctas: [
        { label: 'Explorar Caballeros', href: '#catalogo' },
        { label: 'Ver Damas', href: '/catalogo-de-productos' },
        { label: 'Moda Infantil', href: '/catalogo-ninos' },
      ],
    },
    ninos: {
      kicker: 'Nueva Temporada · Niños',
      titulo: 'Comodidad que acompaña <span class="hero-highlight">cada aventura</span>.',
      lead: 'Conjuntos suaves, denim elástico y calzado escolar en naranja cálido y verde menta. Tejidos que aguantan juego, lavado y crecimiento.',
      ctas: [
        { label: 'Explorar Niños', href: '#catalogo' },
        { label: 'Ver Damas', href: '/catalogo-de-productos' },
        { label: 'Ver Caballeros', href: '/catalogo-caballeros' },
      ],
    },
  };
  const SECCION_ACTUAL = location.pathname === '/catalogo-caballeros' ? 'caballeros'
    : location.pathname === '/catalogo-ninos' ? 'ninos'
    : location.pathname === '/catalogo-de-productos' ? 'damas' : null;

  // La portada cambia de protagonista: modelo para Damas, modelo para
  // Caballeros y niño para Niños. Las tres fuentes se guardan antes de
  // intercambiarlas para que el cambio se pueda repetir sin perder ninguna.
  const HERO_FOTOS = {
    mujer: { src: (document.getElementById('heroSlotA') || {}).src, alt: 'Modelo con abrigo fucsia oversized en una editorial urbana.' },
    hombre: { src: (document.getElementById('heroSlotB') || {}).src, alt: 'Modelo con blazer azul cobalto y sastrería ligera.' },
    nino: { src: (document.getElementById('heroSlotC') || {}).src, alt: 'Niño con chaqueta estampada en una calle de la ciudad.' },
  };
  const HERO_ORDEN = {
    damas: ['mujer', 'hombre', 'nino'],
    caballeros: ['hombre', 'mujer', 'nino'],
    ninos: ['nino', 'mujer', 'hombre'],
  };

  function aplicarIdentidadSeccion() {
    if (!SECCION_ACTUAL) return;
    const s = SECCIONES[SECCION_ACTUAL];
    document.documentElement.dataset.catalogo = SECCION_ACTUAL;
    const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setText('heroKicker', s.kicker);
    const title = document.getElementById('heroTitle');
    if (title) title.innerHTML = s.titulo;
    setText('heroLead', s.lead);
    s.ctas.forEach((cta, i) => {
      const link = document.querySelector(`[data-hero-cta="${i + 1}"]`);
      const label = document.getElementById(`heroCta${i + 1}Label`);
      if (label) label.textContent = cta.label;
      if (link) link.setAttribute('href', cta.href);
    });
    const orden = HERO_ORDEN[SECCION_ACTUAL];
    if (orden) {
      ['heroSlotA', 'heroSlotB', 'heroSlotC'].forEach((id, i) => {
        const img = document.getElementById(id);
        const foto = HERO_FOTOS[orden[i]];
        if (img && foto && foto.src) {
          img.src = foto.src;
          img.alt = foto.alt;
        }
      });
    }
    let tarjetaActiva = null;
    document.querySelectorAll('.cat-switch-card').forEach((card) => {
      const activa = card.dataset.cat === SECCION_ACTUAL;
      card.classList.toggle('is-active', activa);
      if (activa) {
        card.setAttribute('aria-current', 'page');
        tarjetaActiva = card;
      } else {
        card.removeAttribute('aria-current');
      }
    });
    // En teléfono el selector es una tira horizontal: si la sección activa es
    // la tercera tarjeta, hay que llevarla a la vista sin mover la página.
    const tira = document.querySelector('.cat-switch');
    if (tarjetaActiva && tira && tira.scrollWidth > tira.clientWidth + 2) {
      requestAnimationFrame(() => {
        tira.scrollLeft = tarjetaActiva.offsetLeft - tira.clientWidth / 2 + tarjetaActiva.clientWidth / 2;
      });
    }
  }
  aplicarIdentidadSeccion();

  const $ = (id) => document.getElementById(id);
  const grid = $('catalogGrid');
  const counter = $('productCounter');
  const searchInput = $('searchInput');
  const clearSearch = $('clearSearch');
  const sortBy = $('sortBy');
  const priceRange = $('priceRange');
  const priceDisplay = $('priceDisplay');

  function matches(p) {
    if (state.gender !== 'todos' && p.gender !== state.gender) return false;
    if (state.categories.length && !state.categories.includes(p.category)) return false;
    if (state.novedades && !(p.isNew || p.badge === 'Nuevo')) return false;
    if (state.ofertas && !(p.compareAt || /flash|pack/i.test(p.badge || ''))) return false;
    if (state.q) {
      const hay = `${p.name} ${p.category} ${p.sku} ${p.badge || ''}`.toLowerCase();
      if (!hay.includes(state.q)) return false;
    }
    if (state.size && !(p.sizes || []).includes(state.size)) return false;
    if (p.price > state.maxPrice) return false;
    return true;
  }
  function sorted(list) {
    const arr = [...list];
    if (state.sort === 'price-asc') arr.sort((a, b) => a.price - b.price);
    else if (state.sort === 'price-desc') arr.sort((a, b) => b.price - a.price);
    else if (state.sort === 'news') arr.sort((a, b) => (b.isNew - a.isNew) || b.id - a.id);
    else arr.sort((a, b) => (b.reviewCount - a.reviewCount) || b.rating - a.rating);
    return arr;
  }

  const discountPct = (p) => (p.compareAt ? Math.round((1 - p.price / p.compareAt) * 100) : 0);
  const badgeLabel = (p) => {
    if (p.compareAt) return `-${discountPct(p)}%`;
    return p.badge || '';
  };

  function card(p) {
    const sizesOk = (p.sizes || []).length;
    const stockOk = p.stockTotal > 0;
    const ar = window.VM.arDeSku ? window.VM.arDeSku(p.sku) : null;
    return `
    <article class="group relative flex flex-col bg-surface-container-lowest rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300" data-sku="${esc(p.sku)}">
      <a class="relative block overflow-hidden bg-surface-container aspect-[4/5]" href="/detalle-de-producto?sku=${esc(p.sku)}">
        ${p.badge || p.compareAt ? `<span class="absolute top-space-xs left-space-xs z-10 px-2 py-0.5 rounded-full ${p.compareAt ? 'bg-error text-on-error' : 'bg-primary text-on-primary'} font-label-sm text-label-sm uppercase tracking-wide shadow-sm">${esc(badgeLabel(p))}</span>` : ''}
        ${p.image
          ? `<img class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy"/>`
          : `<div class="w-full h-full flex items-center justify-center text-on-surface-variant"><span class="material-symbols-outlined text-5xl">checkroom</span></div>`}
      </a>
      <button class="like-btn absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-surface-container-lowest/90 backdrop-blur flex items-center justify-center text-on-surface-variant hover:text-primary transition-all shadow-sm" title="Guardar en deseos" type="button">
        <span class="material-symbols-outlined text-[18px]">favorite</span>
      </button>
      <div class="flex flex-col gap-1.5 p-space-md flex-1">
        <div class="flex items-center justify-between">
          <span class="font-label-sm text-label-sm uppercase tracking-wide text-on-surface-variant">${esc(p.gender === 'ninos' ? 'Niños' : p.gender.charAt(0).toUpperCase() + p.gender.slice(1))} · ${esc(p.category)}</span>
          <span class="flex items-center gap-0.5 font-label-sm text-label-sm text-on-surface-variant">
            <span class="material-symbols-outlined text-[14px] text-amber-500" style="font-variation-settings:'FILL' 1">star</span>
            <b class="text-on-surface">${p.rating}</b> (${p.reviewCount})
          </span>
        </div>
        <a class="font-headline-sm text-headline-sm text-on-surface leading-snug hover:text-primary transition-colors line-clamp-2" href="/detalle-de-producto?sku=${esc(p.sku)}">${esc(p.name)}</a>
        <div class="flex items-center gap-2 mt-auto pt-1">
          <span class="font-price-prominent text-price-prominent text-primary">${fmtMoney(p.price)}</span>
          ${p.compareAt ? `<span class="font-label-sm text-label-sm text-on-surface-variant line-through">${fmtMoney(p.compareAt)}</span>` : ''}
        </div>
        <button class="add-to-cart-btn mt-1 w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-primary/30 text-primary font-label-lg text-label-lg hover:bg-primary hover:text-on-primary transition-all ${stockOk ? '' : 'opacity-50 cursor-not-allowed'}" data-sku="${esc(p.sku)}" data-size="${esc(sizesOk ? p.sizes[0] : 'U')}" type="button" ${stockOk ? '' : 'disabled'}>
          <span class="material-symbols-outlined text-[16px]">shopping_bag</span>
          <span>${stockOk ? 'Añadir a la Bolsa' : 'Agotado'}</span>
        </button>
        ${ar ? `<a class="mt-1 w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-secondary/30 text-secondary font-label-lg text-label-lg hover:bg-secondary hover:text-on-secondary transition-all" href="/ar-vitrina.html?pieza=${esc(ar.id)}">
          <span class="material-symbols-outlined text-[16px]">view_in_ar</span>
          <span>Ver en AR</span>
        </a>` : ''}
      </div>
    </article>`;
  }

  function render() {
    const visible = sorted(state.all.filter(matches));
    grid.innerHTML = visible.length ? visible.map(card).join('') : `
      <div class="col-span-full flex flex-col items-center gap-2 py-16 text-center text-on-surface-variant">
        <span class="material-symbols-outlined text-5xl">search_off</span>
        <p class="font-headline-sm text-headline-sm text-on-surface">No encontramos prendas</p>
        <p class="font-body-sm text-body-sm">Prueba con otros filtros o palabras clave.</p>
      </div>`;
    counter.textContent = `${visible.length} prendas`;
    if (!visible.length) return;
    paintLikes();
  }

  function paintLikes() {
    // El corazón guarda el SKU en `vm_wishlist` (common.js) para que la lista de
    // deseos pueda resolverlo después contra el catálogo real.
    const wish = window.VM.wishlist;
    grid.querySelectorAll('.like-btn').forEach((btn) => {
      const icon = btn.querySelector('.material-symbols-outlined');
      const sku = btn.closest('[data-sku]') ? btn.closest('[data-sku]').dataset.sku : null;
      const marcar = (on) => {
        icon.style.fontVariationSettings = on ? "'FILL' 1" : "'FILL' 0";
        btn.classList.toggle('text-primary', on);
        btn.setAttribute('aria-pressed', String(on));
        btn.title = on ? 'Quitar de la lista de deseos' : 'Guardar en deseos';
      };
      marcar(Boolean(sku && wish && wish.has(sku)));
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!sku || !wish) return;
        const on = wish.toggle(sku);
        marcar(on);
        toast(on ? 'Guardado en deseos' : 'Quitado de la lista', 'favorite');
      });
    });
  }

  async function loadDepartments() {
    try {
      const { nav } = await api('/categories');
      const box = document.querySelector('#catalogGrid')?.closest('main');
      // contenedor del bloque Departamentos
      const span = [...document.querySelectorAll('span')].find((s) => s.textContent.trim() === 'Departamentos');
      const wrap = span && closestByTag(span, 'div');
      if (!wrap || !nav) return;
      const container = [...wrap.parentElement.children].find((el) => el !== span && el.tagName === 'DIV' || (el.children && el !== span));
      if (!container) return;
      container.innerHTML = nav.map((g) => `
        <details class="group" ${state.gender === g.gender || state.gender === 'todos' && g.gender === 'damas' ? 'open' : ''}>
          <summary class="flex items-center justify-between cursor-pointer py-1 text-on-surface font-label-md text-label-md">
            <span>${g.label} (${g.total})</span>
            <span class="material-symbols-outlined text-sm group-open:rotate-180 transition-transform">expand_more</span>
          </summary>
          <div class="pl-space-sm flex flex-col gap-1 py-1">
            ${g.categories.map((c) => `
              <label class="flex items-center gap-2 cursor-pointer hover:text-primary">
                <input type="checkbox" value="${esc(c.name)}" class="accent-primary rounded cat-check" ${state.categories.includes(c.name) ? 'checked' : ''}/>
                ${esc(c.name)} (${c.total})
              </label>`).join('')}
          </div>
        </details>`).join('');
      container.querySelectorAll('.cat-check').forEach((cb) => {
        cb.addEventListener('change', () => {
          const name = cb.value;
          if (cb.checked) state.categories.push(name);
          else state.categories = state.categories.filter((c) => c !== name);
          render();
        });
      });
    } catch { /* sin departamentos */ }
  }
  function closestByTag(start, tag) {
    let n = start;
    while (n && n.tagName !== tag.toUpperCase()) n = n.parentElement;
    return n;
  }

  // Accesos visibles a las experiencias IA justo encima de los filtros:
  // el generador de imágenes y la realidad aumentada dejan de estar
  // escondidos dentro de la tienda VR.
  function mountExperienceBand() {
    if (document.querySelector('[data-vm-exp-band]')) return;
    const anchor = document.getElementById('searchInput')?.closest('section');
    if (!anchor || !anchor.parentElement) return;
    const band = document.createElement('section');
    band.dataset.vmExpBand = '1';
    band.setAttribute('aria-label', 'Experiencias con inteligencia artificial');
    band.className = 'w-full max-w-[1200px] mx-auto px-4 mt-7';
    band.innerHTML = `
      <div class="flex items-center justify-between gap-3 mb-3">
        <h2 class="text-lg sm:text-xl font-extrabold tracking-tight">Experiencias IA</h2>
        <span class="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Pruébalo antes de comprar</span>
      </div>
      <div class="grid gap-3 md:grid-cols-2">
        <a href="/generador-de-imagenes" class="group relative overflow-hidden rounded-2xl p-5 sm:p-6 text-white shadow-sm" style="background:linear-gradient(135deg,#b60055 0%,#7a1f8f 55%,#4b41e1 100%)">
          <span class="material-symbols-outlined absolute -right-2 -bottom-3 opacity-20" style="font-size:96px" aria-hidden="true">auto_awesome</span>
          <span class="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider">Nuevo · IDM-VTON</span>
          <h3 class="mt-3 text-xl sm:text-2xl font-extrabold leading-tight">Generador de imágenes IA</h3>
          <p class="mt-1 text-sm text-white/85 max-w-sm">Súbete una foto y mira cómo te queda cualquier prenda del catálogo. Descarga el look y cómpralo.</p>
          <span class="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-white text-[#b60055] px-4 py-2 text-xs font-extrabold group-hover:gap-2.5 transition-all">Crear mi look <span class="material-symbols-outlined text-base" aria-hidden="true">arrow_forward</span></span>
        </a>
        <a href="/ver-en-tu-espacio" class="group relative overflow-hidden rounded-2xl p-5 sm:p-6 text-white shadow-sm" style="background:linear-gradient(135deg,#1c1b1d 0%,#33262c 55%,#4b41e1 100%)">
          <span class="material-symbols-outlined absolute -right-2 -bottom-3 opacity-20" style="font-size:96px" aria-hidden="true">view_in_ar</span>
          <span class="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider">Realidad aumentada</span>
          <h3 class="mt-3 text-xl sm:text-2xl font-extrabold leading-tight">Míralo en tu espacio</h3>
          <p class="mt-1 text-sm text-white/85 max-w-sm">Coloca bolsos, gafas, zapatos o ropa en tu mesa y habitación. Gíralos y ajústalos antes de decidir.</p>
          <span class="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-white text-[#1c1b1d] px-4 py-2 text-xs font-extrabold group-hover:gap-2.5 transition-all">Abrir AR <span class="material-symbols-outlined text-base" aria-hidden="true">arrow_forward</span></span>
        </a>
      </div>`;
    anchor.parentElement.insertBefore(band, anchor);
  }

  async function init() {
    mountExperienceBand();
    try {
      const res = await api('/products?limit=200');
      state.all = res.items;
    } catch (err) {
      toast('No se pudo cargar el catálogo: ' + err.message, 'error');
    }
    // precio máximo dinámico (al menos 150k)
    if (state.all.length) {
    const maxP = Math.max(150, ...state.all.map((p) => p.price));
      state.priceLimit = maxP;
      state.maxPrice = maxP;
      if (priceRange) { priceRange.max = maxP; priceRange.value = maxP; }
      if (priceDisplay) priceDisplay.textContent = `Hasta ${fmtMoney(maxP)}`;
    }
    render();
    await loadDepartments();
  }

  // ---------- eventos ----------
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.q = e.target.value.toLowerCase().trim();
      clearSearch && clearSearch.classList.toggle('hidden', !state.q);
      render();
    });
    clearSearch && clearSearch.addEventListener('click', () => {
      searchInput.value = '';
      state.q = '';
      clearSearch.classList.add('hidden');
      render();
    });
  }
  if (sortBy) sortBy.addEventListener('change', (e) => { state.sort = e.target.value; render(); });
  if (priceRange && priceDisplay) {
    priceRange.addEventListener('input', (e) => {
      state.maxPrice = Number(e.target.value);
      priceDisplay.textContent = `Hasta ${fmtMoney(state.maxPrice)}`;
      render();
    });
  }
  // tallas
  const SIZE_MAP = { XS: 'XS', S: 'S', M: 'M', L: 'L', XL: 'XL', XXL: 'XXL', '4-6a': '6A', '8-10a': '10A', '12-14a': '10A' };
  document.querySelectorAll('.size-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const active = chip.classList.contains('bg-primary');
      document.querySelectorAll('.size-chip').forEach((c) => {
        c.classList.remove('bg-primary', 'text-on-primary', 'shadow-sm');
        c.classList.add('bg-surface-container', 'text-on-surface');
      });
      if (active) { state.size = null; return; }
      chip.classList.remove('bg-surface-container', 'text-on-surface');
      chip.classList.add('bg-primary', 'text-on-primary', 'shadow-sm');
      state.size = SIZE_MAP[chip.textContent.trim()] || chip.textContent.trim().toUpperCase();
      render();
    });
  });
  // vista cuadrícula / lista
  const viewGrid = $('viewGrid');
  const viewList = $('viewList');
  if (viewGrid && viewList) {
    const applyView = (mode) => {
      state.view = mode;
      const isList = mode === 'list';
      grid.classList.toggle('grid-cols-1', isList);
      grid.classList.toggle('sm:grid-cols-2', !isList);
      grid.classList.toggle('xl:grid-cols-3', !isList);
      viewGrid.classList.toggle('bg-surface-container-lowest', !isList);
      viewGrid.classList.toggle('text-primary', !isList);
      viewGrid.classList.toggle('shadow-sm', !isList);
      viewList.classList.toggle('bg-surface-container-lowest', isList);
      viewList.classList.toggle('text-primary', isList);
      viewList.classList.toggle('shadow-sm', isList);
    };
    viewGrid.addEventListener('click', () => applyView('grid'));
    viewList.addEventListener('click', () => applyView('list'));
  }
  // agregar al carrito (delegación)
  grid && grid.addEventListener('click', (e) => {
    const btn = e.target.closest('.add-to-cart-btn');
    if (btn && !btn.disabled) {
      e.preventDefault();
      addToCart(btn.dataset.sku, btn.dataset.size || 'U');
    }
  });
  // botón limpiar filtros
  const reset = document.getElementById('resetFilters');
  if (reset) reset.addEventListener('click', () => {
    state.categories = []; state.size = null; state.maxPrice = state.priceLimit; state.q = '';
    if (searchInput) searchInput.value = '';
    if (clearSearch) clearSearch.classList.add('hidden');
    if (priceRange) { priceRange.value = state.priceLimit; }
    if (priceDisplay) priceDisplay.textContent = `Hasta ${fmtMoney(state.priceLimit)}`;
    document.querySelectorAll('.size-chip').forEach((c) => { c.classList.add('bg-surface-container'); c.classList.remove('bg-primary', 'text-on-primary'); });
    document.querySelectorAll('.cat-check').forEach((c) => { c.checked = false; });
    render();
  });

  // ---------- header: rutas amigables + estado de navegación ----------
  const ROUTES = {
    'catalogo-de-productos': '/catalogo-de-productos', 'catalogo-caballeros': '/catalogo-caballeros',
    'catalogo-ninos': '/catalogo-ninos', 'novedades': '/novedades', 'ofertas-flash': '/ofertas-flash',
    'detalle-de-producto': '/detalle-de-producto?sku=VM-DAM-ATELIER', 'hub-agente-ia': '/hub-agente-ia',
    'tienda-virtual-realidad': '/tienda-virtual-realidad',
    'pedidos-y-pos': '/pedidos-y-pos', 'panel-de-almacen-y-ventas': '/panel-de-almacen-y-ventas',
    'iniciar-sesion': '/iniciar-sesion', 'lista-de-deseos': '/lista-de-deseos', 'carrito-de-compras': '/carrito-de-compras',
    'perfil-de-usuario': '/perfil-de-usuario', 'seguimiento-de-pedidos': '/seguimiento-de-pedidos',
    'politica-de-devoluciones': '/politica-de-devoluciones', 'sucursales-y-tiendas': '/sucursales-y-tiendas', 'guia-de-tallas': '/guia-de-tallas',
  };
  document.querySelectorAll('a[data-path]').forEach((a) => {
    const dp = a.dataset.path;
    if (ROUTES[dp]) a.setAttribute('href', ROUTES[dp]);
  });
  // activa el nav según filtro actual
  const navLinks = document.querySelectorAll('nav a[data-path]');
  const activePath = location.pathname === '/catalogo-caballeros' ? '/catalogo-caballeros'
    : location.pathname === '/catalogo-ninos' ? '/catalogo-ninos'
    : location.pathname === '/novedades' ? '/novedades'
    : location.pathname === '/ofertas-flash' ? '/ofertas-flash' : '/catalogo-de-productos';
  navLinks.forEach((a) => {
    const matches = new URL(a.href, location.origin).pathname === activePath && !/ateli/i.test(a.href);
    a.classList.toggle('nav-activa', matches);
    a.classList.toggle('bg-primary', matches);
    a.classList.toggle('text-on-primary', matches);
    a.classList.toggle('rounded-lg', matches);
    a.classList.toggle('font-bold', matches);
    a.classList.toggle('shadow-sm', matches);
  });

  // ---------- widget de chat IA flotante ----------
  const dialog = document.getElementById('aiChatDialog');
  const input = document.getElementById('aiChatInput');
  const sendBtn = document.getElementById('sendAiMessage');
  if (dialog && input) {
    const body = dialog.querySelector('.flex.flex-col') || dialog;
    const messagesEl = body.querySelector('#aiChatMessages') || body;
    // crear área de mensajes si no existe
    let area = document.getElementById('aiChatMessages');
    if (!area) {
      area = document.createElement('div');
      area.id = 'aiChatMessages';
      area.style.cssText = 'max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:8px';
      const contentBox = [...dialog.querySelectorAll('div')].find((d) => /Hola! Soy/i.test(d.textContent) && d.querySelector) || null;
      if (contentBox) {
        const wrapper = closestByTag(contentBox, 'div');
        if (wrapper && wrapper.parentElement) {
          wrapper.style.display = 'none';
          wrapper.parentElement.insertBefore(area, wrapper.nextSibling);
        }
      } else {
        dialog.appendChild(area);
      }
      appendMsg('assistant', '¡Hola! Soy Aria, tu estilista VivaModa ✨ ¿Qué evento o estilo tienes en mente para deslumbrar hoy?');
    }
    function appendMsg(role, text) {
      const row = document.createElement('div');
      row.style.cssText = `align-self:${role === 'user' ? 'flex-end' : 'flex-start'};max-width:85%;padding:8px 12px;border-radius:14px;font:400 13px/1.45 "Plus Jakarta Sans",sans-serif;${role === 'user' ? 'background:#b60055;color:#fff;border-bottom-right-radius:4px' : 'background:#f0edf0;color:#1c1b1d;border-bottom-left-radius:4px'}`;
      row.textContent = text.replace(/\*\*/g, '');
      area.appendChild(row);
      area.scrollTop = area.scrollHeight;
      return row;
    }
    async function send() {
      const msg = input.value.trim();
      if (!msg) return;
      appendMsg('user', msg);
      input.value = '';
      const row = appendMsg('assistant', '');
      row.innerHTML = aiTypingHtml();
      try {
        const res = await aiChat({
          message: msg,
          productContext: location.search ? new URLSearchParams(location.search).get('sku') : null,
          onDelta: (t, total) => { row.textContent = String(total).replace(/\*\*/g, ''); area.scrollTop = area.scrollHeight; },
        });
        row.textContent = String(res.reply || row.textContent).replace(/\*\*/g, '');
        if (res.learned?.length || res.sources?.length) row.insertAdjacentHTML('afterend', aiExtrasHtml(res));
        if (res.suggestions && res.suggestions.length) {
          res.suggestions.forEach((p) => {
            const chip = document.createElement('a');
            chip.setAttribute('href', `/detalle-de-producto?sku=${encodeURIComponent(p.sku)}`);
            chip.setAttribute('data-vm-sku', p.sku);
            if (p.reason) chip.title = `Sugerida porque ${p.reason}`;
            chip.textContent = `${p.name} · ${fmtMoney(p.price)}`;
            chip.style.cssText = 'align-self:flex-start;padding:6px 10px;border-radius:10px;border:1px solid #e5c0c9;color:#8f0041;font:600 12px "Plus Jakarta Sans";text-decoration:none;background:#fff';
            area.appendChild(chip);
          });
        }
        const meta = document.createElement('div');
        meta.style.cssText = 'align-self:flex-end;font:600 10px/1 "Plus Jakarta Sans",sans-serif;color:#059669;background:#05966914;border:1px solid #05966933;border-radius:8px;padding:3px 7px;display:inline-flex;align-items:center;gap:3px';
        meta.innerHTML = modelChipHtml(res);
        area.appendChild(meta);
      } catch (err) {
        area.lastChild.remove();
        appendMsg('assistant', 'Ups, no pude responder: ' + err.message);
      }
    }
    sendBtn && sendBtn.addEventListener('click', send);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
    document.querySelectorAll('.chat-prompt-pill').forEach((pill) => {
      pill.addEventListener('click', () => { input.value = pill.textContent.trim(); send(); });
    });
  }

  // ---------- identidad / badge ----------
  refreshCartBadge();
  const user = getUser();
  if (user) window.VM.refreshMe().then((u) => paintUserChip(u));
  document.addEventListener('vm:auth', () => { paintUserChip(getUser()); refreshCartBadge(); });

  init();
})();

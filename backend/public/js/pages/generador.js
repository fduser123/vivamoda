/* ============================================================
   GENERADOR DE IMÁGENES IA · /generador-de-imagenes
   ------------------------------------------------------------
   Estudio ligero sobre POST /api/ai/tryon (IDM-VTON): el usuario
   elige una prenda real del catálogo y sube una foto; la API
   devuelve una vista previa como data URL.

   - La foto se comprime en el navegador (máx. ~450 KB) y no se
     guarda: solo viaja para la inferencia.
   - La prenda se envía con SKU e imagen de catálogo; el backend
     resuelve la imagen aunque la URL sea relativa.
   ============================================================ */
(function () {
  'use strict';

  const { api, fmtMoney, esc, toast } = window.VM || {};
  const $ = (id) => document.getElementById(id);
  const MAX_CHARS = 580000; // mismo tope que el backend (~512 KB)

  const state = { products: [], selected: null, photo: null, busy: false, query: '' };
  const money = (n) => (fmtMoney ? fmtMoney(n) : '$' + Number(n || 0).toFixed(2));

  function setError(message) {
    const el = $('genError');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('hidden', !message);
  }

  function setStatus(message) {
    const el = $('genStatus');
    if (el) el.textContent = message || '';
  }

  function updateButton() {
    const btn = $('genGenerate');
    const label = $('genGenerateLabel');
    if (!btn) return;
    btn.disabled = state.busy || !state.selected || !state.photo;
    if (label) label.textContent = state.busy ? 'Generando vista previa…' : 'Generar vista previa';
  }

  function updateLinks() {
    const sku = state.selected?.sku || '';
    const ar = $('genArLink');
    const buy = $('genBuyLink');
    if (ar) ar.href = '/ver-en-tu-espacio' + (sku ? `?sku=${encodeURIComponent(sku)}` : '');
    if (buy) {
      buy.href = '/detalle-de-producto' + (sku ? `?sku=${encodeURIComponent(sku)}` : '');
      buy.classList.toggle('hidden', !sku);
    }
  }

  function selectedLabel() {
    const el = $('genSelected');
    if (!el) return;
    if (!state.selected) {
      el.textContent = 'Elige una prenda para continuar.';
      return;
    }
    el.innerHTML = `Prenda elegida: <b>${esc(state.selected.name)}</b> · ${esc(state.selected.category || '')} · ${money(state.selected.price)}`;
  }

  function filtered() {
    const q = state.query.trim().toLowerCase();
    if (!q) return state.products;
    return state.products.filter((p) => `${p.name} ${p.category || ''} ${p.sku}`.toLowerCase().includes(q));
  }

  function renderProducts() {
    const box = $('genProducts');
    if (!box) return;
    const list = filtered().slice(0, 40);
    if (!list.length) {
      box.innerHTML = '<p class="text-sm text-on-surface-variant p-2 col-span-full">No encontré prendas con ese nombre. Prueba otra búsqueda.</p>';
      return;
    }
    box.innerHTML = list.map((p) => {
      const active = state.selected?.sku === p.sku;
      return `
      <button type="button" data-sku="${esc(p.sku)}" class="flex items-center gap-3 w-full text-left rounded-xl border p-2 transition-colors ${active ? 'border-primary bg-primary/5 shadow-sm' : 'border-outline-variant hover:border-primary/60 bg-surface-container-lowest'}">
        <img src="${esc(p.image || '')}" alt="" class="w-12 h-16 rounded-lg object-cover bg-surface-container shrink-0" loading="lazy"/>
        <span class="min-w-0 flex-1">
          <span class="block text-xs font-bold leading-snug line-clamp-2">${esc(p.name)}</span>
          <span class="block text-[10px] uppercase tracking-wide text-on-surface-variant truncate">${esc(p.category || 'VivaModa')} · ${esc(p.sku)}</span>
          <span class="block text-sm font-extrabold text-primary mt-0.5">${money(p.price)}</span>
        </span>
        ${active ? '<span class="material-symbols-outlined text-primary text-lg shrink-0" aria-hidden="true">check_circle</span>' : ''}
      </button>`;
    }).join('');
  }

  function selectProduct(sku) {
    const product = state.products.find((p) => p.sku === sku);
    if (!product) return;
    state.selected = product;
    renderProducts();
    selectedLabel();
    updateLinks();
    updateButton();
  }

  // ── Foto: compresión en el navegador ─────────────────────
  function compressPhoto(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No pude leer la foto'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Formato de imagen no soportado'));
        img.onload = () => {
          const max = 960;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          let quality = 0.86;
          let out = canvas.toDataURL('image/jpeg', quality);
          while (out.length > MAX_CHARS && quality > 0.35) {
            quality -= 0.1;
            out = canvas.toDataURL('image/jpeg', quality);
          }
          if (out.length > MAX_CHARS) return reject(new Error('La foto sigue siendo muy grande; prueba con otra'));
          resolve(out);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function onFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Selecciona una imagen JPG, PNG o WebP.');
      return;
    }
    setError('');
    try {
      state.photo = await compressPhoto(file);
      const preview = $('genPhotoPreview');
      if (preview) preview.src = state.photo;
      $('genPhotoWrap')?.classList.remove('hidden');
      $('genDrop')?.classList.add('hidden');
      setStatus('Foto lista. Pulsa «Generar vista previa».');
      updateButton();
    } catch (err) {
      setError(err.message || 'No pude procesar la foto.');
    }
  }

  // ── Generación ───────────────────────────────────────────
  async function generate() {
    if (state.busy) return;
    if (!state.selected) {
      setError('Elige una prenda del catálogo.');
      return;
    }
    if (!state.photo) {
      setError('Sube una foto tuya para generar la vista previa.');
      return;
    }
    setError('');
    setStatus('');
    state.busy = true;
    updateButton();
    $('genEmpty')?.classList.add('hidden');
    $('genResultWrap')?.classList.add('hidden');
    $('genLoading')?.classList.remove('hidden');

    try {
      const res = await api('/ai/tryon', {
        method: 'POST',
        body: {
          image: state.photo,
          garment: {
            name: state.selected.name,
            sku: state.selected.sku,
            category: state.selected.category || '',
            image: state.selected.image || '',
            description: '',
          },
        },
      });
      if (!res || !res.ok || !res.image) throw new Error((res && res.error) || 'La IA no pudo generar la vista previa');

      const img = $('genResult');
      if (img) img.src = res.image;
      const download = $('genDownload');
      if (download) {
        download.href = res.image;
        download.download = `vivamoda-${state.selected.sku || 'look'}.png`;
      }
      $('genResultWrap')?.classList.remove('hidden');
      setStatus(`Listo en ${((res.latencyMs || 0) / 1000).toFixed(1)} s · ${res.engine || 'IDM-VTON'}`);
      toast('Vista previa generada', 'check_circle');
    } catch (err) {
      setError(err.message || 'No se pudo generar la vista previa. Inténtalo de nuevo.');
      $('genEmpty')?.classList.remove('hidden');
    } finally {
      state.busy = false;
      $('genLoading')?.classList.add('hidden');
      updateButton();
    }
  }

  // ── Datos iniciales ──────────────────────────────────────
  async function init() {
    try {
      const { items } = await api('/products?limit=500', { auth: false });
      state.products = (items || []).filter((p) => Number(p.stockTotal) > 0);
      const sku = new URLSearchParams(location.search).get('sku');
      state.selected = state.products.find((p) => p.sku === sku) || state.products[0] || null;
      renderProducts();
      selectedLabel();
      updateLinks();
      updateButton();
    } catch (err) {
      setError('No pude cargar el catálogo: ' + (err.message || 'error de red'));
      const box = $('genProducts');
      if (box) box.innerHTML = '<p class="text-sm text-on-surface-variant p-2">Catálogo no disponible.</p>';
    }
  }

  // ── Eventos ──────────────────────────────────────────────
  $('genProducts')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sku]');
    if (btn) selectProduct(btn.dataset.sku);
  });

  $('genSearch')?.addEventListener('input', (e) => {
    state.query = e.target.value || '';
    renderProducts();
  });

  $('genFile')?.addEventListener('change', (e) => onFile(e.target.files && e.target.files[0]));
  $('genChangePhoto')?.addEventListener('click', () => $('genFile')?.click());
  $('genGenerate')?.addEventListener('click', generate);

  const drop = $('genDrop');
  if (drop) {
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.add('border-primary', 'bg-primary/5');
    }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.remove('border-primary', 'bg-primary/5');
    }));
    drop.addEventListener('drop', (e) => onFile(e.dataTransfer?.files?.[0]));
  }

  init();
})();

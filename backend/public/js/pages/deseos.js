/* Lista de deseos: SKU guardados en el navegador × catálogo real */
(function () {
  const { api, esc, fmtMoney, toast, addToCart, wishlist, arDeSku } = window.VM;

  const panel = document.getElementById('wishPanel');
  const meta = document.getElementById('wishMeta');
  const suggest = document.getElementById('wishSuggest');
  if (!panel || !meta) return;

  let catalog = null;

  function setMeta(n) {
    meta.innerHTML = `<b>${n}</b>${n === 1 ? 'prenda guardada' : 'prendas guardadas'}`;
  }

  async function loadCatalog() {
    if (catalog) return catalog;
    const { items } = await api('/products?limit=500');
    catalog = Array.isArray(items) ? items : [];
    return catalog;
  }

  function emptyState() {
    return `<div class="vm-empty">
      <span class="material-symbols-outlined">favorite_border</span>
      <b>Tu lista está vacía</b>
      <p>Guarda prendas con el corazón desde el catálogo o desde la ficha de producto. Se quedan aquí hasta que decidas añadirlas a la bolsa.</p>
      <a class="vm-btn" href="/catalogo-de-productos" style="margin-top:6px">Explorar el catálogo</a>
    </div>`;
  }

  function row(p) {
    const sizes = (p.sizes || []).filter(Boolean);
    const stock = Number(p.stockTotal || 0) > 0;
    const options = sizes.length
      ? sizes.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')
      : '<option value="U">Única</option>';
    return `<div class="vm-line" data-sku="${esc(p.sku)}">
      <a href="/detalle-de-producto?sku=${encodeURIComponent(p.sku)}" tabindex="-1" aria-hidden="true">
        ${p.image
          ? `<img class="vm-thumb" src="${esc(p.image)}" alt="" loading="lazy"/>`
          : `<span class="vm-thumb" style="display:grid;place-items:center"><span class="material-symbols-outlined">checkroom</span></span>`}
      </a>
      <div class="vm-line__body">
        <a class="vm-line__name" href="/detalle-de-producto?sku=${encodeURIComponent(p.sku)}">${esc(p.name)}</a>
        <span class="vm-line__meta">${esc(p.category || '')}${stock ? '' : ' · agotado por ahora'}</span>
        <span class="vm-line__price">${fmtMoney(p.price)}</span>
      </div>
      <div class="vm-line__acts">
        <select class="vm-select" data-size aria-label="Talla de ${esc(p.name)}" ${stock ? '' : 'disabled'}>${options}</select>
        <button class="vm-btn vm-btn--icon" type="button" data-add ${stock ? '' : 'disabled'}>
          <span class="material-symbols-outlined">shopping_bag</span> ${stock ? 'Añadir' : 'Agotado'}
        </button>
        <button class="vm-btn vm-btn--quiet" type="button" data-remove aria-label="Quitar ${esc(p.name)} de la lista">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>
    </div>`;
  }

  function goneRow(sku) {
    return `<div class="vm-line" data-sku="${esc(sku)}">
      <span class="vm-thumb" style="display:grid;place-items:center"><span class="material-symbols-outlined">hide_image</span></span>
      <div class="vm-line__body">
        <span class="vm-line__name">${esc(sku)}</span>
        <span class="vm-line__meta">Esta referencia ya no está en el catálogo.</span>
      </div>
      <div class="vm-line__acts">
        <button class="vm-btn vm-btn--quiet" type="button" data-remove aria-label="Quitar ${esc(sku)} de la lista">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>
    </div>`;
  }

  function tile(p) {
    const saved = wishlist.has(p.sku);
    const ar = arDeSku ? arDeSku(p.sku) : null;
    return `<div class="vm-tile">
      <a href="/detalle-de-producto?sku=${encodeURIComponent(p.sku)}" aria-label="${esc(p.name)}">
        ${p.image
          ? `<img src="${esc(p.image)}" alt="" loading="lazy"/>`
          : `<span class="vm-tile__ph" style="aspect-ratio:3/4;border-radius:12px"><span class="material-symbols-outlined">checkroom</span></span>`}
      </a>
      <a href="/detalle-de-producto?sku=${encodeURIComponent(p.sku)}" style="text-decoration:none"><b>${esc(p.name)}</b></a>
      <span>${fmtMoney(p.price)}</span>
      <div class="vm-btnrow" style="gap:6px">
        <button class="vm-btn vm-btn--ghost vm-btn--icon" type="button" data-save="${esc(p.sku)}">
          <span class="material-symbols-outlined" style="font-variation-settings:'FILL' ${saved ? 1 : 0}">favorite</span>
          ${saved ? 'Guardada' : 'Guardar'}
        </button>
        ${ar ? `<a class="vm-btn vm-btn--quiet vm-btn--icon" href="/ar-vitrina.html?pieza=${esc(ar.id)}"><span class="material-symbols-outlined">view_in_ar</span> AR</a>` : ''}
      </div>
    </div>`;
  }

  async function renderSuggest() {
    if (!suggest) return;
    try {
      const { items } = await api('/products?limit=24');
      const saved = new Set(wishlist.get());
      const picks = (items || [])
        .filter((p) => !saved.has(p.sku))
        .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || Number(b.rating) - Number(a.rating))
        .slice(0, 4);
      suggest.innerHTML = picks.length
        ? picks.map(tile).join('')
        : '<p class="vm-note" style="margin:0">No hay más prendas para sugerir ahora mismo.</p>';
    } catch {
      suggest.innerHTML = '<p class="vm-note" style="margin:0">No pudimos cargar sugerencias del catálogo.</p>';
    }
  }

  async function render() {
    const skus = wishlist.get();
    setMeta(skus.length);
    if (!skus.length) {
      panel.innerHTML = emptyState();
      renderSuggest();
      return;
    }
    try {
      const items = await loadCatalog();
      const bySku = new Map(items.map((p) => [p.sku, p]));
      const html = skus.map((sku) => (bySku.has(sku) ? row(bySku.get(sku)) : goneRow(sku))).join('');
      panel.innerHTML = html;
    } catch {
      panel.innerHTML = `<div class="vm-empty">
        <span class="material-symbols-outlined">cloud_off</span>
        <b>No pudimos leer el catálogo</b>
        <p>Tu lista sigue guardada. Vuelve a intentarlo en un momento.</p>
        <button class="vm-btn vm-btn--ghost" type="button" id="wishRetry">Reintentar</button>
      </div>`;
      const retry = document.getElementById('wishRetry');
      if (retry) retry.addEventListener('click', render);
    }
    renderSuggest();
  }

  panel.addEventListener('click', async (e) => {
    const line = e.target.closest('[data-sku]');
    if (!line) return;
    const sku = line.dataset.sku;

    const remove = e.target.closest('[data-remove]');
    if (remove) {
      wishlist.remove(sku);
      toast('Quitado de tu lista', 'favorite_border');
      render();
      return;
    }

    const add = e.target.closest('[data-add]');
    if (add) {
      const select = line.querySelector('[data-size]');
      const size = select ? select.value : 'U';
      add.setAttribute('disabled', '');
      const ok = await addToCart(sku, size, 1);
      if (!ok) add.removeAttribute('disabled');
    }
  });

  if (suggest) {
    suggest.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-save]');
      if (!btn) return;
      const sku = btn.dataset.save;
      const saved = wishlist.toggle(sku);
      toast(saved ? 'Guardado en tu lista' : 'Quitado de tu lista', 'favorite');
      render();
    });
  }

  render();
})();

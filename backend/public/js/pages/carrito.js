/* ============================================================
   BOLSA DE COMPRA · /carrito-de-compras
   ------------------------------------------------------------
   Dos modos en la misma vista:
     · Invitado → líneas en localStorage (`vm_cart_guest`), sin API.
     · Cliente  → /api/cart (tallas, stock y precios reales).

   Al iniciar sesión, lo que había en la bolsa de invitado se vuelca
   al carrito persistente y se vacía el local. El checkout usa
   POST /api/orders, que valida stock, descuenta inventario y crea el
   pedido en una transacción; el IVA (19 %) y el total se calculan
   igual que en el backend para que el resumen no mienta.
   ============================================================ */
(function () {
  'use strict';

  const { api, fmtUSD, fmtMoney, esc, toast, getUser, guestCart, updateCartBadge, refreshCartBadge } = window.VM;
  const $ = (id) => document.getElementById(id);
  const FREE_SHIPPING = 49.99;   // envío express gratis desde este subtotal
  const TAX_RATE = 0.19;         // mismo IVA que routes/orders.js
  const MAX_QTY = 50;

  const state = {
    lines: [],
    guest: false,
    user: getUser(),
    count: 0,
    subtotal: 0,
    loading: true,
    lastOrder: null,
  };

  const money = (n) => fmtMoney(Number(n || 0), true);
  const keyOf = (sku, size) => `${sku}|${size || 'U'}`;

  /** Cabecera: sustituye "Iniciar Sesión" por el nombre de la cuenta. */
  function paintSessionChip() {
    const chip = document.querySelector('a[data-path="perfil-de-usuario"]');
    if (!chip || !state.user) return;
    const name = state.user.fullName || state.user.email || 'Mi cuenta';
    const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    chip.setAttribute('href', '/perfil-de-usuario');
    chip.setAttribute('title', name);
    chip.innerHTML = `<span class="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center text-[10px] font-extrabold" aria-hidden="true">${esc(initials)}</span>
      <span class="hidden md:block max-w-[120px] truncate">${esc(name)}</span>`;
  }

  // ── Bolsa de invitado ────────────────────────────────────
  /** Une líneas repetidas del localStorage (mismo SKU + talla). */
  function normalizeGuest() {
    const merged = new Map();
    for (const raw of guestCart.get()) {
      if (!raw || !raw.sku) continue;
      const size = raw.size || 'U';
      const key = keyOf(raw.sku, size);
      const qty = Math.max(1, Math.min(MAX_QTY, Math.floor(Number(raw.qty) || 1)));
      const prev = merged.get(key);
      if (prev) prev.qty = Math.min(MAX_QTY, prev.qty + qty);
      else merged.set(key, { sku: raw.sku, size, qty });
    }
    const lines = [...merged.values()];
    guestCart.set(lines);
    return lines;
  }

  /** Vuelca la bolsa de invitado al carrito del servidor tras iniciar sesión. */
  async function mergeGuestIntoServer() {
    if (!state.user) return;
    const lines = normalizeGuest();
    if (!lines.length) return;
    let moved = 0;
    for (const line of lines) {
      try {
        await api('/cart/items', { method: 'POST', body: line });
        moved += 1;
      } catch (err) {
        // Talla agotada o producto retirado: se conserva en la bolsa local.
        console.warn('[carrito] no se pudo mover', line.sku, line.size, err.message);
      }
    }
    if (moved === lines.length) guestCart.clear();
    updateCartBadge();
    if (moved) toast('Bolsa de invitado guardada en tu cuenta', 'check_circle');
  }

  // ── Carga ────────────────────────────────────────────────
  async function loadGuestCart() {
    const lines = normalizeGuest();
    if (!lines.length) return applyLines([], true);
    let catalog = [];
    try {
      const { items } = await api('/products?limit=500', { auth: false });
      catalog = items || [];
    } catch (err) {
      console.warn('[carrito] catálogo no disponible', err.message);
    }
    const bySku = new Map(catalog.map((p) => [p.sku, p]));
    const mapped = lines.map((l) => {
      const p = bySku.get(l.sku);
      const stock = p ? Number(p.stockBySize?.[l.size] ?? p.stockTotal ?? 0) : 0;
      return {
        key: keyOf(l.sku, l.size),
        guest: true,
        sku: l.sku,
        size: l.size,
        qty: l.qty,
        name: p?.name || 'Prenda no disponible',
        image: p?.image || '',
        category: p?.category || '',
        unitPrice: Number(p?.price || 0),
        compareAt: p?.compareAt ? Number(p.compareAt) : null,
        stock,
        available: Boolean(p) && stock > 0,
      };
    });
    applyLines(mapped, true);
  }

  function applyServerCart(cart) {
    const mapped = (cart.items || []).map((i) => ({
      key: `s${i.id}`,
      id: i.id,
      guest: false,
      sku: i.product.sku,
      size: i.size || 'U',
      qty: i.qty,
      name: i.product.name,
      image: i.product.image,
      category: i.product.category,
      unitPrice: Number(i.product.price),
      compareAt: i.product.compareAt,
      stock: Number(i.stockTotal || 0),
      available: Boolean(i.available),
    }));
    applyLines(mapped, false);
    updateCartBadge(Number(cart.count) || 0);
  }

  function applyLines(lines, guest) {
    state.lines = lines;
    state.guest = guest;
    state.count = lines.reduce((s, l) => s + l.qty, 0);
    // Igual que POST /api/orders: subtotal global redondeado, IVA sobre ese subtotal.
    state.subtotal = Math.round(lines.reduce((s, l) => s + l.unitPrice * l.qty, 0));
    state.loading = false;
    render();
  }

  // ── Render ───────────────────────────────────────────────
  function render() {
    const { lines, count, subtotal } = state;
    const empty = !lines.length;

    $('cartLoading')?.classList.add('hidden');
    $('cartContent')?.classList.toggle('hidden', empty || Boolean(state.lastOrder));
    $('cartEmpty')?.classList.toggle('hidden', !empty || Boolean(state.lastOrder));
    $('cartCount') && ($('cartCount').textContent = String(count));
    $('cartTitleCount') && ($('cartTitleCount').textContent = count ? `(${count} ${count === 1 ? 'prenda' : 'prendas'})` : '');
    document.title = count ? `Bolsa (${count}) · VivaModa` : 'Tu bolsa · VivaModa';

    const badge = document.querySelector('a[href="/carrito-de-compras"] .rounded-full');
    if (badge && state.guest) badge.textContent = String(count);

    $('guestBanner')?.classList.toggle('hidden', !state.guest || empty);
    $('sessionNote')?.classList.toggle('hidden', state.guest || empty);
    if ($('sessionNote') && !state.guest) {
      $('sessionNote').textContent = `Sesión: ${state.user?.fullName || state.user?.email || ''}`;
    }
    $('mobileBar')?.classList.toggle('hidden', empty || Boolean(state.lastOrder));

    renderItems();
    renderSummary(subtotal);
  }

  function renderItems() {
    const box = $('cartItems');
    if (!box) return;
    box.innerHTML = state.lines.map((l) => {
      const lowStock = l.available && l.qty > l.stock;
      const lineTotal = l.unitPrice * l.qty;
      return `
      <article class="flex gap-4 py-5 border-b border-outline-variant/60 last:border-0" data-key="${esc(l.key)}">
        <a href="/detalle-de-producto?sku=${encodeURIComponent(l.sku)}" class="w-24 h-32 sm:w-28 sm:h-36 shrink-0 rounded-xl overflow-hidden bg-surface-container flex items-center justify-center" aria-label="Ver ${esc(l.name)}">
          ${l.image
            ? `<img src="${esc(l.image)}" alt="${esc(l.name)}" class="w-full h-full object-cover" loading="lazy"/>`
            : '<span class="material-symbols-outlined text-on-surface-variant text-3xl" aria-hidden="true">checkroom</span>'}
        </a>
        <div class="flex-1 min-w-0 flex flex-col gap-1">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-[11px] uppercase tracking-wider font-bold text-on-surface-variant">${esc(l.category || 'VivaModa')}</p>
              <a href="/detalle-de-producto?sku=${encodeURIComponent(l.sku)}" class="block font-bold leading-snug hover:text-primary transition-colors truncate">${esc(l.name)}</a>
              <p class="text-sm text-on-surface-variant mt-0.5">Talla <b class="text-on-surface">${esc(l.size)}</b> · <span class="text-xs">${esc(l.sku)}</span></p>
            </div>
            <button type="button" data-act="remove" class="w-8 h-8 shrink-0 rounded-full hover:bg-error-container hover:text-error flex items-center justify-center text-on-surface-variant transition-colors" aria-label="Quitar ${esc(l.name)} de la bolsa" title="Quitar">
              <span class="material-symbols-outlined text-lg" aria-hidden="true">close</span>
            </button>
          </div>

          ${!l.available
            ? '<p class="text-xs font-semibold" style="color:#ba1a1a">Sin stock ahora mismo · quítala para continuar</p>'
            : lowStock
              ? `<p class="text-xs font-semibold" style="color:#9c3f00">Solo quedan ${l.stock} en tienda</p>`
              : ''}

          <div class="mt-auto pt-2 flex items-end justify-between gap-3">
            <div class="inline-flex items-center rounded-full border border-outline-variant bg-surface-container-lowest" role="group" aria-label="Cantidad de ${esc(l.name)}">
              <button type="button" data-act="dec" class="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-primary disabled:opacity-40" ${l.qty <= 1 ? 'disabled' : ''} aria-label="Quitar una unidad">
                <span class="material-symbols-outlined text-base" aria-hidden="true">remove</span>
              </button>
              <span class="w-8 text-center text-sm font-bold tabular-nums" aria-live="polite">${l.qty}</span>
              <button type="button" data-act="inc" class="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-primary disabled:opacity-40" ${l.qty >= MAX_QTY ? 'disabled' : ''} aria-label="Añadir una unidad">
                <span class="material-symbols-outlined text-base" aria-hidden="true">add</span>
              </button>
            </div>
            <div class="text-right">
              ${l.compareAt && l.compareAt > l.unitPrice ? `<span class="block text-xs text-on-surface-variant line-through">${money(l.compareAt * l.qty)}</span>` : ''}
              <span class="font-extrabold text-primary">${money(lineTotal)}</span>
            </div>
          </div>
        </div>
      </article>`;
    }).join('');
  }

  function renderSummary(subtotal) {
    const tax = Math.round(subtotal * TAX_RATE);
    const total = subtotal + tax;
    const falta = Math.max(0, FREE_SHIPPING - subtotal);
    const pct = Math.min(100, Math.round((subtotal / FREE_SHIPPING) * 100));

    if ($('sumSubtotal')) $('sumSubtotal').textContent = money(subtotal);
    if ($('sumTax')) $('sumTax').textContent = money(tax);
    if ($('sumTotal')) $('sumTotal').textContent = money(total);
    if ($('sumItems')) $('sumItems').textContent = `${state.count} ${state.count === 1 ? 'prenda' : 'prendas'}`;
    if ($('sumTotalMobile')) $('sumTotalMobile').textContent = money(total);
    if ($('coTotal')) $('coTotal').textContent = money(total);

    // Aviso de conversión: los pedidos se guardan en USD, la vista puede ir en S/ o €.
    const fx = window.VM.currency;
    const local = fx.current() !== 'USD';
    const fxNote = $('fxNote');
    if (fxNote) {
      fxNote.classList.toggle('hidden', !local);
      if (local) {
        const info = fx.info();
        fxNote.innerHTML = `Mostrando precios en <b>${esc(info.symbol.trim())} (${esc(info.code)})</b> · 1 USD = ${esc(info.symbol.trim())} ${info.rate}. El pedido se registra en USD por ${fmtUSD(total)}.`;
      }
    }

    if ($('shippingText')) {
      $('shippingText').innerHTML = falta > 0
        ? `Te faltan <b>${money(falta)}</b> para el envío express gratis`
        : '<b>Envío express gratis</b> incluido en tu pedido';
    }
    const bar = $('shippingBar');
    if (bar) {
      bar.style.width = `${pct}%`;
      bar.style.background = falta > 0 ? '#4b41e1' : '#1b6c3a';
    }

    const bloqueada = state.lines.some((l) => !l.available || l.qty > l.stock);
    const btn = $('checkoutBtn');
    if (btn) {
      btn.disabled = !state.lines.length || bloqueada;
      btn.classList.toggle('opacity-50', btn.disabled);
      btn.classList.toggle('cursor-not-allowed', btn.disabled);
      const label = $('checkoutLabel');
      if (label) label.textContent = state.guest ? 'Inicia sesión para pagar' : 'Finalizar compra';
    }
    const aviso = $('summaryWarning');
    if (aviso) {
      aviso.classList.toggle('hidden', !bloqueada);
      aviso.textContent = bloqueada ? 'Hay una prenda sin stock suficiente. Ajusta la bolsa para continuar.' : '';
    }
  }

  // ── Cambios de cantidad / eliminación ────────────────────
  async function updateQty(line, qty) {
    const next = Math.max(1, Math.min(MAX_QTY, Math.floor(qty)));
    if (!line || next === line.qty) return;
    try {
      if (line.guest) {
        const lines = normalizeGuest().map((l) => (keyOf(l.sku, l.size) === line.key ? { ...l, qty: next } : l));
        guestCart.set(lines);
        await loadGuestCart();
      } else {
        const cart = await api(`/cart/items/${line.id}`, { method: 'PATCH', body: { qty: next } });
        applyServerCart(cart);
        toast('Cantidad actualizada', 'check_circle');
      }
    } catch (err) {
      toast(err.message || 'No se pudo actualizar la cantidad', 'error');
    }
  }

  async function removeLine(line) {
    if (!line) return;
    try {
      if (line.guest) {
        const lines = normalizeGuest().filter((l) => keyOf(l.sku, l.size) !== line.key);
        guestCart.set(lines);
        await loadGuestCart();
      } else {
        const cart = await api(`/cart/items/${line.id}`, { method: 'DELETE' });
        applyServerCart(cart);
      }
      toast('Prenda quitada de la bolsa', 'delete');
    } catch (err) {
      toast(err.message || 'No se pudo quitar la prenda', 'error');
    }
  }

  // ── Checkout ─────────────────────────────────────────────
  function openCheckout() {
    if (!state.lines.length) return;
    if (state.guest || !state.user) {
      // Al volver del login, mergeGuestIntoServer() recupera la bolsa local.
      location.href = `/iniciar-sesion?next=${encodeURIComponent('/carrito-de-compras')}`;
      return;
    }
    $('coName').value = state.user.fullName || '';
    $('coError').textContent = '';
    $('coError').classList.add('hidden');
    const modal = $('checkoutModal');
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('coAddress')?.focus(), 30);
  }

  function closeCheckout() {
    const modal = $('checkoutModal');
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  function showError(msg) {
    const box = $('coError');
    if (!box) return;
    box.textContent = msg;
    box.classList.remove('hidden');
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function submitOrder(form) {
    const address = form.address.value.trim();
    const city = form.city.value.trim();
    const phone = form.phone.value.trim();
    const paymentMethod = form.payment.value;
    const notes = form.notes.value.trim();

    if (address.length < 6) return showError('Escribe una dirección de entrega válida.');
    if (!city) return showError('Indica la ciudad de entrega.');
    if (!/^[+\d][\d\s-]{6,}$/.test(phone)) return showError('Escribe un teléfono de contacto válido.');

    const btn = $('coSubmit');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Creando pedido…';
    $('coError').classList.add('hidden');

    try {
      const res = await api('/orders', {
        method: 'POST',
        body: { address, city, phone, paymentMethod, notes: notes || undefined },
      });
      state.lastOrder = res.order;
      guestCart.clear();
      updateCartBadge(0);
      closeCheckout();
      showConfirmation(res.order);
      toast(`Pedido ${res.order?.orderNo || ''} confirmado`, 'check_circle');
    } catch (err) {
      showError(err.message || 'No se pudo crear el pedido.');
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  function showConfirmation(order) {
    if (!order) return;
    const units = (order.items || []).reduce((s, i) => s + i.qty, 0);
    $('cartContent')?.classList.add('hidden');
    $('cartEmpty')?.classList.add('hidden');
    $('mobileBar')?.classList.add('hidden');
    const box = $('cartConfirm');
    box.classList.remove('hidden');
    $('confirmOrderNo').textContent = order.orderNo || '—';
    $('confirmTotal').textContent = money(order.total);
    $('confirmStatus').textContent = order.statusLabel || order.status || 'En preparación';
    $('confirmItems').textContent = `${units} ${units === 1 ? 'prenda' : 'prendas'}`;
    $('confirmAddress').textContent = [order.address, order.city].filter(Boolean).join(' · ');
    const fxNote = window.VM.currency.current() !== 'USD'
      ? ` Pedido registrado en USD (${fmtUSD(order.total)}).`
      : '';
    $('confirmMessage').textContent = `Pedido ${order.orderNo || ''} creado. Pago pendiente de confirmación (demo).${fxNote}`;
    $('cartTitleCount').textContent = '';
    $('cartCount').textContent = '0';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ── Arranque ─────────────────────────────────────────────
  async function init() {
    state.user = getUser();
    paintSessionChip();

    if (state.user) {
      try {
        await mergeGuestIntoServer();
      } catch (err) {
        console.warn('[carrito] merge', err.message);
      }
    }

    if (state.user) {
      try {
        const cart = await api('/cart');
        applyServerCart(cart);
        $('sessionLabel') && ($('sessionLabel').textContent = state.user.fullName || state.user.email || 'Tu cuenta');
        return;
      } catch (err) {
        if (err.status === 401) {
          state.user = null;
          toast('Tu sesión caducó; la bolsa queda guardada en este navegador', 'info');
        } else {
          toast('No se pudo leer tu bolsa: ' + err.message, 'error');
        }
      }
    }
    await loadGuestCart();
  }

  // ── Eventos ──────────────────────────────────────────────
  $('cartItems')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('[data-key]');
    const line = state.lines.find((l) => l.key === row?.dataset.key);
    if (!line) return;
    const act = btn.dataset.act;
    if (act === 'inc') updateQty(line, line.qty + 1);
    else if (act === 'dec') updateQty(line, line.qty - 1);
    else if (act === 'remove') removeLine(line);
  });

  $('checkoutBtn')?.addEventListener('click', openCheckout);
  $('checkoutMobile')?.addEventListener('click', openCheckout);
  $('coClose')?.addEventListener('click', closeCheckout);
  $('coCancel')?.addEventListener('click', closeCheckout);
  $('coBackdrop')?.addEventListener('click', closeCheckout);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('checkoutModal')?.classList.contains('hidden')) closeCheckout();
  });

  $('checkoutForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    submitOrder(e.currentTarget);
  });

  // Si el login se completa en otra pestaña, refrescamos la bolsa.
  window.addEventListener('vm:auth', () => {
    if (!state.lastOrder) init();
  });

  init();
})();

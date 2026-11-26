/* Seguimiento de pedidos: /api/orders/mine + /api/orders/:orderNo */
(function () {
  const { api, esc, fmtMoney, toast, getUser, refreshMe } = window.VM;

  const list = document.getElementById('ordersList');
  const detail = document.getElementById('orderDetail');
  const meta = document.getElementById('ordersMeta');
  const form = document.getElementById('trackForm');
  const msg = document.getElementById('trackMsg');
  if (!list || !detail) return;

  const STEPS = [
    { key: 'pendiente', label: 'Pedido recibido', hint: 'Registramos tu compra y reservamos el stock.' },
    { key: 'picking', label: 'En preparación', hint: 'El almacén separa las prendas y verifica tallas.' },
    { key: 'packed', label: 'Empacado y listo', hint: 'Va camino de la transportadora.' },
    { key: 'in_transit', label: 'En tránsito', hint: 'La guía está activa.' },
    { key: 'delivered', label: 'Entregado', hint: 'Puedes devolverlo dentro de los 30 días siguientes.' },
  ];

  const TAG = {
    delivered: ['vm-tag--ok', 'check_circle'],
    cancelled: ['vm-tag--off', 'block'],
    pendiente: ['vm-tag--wait', 'schedule'],
    picking: ['vm-tag--move', 'inventory_2'],
    packed: ['vm-tag--move', 'deployed_code'],
    in_transit: ['vm-tag--move', 'local_shipping'],
  };

  function fecha(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function tag(status, label) {
    const [cls, icon] = TAG[status] || ['vm-tag--off', 'info'];
    return `<span class="vm-tag ${cls}"><span class="material-symbols-outlined" style="font-size:14px">${icon}</span>${esc(label || status)}</span>`;
  }

  function currentStep(status) {
    const i = STEPS.findIndex((s) => s.key === status);
    return i < 0 ? -1 : i;
  }

  function timeline(o) {
    if (o.status === 'cancelled') {
      return `<p class="vm-note" style="margin:0">Este pedido se canceló. Si el cobro llegó a tu tarjeta, el reembolso se emite en 5 a 10 días hábiles.</p>`;
    }
    const idx = currentStep(o.status);
    return `<ol class="vm-track">${STEPS.map((s, i) => {
      const state = i < idx ? 'is-done' : i === idx ? 'is-current' : '';
      const stamp = i === idx && o.updatedAt ? `<small>${esc(fecha(o.updatedAt))}</small>` : '';
      return `<li class="${state}"><span class="vm-track__dot" aria-hidden="true"></span><div><b>${s.label}</b>${stamp}<small>${s.hint}</small></div></li>`;
    }).join('')}</ol>`;
  }

  function itemsTable(o) {
    if (!o.items || !o.items.length) return '';
    return `<div class="vm-tablewrap" style="margin-top:18px">
      <table class="vm-table">
        <thead><tr><th scope="col">Prenda</th><th scope="col">Talla</th><th scope="col">Cant.</th><th scope="col">Precio</th></tr></thead>
        <tbody>${o.items.map((it) => `<tr>
          <td style="font-weight:600">${esc(it.product_name || it.sku)}</td>
          <td>${esc(it.size || '—')}</td>
          <td>${Number(it.qty || 0)}</td>
          <td>${fmtMoney(it.unitPrice)}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>`;
  }

  function showDetail(o) {
    meta.innerHTML = `<b>${esc(o.orderNo || '—')}</b>pedido seleccionado`;
    detail.innerHTML = `
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div>
          <h2 class="vm-h2">${esc(o.orderNo || 'Pedido')}</h2>
          <p class="vm-lede" style="font-size:13px">${esc(fecha(o.createdAt))} · ${esc(o.store?.name || 'VivaModa')}</p>
        </div>
        ${tag(o.status, o.statusLabel)}
      </div>
      <div style="margin-top:20px">${timeline(o)}</div>
      <dl class="vm-kv" style="margin-top:22px">
        <div><dt>Entrega</dt><dd>${esc(o.address || '—')}</dd></div>
        <div><dt>Ciudad</dt><dd>${esc(o.city || '—')}</dd></div>
        <div><dt>Transportadora</dt><dd>${esc(o.courier || 'Por asignar')}</dd></div>
        <div><dt>Guía</dt><dd>${esc(o.trackingNo || 'Sin guía todavía')}</dd></div>
        <div><dt>Pago</dt><dd>${esc(o.paymentMethod || '—')}${o.paid ? ' · confirmado' : ' · pendiente'}</dd></div>
        <div><dt>Total</dt><dd>${fmtMoney(o.total)}</dd></div>
      </dl>
      ${itemsTable(o)}
      <p class="vm-note">${o.notes ? esc(o.notes) : 'Sin notas en la entrega.'} ¿Algo no cuadra? Desde <a href="/politica-de-devoluciones">devoluciones</a> tienes 30 días.</p>`;
  }

  function orderRow(o) {
    return `<button class="vm-order" type="button" aria-expanded="false" data-order="${esc(o.orderNo)}">
      <span>
        <span class="vm-order__no">${esc(o.orderNo)}</span>
        <span class="vm-order__meta" style="display:block">${esc(fecha(o.createdAt))} · ${esc(o.statusLabel || o.status)} · ${(o.items || []).length} ${(o.items || []).length === 1 ? 'prenda' : 'prendas'}</span>
      </span>
      <span class="vm-order__total">${fmtMoney(o.total)}</span>
    </button>`;
  }

  function emptyState() {
    return `<div class="vm-empty">
      <span class="material-symbols-outlined">receipt_long</span>
      <b>Todavía no hay pedidos</b>
      <p>Cuando completes una compra aparecerá aquí con su recorrido y su guía.</p>
      <a class="vm-btn" href="/catalogo-de-productos" style="margin-top:6px">Ver catálogo</a>
    </div>`;
  }

  function guestState() {
    return `<div class="vm-empty">
      <span class="material-symbols-outlined">lock</span>
      <b>Necesitas iniciar sesión</b>
      <p>Los pedidos están asociados a tu cuenta de cliente. Entra para verlos, o consulta un número de pedido concreto arriba.</p>
      <a class="vm-btn" href="/iniciar-sesion?next=%2Fseguimiento-de-pedidos" style="margin-top:6px">Iniciar sesión</a>
    </div>`;
  }

  async function loadMine() {
    let user = getUser();
    if (!user) user = await refreshMe();
    if (!user) {
      meta.innerHTML = '<b>—</b>sin sesión';
      list.innerHTML = guestState();
      return;
    }
    if (user.role !== 'client') {
      meta.innerHTML = '<b>0</b>pedidos de cliente';
      list.innerHTML = `<div class="vm-empty">
        <span class="material-symbols-outlined">storefront</span>
        <b>Esta vista es del cliente</b>
        <p>Tu sesión es de ${esc(user.role)}. Los pedidos de tienda se gestionan en la consola POS.</p>
        <a class="vm-btn vm-btn--ghost" href="/pedidos-y-pos" style="margin-top:6px">Ir al POS</a>
      </div>`;
      return;
    }
    try {
      const { orders } = await api('/orders/mine');
      const rows = Array.isArray(orders) ? orders : [];
      meta.innerHTML = `<b>${rows.length}</b>${rows.length === 1 ? 'pedido' : 'pedidos'}`;
      list.innerHTML = rows.length
        ? rows.map(orderRow).join('')
        : emptyState();
      if (rows.length) showDetail(rows[0]);
    } catch (err) {
      list.innerHTML = `<div class="vm-empty">
        <span class="material-symbols-outlined">cloud_off</span>
        <b>No pudimos cargar tus pedidos</b>
        <p>${esc(err.message || 'Error de conexión')}. Vuelve a intentarlo en un momento.</p>
        <button class="vm-btn vm-btn--ghost" type="button" id="ordersRetry" style="margin-top:6px">Reintentar</button>
      </div>`;
      const retry = document.getElementById('ordersRetry');
      if (retry) retry.addEventListener('click', loadMine);
    }
  }

  list.addEventListener('click', (e) => {
    const row = e.target.closest('[data-order]');
    if (!row) return;
    const no = row.dataset.order;
    list.querySelectorAll('[data-order]').forEach((r) => r.setAttribute('aria-expanded', String(r === row)));
    row.setAttribute('aria-expanded', 'true');
    api(`/orders/${encodeURIComponent(no)}`)
      .then(({ order }) => { if (order) showDetail(order); })
      .catch((err) => toast(err.message || 'No pudimos abrir el pedido', 'error'));
  });

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const no = document.getElementById('trackNo').value.trim();
      if (!no) return;
      msg.textContent = 'Buscando…';
      msg.style.color = 'var(--text-muted)';
      try {
        const { order } = await api(`/orders/${encodeURIComponent(no)}`);
        if (!order) throw new Error('Pedido no encontrado');
        showDetail(order);
        msg.textContent = `Pedido ${order.orderNo} encontrado.`;
        list.querySelectorAll('[data-order]').forEach((r) => {
          r.setAttribute('aria-expanded', String(r.dataset.order === order.orderNo));
        });
      } catch (err) {
        msg.textContent = err.status === 404
          ? 'No existe un pedido con ese número.'
          : err.status === 401
            ? 'Inicia sesión para consultar el pedido.'
            : (err.message || 'No pudimos consultar el pedido.');
        msg.style.color = 'var(--primary)';
      }
    });
  }

  loadMine();
})();

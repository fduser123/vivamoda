/* Sucursales: /api/stores + horario y servicios por punto de venta */
(function () {
  const { api, esc } = window.VM;

  const cont = document.getElementById('storesList');
  const meta = document.getElementById('storesMeta');
  const filter = document.getElementById('storeFilter');
  if (!cont) return;

  // Horario y servicios por código de tienda. El API solo expone
  // id, code, name, city y channel; el resto es información de atención.
  const FICHA = {
    CENTRAL: {
      horario: 'Lun a sáb, 9:00–18:00',
      servicios: 'Recogida de pedidos online', extra: 'Retiro desde 2 horas hábiles',
    },
    NORTE: {
      horario: 'Lun a vie, 10:00–19:00 · sáb, 10:00–14:00',
      servicios: 'Probador AR', extra: 'Showroom con asesoría de estilo',
    },
    ONLINE: {
      horario: 'Abierto 24 horas',
      servicios: 'Envío nacional', extra: 'Devolución con recolección a domicilio',
    },
    CENTRO: {
      horario: 'Lun a dom, 10:00–20:00',
      servicios: 'Cambios y devoluciones', extra: 'Probador AR y recogida de pedidos',
    },
  };

  let stores = [];
  let canal = 'todos';

  function mapsUrl(s) {
    const q = encodeURIComponent(`VivaModa ${s.name} ${s.city}`);
    return `https://www.google.com/maps/search/?api=1&query=${q}`;
  }

  function card(s) {
    const f = FICHA[s.code] || { horario: 'Consulta por teléfono', servicios: 'Atención al cliente', extra: '' };
    const esOnline = s.channel === 'online';
    return `<article class="vm-store">
      <div>
        <b>${esc(s.name)}</b>
        <p class="vm-store__meta" style="margin:2px 0 0">${esc(s.city)} · ${esOnline ? 'Canal online' : 'Tienda física'} · ${esc(f.horario)}</p>
        <p class="vm-store__meta" style="margin:6px 0 0">${esc(f.servicios)}${f.extra ? ` · ${esc(f.extra)}` : ''}</p>
      </div>
      <div class="vm-store__side">
        ${esOnline
          ? `<a class="vm-btn vm-btn--ghost vm-btn--icon" href="/catalogo-de-productos"><span class="material-symbols-outlined">shopping_bag</span> Comprar online</a>`
          : `<a class="vm-btn vm-btn--ghost vm-btn--icon" href="${mapsUrl(s)}" target="_blank" rel="noopener"><span class="material-symbols-outlined">directions</span> Cómo llegar</a>`}
        <span class="vm-tag ${esOnline ? 'vm-tag--move' : 'vm-tag--ok'}">${esc(s.code)}</span>
      </div>
    </article>`;
  }

  function render() {
    const visibles = canal === 'todos' ? stores : stores.filter((s) => s.channel === canal);
    if (!visibles.length) {
      cont.innerHTML = `<div class="vm-empty">
        <span class="material-symbols-outlined">storefront</span>
        <b>Sin puntos en este canal</b>
        <p>Prueba con "Todas" para ver el resto de sucursales.</p>
      </div>`;
      return;
    }
    cont.innerHTML = visibles.map(card).join('');
  }

  if (filter) {
    filter.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-canal]');
      if (!b) return;
      canal = b.dataset.canal;
      filter.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      render();
    });
  }

  async function boot() {
    try {
      const { stores: rows } = await api('/stores');
      stores = Array.isArray(rows) ? rows : [];
      if (meta) meta.innerHTML = `<b>${stores.length}</b>${stores.length === 1 ? 'punto de venta' : 'puntos de venta'}`;
      render();
    } catch {
      cont.innerHTML = `<div class="vm-empty">
        <span class="material-symbols-outlined">cloud_off</span>
        <b>No pudimos cargar las sucursales</b>
        <p>Vuelve a intentarlo en un momento o escribe a atención al cliente.</p>
        <button class="vm-btn vm-btn--ghost" type="button" id="storesRetry">Reintentar</button>
      </div>`;
      const retry = document.getElementById('storesRetry');
      if (retry) retry.addEventListener('click', boot);
    }
  }

  boot();
})();

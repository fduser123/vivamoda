/* Mi cuenta: datos reales de /auth/me con edición y preferencias de talla */
(function () {
  const { api, getUser, getToken, setSession, clearSession, refreshMe, toast, esc, initials, fmtMoney, wishlist } = window.VM;

  const $ = (id) => document.getElementById(id);
  const form = $('profileForm');
  const gate = $('profileGate');
  const meta = $('profileMeta');
  const identity = $('identityPanel');
  const status = $('pfStatus');
  const logout = $('pfLogout');
  const SIZES_KEY = 'vm_sizes';
  let user = null;

  function readSizes() {
    try {
      const v = JSON.parse(localStorage.getItem(SIZES_KEY) || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch { return {}; }
  }

  function visitorBlock() {
    return `<div class="vm-stack">
      <div>
        <h2 class="vm-h2">Inicia sesión para ver tu cuenta</h2>
        <p class="vm-lede">Con una cuenta guardas tus pedidos, la lista de deseos y tus tallas en cualquier dispositivo.</p>
      </div>
      <ul class="vm-steps">
        <li><div><b>Historial de pedidos</b><p>Sigue el envío y repite una compra sin volver a buscar la prenda.</p></div></li>
        <li><div><b>Tallas y medidas</b><p>La ficha de cada producto marca la talla que sueles usar.</p></div></li>
        <li><div><b>Lista de deseos</b><p>Lo que guardas deja de depender de este navegador.</p></div></li>
      </ul>
      <div class="vm-btnrow">
        <a class="vm-btn" href="/iniciar-sesion?next=%2Fperfil-de-usuario">Iniciar sesión</a>
        <a class="vm-btn vm-btn--ghost" href="/registro">Crear cuenta</a>
      </div>
    </div>`;
  }

  function identityBlock(u) {
    const tier = u.role === 'client' ? (u.vipTier ? `Socio ${u.vipTier}` : 'Cliente') : (u.role === 'staff' ? 'Personal de tienda' : 'Administración');
    const points = Number(u.points || 0);
    return `<div style="display:flex;align-items:center;gap:14px">
        <span aria-hidden="true" style="width:52px;height:52px;border-radius:14px;display:grid;place-items:center;background:var(--primary);color:#fff;font-weight:800;font-size:17px">${esc(initials(u.fullName))}</span>
        <div style="min-width:0">
          <p style="margin:0;font-weight:800;font-size:16px;letter-spacing:-.015em">${esc(u.fullName || '')}</p>
          <p style="margin:2px 0 0;font-size:12.5px;color:var(--text-muted)">${esc(tier)}</p>
        </div>
      </div>
      <dl class="vm-kv" style="margin-top:18px">
        <div><dt>Correo</dt><dd style="word-break:break-word">${esc(u.email || '—')}</dd></div>
        <div><dt>Teléfono</dt><dd>${esc(u.phone || 'Sin registrar')}</dd></div>
        <div><dt>Puntos</dt><dd>${points.toLocaleString('es-CO')}</dd></div>
        <div><dt>Lista de deseos</dt><dd>${wishlist.count()} prendas</dd></div>
      </dl>`;
  }

  function fillForm(u) {
    $('pfName').value = u.fullName || '';
    $('pfPhone').value = u.phone || '';
    $('pfEmail').value = u.email || '';
    const interests = Array.isArray(u.interests) ? u.interests : [];
    $('pfInterests').querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.checked = interests.includes(cb.value);
    });
    const sizes = readSizes();
    $('pfSize').value = sizes.top || '';
    $('pfBottom').value = sizes.bottom || '';
  }

  function setStatus(text, tone) {
    if (!status) return;
    status.textContent = text || '';
    status.style.color = tone === 'error' ? 'var(--primary)' : 'var(--text-muted)';
  }

  async function save(e) {
    e.preventDefault();
    if (!user) return;
    const fullName = $('pfName').value.trim();
    if (fullName.length < 2) {
      setStatus('Escribe tu nombre completo.', 'error');
      $('pfName').focus();
      return;
    }
    const interests = [...$('pfInterests').querySelectorAll('input[type="checkbox"]:checked')].map((c) => c.value);
    const btn = $('pfSave');
    btn.setAttribute('disabled', '');
    setStatus('Guardando…');
    try {
      const { user: updated } = await api('/auth/me', {
        method: 'PUT',
        body: { fullName, phone: $('pfPhone').value.trim(), interests },
      });
      user = updated || { ...user, fullName, phone: $('pfPhone').value.trim(), interests };
      setSession(getToken(), user);
      identity.innerHTML = identityBlock(user);
      setStatus('Datos actualizados.');
      toast('Datos actualizados', 'check_circle');
    } catch (err) {
      setStatus(err.message || 'No pudimos guardar los cambios.', 'error');
      toast(err.message || 'No pudimos guardar los cambios', 'error');
    } finally {
      btn.removeAttribute('disabled');
    }
  }

  function wireSizes() {
    const persist = () => {
      const top = $('pfSize').value;
      const bottom = $('pfBottom').value;
      try { localStorage.setItem(SIZES_KEY, JSON.stringify({ top, bottom })); } catch { /* modo privado */ }
      toast('Talla guardada', 'straighten');
    };
    $('pfSize').addEventListener('change', persist);
    $('pfBottom').addEventListener('change', persist);
  }

  async function boot() {
    user = getUser();
    if (!user) user = await refreshMe();

    if (!user) {
      meta.innerHTML = '<b>—</b>sin sesión';
      gate.innerHTML = visitorBlock();
      if (identity) {
        identity.innerHTML = `<h2 class="vm-h2">Tu cuenta</h2>
          <p class="vm-note" style="margin-top:8px">Entra para ver tu nombre, tus puntos y tus tallas guardadas.</p>`;
      }
      const sizes = readSizes();
      $('pfSize').value = sizes.top || '';
      $('pfBottom').value = sizes.bottom || '';
      wireSizes();
      return;
    }

    meta.innerHTML = `<b>${esc((user.role || 'cliente').toLowerCase())}</b>sesión activa`;
    gate.hidden = true;
    form.hidden = false;
    form.setAttribute('aria-labelledby', 'datosTitle');
    identity.innerHTML = identityBlock(user);
    fillForm(user);
    wireSizes();
    form.addEventListener('submit', save);
    $('pfReload').addEventListener('click', () => {
      fillForm(user);
      setStatus('Cambios descartados.');
    });

    if (logout) {
      logout.hidden = false;
      logout.addEventListener('click', () => {
        clearSession();
        toast('Sesión cerrada', 'logout');
        setTimeout(() => { location.href = '/catalogo-de-productos'; }, 350);
      });
    }

    // El correo nunca es editable: se muestra como dato de solo lectura.
    $('pfEmail').setAttribute('aria-readonly', 'true');
    $('pfEmail').title = 'El correo de la cuenta no se cambia desde aquí.';
  }

  boot();
})();

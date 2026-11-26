/* ============================================================
   VivaModa · helpers comunes para los frontends conectados
   ============================================================ */
(function () {
  const API = '/api';
  const TOKEN_KEY = 'vm_token';
  const USER_KEY = 'vm_user';
  const CART_KEY = 'vm_cart_guest';

  // ---------- utilidades ----------
  // La tienda opera en USD: 1 decimal no, 2 cuando se piden (o siempre que el valor no sea entero)
  function fmtUSD(n, decimals) {
    const v = Number(n || 0);
    const useDecimals = decimals === undefined ? !Number.isInteger(v) : Boolean(decimals);
    return '$' + v.toLocaleString('en-US', {
      minimumFractionDigits: useDecimals ? 2 : 0,
      maximumFractionDigits: useDecimals ? 2 : 0,
    });
  }
  const fmtCOP = fmtUSD; // alias retrocompatible

  // ---------- moneda de visualización ----------
  // Los precios se guardan y se cobran en USD. Estas tasas solo convierten la
  // presentación en tienda (referencia 08/11/2026): 1 USD = 3.44 PEN / 0.898 EUR.
  const CURRENCY_KEY = 'vm_currency';
  const CURRENCIES = {
    USD: { code: 'USD', symbol: '$', label: 'Dólar', rate: 1 },
    PEN: { code: 'PEN', symbol: 'S/ ', label: 'Sol peruano', rate: 3.44 },
    EUR: { code: 'EUR', symbol: '€', label: 'Euro', rate: 0.898 },
  };

  /** Región → moneda: Perú usa soles, la eurozona euros y el resto dólares. */
  function detectCurrency(languages, timeZone) {
    const list = languages || (navigator.languages && navigator.languages.length
      ? navigator.languages
      : [navigator.language]);
    const langs = (list || []).map((l) => String(l || '').toLowerCase());
    const tz = timeZone || (Intl.DateTimeFormat().resolvedOptions().timeZone || '');
    if (langs.some((l) => l === 'es-pe' || l.endsWith('-pe')) || tz === 'America/Lima') return 'PEN';
    if (/^Europe\//.test(tz) || langs.some((l) => /^(es-es|ca|fr|de|it|pt-pt|nl|el|fi|et|lv|lt|sk|sl|mt|ga|hr)(-|$)/.test(l))) return 'EUR';
    return 'USD';
  }

  function savedCurrency() {
    try {
      const code = localStorage.getItem(CURRENCY_KEY);
      return CURRENCIES[code] ? code : null;
    } catch { return null; }
  }

  let activeCurrency = savedCurrency() || detectCurrency();
  const currencyInfo = () => CURRENCIES[activeCurrency];

  function setCurrency(code) {
    if (!CURRENCIES[code]) return false;
    activeCurrency = code;
    try { localStorage.setItem(CURRENCY_KEY, code); } catch { /* modo privado */ }
    return true;
  }

  /** Convierte un importe base USD y lo formatea en la moneda activa. */
  function fmtMoney(usd, decimals) {
    const info = currencyInfo();
    const v = Number(usd || 0) * info.rate;
    const useDecimals = decimals === undefined ? !Number.isInteger(v) : Boolean(decimals);
    return info.symbol + v.toLocaleString('en-US', {
      minimumFractionDigits: useDecimals ? 2 : 0,
      maximumFractionDigits: useDecimals ? 2 : 0,
    });
  }

  // Las apps internas (almacén, POS, hub) muestran importes de gestión en USD.
  const INTERNAL_PATHS = [/^\/panel-de-almacen-y-ventas/, /^\/pedidos-y-pos/, /^\/hub-agente-ia/, /^\/iniciar-sesion/, /^\/registro/, /^\/tienda-virtual-realidad/];

  function mountCurrencyPicker() {
    if (!document.body || document.querySelector('[data-currency-picker]')) return;
    if (INTERNAL_PATHS.some((re) => re.test(location.pathname))) return;
    const wrap = document.createElement('label');
    wrap.className = 'vm-currency';
    wrap.setAttribute('data-currency-picker', '');
    wrap.title = 'Moneda de visualización (tipo de cambio referencial)';
    wrap.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">payments</span>
      <select aria-label="Moneda de visualización">${Object.values(CURRENCIES).map((c) => `<option value="${c.code}"${c.code === activeCurrency ? ' selected' : ''}>${c.code} · ${c.symbol.trim()}</option>`).join('')}</select>`;
    wrap.querySelector('select').addEventListener('change', (e) => {
      if (setCurrency(e.target.value)) location.reload();
    });
    document.body.appendChild(wrap);
  }

  /** Sustituye el umbral de envío gratis ($49.99) por su equivalente local. */
  function localizeThresholds() {
    if (activeCurrency === 'USD') return;
    const local = fmtMoney(49.99);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const hits = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (/\$49\.(?:99|900)/.test(node.nodeValue || '')) hits.push(node);
    }
    hits.forEach((node) => { node.nodeValue = node.nodeValue.replace(/\$49\.(?:99|900)/g, local); });
  }
  function fmtQty(n) { return Number(n || 0).toLocaleString('es-CO'); }
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function initials(name) {
    return String(name || '?').split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  }
  function timeAgo(iso) {
    if (!iso) return '';
    const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (s < 60) return 'hace un momento';
    const m = Math.floor(s / 60);
    if (m < 60) return `hace ${m} min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `hace ${h} h`;
    const d = Math.floor(h / 24);
    return d === 1 ? 'ayer' : `hace ${d} días`;
  }
  function qs(params = {}) {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, v);
    const s = u.toString();
    return s ? `?${s}` : '';
  }

  // ---------- sesión ----------
  function getToken() { return localStorage.getItem(TOKEN_KEY); }
  function setSession(token, user) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user || null));
    window.dispatchEvent(new CustomEvent('vm:auth'));
  }
  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    window.dispatchEvent(new CustomEvent('vm:auth'));
  }
  function getUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
  }

  async function api(path, { method = 'GET', body, auth = true } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const token = getToken();
    if (auth && token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(API + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch { /* vacío */ }
    if (!res.ok) {
      const err = new Error(data.error || `Error ${res.status}`);
      err.code = data.code;
      err.status = res.status;
      if (res.status === 401 && path !== '/auth/login') clearSession();
      throw err;
    }
    return data;
  }

  async function refreshMe() {
    try {
      const { user } = await api('/auth/me');
      setSession(getToken(), user);
      return user;
    } catch {
      return null;
    }
  }

  /** Navegación por rol */
  function homeForRole(role) {
    return role === 'staff' ? '/pedidos-y-pos' : role === 'admin' ? '/panel-de-almacen-y-ventas' : '/catalogo-de-productos';
  }

  /** Guard: roles permitidos o redirige al login */
  async function requireRole(...roles) {
    const user = getUser();
    if (user && roles.includes(user.role)) return user;
    if (!user) {
      const fresh = await refreshMe();
      if (fresh && roles.includes(fresh.role)) return fresh;
    }
    const next = encodeURIComponent(location.pathname + location.search);
    location.href = `/iniciar-sesion?next=${next}`;
    return null;
  }

  // ---------- carrito (badge del header en páginas de tienda) ----------
  const guestCart = {
    get() { try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { return []; } },
    add(item) { const c = this.get(); c.push(item); localStorage.setItem(CART_KEY, JSON.stringify(c)); this.bump(); },
    set(items) { localStorage.setItem(CART_KEY, JSON.stringify(Array.isArray(items) ? items : [])); this.bump(); },
    clear() { localStorage.removeItem(CART_KEY); this.bump(); },
    count() { return this.get().length; },
    bump() { window.dispatchEvent(new CustomEvent('vm:cart')); },
  };

  // ---------- lista de deseos (persistente en el navegador) ----------
  // Se guardan los SKU: el catálogo y la ficha de producto solo marcan el
  // corazón, y `/lista-de-deseos` resuelve nombre, precio y stock contra
  // /api/products, así que un cambio de precio se ve al momento.
  const WISH_KEY = 'vm_wishlist';
  const wishlist = {
    get() {
      try {
        const v = JSON.parse(localStorage.getItem(WISH_KEY) || '[]');
        return Array.isArray(v) ? v.filter((s) => typeof s === 'string' && s) : [];
      } catch { return []; }
    },
    has(sku) { return this.get().includes(String(sku || '')); },
    add(sku) {
      const s = String(sku || '');
      if (!s || this.has(s)) return;
      localStorage.setItem(WISH_KEY, JSON.stringify([...this.get(), s]));
      this.bump();
    },
    remove(sku) {
      localStorage.setItem(WISH_KEY, JSON.stringify(this.get().filter((x) => x !== String(sku || ''))));
      this.bump();
    },
    toggle(sku) {
      const had = this.has(sku);
      if (had) this.remove(sku); else this.add(sku);
      return !had;
    },
    count() { return this.get().length; },
    bump() { window.dispatchEvent(new CustomEvent('vm:wishlist')); },
  };

  function updateCartBadge(force = 0) {
    const user = getUser();
    const badge = document.querySelector('a[data-path="carrito-de-compras"] .rounded-full, a[href="/carrito-de-compras"] .rounded-full');
    if (!badge) return;
    let n = force;
    if (force === 0) n = user ? Number(localStorage.getItem('vm_cart_count') || 0) : guestCart.count();
    badge.textContent = String(n);
    badge.classList.toggle('animate-pulse', n > 0);
  }

  async function refreshCartBadge() {
    const user = getUser();
    if (user && user.role === 'client') {
      try {
        const cart = await api('/cart');
        localStorage.setItem('vm_cart_count', String(cart.count));
        updateCartBadge(cart.count);
        return cart;
      } catch { /* sin sesión */ }
    }
    updateCartBadge();
    return null;
  }

  async function addToCart(sku, size, qty = 1) {
    const user = getUser();
    if (user && user.role === 'client') {
      try {
        const cart = await api('/cart/items', { method: 'POST', body: { sku, size, qty } });
        localStorage.setItem('vm_cart_count', String(cart.count));
        updateCartBadge(cart.count);
        toast('Agregado a tu bolsa', 'check_circle');
        return true;
      } catch (err) {
        toast(err.message, 'error');
        return false;
      }
    }
    guestCart.add({ sku, size, qty });
    updateCartBadge();
    toast('Agregado a tu bolsa (invitado)', 'check_circle');
    return true;
  }

  // ---------- identidad del usuario en el header ----------
  function paintUserChip(user) {
    const chip = document.querySelector('a[data-path="perfil-de-usuario"]');
    if (!chip) return;
    if (!user) {
      // sesión anónima → muestra acceso
      const wrap = chip.parentElement;
      chip.setAttribute('href', '/iniciar-sesion');
      chip.innerHTML = `<span class="material-symbols-outlined text-[20px] text-primary">login</span>
        <span class="hidden md:block font-label-sm text-label-sm">Iniciar Sesión</span>`;
      if (wrap) {
        const gold = chip.querySelector('.font-label-sm + .font-label-sm');
        if (gold) gold.remove();
      }
      return;
    }
    const nameEl = chip.querySelector('.font-label-md, span.font-label-md');
    if (nameEl) nameEl.textContent = user.fullName;
    const sub = [...chip.querySelectorAll('span')].find((s) => /Socio|Gold|Classic|Staff|Admin/i.test(s.textContent));
    if (sub) sub.textContent = user.vipTier && user.role === 'client' ? `Socio ${user.vipTier}` : user.role === 'staff' ? user.employeeCode || 'Staff' : 'Admin';
    const img = chip.querySelector('img');
    if (img) {
      img.src = '';
      img.removeAttribute('src');
      img.style.background = 'linear-gradient(135deg,#b60055,#4b41e1)';
      img.style.display = 'flex';
      img.style.alignItems = 'center';
      img.style.justifyContent = 'center';
      img.style.color = '#fff';
      img.style.fontWeight = '700';
      img.alt = user.fullName;
      img.src = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="%23b60055"/><text x="32" y="41" font-size="22" font-family="Arial" fill="white" text-anchor="middle" font-weight="bold">${initials(user.fullName)}</text></svg>`)}`;
    }
  }

  // ---------- toast ----------
  function toast(message, icon = 'info', title) {
    let box = document.getElementById('vm-toast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'vm-toast';
      box.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);z-index:99999;display:flex;flex-direction:column;gap:8px;align-items:center';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.style.cssText = 'display:flex;align-items:center;gap:8px;background:#1c1b1d;color:#fff;padding:10px 16px;border-radius:12px;font:600 13px/1.2 "Plus Jakarta Sans",sans-serif;box-shadow:0 10px 24px rgba(0,0,0,.18);animation:vmfade .2s ease';
    el.innerHTML = icon ? `<span class="material-symbols-outlined" style="font-size:18px;color:${icon === 'error' ? '#ffb4ab' : '#7ef0b0'}">${icon === 'error' ? 'error' : icon}</span>` : '';
    el.appendChild(document.createTextNode(message));
    box.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .4s'; setTimeout(() => el.remove(), 420); }, 3200);
  }
  const style = document.createElement('style');
  style.textContent = '@keyframes vmfade{from{opacity:0;transform:translateY(8px)}to{opacity:1}}'
    + '@keyframes vmTyping{0%,100%{opacity:.25;transform:translateY(0)}50%{opacity:1;transform:translateY(-2px)}}';
  document.head.appendChild(style);

  // ---------- IA: indicador del modelo activo ----------
  const LOCAL_AI_LABEL = 'aria-local-v1 (motor VivaModa)';
  // El proveedor lo informa el backend (Gemini, OpenRouter…); la etiqueta se
  // construye con lo que devuelva, sin asumir ninguno en el cliente.
  function modelShortName(model, provider) {
    if (!model || model === LOCAL_AI_LABEL) return 'Motor local';
    const tail = String(model).split('/').pop();
    const friendly =
      /vivamoda|\baria\b/i.test(tail) ? 'Aria'
        : /gemini/i.test(tail) ? 'Gemini'
        : /llama/i.test(tail) ? 'Llama'
          : /gpt|o\d|openai/i.test(tail) ? 'GPT'
            : /claude/i.test(tail) ? 'Claude'
              : /mistral|mixtral/i.test(tail) ? 'Mistral'
                : /gemma/i.test(tail) ? 'Gemma'
                  : /deepseek/i.test(tail) ? 'DeepSeek'
                    : /qwen/i.test(tail) ? 'Qwen'
                      : tail.replace(/[-_]/g, ' ').slice(0, 24);
    // Solo añade el proveedor si aporta información (evita "Gemini · Gemini")
    const adds = provider && !friendly.toLowerCase().includes(String(provider).toLowerCase());
    return friendly + (adds ? ` · ${provider}` : '');
  }
  /** Etiqueta pequeña que se añade bajo cada burbuja del asistente */
  function modelChipHtml(res) {
    const isLocal = !res || !res.model || res.model === LOCAL_AI_LABEL;
    const color = isLocal ? '#6b7280' : '#059669';
    const icon = isLocal ? 'settings_suggest' : 'auto_awesome';
    const providerName = res && (res.providerLabel || res.provider);
    const title = isLocal
      ? 'Respuesta generada por el motor de reglas local (LLM no disponible)'
      : 'Respuesta generada por ' + (res.model || 'LLM') + (providerName ? ' vía ' + providerName : '');
    const err = res && res.llmError ? ` · fallback: ${esc(String(res.llmError).slice(0, 60))}` : '';
    return `<span class="vm-model-chip" title="${esc(title)}${esc(err)}" style="display:inline-flex;align-items:center;gap:3px;font:600 10px/1 'Plus Jakarta Sans',sans-serif;color:${color};background:${color}14;border:1px solid ${color}33;border-radius:8px;padding:3px 7px;letter-spacing:.2px"><span class="material-symbols-outlined" style="font-size:11px">${icon}</span>${modelShortName(res && res.model, providerName)}${err}</span>`;
  }

  // ---------- IA: sesión con memoria, streaming y feedback ----------
  /**
   * Clave de sesión estable de Aria: vive en localStorage, así que la
   * conversación (y lo aprendido) sobrevive a las recargas y al cambio de página.
   */
  function aiSessionKey() {
    let key = localStorage.getItem('vm_ai_session');
    if (!key) {
      key = 'web-' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('vm_ai_session', key);
    }
    return key;
  }

  /** Empieza una conversación nueva (botón de reinicio del hub). */
  function aiSessionReset() {
    const key = 'web-' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('vm_ai_session', key);
    return key;
  }

  function aiHeaders() {
    const t = localStorage.getItem(TOKEN_KEY);
    return { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) };
  }

  /**
   * Envía un mensaje a Aria consumiendo el stream SSE: onDelta(fragmento, total)
   * se llama mientras llega el texto y el retorno es el payload final
   * (reply, sugerencias, memoria aprendida, fuentes…).
   * Si el streaming falla antes de emitir nada, reintenta por el endpoint JSON.
   */
  async function aiChat({ message, productContext = null, onDelta = null } = {}) {
    const sessionKey = aiSessionKey();
    const body = { message, productContext, sessionKey };
    let acc = '';
    try {
      const res = await fetch(`${API}/ai/chat/stream`, { method: 'POST', headers: aiHeaders(), body: JSON.stringify(body) });
      if (!res.ok || !res.body || !res.body.getReader) throw new Error(`stream HTTP ${res.status}`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let final = null;
      let failure = null;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() || '';
        for (const block of blocks) {
          const event = /^event:\s*(\w+)/m.exec(block)?.[1];
          const line = /^data:\s*(.*)$/m.exec(block)?.[1];
          if (!event || !line) continue;
          let data = {};
          try { data = JSON.parse(line); } catch { continue; }
          if (event === 'delta') {
            acc += data.text || '';
            if (onDelta) onDelta(data.text || '', acc);
          } else if (event === 'done') {
            final = data;
          } else if (event === 'error') {
            failure = data.error || 'Error del asistente';
          }
        }
      }
      if (failure) throw new Error(failure);
      return final || { reply: acc, sessionKey };
    } catch (err) {
      if (acc) throw err; // ya se mostró texto al cliente: no lo duplicamos
      const res = await api('/ai/chat', { auth: false, method: 'POST', body });
      if (onDelta && res.reply) onDelta(res.reply, res.reply);
      return res;
    }
  }

  /** Registra el interés del cliente por una prenda (feedback implícito de Aria). */
  function aiFeedback(sku, event = 'clicked') {
    if (!sku) return Promise.resolve(null);
    return fetch(`${API}/ai/feedback`, {
      method: 'POST',
      headers: aiHeaders(),
      body: JSON.stringify({ sku, event, sessionKey: aiSessionKey() }),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  }

  /** Bloque con lo aprendido en el mensaje y las fuentes de internet usadas. */
  function aiExtrasHtml(res) {
    if (!res) return '';
    const learned = (res.learned || []).map((l) => `${esc(l.label || l.key)}: <b>${esc(l.value)}</b>`);
    const sources = (res.sources || []).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener" style="color:#8f0041;text-decoration:underline">${esc(s.title)}</a>`);
    const out = [];
    if (learned.length) out.push(`<div style="margin-top:6px;font:600 10.5px/1.4 'Plus Jakarta Sans',sans-serif;color:#4b5563">🧠 Recordé ${learned.join(' · ')}</div>`);
    if (sources.length) out.push(`<div style="margin-top:4px;font:500 10.5px/1.4 'Plus Jakarta Sans',sans-serif;color:#6b7280">🔎 Fuentes: ${sources.join(' · ')}</div>`);
    return out.join('');
  }

  /** Texto provisional mientras Aria escribe (3 puntos animados). */
  function aiTypingHtml() {
    return '<span style="display:inline-flex;gap:3px;align-items:center"><span style="width:5px;height:5px;border-radius:50%;background:#b60055;animation:vmTyping 1s infinite"></span><span style="width:5px;height:5px;border-radius:50%;background:#b60055;animation:vmTyping 1s .15s infinite"></span><span style="width:5px;height:5px;border-radius:50%;background:#b60055;animation:vmTyping 1s .3s infinite"></span></span>';
  }

  // Feedback implícito global: cualquier enlace con data-vm-sku cuenta como interés
  document.addEventListener('click', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-vm-sku]') : null;
    if (el) aiFeedback(el.getAttribute('data-vm-sku'), el.getAttribute('data-vm-event') || 'clicked');
  }, true);

  // ---------- helpers DOM ----------
  function findRow(container, needle) {
    // ubica un elemento cuyo texto contiene needle y retorna el ancestro más cercano con class 'flex' etc
    return [...container.querySelectorAll('*')].find((el) => el.children.length === 0 && el.textContent.trim().includes(needle));
  }
  function elFromText(needle) {
    return [...document.querySelectorAll('*')].find((el) => el.children.length === 0 && el.textContent.includes(needle));
  }
  function closestByTag(start, tag) {
    let n = start;
    while (n && n.tagName !== tag.toUpperCase()) n = n.parentElement;
    return n;
  }
  function plural(n, singular, pluralW) { return `${n} ${n === 1 ? singular : pluralW}`; }

  // ---------- rutas amigables de la navegación ----------
  const ROUTES = {
    'catalogo-de-productos': '/catalogo-de-productos', 'catalogo-caballeros': '/catalogo-caballeros',
    'catalogo-ninos': '/catalogo-ninos', 'novedades': '/novedades', 'ofertas-flash': '/ofertas-flash',
    'detalle-de-producto': '/detalle-de-producto?sku=VM-DAM-ATELIER', 'hub-agente-ia': '/hub-agente-ia',
    'tienda-virtual-realidad': '/tienda-virtual-realidad',
    'pedidos-y-pos': '/pedidos-y-pos', 'panel-de-almacen-y-ventas': '/panel-de-almacen-y-ventas',
    'iniciar-sesion': '/iniciar-sesion', 'lista-de-deseos': '/lista-de-deseos', 'carrito-de-compras': '/carrito-de-compras',
    'perfil-de-usuario': '/perfil-de-usuario', 'seguimiento-de-pedidos': '/seguimiento-de-pedidos',
    'politica-de-devoluciones': '/politica-de-devoluciones', 'sucursales-y-tiendas': '/sucursales-y-tiendas',
    'guia-de-tallas': '/guia-de-tallas',
  };
  function fixLinks() {
    document.querySelectorAll('a[data-path]').forEach((a) => {
      const dp = a.dataset.path;
      if (ROUTES[dp] && a.getAttribute('href') === '#') a.setAttribute('href', ROUTES[dp]);
    });
  }

  // ---------- tema claro / oscuro (persistente) ----------
  // La clave es la misma que lee el script anti-flash inyectado en el <head>.
  const THEME_KEY = 'theme';
  const html = document.documentElement;
  const prefersDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function savedTheme() {
    try {
      const t = localStorage.getItem(THEME_KEY);
      return t === 'dark' || t === 'light' ? t : null;
    } catch { return null; }
  }

  function activeTheme() {
    return html.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function syncThemeToggle(btn) {
    const dark = activeTheme() === 'dark';
    btn.setAttribute('aria-pressed', String(dark));
    btn.setAttribute('aria-label', dark ? 'Activar tema claro' : 'Activar tema oscuro');
    btn.title = dark ? 'Tema claro' : 'Tema oscuro';
  }

  /** Aplica el tema al <html>; por defecto también lo persiste. */
  function applyTheme(theme, persist = true) {
    const next = theme === 'dark' ? 'dark' : 'light';
    html.setAttribute('data-theme', next);
    html.style.colorScheme = next;
    if (persist) {
      try { localStorage.setItem(THEME_KEY, next); } catch { /* modo privado */ }
    }

    // Barra del navegador móvil a juego con la superficie
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = next === 'dark' ? '#121013' : '#fcf8fb';

    document.querySelectorAll('[data-theme-toggle]').forEach(syncThemeToggle);
    window.dispatchEvent(new CustomEvent('vm:theme', { detail: { theme: next } }));
  }

  /** Alterna claro/oscuro y recuerda la elección en localStorage. */
  function toggleTheme() {
    applyTheme(activeTheme() === 'dark' ? 'light' : 'dark');
  }

  // Accesos rápidos a las experiencias IA en la cabecera de la tienda.
  // Se inyectan antes del icono de la bolsa para que el generador y la RA
  // queden a un clic desde catálogo, detalle, guía, carrito, etc.
  const EXPERIENCE_LINKS = [
    { href: '/generador-de-imagenes', icon: 'auto_awesome', label: 'Generador de imágenes IA' },
    { href: '/lente-ar/', icon: 'photo_camera', label: 'Lente AR · pruébate accesorios' },
    { href: '/ver-en-tu-espacio', icon: 'view_in_ar', label: 'Realidad aumentada' },
    { href: '/ambientes-tienda', icon: 'grid_view', label: 'Tienda por cubículos' },
  ];
  const EXPERIENCE_HIDE = /^\/(iniciar-sesion|registro|pedidos-y-pos|panel-de-almacen-y-ventas|hub-agente-ia|tienda-virtual-realidad|ambientes-tienda|generador-de-imagenes|ver-en-tu-espacio|lente-ar)(\/|$)/;

  function mountExperienceLinks() {
    if (!document.body || EXPERIENCE_HIDE.test(location.pathname)) return;
    if (document.querySelector('[data-vm-exp-link]')) return;
    const cart = document.querySelector('header a[data-path="carrito-de-compras"], header a[href="/carrito-de-compras"]');
    if (!cart || !cart.parentElement) return;
    EXPERIENCE_LINKS.forEach((item) => {
      const a = document.createElement('a');
      a.href = item.href;
      a.className = 'vm-head-action';
      a.dataset.vmExpLink = '1';
      a.title = item.label;
      a.setAttribute('aria-label', item.label);
      a.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${item.icon}</span>`;
      cart.parentElement.insertBefore(a, cart);
    });
  }

  function mountThemeToggle() {
    if (!document.body || document.querySelector('[data-theme-toggle]')) return;
    // La tienda VR es una experiencia inmersiva con su propia barra inferior:
    // un botón flotante ahí taparía los controles.
    if (location.pathname === '/tienda-virtual-realidad') return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-toggle';
    // POS y almacén tienen un rail fijo a la izquierda: aparta el botón.
    if (document.querySelector('body > aside.fixed.left-0')) btn.classList.add('theme-toggle--rail');
    btn.setAttribute('data-theme-toggle', '');
    btn.innerHTML = `
      <svg class="theme-toggle__icon theme-toggle__icon--sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4.2"/>
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/>
      </svg>
      <svg class="theme-toggle__icon theme-toggle__icon--moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M20.6 14.3A8.4 8.4 0 0 1 9.7 3.4a8.5 8.5 0 1 0 10.9 10.9Z"/>
      </svg>`;
    btn.addEventListener('click', toggleTheme);
    document.body.appendChild(btn);
    syncThemeToggle(btn);
  }

  // Preferencia guardada > data-theme del bootstrap anti-flash > sistema
  const initialTheme = savedTheme()
    || (html.getAttribute('data-theme') ? activeTheme() : (prefersDark && prefersDark.matches ? 'dark' : 'light'));
  applyTheme(initialTheme, false);
  mountThemeToggle();
  mountCurrencyPicker();
  mountExperienceLinks();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountThemeToggle, { once: true });
    document.addEventListener('DOMContentLoaded', mountCurrencyPicker, { once: true });
    document.addEventListener('DOMContentLoaded', mountExperienceLinks, { once: true });
  }

  // Si el usuario no ha elegido, seguir al sistema; sincronizar entre pestañas.
  if (prefersDark) {
    const onScheme = (e) => { if (!savedTheme()) applyTheme(e.matches ? 'dark' : 'light', false); };
    if (prefersDark.addEventListener) prefersDark.addEventListener('change', onScheme);
    else if (prefersDark.addListener) prefersDark.addListener(onScheme);
  }
  window.addEventListener('storage', (e) => {
    if (e.key !== THEME_KEY) return;
    if (e.newValue === 'dark' || e.newValue === 'light') applyTheme(e.newValue, false);
    else applyTheme(prefersDark && prefersDark.matches ? 'dark' : 'light', false);
  });

  // Otra pestaña cambió la moneda: recargar para reformatear los importes.
  window.addEventListener('storage', (e) => {
    if (e.key === CURRENCY_KEY) location.reload();
  });

  // Acceso directo para botones con onclick="toggleTheme()"
  window.toggleTheme = toggleTheme;

  // Piezas que existen como modelo 3D en la vitrina AR (/ar-vitrina.html).
  // El botón «Ver en AR» solo aparece en las prendas cuyo SKU está aquí: el
  // resto del catálogo no tiene malla y no debe prometer esa experiencia.
  const AR_PIEZAS = {
    'VM-CAB-8850': { id: 'camiseta', nombre: 'Camiseta' },
    'VM-DAM-SH39598728': { id: 'zapatos', nombre: 'Zapatos' },
    'VM-DAM-SH36041801': { id: 'gafas', nombre: 'Gafas de sol' },
    'VM-DAM-SH41122801': { id: 'bolso', nombre: 'Bolso' },
    'VM-CAB-SH39952822': { id: 'sudadera', nombre: 'Sudadera' },
  };
  const arDeSku = (sku) => AR_PIEZAS[String(sku || '').toUpperCase()] || null;

  window.VM = {
    arDeSku, AR_PIEZAS,
    api, refreshMe, getUser, getToken, setSession, clearSession, requireRole, homeForRole, ROUTES, fixLinks,
    fmtUSD, fmtCOP, fmtMoney, fmtQty, esc, initials, timeAgo, qs, toast, addToCart, updateCartBadge, refreshCartBadge, wishlist,
    currency: {
      currencies: CURRENCIES,
      detect: detectCurrency,
      current: () => activeCurrency,
      info: currencyInfo,
      set: setCurrency,
      convert: (usd) => Number(usd || 0) * currencyInfo().rate,
      format: fmtMoney,
    },
    modelShortName, modelChipHtml,
    aiChat, aiSessionKey, aiSessionReset, aiFeedback, aiExtrasHtml, aiTypingHtml,
    paintUserChip, guestCart, elFromText, closestByTag, plural,
    toggleTheme, applyTheme, theme: { current: activeTheme, apply: applyTheme, toggle: toggleTheme },
  };

  // Al cargar: rutas, identidad y badge
  document.addEventListener('DOMContentLoaded', () => {
    fixLinks();
    paintUserChip(getUser());
    // Banners estáticos de los mockups: la tienda opera en USD (envío gratis > $49.99)
    document.querySelectorAll('span,div').forEach((el) => {
      if (el.children.length === 0 && /env[ií]os express gratis.*\$49\.900/i.test(el.textContent)) {
        el.textContent = el.textContent.replace(/\$49\.900/g, '$49.99');
      }
    });
    localizeThresholds();
    updateCartBadge();
  });
})();

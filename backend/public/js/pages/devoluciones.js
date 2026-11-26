/* Devoluciones: calcula la fecha límite de los 30 días */
(function () {
  const form = document.getElementById('plazoForm');
  const input = document.getElementById('plazoFecha');
  const out = document.getElementById('plazoOut');
  if (!form || !input || !out) return;

  const DIAS = 30;

  function hoyISO() {
    const d = new Date();
    const off = d.getTimezoneOffset();
    return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
  }

  input.max = hoyISO();

  function formato(d) {
    return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const valor = input.value;
    if (!valor) return;
    const entrega = new Date(`${valor}T12:00:00`);
    if (Number.isNaN(entrega.getTime())) {
      out.textContent = 'Esa fecha no es válida.';
      out.style.color = 'var(--primary)';
      return;
    }
    if (entrega > new Date()) {
      out.textContent = 'La fecha de entrega no puede estar en el futuro.';
      out.style.color = 'var(--primary)';
      return;
    }
    const limite = new Date(entrega.getTime());
    limite.setDate(limite.getDate() + DIAS);

    const diasRestantes = Math.ceil((limite - new Date()) / 86400000);
    out.style.color = diasRestantes < 0 ? 'var(--primary)' : 'var(--text-main)';
    if (diasRestantes < 0) {
      out.textContent = `El plazo venció el ${formato(limite)}. Si la prenda llegó con un defecto, escríbenos: ese caso se revisa aparte.`;
      return;
    }
    const texto = diasRestantes === 0
      ? 'Hoy es el último día del plazo.'
      : `Te ${diasRestantes === 1 ? 'queda 1 día' : `quedan ${diasRestantes} días`}.`;
    out.textContent = `Puedes devolverlo hasta el ${formato(limite)}. ${texto}`;
  });
})();

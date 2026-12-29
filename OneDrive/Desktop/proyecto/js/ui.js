// Small UI helpers: messages, toasts, confirmation dialog, money inputs, icons.
import { esc } from './api.js';

export function mensaje(el, texto, tipo = 'error') {
  el.innerHTML = texto ? `<div class="msg ${tipo}" role="alert">${esc(texto)}</div>` : '';
}

export function toast(texto, tipo = '') {
  const caja = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = `toast ${tipo}`;
  t.textContent = texto;
  caja.appendChild(t);
  setTimeout(() => t.remove(), 4200);
}

// Disables a button while an async action runs, so nothing is sent twice.
export async function conBoton(boton, fn) {
  if (boton) boton.disabled = true;
  try { await fn(); } finally { if (boton) boton.disabled = false; }
}

// Accessible confirmation dialog (replaces window.confirm). Resolves true / false.
export function confirmar(titulo, texto, botonOk = 'Sí, continuar') {
  return new Promise((resolver) => {
    const d = document.createElement('dialog');
    d.innerHTML = `<h2>${esc(titulo)}</h2><p>${esc(texto)}</p>
      <div class="acciones"><button class="btn" data-r="1">${esc(botonOk)}</button><button class="btn sec" data-r="0">Cancelar</button></div>`;
    d.addEventListener('click', (e) => { const r = e.target.dataset?.r; if (r !== undefined) d.close(r); });
    d.addEventListener('close', () => { resolver(d.returnValue === '1'); d.remove(); });
    document.body.appendChild(d);
    d.showModal();
  });
}

// Money inputs: show thousands separators while typing ("1500000" -> "1.500.000").
export const leerCOP = (valor) => Number(String(valor ?? '').replace(/\D/g, '')) || 0;
export function entradaDinero(input) {
  input.setAttribute('inputmode', 'numeric');
  input.setAttribute('autocomplete', 'off');
  input.addEventListener('input', () => {
    const n = leerCOP(input.value);
    input.value = n ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '';
  });
}
export const campoDinero = (id, etiqueta, valor = '', ayuda = '') =>
  `<label for="${id}">${esc(etiqueta)}</label><input id="${id}" data-dinero value="${valor ? String(valor).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : ''}" placeholder="$0" required>${ayuda ? `<p class="ayuda">${esc(ayuda)}</p>` : ''}`;
export const activarDinero = (raiz) => raiz.querySelectorAll('input[data-dinero], input[inputmode="numeric"]').forEach(entradaDinero);

export const CATEGORIAS = ['Vivienda', 'Servicios', 'Alimentación', 'Cuidado personal', 'Ropa', 'Transporte', 'Salud', 'Educación', 'Impuestos', 'Ahorro', 'Otros'];
// Conserva la categoría antigua al editar un registro que ya la tenía.
export const opcionesCategoria = (sel = '') => (sel && !CATEGORIAS.includes(sel) ? [...CATEGORIAS, sel] : CATEGORIAS)
  .map((c) => `<option ${c === sel ? 'selected' : ''}>${c}</option>`).join('');

// Barra de progreso: pct 0..100
export const barra = (pct, clase = '') =>
  `<div class="progreso ${clase}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><span style="width:${Math.min(100, Math.max(0, pct))}%"></span></div>`;

export const insignia = (estado) => {
  const e = String(estado).toLowerCase();
  const clase = e === 'pagado' || e === 'recibido' ? '' : e === 'reservado' ? 'reservado' : e === 'pendiente' ? 'pendiente' : 'off';
  return `<span class="insignia ${clase}">${esc(estado)}</span>`;
};

// Line icons (24px grid)
const ICONOS = {
  tarjeta: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  inicio: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  'gastos-dia': '<path d="M6 8h12l-1 12H7z"/><path d="M9 8V6a3 3 0 016 0v2"/>',
  ingresos: '<path d="M12 19V5"/><path d="M5 12l7-7 7 7"/>',
  gastos: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  pagos: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  protegido: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  balances: '<path d="M21 12A9 9 0 1112 3v9z"/><path d="M15 3.5A9 9 0 0120.5 9H15z"/>',
  reportes: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  historial: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  usuarios: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M18 14a6.5 6.5 0 013.5 6"/>',
  mas: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  salir: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>',
};
export const icono = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n]}</svg>`;

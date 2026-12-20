// Supabase client, money formatting and small helpers shared by all views.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

let cliente = null;

// Public settings come from /api/config, which reads Vercel environment variables.
export async function iniciar() {
  const resp = await fetch('/api/config');
  const cfg = await resp.json();
  if (!cfg.url || !cfg.anonKey) throw new Error('Falta configurar Supabase en las variables de entorno.');
  cliente = createClient(cfg.url, cfg.anonKey);
  return cliente;
}

export const db = () => cliente;

// Login names are mapped to an internal email (users never see it).
export const emailDe = (usuario) => `${String(usuario).trim().toLowerCase()}@hogar.local`;

// COP format without decimals: $100.000 (negative: -$100.000)
export function cop(n) {
  const v = Math.round(Number(n) || 0);
  const texto = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '-$' : '$') + texto;
}

export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Turns database/network errors into plain Spanish. Our own rule messages are already in Spanish.
export function msgError(e) {
  const m = String(e?.message || e || '');
  if (/^(Dinero|Este gasto|El pago|No se puede|El gasto|Sin acceso|No hay tanto|La liberación)/.test(m)) return m;
  if (/row-level security|permission denied/i.test(m)) return 'No tienes permiso para hacer esto.';
  if (/duplicate key|unique/i.test(m)) return 'Eso ya está registrado.';
  if (/check constraint/i.test(m)) return 'Revisa los valores: algo no cuadra.';
  if (/fetch|network/i.test(m)) return 'No hay conexión. Revisa el internet e intenta de nuevo.';
  return 'No se pudo guardar. Intenta de nuevo.';
}

// Loads a script from a CDN once (charts and PDF libraries are only needed on some screens).
const cargados = new Map();
export function cargarScript(url) {
  if (!cargados.has(url)) {
    cargados.set(url, new Promise((ok, fallo) => {
      const s = document.createElement('script');
      s.src = url; s.onload = ok; s.onerror = () => fallo(new Error('No se pudo cargar un componente. Revisa el internet.'));
      document.head.appendChild(s);
    }));
  }
  return cargados.get(url);
}

// Calls the admin-only serverless function with the current session token.
export async function llamarUsuarios(cuerpo) {
  const { data } = await cliente.auth.getSession();
  const resp = await fetch('/api/usuarios', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
    body: JSON.stringify(cuerpo),
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json.error || 'No se pudo completar la acción');
  return json;
}

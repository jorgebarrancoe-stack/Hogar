// Shared helpers for serverless functions and scripts (server side only).
import { createClient } from '@supabase/supabase-js';
import { randomInt } from 'node:crypto';

// Client with the service-role key: bypasses RLS, so it must never reach the browser.
export function adminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Faltan las variables SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Login names are turned into an internal email so elderly users do not need a real one.
export function normalizarUsuario(usuario) {
  const u = String(usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(u)) {
    throw new Error('El usuario debe tener entre 3 y 30 letras, números, punto o guion, sin espacios ni tildes');
  }
  return u;
}

export const emailDe = (usuario) => `${normalizarUsuario(usuario)}@hogar.local`;

// Readable temporary password (no look-alike characters such as 0/O or 1/l).
export function claveTemporal(largo = 10) {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let clave = '';
  for (let i = 0; i < largo; i++) clave += letras[randomInt(letras.length)];
  return clave;
}

export const MAX_USUARIOS = 5;

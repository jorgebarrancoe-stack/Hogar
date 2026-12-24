// Data loading. Supabase returns at most 1000 rows per request, so lists are read page by page.
import { db } from './api.js';

async function todo(construir) {
  const filas = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await construir().range(desde, desde + 999);
    if (error) throw error;
    filas.push(...data);
    if (data.length < 1000) break;
  }
  return filas;
}

const de = (tabla, id, orden) => () => {
  let q = db().from(tabla).select('*').eq('cartera_id', id);
  for (const o of orden) q = q.order(o);
  return q.order('id');
};

export const cargar = {
  movs: (id) => todo(de('movimientos', id, ['fecha', 'creado_en'])),
  tarjeta: (id) => todo(de('tarjeta_movimientos', id, ['fecha', 'creado_en'])),
  async cupo(id) {
    const { data, error } = await db().from('tarjeta_cupos').select('cupo').eq('cartera_id', id).maybeSingle();
    if (error) throw error;
    return Number(data?.cupo || 0);
  },
  gastosMes: (id) => todo(de('gastos_mes', id, ['mes', 'fecha_limite'])),
  gastos: (id) => todo(de('gastos', id, ['creado_en'])),
  aportes: (id) => todo(de('protegido_aportes', id, ['fecha', 'creado_en'])),
  ingresos: (id) => todo(de('ingresos', id, ['fecha', 'creado_en'])),
  reportes: (id) => todo(de('reportes', id, ['desde'])),
  async saldo(id) {
    const { data, error } = await db().from('v_saldos').select('saldo, reservado').eq('cartera_id', id).single();
    if (error) throw error;
    return { saldo: Number(data.saldo), reservado: Number(data.reservado) };
  },
  // Names of the people of the household, to show who registered each movement.
  async nombres() {
    const { data } = await db().from('miembros').select('user_id, nombre');
    return Object.fromEntries((data || []).map((m) => [m.user_id, m.nombre]));
  },
};

// Throws the Supabase error so views can show a friendly message.
export async function ok(promesa) {
  const { data, error } = await promesa;
  if (error) throw error;
  return data;
}

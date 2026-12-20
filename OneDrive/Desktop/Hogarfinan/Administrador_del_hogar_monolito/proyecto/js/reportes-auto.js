// Automatic reports. There is no server job, so every time a wallet is opened we save a frozen
// snapshot of each week, fortnight and month that has already ended and has no report yet.
import { db } from './api.js';
import { cargar } from './data.js';
import { hoyISO, periodoDe, periodoAnterior, calcBalance, sumarDias } from './calc.js';

const MAX_POR_TIPO = 24; // never look further back than this many periods

export async function asegurarReportes(carteraId) {
  const [movs, gastosMes, aportes, existentes] = await Promise.all([
    cargar.movs(carteraId), cargar.gastosMes(carteraId), cargar.aportes(carteraId), cargar.reportes(carteraId),
  ]);
  if (!movs.length && !gastosMes.length) return 0;

  const primera = [...movs.map((m) => m.fecha), ...gastosMes.map((g) => g.fecha_limite).filter(Boolean)].sort()[0];
  const hoy = hoyISO();
  const hechos = new Set(existentes.map((r) => `${r.periodo}|${r.desde}`));
  const nuevos = [];

  for (const tipo of ['semanal', 'quincenal', 'mensual']) {
    let p = periodoAnterior(periodoDe(tipo, hoy)); // the latest period that has fully ended
    for (let i = 0; i < MAX_POR_TIPO && p.hasta >= primera; i++, p = periodoAnterior(p)) {
      if (hechos.has(`${tipo}|${p.desde}`)) continue;
      const datos = calcBalance({ movs, gastosMes, aportes }, p.desde, p.hasta);
      // A period with nothing in it is not saved: no invented reports.
      if (!datos.detalle.length && !datos.pendientes.length) continue;
      nuevos.push({ cartera_id: carteraId, periodo: tipo, desde: p.desde, hasta: p.hasta, datos });
    }
  }
  if (!nuevos.length) return 0;
  // Two open tabs may race: the unique index makes the second insert a harmless duplicate.
  await db().from('reportes').upsert(nuevos, { onConflict: 'cartera_id,periodo,desde', ignoreDuplicates: true });
  return nuevos.length;
}
export { sumarDias };

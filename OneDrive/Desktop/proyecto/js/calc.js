// Pure calculation helpers (no DOM, no network) so they can be tested in Node.
// Dates are ISO strings "YYYY-MM-DD" in the user's local calendar; money is integer COP.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const nombreMes = (m) => MESES[m];

const pad = (n) => String(n).padStart(2, '0');
export const aISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const deISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const hoyISO = () => aISO(new Date());
export const sumarDias = (iso, n) => { const d = deISO(iso); d.setDate(d.getDate() + n); return aISO(d); };
export const inicioMes = (iso) => iso.slice(0, 7) + '-01';
export const finMes = (iso) => { const d = deISO(iso); return aISO(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
// First fortnight: days 1-15. Second: day 16 to the end of the month.
export const quincenaDe = (iso) => (Number(iso.slice(8, 10)) <= 15 ? 1 : 2);

// Returns the end date after n fortnights, counting the current one.
export function fechaLimiteQuincenas(hoy, n) {
  const d = deISO(hoy);
  const indice = (d.getFullYear() * 12 + d.getMonth()) * 2 + quincenaDe(hoy) - 1 + Number(n) - 1;
  const q = indice % 2;
  const mes = Math.floor(indice / 2);
  const anio = Math.floor(mes / 12);
  const mesDelAnio = mes % 12;
  return aISO(q === 0 ? new Date(anio, mesDelAnio, 15) : new Date(anio, mesDelAnio + 1, 0));
}

// Splits an amount between the two fortnights. The leftover peso goes to the second one,
// exactly like repartir() in the database, so both sides always agree.
export function repartir(valor, pctQ1) {
  const q1 = Math.floor((valor * pctQ1) / 100);
  return { q1, q2: valor - q1 };
}

// ---------------------------------------------------------------- Periods
export function periodoDe(tipo, iso) {
  if (tipo === 'semanal') {
    const lunes = sumarDias(iso, -((deISO(iso).getDay() + 6) % 7));
    return { tipo, desde: lunes, hasta: sumarDias(lunes, 6) };
  }
  if (tipo === 'mensual') return { tipo, desde: inicioMes(iso), hasta: finMes(iso) };
  const mes = inicioMes(iso);
  return quincenaDe(iso) === 1 ? { tipo: 'quincenal', desde: mes, hasta: mes.slice(0, 8) + '15' }
    : { tipo: 'quincenal', desde: mes.slice(0, 8) + '16', hasta: finMes(iso) };
}
export const periodoAnterior = (p) => periodoDe(p.tipo, sumarDias(p.desde, -1));
export const periodoSiguiente = (p) => periodoDe(p.tipo, sumarDias(p.hasta, 1));

const fechaCorta = (iso) => `${Number(iso.slice(8, 10))} de ${MESES[Number(iso.slice(5, 7)) - 1]}`;
export function etiquetaPeriodo(p) {
  const mes = MESES[Number(p.desde.slice(5, 7)) - 1];
  const anio = p.desde.slice(0, 4);
  if (p.tipo === 'mensual') return `${mes[0].toUpperCase()}${mes.slice(1)} ${anio}`;
  if (p.tipo === 'quincenal') return `${quincenaDe(p.desde) === 1 ? '1.ª' : '2.ª'} quincena de ${mes} ${anio}`;
  return `Semana del ${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}`;
}
export const fechaLarga = (iso) => `${fechaCorta(iso)} de ${iso.slice(0, 4)}`;

// ---------------------------------------------------------------- Saving plan for big payments
const indiceQuincena = (iso) => (Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1) * 2 + quincenaDe(iso) - 1;
// How many fortnights are left, counting the current one, until the due date (at least 1).
export const quincenasRestantes = (hoy, limite) => Math.max(1, indiceQuincena(limite) - indiceQuincena(hoy) + 1);
// How much to set aside each fortnight to reach the total by the due date.
export const cuotaSugerida = (valor, reservado, hoy, limite) =>
  Math.ceil(Math.max(0, valor - reservado) / quincenasRestantes(hoy, limite));

// ---------------------------------------------------------------- Balance of a period
const EFECTO = { ingreso: 1, ajuste: 1, pago: -1, gasto_extra: -1 };
const efecto = (m) => (EFECTO[m.tipo] || 0) * Number(m.valor);
const dentro = (f, desde, hasta) => f >= desde && f <= hasta;
const suma = (arr, f = (x) => Number(x.valor)) => arr.reduce((t, x) => t + f(x), 0);

// Builds the full balance (the same structure that is frozen into saved reports).
export function calcBalance({ movs, gastosMes, aportes }, desde, hasta) {
  const enPeriodo = movs.filter((m) => dentro(m.fecha, desde, hasta));
  const pagosHogar = enPeriodo.filter((m) => m.tipo === 'pago');
  const gastosDia = enPeriodo.filter((m) => m.tipo === 'gasto_extra');
  const pagos = [...pagosHogar, ...gastosDia];
  const ingresos = enPeriodo.filter((m) => m.tipo === 'ingreso');

  const saldoInicial = suma(movs.filter((m) => m.fecha < desde), efecto);
  const totalIngresos = suma(ingresos);
  const ajustes = suma(enPeriodo.filter((m) => m.tipo === 'ajuste'));
  const totalPagado = suma(pagos);
  const totalPagosHogar = suma(pagosHogar);
  const totalGastosDia = suma(gastosDia);
  const reservado = suma(movs.filter((m) => m.fecha <= hasta && m.tipo === 'reserva'))
    - suma(movs.filter((m) => m.fecha <= hasta && m.tipo === 'liberacion'));

  // Obligations due in the period that were not paid by its end (reserved ones are still "to pay").
  const pendientes = gastosMes
    .filter((g) => g.fecha_limite && dentro(g.fecha_limite, desde, hasta) && (g.estado !== 'pagado' || g.fecha_pago > hasta))
    .map((g) => ({ nombre: g.nombre, categoria: g.categoria, valor: Number(g.valor), fecha_limite: g.fecha_limite, estado: g.estado === 'reservado' ? 'Reservado' : 'Pendiente' }));

  const porCategoria = {};
  for (const m of pagos) {
    const c = m.categoria || 'Sin categoría';
    (porCategoria[c] ||= { categoria: c, total: 0, items: [] });
    porCategoria[c].total += Number(m.valor);
    porCategoria[c].items.push({ fecha: m.fecha, concepto: m.concepto, valor: Number(m.valor), descripcion: m.descripcion || '' });
  }
  const categorias = Object.values(porCategoria).sort((a, b) => b.total - a.total);

  const detalle = enPeriodo
    .filter((m) => m.tipo !== 'liberacion')
    .map((m) => ({
      fecha: m.fecha, tipo: m.tipo, concepto: m.concepto, categoria: m.categoria || '', valor: Number(m.valor),
      quincena: m.quincena || quincenaDe(m.fecha),
       estado: { ingreso: 'Recibido', pago: 'Pago del hogar', gasto_extra: 'Gasto del día', reserva: 'Reservado', ajuste: 'Ajuste' }[m.tipo],
      descripcion: m.descripcion || '',
    }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

  return {
    desde, hasta, saldoInicial, ingresos: totalIngresos, ajustes, pagado: totalPagado,
    pagosHogar: totalPagosHogar, gastosDia: totalGastosDia, totalSalidas: totalPagado, reservado,
    pendiente: suma(pendientes, (g) => g.valor), saldoFinal: saldoInicial + totalIngresos + ajustes - totalPagado,
    diferencia: totalIngresos - totalPagado,
    porQuincena: {
      q1: suma(pagos.filter((m) => quincenaDe(m.fecha) === 1)), q2: suma(pagos.filter((m) => quincenaDe(m.fecha) === 2)),
    },
    protegido: suma((aportes || []).filter((a) => a.fecha <= hasta), (a) => a.tipo === 'retiro' ? -Number(a.valor) : Number(a.valor)),
    categorias, pendientes, detalle,
  };
}

// Spending per month for the last n months up to the month of `hastaISO` (oldest first).
export function gastoPorMes(movs, hastaISO, n = 6) {
  const salida = [];
  let ref = inicioMes(hastaISO);
  for (let i = 0; i < n; i++) {
    const clave = ref.slice(0, 7);
    const total = suma(movs.filter((m) => (m.tipo === 'pago' || m.tipo === 'gasto_extra') && m.fecha.slice(0, 7) === clave));
    salida.unshift({ clave, etiqueta: `${MESES[Number(clave.slice(5)) - 1].slice(0, 3)} ${clave.slice(2, 4)}`, total });
    ref = inicioMes(sumarDias(ref, -1));
  }
  return salida;
}

// Change between two amounts: { dif, pct } (pct is null when there is no base to compare to).
export function variacion(actual, anterior) {
  return { dif: actual - anterior, pct: anterior ? Math.round(((actual - anterior) / anterior) * 100) : null };
}

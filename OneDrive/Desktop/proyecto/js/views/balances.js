// Live balances for a week, fortnight (default) or month, with comparisons.
import { ctx } from '../estado.js';
import { cargar } from '../data.js';
import { cop, esc } from '../api.js';
import { hoyISO, periodoDe, periodoAnterior, periodoSiguiente, etiquetaPeriodo, calcBalance, gastoPorMes, variacion, quincenaDe, fechaLarga } from '../calc.js';
import { htmlBalance, dibujarGraficos } from '../balance-ui.js';
import { barras } from '../charts.js';
import { organizar } from '../balances-orden.js';
import { conBoton, toast } from '../ui.js';

let tipo = 'quincenal';
let periodo = null;

const cambio = (v, bueno) => {
  if (!v.dif) return '<span class="cambia">igual que antes</span>';
  const sube = v.dif > 0;
  const mal = bueno === 'sube' ? !sube : sube; // for income, going up is good
  return `<span class="cambia ${mal ? 'sube' : 'baja'}">${sube ? 'subió' : 'bajó'} ${cop(Math.abs(v.dif))}${v.pct === null ? '' : ` (${Math.abs(v.pct)}%)`}</span>`;
};

export async function render(el) {
  const id = ctx.cartera.id;
  const [movs, gastosMes, aportes, tarjeta] = await Promise.all([cargar.movs(id), cargar.gastosMes(id), cargar.aportes(id), cargar.tarjeta(id)]);
  const hoy = hoyISO();
  if (!periodo || periodo.tipo !== tipo) periodo = periodoDe(tipo, hoy);

  const datos = { movs, gastosMes, aportes };
  const b = calcBalance(datos, periodo.desde, periodo.hasta);
  const ant = periodoAnterior(periodo);
  const bAnt = calcBalance(datos, ant.desde, ant.hasta);
  const esActual = periodo.desde <= hoy && hoy <= periodo.hasta;

  // Categories compared with the previous period
  const nombres = [...new Set([...b.categorias, ...bAnt.categorias].map((c) => c.categoria))];
  const valorCat = (bal, n) => bal.categorias.find((c) => c.categoria === n)?.total || 0;

  const enPeriodo = (x) => x.fecha >= periodo.desde && x.fecha <= periodo.hasta;
  const seccion = (titulo, lista, vacio) => `<section class="panel extra"><h2>${titulo}</h2>
    ${lista.length ? [...lista].reverse().map((x) => `<div class="fila"><span>${esc(x.texto)}<span class="sub">${fechaLarga(x.fecha)} · ${esc(x.detalle || '')}</span></span><span class="valor">${cop(x.valor)}</span></div>`).join('')
      + `<div class="fila total"><span>Total</span><span class="valor">${cop(lista.reduce((t, x) => t + x.valor, 0))}</span></div>`
      : `<p class="vacio">${vacio}</p>`}</section>`;

  const compras = tarjeta.filter((t) => t.tipo === 'compra' && enPeriodo(t));
  const sumar = (l) => l.reduce((t, x) => t + Number(x.valor), 0);
  const aportado = sumar(aportes.filter((x) => x.tipo !== 'retiro' && enPeriodo(x)));
  const retirado = sumar(aportes.filter((x) => x.tipo === 'retiro' && enPeriodo(x)));
  // Gráfica principal: suma las compras con tarjeta y quita su pago, para no contar dos veces.
  const mapa = new Map(b.categorias.filter((c) => c.categoria !== 'Tarjeta de crédito')
    .map((c) => [c.categoria, { ...c, items: [...c.items] }]));
  compras.forEach((t) => {
    const nombre = t.categoria || 'Otros';
    const c = mapa.get(nombre) || { categoria: nombre, total: 0, items: [] };
    c.total += Number(t.valor);
    c.items.push({ concepto: `${t.concepto} (tarjeta)`, fecha: t.fecha, valor: Number(t.valor) });
    mapa.set(nombre, c);
  });
  const categorias = [...mapa.values()].sort((x, y) => y.total - x.total);
  const grafica = { ...b, categorias, pagado: categorias.reduce((t, c) => t + c.total, 0) };

  el.innerHTML = `
     <div class="titulo"><div><h1>Balances</h1><p class="suave">Diferencia los pagos del hogar de los gastos del día y muestra el total de salidas.</p></div></div>
    <div class="opciones" id="tipos" role="group" aria-label="Tipo de período">
      ${[['semanal', 'Semana'], ['quincenal', 'Quincena'], ['mensual', 'Mes']].map(([k, t]) => `<button type="button" data-t="${k}" aria-pressed="${tipo === k}">${t}</button>`).join('')}
    </div>
    <div class="selector-periodo" style="margin-top:1rem">
      <button class="btn sec chico" id="ant" aria-label="Período anterior">‹ Anterior</button>
      <div class="actual">${esc(etiquetaPeriodo(periodo))}${esActual ? ' <span class="insignia">en curso</span>' : ''}</div>
      <button class="btn sec chico" id="sig" ${periodo.hasta >= hoy ? 'disabled' : ''} aria-label="Período siguiente">Siguiente ›</button>
    </div>
    ${esActual ? '<p class="suave">Este período todavía no termina: las cifras cambian a medida que registras movimientos.</p>' : ''}

    ${htmlBalance(grafica)}

    <section class="panel extra"><h2>Cartera, tarjeta y dinero protegido</h2><div class="grafico"><canvas id="g-todo" aria-label="Comparación con tarjeta y dinero protegido"></canvas></div></section>

    ${seccion('Compras con tarjeta', tarjeta.filter((t) => t.tipo === 'compra' && enPeriodo(t))
      .map((t) => ({ texto: t.concepto, detalle: t.categoria, fecha: t.fecha, valor: Number(t.valor) })), 'No hubo compras con tarjeta en este período.')}
    ${seccion('Movimientos de dinero protegido', aportes.filter(enPeriodo)
      .map((a) => ({ texto: a.descripcion || (a.tipo === 'retiro' ? 'Retiro protegido' : 'Aporte protegido'), detalle: a.tipo === 'retiro' ? 'Retiro' : 'Aporte', fecha: a.fecha, valor: a.tipo === 'retiro' ? -Number(a.valor) : Number(a.valor) })), 'No hubo movimientos protegidos en este período.')}

    <section class="panel"><h2>Comparado con ${esc(etiquetaPeriodo(ant))}</h2>
       <div class="fila"><span class="etiqueta">Pagos del hogar</span><span class="valor">${cop(b.pagosHogar)} · ${cambio(variacion(b.pagosHogar, bAnt.pagosHogar), 'baja')}</span></div>
       <div class="fila"><span class="etiqueta">Gastos del día</span><span class="valor">${cop(b.gastosDia)} · ${cambio(variacion(b.gastosDia, bAnt.gastosDia), 'baja')}</span></div>
       <div class="fila"><span class="etiqueta">Total de salidas</span><span class="valor">${cop(b.totalSalidas)} · ${cambio(variacion(b.totalSalidas, bAnt.totalSalidas), 'baja')}</span></div>
      <div class="fila"><span class="etiqueta">Ingresos</span><span class="valor">${cop(b.ingresos)} · ${cambio(variacion(b.ingresos, bAnt.ingresos), 'sube')}</span></div>
      ${nombres.map((n) => `<div class="fila"><span class="etiqueta">${esc(n)}</span><span class="valor">${cop(valorCat(b, n))} · ${cambio(variacion(valorCat(b, n), valorCat(bAnt, n)), 'baja')}</span></div>`).join('')}
      ${tipo === 'mensual' ? `<div class="fila"><span class="etiqueta">1.ª quincena frente a 2.ª</span><span class="valor">${cop(b.porQuincena.q1)} y ${cop(b.porQuincena.q2)}</span></div>` : ''}
      ${tipo === 'quincenal' ? `<p class="ayuda">Esta es la ${quincenaDe(periodo.desde) === 1 ? '1.ª' : '2.ª'} quincena. Cambia a "Mes" para comparar las dos quincenas en un mismo gráfico.</p>` : ''}
    </section>
    <section class="panel"><h2>Gasto mes a mes</h2><div class="grafico"><canvas id="g-meses" aria-label="Gastos de los últimos meses"></canvas></div>
      ${tipo === 'mensual' ? '<div class="grafico" style="margin-top:1rem"><canvas id="g-q" aria-label="Primera y segunda quincena"></canvas></div>' : ''}</section>`;

  el.querySelectorAll('#tipos button').forEach((x) => x.addEventListener('click', () => { tipo = x.dataset.t; periodo = periodoDe(tipo, hoy); render(el); }));
  el.querySelector('#ant').addEventListener('click', () => { periodo = ant; render(el); });
  el.querySelector('#sig').addEventListener('click', () => { periodo = periodoSiguiente(periodo); render(el); });

  // Se muestran junto al balance general, no al final de la página.
  el.querySelector('section.protegido-panel').after(...el.querySelectorAll('.extra'));
  await dibujarGraficos(el, grafica);
  await barras(el.querySelector('#g-todo'), ['Pagos del hogar', 'Gastos del día', 'Compras con tarjeta', 'Aportes protegidos', 'Retiros protegidos'],
    [{ nombre: 'Valor', valores: [b.pagosHogar, b.gastosDia, sumar(compras), aportado, retirado], color: '#53307e' }], { horizontal: true });
  const meses = gastoPorMes(movs, periodo.hasta, 6);
  await barras(el.querySelector('#g-meses'), meses.map((m) => m.etiqueta), [{ nombre: 'Gastado', valores: meses.map((m) => m.total) }]);
  if (tipo === 'mensual') await barras(el.querySelector('#g-q'), ['1.ª quincena', '2.ª quincena'], [{ nombre: 'Gastado', valores: [b.porQuincena.q1, b.porQuincena.q2] }]);
  // PDF del período en pantalla, calculado con los datos de este momento.
  const pdf = document.createElement('button');
  pdf.type = 'button';
  pdf.className = 'btn bloque';
  pdf.textContent = 'Descargar PDF';
  pdf.addEventListener('click', () => conBoton(pdf, async () => {
    try {
      const { descargarPDF } = await import('../pdf.js');
      await descargarPDF({ periodo: tipo, desde: periodo.desde, hasta: periodo.hasta, datos: b, extras: [
        ['Compras con tarjeta', compras.map((c) => [fechaLarga(c.fecha), c.concepto, cop(c.valor)])],
        ['Dinero protegido', aportes.filter(enPeriodo).map((a) => [fechaLarga(a.fecha), `${a.tipo === 'retiro' ? 'Retiro' : 'Aporte'}: ${a.descripcion || ''}`, cop(a.valor)])],
      ] }, ctx.cartera.tipo === 'hogar' ? 'Cartera del hogar' : 'Mi cartera');
      toast('PDF listo');
    } catch (e) { toast(e.message || 'No se pudo crear el PDF', 'error'); }
  }));
  el.querySelector('.selector-periodo').after(pdf);
  organizar(el, b);
}

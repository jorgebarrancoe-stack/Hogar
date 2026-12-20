// Shared balance layout, used by the live "Balances" screen and by saved reports.
import { cop, esc } from './api.js';
import { fechaLarga } from './calc.js';
import { insignia } from './ui.js';
import { torta, barras } from './charts.js';

const fila = (t, v, extra = '') => `<div class="fila ${extra}"><span class="etiqueta">${t}</span><span class="valor">${v}</span></div>`;

export function htmlBalance(b) {
  const pagosHogar = b.pagosHogar ?? b.pagado ?? 0;
  const gastosDia = b.gastosDia ?? 0;
  const totalSalidas = b.totalSalidas ?? b.pagado ?? 0;
  const hayGastos = b.categorias.length > 0;
  return `
    <section class="panel"><h2>Balance general</h2>
      ${fila('Saldo al inicio', cop(b.saldoInicial))}
      ${fila('Ingresos recibidos', cop(b.ingresos))}
      ${b.ajustes ? fila('Ajustes de saldo', cop(b.ajustes)) : ''}
       ${fila('Pagos del hogar', cop(pagosHogar))}
       ${fila('Gastos del día', cop(gastosDia))}
       ${fila('Total de salidas', cop(totalSalidas))}
      ${fila('Dinero reservado', cop(b.reservado))}
      ${fila('Pagos que faltan', cop(b.pendiente))}
      ${fila('Saldo al final', cop(b.saldoFinal), 'total')}
      ${fila('Ingresos menos gastos', `<span style="${b.diferencia < 0 ? 'color:var(--alerta)' : ''}">${cop(b.diferencia)}</span>`)}
    </section>
    <section class="protegido-panel"><div><p>Dinero protegido (aparte, no entra en este balance)</p><div class="cifra">${cop(b.protegido)}</div></div></section>

    <section class="panel"><h2>¿En qué se fue la plata?</h2>
      ${hayGastos ? `<div class="grafico"><canvas id="g-torta" aria-label="Gastos por categoría"></canvas></div>
        <p class="ayuda">Toca una parte del gráfico para ver el detalle de esa categoría.</p><div id="detalle-torta"></div>`
        : '<p class="vacio">No hay gastos pagados en este período.</p>'}
    </section>
    ${hayGastos ? `<section class="panel"><h2>Comparar categorías</h2><div class="grafico"><canvas id="g-barras" aria-label="Gasto por categoría"></canvas></div></section>
    <section class="panel"><h2>Ingresos frente a gastos</h2><div class="grafico"><canvas id="g-balance" aria-label="Ingresos y gastos"></canvas></div></section>` : ''}

    ${hayGastos ? `<section class="panel"><h2>Detalle por categoría</h2>
      ${b.categorias.map((c) => `<h3 style="margin-top:1rem">${esc(c.categoria)} — ${cop(c.total)}</h3>
        ${c.items.map((i) => `<div class="fila"><span>${esc(i.concepto)}<span class="sub">${fechaLarga(i.fecha)}${i.descripcion ? ' · ' + esc(i.descripcion) : ''}</span></span><span class="valor">${cop(i.valor)}</span></div>`).join('')}
        <div class="fila total"><span>Total de ${esc(c.categoria)}</span><span class="valor">${cop(c.total)}</span></div>`).join('')}
    </section>` : ''}

    ${b.pendientes.length ? `<section class="panel"><h2>Pagos que faltan</h2>
      ${b.pendientes.map((g) => `<div class="fila"><span>${esc(g.nombre)}<span class="sub">${esc(g.categoria)} · hasta el ${fechaLarga(g.fecha_limite)}</span></span><span class="valor">${cop(g.valor)} ${insignia(g.estado)}</span></div>`).join('')}</section>` : ''}

    <section class="panel"><h2>Todos los movimientos</h2>
      ${b.detalle.length ? `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Qué pasó</th><th>Categoría</th><th>Quincena</th><th>Estado</th><th class="num">Valor</th></tr></thead><tbody>
        ${b.detalle.map((m) => `<tr><td>${fechaLarga(m.fecha)}</td><td>${esc(m.concepto)}${m.descripcion ? `<div class="suave">${esc(m.descripcion)}</div>` : ''}</td><td>${esc(m.categoria)}</td><td>${m.quincena}.ª</td><td>${insignia(m.estado)}</td><td class="num">${cop(m.valor)}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="vacio">No hubo movimientos en este período.</p>'}
    </section>`;
}

// Draws the charts that htmlBalance() reserved room for.
export async function dibujarGraficos(el, b) {
  if (!b.categorias.length) return;
  const pagosHogar = b.pagosHogar ?? b.pagado ?? 0;
  const gastosDia = b.gastosDia ?? 0;
  const detalle = el.querySelector('#detalle-torta');
  await torta(el.querySelector('#g-torta'), b.categorias, {
    onSelect: (i) => {
      const c = b.categorias[i];
      const pct = b.pagado ? Math.round((c.total / b.pagado) * 100) : 0;
      detalle.innerHTML = `<h3>${esc(c.categoria)}: ${cop(c.total)} (${pct}% de lo gastado)</h3>${c.items.map((x) => `<div class="fila"><span>${esc(x.concepto)}<span class="sub">${fechaLarga(x.fecha)}</span></span><span class="valor">${cop(x.valor)}</span></div>`).join('')}`;
    },
  });
  await barras(el.querySelector('#g-barras'), b.categorias.map((c) => c.categoria), [{ nombre: 'Gastado', valores: b.categorias.map((c) => c.total) }], { horizontal: true });
  await barras(el.querySelector('#g-balance'), ['Ingresos', 'Pagos del hogar', 'Gastos del día', 'Reservado', 'Faltan por pagar'],
    [{ nombre: 'Valor', valores: [b.ingresos, pagosHogar, gastosDia, b.reservado, b.pendiente], color: '#0f6b7a' }]);
}

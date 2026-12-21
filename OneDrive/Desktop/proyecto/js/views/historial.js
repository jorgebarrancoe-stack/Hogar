// History of every movement, with filters. Reservations and releases are shown too, as the brief asks.
import { ctx } from '../estado.js';
import { cargar } from '../data.js';
import { cop, esc } from '../api.js';
import { quincenaDe, fechaLarga, nombreMes } from '../calc.js';
import { insignia } from '../ui.js';

const TIPOS = { ingreso: 'Ingreso', pago: 'Pago', gasto_extra: 'Gasto del día', reserva: 'Reserva', liberacion: 'Reserva liberada', ajuste: 'Ajuste', protegido: 'Aporte protegido', retiro_protegido: 'Retiro protegido' };
const ESTADO = { ingreso: 'Recibido', pago: 'Pagado', gasto_extra: 'Pagado', reserva: 'Reservado', liberacion: 'Liberado', ajuste: 'Ajuste', protegido: 'Aporte protegido', retiro_protegido: 'Retiro protegido' };

export async function render(el) {
  const id = ctx.cartera.id;
  const [movs, aportes, nombres] = await Promise.all([cargar.movs(id), cargar.aportes(id), cargar.nombres()]);
  // Protected contributions already have a linked ledger adjustment; show them once.
  const todos = [
    ...movs.filter((m) => !m.protegido_aporte_id).map((m) => ({ ...m, q: m.quincena || quincenaDe(m.fecha) })),
    ...aportes.map((a) => ({ id: a.id, tipo: a.tipo === 'retiro' ? 'retiro_protegido' : 'protegido', concepto: a.descripcion || (a.es_inicial ? 'Saldo inicial protegido' : a.tipo === 'retiro' ? 'Retiro protegido' : 'Aporte protegido'), categoria: '', valor: a.tipo === 'retiro' ? -Number(a.valor) : Number(a.valor), fecha: a.fecha, q: quincenaDe(a.fecha), descripcion: '', creado_por: a.creado_por })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.creado_en || '').localeCompare(a.creado_en || ''));

  const meses = [...new Set(todos.map((m) => m.fecha.slice(0, 7)))];
  const categorias = [...new Set(todos.map((m) => m.categoria).filter(Boolean))].sort();

  el.innerHTML = `
    <div class="titulo"><div><h1>Historial</h1><p class="suave">Todo lo que ha pasado con el dinero, del más reciente al más antiguo.</p></div></div>
    <section class="panel"><div class="filtros">
      <div><label for="ft">Tipo</label><select id="ft"><option value="">Todos</option>${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label for="fm">Mes</label><select id="fm"><option value="">Todos</option>${meses.map((m) => `<option value="${m}">${nombreMes(Number(m.slice(5)) - 1)} ${m.slice(0, 4)}</option>`).join('')}</select></div>
      <div><label for="fq">Quincena</label><select id="fq"><option value="">Ambas</option><option value="1">1.ª</option><option value="2">2.ª</option></select></div>
      <div><label for="fc">Categoría</label><select id="fc"><option value="">Todas</option>${categorias.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
      <div><label for="fe">Estado</label><select id="fe"><option value="">Todos</option>${[...new Set(Object.values(ESTADO))].map((e) => `<option>${e}</option>`).join('')}</select></div>
      <div><label for="fd">Desde</label><input id="fd" type="date"></div>
      <div><label for="fh">Hasta</label><input id="fh" type="date"></div>
    </div></section>
    <section class="panel"><div id="resumen" class="suave"></div><div class="tabla-wrap" id="tabla"></div></section>`;

  const q = (s) => el.querySelector(s);
  function pintar() {
    const f = { t: q('#ft').value, m: q('#fm').value, q: q('#fq').value, c: q('#fc').value, e: q('#fe').value, d: q('#fd').value, h: q('#fh').value };
    const lista = todos.filter((m) => (!f.t || m.tipo === f.t) && (!f.m || m.fecha.startsWith(f.m)) && (!f.q || String(m.q) === f.q)
      && (!f.c || m.categoria === f.c) && (!f.e || ESTADO[m.tipo] === f.e) && (!f.d || m.fecha >= f.d) && (!f.h || m.fecha <= f.h));
    q('#resumen').textContent = `${lista.length} ${lista.length === 1 ? 'movimiento' : 'movimientos'}`;
    const MAX = 300;
    q('#tabla').innerHTML = lista.length ? `<table><thead><tr><th>Fecha</th><th>Qué pasó</th><th>Categoría</th><th>Quincena</th><th>Estado</th><th class="num">Valor</th></tr></thead><tbody>
      ${lista.slice(0, MAX).map((m) => `<tr><td>${fechaLarga(m.fecha)}</td><td><strong>${esc(m.concepto)}</strong><div class="suave">${esc(TIPOS[m.tipo])}${m.descripcion ? ' · ' + esc(m.descripcion) : ''}${nombres[m.creado_por] ? ' · ' + esc(nombres[m.creado_por]) : ''}</div></td>
        <td>${esc(m.categoria || '')}</td><td>${m.q}.ª</td><td>${insignia(ESTADO[m.tipo])}</td><td class="num">${cop(m.valor)}</td></tr>`).join('')}</tbody></table>
      ${lista.length > MAX ? `<p class="suave">Se muestran los ${MAX} más recientes. Usa los filtros para ver el resto.</p>` : ''}`
      : '<p class="vacio">No hay movimientos con estos filtros.</p>';
  }
  el.querySelectorAll('select, input').forEach((c) => c.addEventListener('input', pintar));
  pintar();
}

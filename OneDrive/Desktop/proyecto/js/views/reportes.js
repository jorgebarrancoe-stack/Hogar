// Saved reports. They are frozen snapshots: changing expenses later never alters them.
import { ctx } from '../estado.js';
import { cargar } from '../data.js';
import { esc } from '../api.js';
import { etiquetaPeriodo } from '../calc.js';
import { htmlBalance, dibujarGraficos } from '../balance-ui.js';
import { conBoton, toast } from '../ui.js';

let filtro = 'quincenal';

export async function render(el) {
  const id = ctx.cartera.id;
  const todos = await cargar.reportes(id);
  const lista = todos.filter((r) => r.periodo === filtro).sort((a, b) => b.desde.localeCompare(a.desde));
  const nombreCartera = ctx.cartera.tipo === 'hogar' ? 'Cartera del hogar' : 'Mi cartera';

  el.innerHTML = `
    <div class="titulo"><div><h1>Reportes</h1><p class="suave">Cuando termina una semana, una quincena o un mes, la app guarda su reporte. Se queda tal cual, aunque después cambies los gastos.</p></div></div>
    <div class="opciones" id="tipos" role="group" aria-label="Tipo de reporte">
      ${[['semanal', 'Semanales'], ['quincenal', 'Quincenales'], ['mensual', 'Mensuales']].map(([k, t]) => `<button type="button" data-t="${k}" aria-pressed="${filtro === k}">${t}</button>`).join('')}
    </div>
    <section class="panel" style="margin-top:1rem">
      ${lista.length ? lista.map((r) => `<div class="fila"><span>${esc(etiquetaPeriodo({ tipo: r.periodo, desde: r.desde, hasta: r.hasta }))}<span class="sub">Gastado ${new Intl.NumberFormat('es-CO').format(r.datos.pagado)} · ingresos ${new Intl.NumberFormat('es-CO').format(r.datos.ingresos)}</span></span>
        <span class="acciones" style="margin:0"><button class="btn sec chico" data-ver="${r.id}">Ver</button><button class="btn chico" data-pdf="${r.id}">Descargar PDF</button></span></div>`).join('')
        : '<p class="vacio">Todavía no hay reportes de este tipo. Aparecen cuando termina un período en el que hubo movimientos.</p>'}
    </section>
    <div id="detalle"></div>`;

  el.querySelectorAll('#tipos button').forEach((b) => b.addEventListener('click', () => { filtro = b.dataset.t; render(el); }));

  el.querySelectorAll('[data-ver]').forEach((b) => b.addEventListener('click', async () => {
    const r = lista.find((x) => x.id === b.dataset.ver);
    const caja = el.querySelector('#detalle');
    caja.innerHTML = `<div class="titulo"><h2>${esc(etiquetaPeriodo({ tipo: r.periodo, desde: r.desde, hasta: r.hasta }))}</h2>
      <button class="btn chico" id="pdf2">Descargar PDF</button></div>${htmlBalance(r.datos)}`;
    caja.scrollIntoView({ behavior: 'smooth' });
    caja.querySelector('#pdf2').addEventListener('click', (e) => bajar(e.currentTarget, r));
    await dibujarGraficos(caja, r.datos);
  }));
  el.querySelectorAll('[data-pdf]').forEach((b) => b.addEventListener('click', () => bajar(b, lista.find((x) => x.id === b.dataset.pdf))));

  function bajar(boton, r) {
    return conBoton(boton, async () => {
      try { const { descargarPDF } = await import('../pdf.js'); await descargarPDF(r, nombreCartera); toast('PDF listo'); }
      catch (e) { toast(e.message || 'No se pudo crear el PDF', 'error'); }
    });
  }
}

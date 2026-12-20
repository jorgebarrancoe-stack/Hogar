// Protected money: kept apart from the wallet and never used for expenses.
import { ctx } from '../estado.js';
import { cargar, ok } from '../data.js';
import { db, cop, esc, msgError } from '../api.js';
import { hoyISO, fechaLarga } from '../calc.js';
import { campoDinero, activarDinero, leerCOP, conBoton, mensaje, toast } from '../ui.js';

export async function render(el) {
  const id = ctx.cartera.id;
  const [aportes, nombres] = await Promise.all([cargar.aportes(id), cargar.nombres()]);
  const total = aportes.reduce((t, a) => t + Number(a.valor), 0);
  const inicial = aportes.find((a) => a.es_inicial);
  const lista = [...aportes].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en));

  el.innerHTML = `
    <div class="titulo"><div><h1>Dinero protegido</h1><p class="suave">Este dinero se descuenta de la cartera principal y queda guardado aparte. La app nunca lo usa para pagar gastos.</p></div></div>

    <section class="protegido-panel">
      <div><p>Total protegido</p><div class="cifra">${cop(total)}</div></div>
      <p>${aportes.length ? `${aportes.length} ${aportes.length === 1 ? 'aporte' : 'aportes'}` : 'Aún no hay aportes'}</p>
    </section>

    <section class="panel">
      <h2>${inicial ? 'Agregar un aporte' : 'Registrar el saldo inicial'}</h2>
      ${inicial ? '' : '<p class="suave">Escribe cuánto dinero protegido hay hoy. Luego podrás ir agregando aportes.</p>'}
      <form id="f">
        <div class="dos">
          <div>${campoDinero('valor', inicial ? 'Valor del aporte' : 'Saldo protegido actual')}</div>
          <div><label for="fecha">Fecha</label><input id="fecha" type="date" value="${hoyISO()}" required></div>
        </div>
        <label for="desc">Nota (opcional)</label>
        <input id="desc" maxlength="120" placeholder="${inicial ? 'Ejemplo: ahorro de diciembre' : 'Ejemplo: ahorros que ya teníamos'}">
        <button class="btn bloque" type="submit">${inicial ? 'Guardar aporte' : 'Guardar saldo inicial'}</button>
        <div id="m"></div>
      </form>
    </section>

    <section class="panel">
      <h2>Historial de aportes</h2>
      ${lista.length ? lista.map((a) => `<div class="fila"><span>${esc(a.descripcion || (a.es_inicial ? 'Saldo inicial' : 'Aporte'))}<span class="sub">${fechaLarga(a.fecha)} · ${esc(nombres[a.creado_por] || '')}</span></span><span class="valor">${cop(a.valor)}</span></div>`).join('')
        : '<p class="vacio">Todavía no hay aportes registrados.</p>'}
    </section>`;

  activarDinero(el);
  const m = el.querySelector('#m');
  el.querySelector('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const valor = leerCOP(el.querySelector('#valor').value);
    if (valor <= 0) return mensaje(m, 'Escribe un valor mayor que cero.');
    conBoton(e.submitter, async () => {
      try {
        await ok(db().from('protegido_aportes').insert({
          cartera_id: id, valor, fecha: el.querySelector('#fecha').value,
          descripcion: el.querySelector('#desc').value.trim() || null, es_inicial: !inicial,
        }));
        toast('Aporte guardado');
        await render(el);
      } catch (err) { mensaje(m, msgError(err)); }
    });
  });
}

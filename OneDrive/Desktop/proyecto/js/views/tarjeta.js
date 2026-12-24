// Tarjeta de crédito: deuda, compras y pagos.
import { ctx } from '../estado.js';
import { cargar, ok } from '../data.js';
import { db, cop, esc, msgError } from '../api.js';
import { hoyISO, fechaLarga } from '../calc.js';
import { campoDinero, activarDinero, leerCOP, conBoton, mensaje, toast, confirmar } from '../ui.js';

const CATEGORIAS = ['Alimentación', 'Transporte', 'Servicios', 'Salud', 'Educación', 'Ropa', 'Hogar', 'Otros'];

export async function render(el) {
  const id = ctx.cartera.id;
  const lista = (await cargar.tarjeta(id)).reverse();
  const deuda = lista.reduce((t, m) => t + (m.tipo === 'pago' ? -1 : 1) * Number(m.valor), 0);
  const hoy = hoyISO();
  const cupo = await cargar.cupo(id);
  const saldo = cupo ? cupo - deuda : 0;
  const visibles = lista.filter((m) => m.tipo !== 'saldo');

  el.innerHTML = `
    <div class="titulo"><div><h1>Tarjeta de crédito</h1><p class="suave">Pon el saldo que tiene tu tarjeta. Cada compra se le resta.</p></div></div>
    <section class="hero tarjeta-hero"><p class="quien">Saldo de la tarjeta</p><div class="gran cifra">${cop(saldo)}</div></section>

    <section class="panel"><h2>Registrar movimiento</h2>
      <form id="f">
        <label for="tipo">¿Qué quieres hacer?</label>
        <select id="tipo">
          <option value="compra">Anotar una compra</option>
          <option value="pago">Pagar la tarjeta</option>
          <option value="fijar">Poner el saldo de la tarjeta</option>
        </select>
        ${campoDinero('valor', 'Valor')}
        <div id="detalle">
          <label for="concepto">¿Qué compraste?</label><input id="concepto" maxlength="80">
          <label for="cat">Categoría</label><select id="cat">${CATEGORIAS.map((c) => `<option>${c}</option>`).join('')}</select>
        </div>
        <label for="fecha">Fecha</label><input id="fecha" type="date" value="${hoy}" max="${hoy}" required>
        <button class="btn bloque" type="submit">Guardar</button>
        <div id="m"></div>
      </form>
    </section>

    <section class="panel"><h2>Movimientos de la tarjeta</h2>
      ${visibles.length ? visibles.slice(0, 50).map((m) => `<div class="fila"><span>${esc(m.concepto)}<span class="sub">${fechaLarga(m.fecha)}${m.categoria ? ' · ' + esc(m.categoria) : ''}</span></span>
        <span class="valor">${m.tipo === 'pago' ? '−' : ''}${cop(m.valor)} ${m.tipo !== 'pago' ? `<button type="button" class="btn peligro chico" data-borrar="${m.id}">Borrar</button>` : ''}</span></div>`).join('')
        : '<p class="vacio">Todavía no hay compras ni pagos.</p>'}
    </section>`;

  activarDinero(el);
  const q = (s) => el.querySelector(s);
  q('#tipo').addEventListener('change', () => { q('#detalle').hidden = q('#tipo').value !== 'compra'; });

  q('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const tipo = q('#tipo').value, fecha = q('#fecha').value, texto = q('#valor').value;
    const valor = leerCOP(texto);
    const m = q('#m');
    if (tipo === 'fijar' ? !/\d/.test(texto) : valor <= 0) return mensaje(m, 'Escribe un valor válido.');
    if (tipo === 'pago' && valor > deuda) return mensaje(m, 'El pago supera lo que has gastado con la tarjeta.');
    if (tipo === 'compra' && !q('#concepto').value.trim()) return mensaje(m, 'Escribe qué compraste.');
    if (tipo === 'compra' && valor > saldo) return mensaje(m, 'La compra supera el saldo de la tarjeta.');
    if (tipo === 'fijar' && valor + deuda <= 0) return mensaje(m, 'Escribe un saldo mayor que cero.');
    conBoton(e.submitter, async () => {
      try {
        if (tipo === 'pago') await ok(db().rpc('pagar_tarjeta', { p_cartera: id, p_valor: valor, p_fecha: fecha }));
        // El saldo se guarda como total (saldo actual + lo ya gastado).
        else if (tipo === 'fijar') await ok(db().from('tarjeta_cupos').upsert({ cartera_id: id, cupo: valor + deuda }));
        else await ok(db().from('tarjeta_movimientos').insert({
          cartera_id: id, tipo, fecha, valor,
          concepto: q('#concepto').value.trim(), categoria: q('#cat').value,
        }));
        toast('Guardado');
        await render(el);
      } catch (err) { mensaje(m, msgError(err)); }
    });
  });

  el.querySelectorAll('[data-borrar]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('¿Borrar movimiento?', 'La deuda de la tarjeta se volverá a calcular.', 'Sí, borrar'))) return;
    try {
      await ok(db().from('tarjeta_movimientos').delete().eq('id', b.dataset.borrar));
      await render(el);
    } catch (err) { toast(msgError(err), 'error'); }
  }));
}

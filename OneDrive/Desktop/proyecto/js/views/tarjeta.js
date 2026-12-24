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

  el.innerHTML = `
    <div class="titulo"><div><h1>Tarjeta de crédito</h1><p class="suave">Las compras suben la deuda. El dinero de la cartera solo baja cuando pagas la tarjeta.</p></div></div>
    <section class="hero tarjeta-hero"><p class="quien">Debes en la tarjeta</p><div class="gran cifra">${cop(deuda)}</div></section>

    <section class="panel"><h2>Registrar movimiento</h2>
      <form id="f">
        <label for="tipo">¿Qué quieres hacer?</label>
        <select id="tipo">
          <option value="compra">Anotar una compra</option>
          <option value="pago">Pagar la tarjeta</option>
          <option value="saldo">Poner el saldo actual</option>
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
      ${lista.length ? lista.slice(0, 50).map((m) => `<div class="fila"><span>${esc(m.concepto)}<span class="sub">${fechaLarga(m.fecha)}${m.categoria ? ' · ' + esc(m.categoria) : ''}</span></span>
        <span class="valor">${m.tipo === 'pago' ? '−' : ''}${cop(m.valor)} ${m.tipo !== 'pago' ? `<button type="button" class="btn peligro chico" data-borrar="${m.id}">Borrar</button>` : ''}</span></div>`).join('')
        : '<p class="vacio">Empieza poniendo el saldo actual de tu tarjeta.</p>'}
    </section>`;

  activarDinero(el);
  const q = (s) => el.querySelector(s);
  q('#tipo').addEventListener('change', () => { q('#detalle').hidden = q('#tipo').value !== 'compra'; });

  q('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const tipo = q('#tipo').value, fecha = q('#fecha').value, texto = q('#valor').value;
    const valor = leerCOP(texto);
    const m = q('#m');
    if (tipo === 'saldo' ? !/\d/.test(texto) : valor <= 0) return mensaje(m, 'Escribe un valor válido.');
    if (tipo === 'pago' && valor > deuda) return mensaje(m, 'El pago supera la deuda de la tarjeta.');
    if (tipo === 'compra' && !q('#concepto').value.trim()) return mensaje(m, 'Escribe qué compraste.');
    if (tipo === 'saldo' && valor === deuda) return mensaje(m, 'Ese ya es el saldo actual.');
    conBoton(e.submitter, async () => {
      try {
        if (tipo === 'pago') await ok(db().rpc('pagar_tarjeta', { p_cartera: id, p_valor: valor, p_fecha: fecha }));
        else await ok(db().from('tarjeta_movimientos').insert({
          cartera_id: id, tipo, fecha,
          valor: tipo === 'saldo' ? valor - deuda : valor,
          concepto: tipo === 'saldo' ? 'Ajuste de saldo de la tarjeta' : q('#concepto').value.trim(),
          categoria: tipo === 'compra' ? q('#cat').value : null,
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

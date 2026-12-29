// Daily spending reuses the existing gasto_extra ledger entries.
import { ctx } from '../estado.js';
import { cargar, ok } from '../data.js';
import { db, cop, esc, msgError } from '../api.js';
import { hoyISO, quincenaDe, fechaLarga } from '../calc.js';
import { campoDinero, activarDinero, leerCOP, conBoton, mensaje, toast, confirmar, opcionesCategoria } from '../ui.js';
import { montarRapido } from '../rapido.js';

const esGastoDia = (m) => m.tipo === 'gasto_extra';

export async function render(el) {
  const id = ctx.cartera.id;
  const [movs, saldo] = await Promise.all([cargar.movs(id), cargar.saldo(id)]);
  const gastos = movs.filter(esGastoDia).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en));
  const hoy = hoyISO();
  const libre = saldo.saldo - saldo.reservado;

  const fila = (m) => `<li class="fila" data-id="${m.id}">
    <span><strong>${esc(m.concepto)}</strong><span class="sub">${esc(m.categoria || 'Sin categoría')} · ${fechaLarga(m.fecha)} · ${m.quincena}.ª quincena${m.descripcion ? ` · ${esc(m.descripcion)}` : ''}</span></span>
    <span class="valor">${cop(m.valor)}</span>
    <div class="acciones"><button class="btn sec chico" data-editar="${m.id}">Editar</button><button class="btn peligro chico" data-borrar="${m.id}">Eliminar</button></div>
  </li>`;

  el.innerHTML = `
    <div class="titulo"><div><h1>Gastos del día</h1><p class="suave">Registra compras e imprevistos. Cada gasto sale directamente del dinero disponible y no modifica las obligaciones ni sus reservas.</p></div></div>
    <section class="panel"><div class="fila"><span class="etiqueta">Disponible para gastar</span><span class="valor">${cop(libre)}</span></div>
      <div id="rapido"></div>
      <details class="mas"><summary>Llenar a mano</summary>
      <form id="fx">
        <div class="dos"><div><label for="xc">Categoría</label><select id="xc">${opcionesCategoria('Alimentación')}</select></div><div>${campoDinero('xv', 'Valor')}</div></div>
        <label for="xn">Descripción</label><input id="xn" maxlength="80" placeholder="Ejemplo: compra en la tienda" required>
        <div class="dos"><div><label for="xf">Fecha</label><input id="xf" type="date" value="${hoy}" required></div>
          <div><label for="xd">Nota (opcional)</label><input id="xd" maxlength="120"></div></div>
        <p class="ayuda">La quincena se asigna automáticamente según la fecha.</p>
        <button class="btn bloque" type="submit">Guardar gasto</button><div id="mx"></div>
      </form>
      </details>
    </section>
    <section class="panel"><h2>Historial de gastos del día</h2>
      ${gastos.length ? `<ul class="filas">${gastos.map(fila).join('')}</ul>` : '<p class="vacio">Todavía no hay gastos del día.</p>'}
    </section>`;

  montarRapido(el.querySelector('#rapido'), () => render(el));
  activarDinero(el);
  const mx = el.querySelector('#mx');
  const xv = el.querySelector('#xv');
  const queda = document.createElement('p');
  queda.className = 'ayuda';
  queda.setAttribute('aria-live', 'polite');
  xv.after(queda);
  xv.addEventListener('input', () => {
    const v = leerCOP(xv.value);
    queda.textContent = !v ? '' : v > libre ? `Te faltan ${cop(v - libre)}` : `Te quedarán ${cop(libre - v)}`;
  });
  el.querySelector('#fx').addEventListener('submit', (e) => {
    e.preventDefault();
    const valor = leerCOP(el.querySelector('#xv').value);
    if (valor <= 0) return mensaje(mx, 'Escribe un valor mayor que cero.');
    if (valor > libre) return mensaje(mx, `Solo tienes ${cop(libre)} disponibles para gastar.`);
    conBoton(e.submitter, async () => {
      try {
        await ok(db().from('movimientos').insert({
          cartera_id: id, tipo: 'gasto_extra', concepto: el.querySelector('#xn').value.trim(),
          categoria: el.querySelector('#xc').value, valor, fecha: el.querySelector('#xf').value,
          quincena: quincenaDe(el.querySelector('#xf').value), descripcion: el.querySelector('#xd').value.trim() || null,
        }));
        toast('Gasto guardado'); await render(el);
      } catch (err) { mensaje(mx, msgError(err)); }
    });
  });

  const editar = (m) => {
    const row = el.querySelector(`[data-id="${m.id}"]`);
    row.innerHTML = `<form class="gasto-dia-edicion">
      <div class="dos"><div><label>Categoría</label><select id="ec">${opcionesCategoria(m.categoria || 'Alimentación')}</select></div><div>${campoDinero('ev', 'Valor', m.valor)}</div></div>
      <label>Descripción</label><input id="en" maxlength="80" value="${esc(m.concepto)}" required>
      <div class="dos"><div><label>Fecha</label><input id="ef" type="date" value="${m.fecha}" required></div><div><label>Nota</label><input id="ed" maxlength="120" value="${esc(m.descripcion || '')}"></div></div>
      <div class="acciones"><button class="btn chico" type="submit">Guardar cambios</button><button class="btn sec chico" type="button" data-cancelar>Cancelar</button></div><div class="mm"></div>
    </form>`;
    activarDinero(row);
    row.querySelector('[data-cancelar]').addEventListener('click', () => render(el));
    row.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const valor = leerCOP(row.querySelector('#ev').value), mm = row.querySelector('.mm');
      const disponible = libre + Number(m.valor);
      if (valor <= 0) return mensaje(mm, 'Escribe un valor mayor que cero.');
      if (valor > disponible) return mensaje(mm, `Solo tienes ${cop(disponible)} disponibles para gastar.`);
      conBoton(e.submitter, async () => {
        try {
          await ok(db().from('movimientos').update({
            concepto: row.querySelector('#en').value.trim(), categoria: row.querySelector('#ec').value,
            valor, fecha: row.querySelector('#ef').value, quincena: quincenaDe(row.querySelector('#ef').value),
            descripcion: row.querySelector('#ed').value.trim() || null,
          }).eq('id', m.id).eq('tipo', 'gasto_extra'));
          toast('Gasto actualizado'); await render(el);
        } catch (err) { mensaje(mm, msgError(err)); }
      });
    });
  };

  el.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => editar(gastos.find((m) => m.id === b.dataset.editar))));
  el.querySelectorAll('[data-borrar]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    if (!(await confirmar('¿Eliminar este gasto?', 'El saldo se recalculará sin este movimiento.', 'Sí, eliminar'))) return;
    try { await ok(db().from('movimientos').delete().eq('id', b.dataset.borrar).eq('tipo', 'gasto_extra')); toast('Gasto eliminado'); await render(el); }
    catch (err) { toast(msgError(err), 'error'); }
  })));
}

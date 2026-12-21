// Protected money: contributions and withdrawals kept apart from the wallet.
import { ctx } from '../estado.js';
import { cargar, ok } from '../data.js';
import { db, cop, esc, msgError } from '../api.js';
import { hoyISO, fechaLarga } from '../calc.js';
import { campoDinero, activarDinero, leerCOP, conBoton, mensaje, toast, insignia } from '../ui.js';

const impacto = (a) => a.tipo === 'retiro' ? -Number(a.valor) : Number(a.valor);

export async function render(el) {
  const id = ctx.cartera.id;
  const [aportes, nombres] = await Promise.all([cargar.aportes(id), cargar.nombres()]);
  const total = aportes.reduce((t, a) => t + impacto(a), 0);
  const inicial = aportes.find((a) => a.tipo !== 'retiro' && a.es_inicial);
  const cronologico = [...aportes].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creado_en.localeCompare(b.creado_en));
  let saldo = 0;
  const saldos = new Map();
  for (const aporte of cronologico) { saldo += impacto(aporte); saldos.set(aporte.id, saldo); }
  const lista = [...aportes].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en));
  let modo = inicial ? 'aporte' : 'aporte';
  let editando = null;

  el.innerHTML = `
    <div class="titulo"><div><h1>Dinero protegido</h1><p class="suave">Administra aportes y retiros de tu fondo protegido. Los aportes se descuentan de la cartera; los retiros solo reducen este fondo.</p></div></div>
    <section class="protegido-panel">
      <div><p>Total protegido</p><div class="cifra">${cop(total)}</div></div>
      <p>${aportes.length ? `${aportes.length} ${aportes.length === 1 ? 'movimiento' : 'movimientos'}` : 'Aún no hay movimientos'}</p>
    </section>
    <section class="panel">
      <div class="opciones" id="modos">
        <button type="button" data-modo="aporte" aria-pressed="true">Registrar aporte</button>
        <button type="button" data-modo="retiro" aria-pressed="false">Registrar retiro</button>
      </div>
      <h2 id="form-title"></h2>
      <p class="suave" id="form-help"></p>
      <form id="f">
        <div class="dos"><div>${campoDinero('valor', 'Valor del aporte')}</div><div><label for="fecha">Fecha</label><input id="fecha" type="date" value="${hoyISO()}" required></div></div>
        <label for="desc">Descripción o motivo (opcional)</label>
        <input id="desc" maxlength="120" placeholder="Ejemplo: ahorro de la segunda quincena">
        <div class="acciones"><button class="btn bloque" type="submit" id="guardar"></button><button class="btn sec" type="button" id="cancelar" hidden>Cancelar</button></div>
        <div id="m"></div>
      </form>
    </section>
    <section class="panel">
      <h2>Historial de movimientos protegidos</h2>
      ${lista.length ? lista.map((a) => {
        const retiro = a.tipo === 'retiro';
        return `<div class="fila protegido-movimiento" data-id="${a.id}">
          <span><strong>${esc(a.descripcion || (retiro ? 'Retiro de dinero protegido' : a.es_inicial ? 'Saldo inicial protegido' : 'Aporte protegido'))}</strong>
            <span class="sub">${insignia(retiro ? 'Retiro' : 'Aporte')} · ${fechaLarga(a.fecha)} · ${esc(nombres[a.creado_por] || '')}</span>
            <span class="sub" data-detalle-box hidden>Saldo después: ${cop(saldos.get(a.id) || 0)}${a.es_inicial ? ' · Saldo inicial' : ''}</span>
          </span>
          <span class="valor" style="${retiro ? 'color:var(--alerta)' : ''}">${cop(retiro ? -a.valor : a.valor)}</span>
          <div class="acciones"><button class="btn sec chico" type="button" data-detalle>Detalles</button><button class="btn sec chico" type="button" data-editar>Editar</button></div>
        </div>`;
      }).join('') : '<p class="vacio">Todavía no hay movimientos protegidos.</p>'}
    </section>`;

  activarDinero(el);
  const form = el.querySelector('#f');
  const mensajeForm = el.querySelector('#m');
  const pintarFormulario = () => {
    const edicion = Boolean(editando);
    const retiro = modo === 'retiro';
    el.querySelector('#form-title').textContent = edicion ? 'Editar movimiento protegido' : retiro ? 'Registrar retiro' : (inicial ? 'Agregar un aporte' : 'Registrar el saldo inicial');
    el.querySelector('#form-help').textContent = retiro ? `Puedes retirar hasta ${cop(total)} del fondo protegido.` : edicion ? 'Puedes corregir la descripción, el valor o la fecha sin crear otro movimiento.' : inicial ? '' : 'Escribe cuánto dinero protegido hay hoy para registrar el saldo inicial.';
    el.querySelector('label[for="valor"]').textContent = retiro ? 'Valor del retiro' : (inicial || edicion ? 'Valor' : 'Saldo protegido actual');
    el.querySelector('#guardar').textContent = edicion ? 'Guardar cambios' : retiro ? 'Registrar retiro' : (inicial ? 'Guardar aporte' : 'Guardar saldo inicial');
    el.querySelector('#modos').hidden = edicion;
    el.querySelectorAll('#modos button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.modo === modo));
    el.querySelector('#cancelar').hidden = !edicion;
  };
  pintarFormulario();

  el.querySelectorAll('#modos button').forEach((b) => b.addEventListener('click', () => {
    editando = null;
    modo = b.dataset.modo;
    form.reset();
    el.querySelector('#fecha').value = hoyISO();
    pintarFormulario();
    activarDinero(form);
  }));
  el.querySelector('#cancelar').addEventListener('click', () => { editando = null; form.reset(); el.querySelector('#fecha').value = hoyISO(); pintarFormulario(); });
  el.querySelectorAll('[data-detalle]').forEach((b) => b.addEventListener('click', () => {
    const detalle = b.closest('[data-id]').querySelector('[data-detalle-box]');
    detalle.hidden = !detalle.hidden;
    b.textContent = detalle.hidden ? 'Detalles' : 'Ocultar';
  }));
  el.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => {
    editando = aportes.find((a) => a.id === b.closest('[data-id]').dataset.id);
    modo = editando.tipo || 'aporte';
    el.querySelector('#valor').value = String(editando.valor).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    el.querySelector('#fecha').value = editando.fecha;
    el.querySelector('#desc').value = editando.descripcion || '';
    pintarFormulario();
    el.querySelector('#form-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const valor = leerCOP(el.querySelector('#valor').value);
    const fecha = el.querySelector('#fecha').value;
    if (valor <= 0) return mensaje(mensajeForm, 'Escribe un valor mayor que cero.');
    if (!fecha) return mensaje(mensajeForm, 'Elige una fecha.');
    if (modo === 'retiro' && valor > total - (editando?.tipo === 'retiro' ? -Number(editando.valor) : 0)) {
      return mensaje(mensajeForm, `No puedes retirar más de ${cop(total)}.`);
    }
    conBoton(e.submitter, async () => {
      try {
        const datos = { valor, fecha, descripcion: el.querySelector('#desc').value.trim() || null };
        if (editando) await ok(db().from('protegido_aportes').update(datos).eq('id', editando.id));
        else await ok(db().from('protegido_aportes').insert({ cartera_id: id, tipo: modo, ...datos, es_inicial: modo === 'aporte' && !inicial }));
        toast(editando ? 'Movimiento actualizado' : modo === 'retiro' ? 'Retiro registrado' : 'Aporte guardado');
        await render(el);
      } catch (err) { mensaje(mensajeForm, msgError(err)); }
    });
  });
}

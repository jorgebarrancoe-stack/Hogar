// Income per fortnight, plus the starting money / adjustments of the wallet.
import { ctx } from '../estado.js';
import { cargar, ok } from '../data.js';
import { db, cop, esc, msgError } from '../api.js';
import { hoyISO, quincenaDe, inicioMes, fechaLarga, nombreMes } from '../calc.js';
import { campoDinero, activarDinero, leerCOP, conBoton, mensaje, toast, confirmar } from '../ui.js';

export async function render(el) {
  const id = ctx.cartera.id;
  const [ingresos, movs, nombres] = await Promise.all([cargar.ingresos(id), cargar.movs(id), cargar.nombres()]);
  const hoy = hoyISO();
  const mes = inicioMes(hoy);
  const delMes = ingresos.filter((i) => i.fecha.slice(0, 7) === mes.slice(0, 7));
  const q = (n) => delMes.filter((i) => i.quincena === n).reduce((t, i) => t + Number(i.valor), 0);
  const ajustes = movs.filter((m) => m.tipo === 'ajuste').sort((a, b) => b.fecha.localeCompare(a.fecha));
  const lista = [...ingresos].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en)).slice(0, 40);

  el.innerHTML = `
    <div class="titulo"><div><h1>Ingresos</h1><p class="suave">Anota cada pago que entra. Los ingresos de cada quincena se cuentan por separado.</p></div></div>

    <div class="quincenas">
      <section class="quincena ${quincenaDe(hoy) === 1 ? 'actual' : ''}"><header><h2>1.ª quincena</h2><span class="suave">${nombreMes(Number(mes.slice(5, 7)) - 1)}</span></header><div class="cifra" style="font-size:1.8rem">${cop(q(1))}</div></section>
      <section class="quincena ${quincenaDe(hoy) === 2 ? 'actual' : ''}"><header><h2>2.ª quincena</h2><span class="suave">${nombreMes(Number(mes.slice(5, 7)) - 1)}</span></header><div class="cifra" style="font-size:1.8rem">${cop(q(2))}</div></section>
    </div>
    <p class="suave">Total del mes: <strong>${cop(q(1) + q(2))}</strong></p>

    <section class="panel">
      <h2>Registrar un ingreso</h2>
      <form id="f">
        <label for="concepto">¿De dónde viene?</label>
        <input id="concepto" maxlength="80" placeholder="Ejemplo: sueldo, venta, ayuda" required>
        <div class="dos">
          <div>${campoDinero('valor', 'Valor')}</div>
          <div><label for="fecha">Fecha en que llegó</label><input id="fecha" type="date" value="${hoy}" required></div>
        </div>
        <label for="q">Quincena</label>
        <select id="q"><option value="1">1.ª quincena (del 1 al 15)</option><option value="2">2.ª quincena (del 16 al fin de mes)</option></select>
        <p class="ayuda">Se elige sola según la fecha, pero puedes cambiarla.</p>
        <label for="desc">Nota (opcional)</label>
        <input id="desc" maxlength="120">
        <button class="btn bloque" type="submit">Guardar ingreso</button>
        <div id="m"></div>
      </form>
    </section>

    <section class="panel">
      <h2>Retirar dinero</h2>
      <form id="fr">
        ${campoDinero('rv', 'Valor a retirar')}
        <label for="rm">¿Por qué se retira?</label>
        <input id="rm" maxlength="70" required>
        <button class="btn sec bloque" type="submit">Retirar</button>
        <div id="mr"></div>
      </form>
      ${ajustes.filter((a) => a.concepto.startsWith('Retiro: ')).slice(0, 10).map((a) => `<div class="fila"><span>${esc(a.concepto.slice(8))}<span class="sub">${fechaLarga(a.fecha)} · ${esc(nombres[a.creado_por] || '')}</span></span><span class="valor">${cop(a.valor)}</span></div>`).join('')}
    </section>

    <section class="panel">
      <h2>Últimos ingresos</h2>
      ${lista.length ? lista.map((i) => `<div class="fila"><span>${esc(i.concepto)}<span class="sub">${fechaLarga(i.fecha)} · ${i.quincena}.ª quincena · ${esc(nombres[i.creado_por] || '')}${i.descripcion ? ' · ' + esc(i.descripcion) : ''}</span></span><span class="valor">${cop(i.valor)}</span></div>`).join('')
        : '<p class="vacio">Todavía no hay ingresos. Cuando llegue dinero, anótalo arriba.</p>'}
    </section>

    <section class="panel">
      <h2>Dinero inicial y ajustes</h2>
      <p class="suave">Úsalo para anotar el dinero que ya había en la cartera, o para corregir el saldo si no coincide con la realidad. No cuenta como ingreso.</p>
      <form id="fa">
        <div class="dos">
          <div>${campoDinero('av', 'Valor')}</div>
          <div><label for="at">¿Qué hacemos?</label><select id="at"><option value="1">Sumar a la cartera</option><option value="-1">Restar de la cartera</option></select></div>
        </div>
        <label for="ac">Motivo</label>
        <input id="ac" maxlength="80" value="${ajustes.length ? '' : 'Saldo inicial'}" placeholder="Ejemplo: saldo inicial, corrección de saldo" required>
        <button class="btn sec bloque" type="submit">Guardar ajuste</button>
        <div id="ma"></div>
      </form>
      ${ajustes.length ? ajustes.slice(0, 10).map((a) => `<div class="fila"><span>${esc(a.concepto)}<span class="sub">${fechaLarga(a.fecha)}</span></span><span class="valor">${cop(a.valor)}</span></div>`).join('') : ''}
    </section>`;

  activarDinero(el);
  const fecha = el.querySelector('#fecha'), qSel = el.querySelector('#q');
  const sincronizar = () => { if (fecha.value) qSel.value = String(quincenaDe(fecha.value)); };
  fecha.addEventListener('change', sincronizar); sincronizar();

  const m = el.querySelector('#m');
  el.querySelector('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const valor = leerCOP(el.querySelector('#valor').value);
    if (valor <= 0) return mensaje(m, 'Escribe un valor mayor que cero.');
    conBoton(e.submitter, async () => {
      try {
        await ok(db().from('ingresos').insert({
          cartera_id: id, concepto: el.querySelector('#concepto').value.trim(), valor, fecha: fecha.value,
          quincena: Number(qSel.value), descripcion: el.querySelector('#desc').value.trim() || null,
        }));
        toast('Ingreso guardado');
        await render(el);
      } catch (err) { mensaje(m, msgError(err)); }
    });
  });

  const mr = el.querySelector('#mr');
  el.querySelector('#fr').addEventListener('submit', (e) => {
    e.preventDefault();
    const valor = leerCOP(el.querySelector('#rv').value);
    const motivo = el.querySelector('#rm').value.trim();
    if (valor <= 0 || !motivo) return mensaje(mr, 'Escribe el valor y el motivo.');
    conBoton(e.submitter, async () => {
      try {
        if (!(await confirmar('¿Retirar dinero?', `Se van a retirar ${cop(valor)} de la cartera.`, 'Sí, retirar'))) return;
        await ok(db().from('movimientos').insert({
          cartera_id: id, tipo: 'ajuste', concepto: `Retiro: ${motivo}`, valor: -valor,
          fecha: hoy, quincena: quincenaDe(hoy),
        }));
        toast('Retiro guardado');
        await render(el);
      } catch (err) { mensaje(mr, msgError(err)); }
    });
  });

  const ma = el.querySelector('#ma');
  el.querySelector('#fa').addEventListener('submit', (e) => {
    e.preventDefault();
    const valor = leerCOP(el.querySelector('#av').value);
    if (valor <= 0) return mensaje(ma, 'Escribe un valor mayor que cero.');
    const signo = Number(el.querySelector('#at').value);
    conBoton(e.submitter, async () => {
      try {
        if (signo < 0 && !(await confirmar('¿Restar de la cartera?', `Se van a restar ${cop(valor)} del saldo.`, 'Sí, restar'))) return;
        await ok(db().from('movimientos').insert({
          cartera_id: id, tipo: 'ajuste', concepto: el.querySelector('#ac').value.trim(), valor: signo * valor,
          fecha: hoy, quincena: quincenaDe(hoy),
        }));
        toast('Ajuste guardado');
        await render(el);
      } catch (err) { mensaje(ma, msgError(err)); }
    });
  });
}

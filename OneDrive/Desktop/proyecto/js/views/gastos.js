// Expenses: monthly recurring ones, one-off / extraordinary payments, and their fortnight split.
import { ctx } from '../estado.js';
import { cargar, ok } from '../data.js';
import { db, cop, esc, msgError } from '../api.js';
import { hoyISO, inicioMes, repartir, fechaLarga, nombreMes, cuotaSugerida, quincenasRestantes, fechaLimiteQuincenas } from '../calc.js';
import { campoDinero, activarDinero, leerCOP, conBoton, mensaje, toast, confirmar, barra, insignia, opcionesCategoria } from '../ui.js';

const DISTRIBUCIONES = [['50', '50% y 50%'], ['100', 'Todo en la 1.ª'], ['0', 'Todo en la 2.ª'], ['x', 'Personalizado']];

export async function render(el) {
  const id = ctx.cartera.id;
  const [gastos, gastosMes, movs] = await Promise.all([cargar.gastos(id), cargar.gastosMes(id), cargar.movs(id)]);
  const hoy = hoyISO();
  const mes = inicioMes(hoy);

  // Money reserved so far for each monthly expense.
  const reservado = {};
  for (const m of movs) {
    if (m.gasto_mes_id && (m.tipo === 'reserva' || m.tipo === 'liberacion')) {
      reservado[m.gasto_mes_id] = (reservado[m.gasto_mes_id] || 0) + (m.tipo === 'reserva' ? 1 : -1) * Number(m.valor);
    }
  }
  const delMes = gastosMes.filter((g) => g.mes === mes);
  const proximos = gastosMes.filter((g) => g.mes > mes && g.estado !== 'pagado'); // saved-for payments due later
  const visibles = [...delMes, ...proximos];
  const totales = delMes.reduce((t, g) => ({ v: t.v + Number(g.valor), q1: t.q1 + Number(g.valor_q1), q2: t.q2 + Number(g.valor_q2) }), { v: 0, q1: 0, q2: 0 });
  const recurrentes = gastos.filter((g) => g.tipo === 'recurrente');

  const filaGasto = (g) => {
    const res = reservado[g.id] || 0;
    const pct = g.valor ? (res / g.valor) * 100 : 0;
    const cuota = g.extraordinario && g.estado !== 'pagado' && g.fecha_limite ? cuotaSugerida(Number(g.valor), res, hoy, g.fecha_limite) : 0;
    const quedan = g.fecha_limite ? quincenasRestantes(hoy, g.fecha_limite) : 1;
    const mesTxt = g.mes !== mes ? ` · ${nombreMes(Number(g.mes.slice(5, 7)) - 1)}` : '';
    return `<li class="gasto">
      <div class="fila"><span><strong>${esc(g.nombre)}</strong>${g.extraordinario ? ' <span class="insignia off">Pago único</span>' : ''}
        <span class="sub">${esc(g.categoria)}${g.fecha_limite ? ` · hasta el ${fechaLarga(g.fecha_limite)}` : ''}${mesTxt}</span></span>
        <span class="valor">${cop(g.valor)}</span></div>
      <div class="sub">1.ª quincena ${cop(g.valor_q1)} · 2.ª quincena ${cop(g.valor_q2)}${g.descripcion ? ` · ${esc(g.descripcion)}` : ''}</div>
      ${g.estado === 'pagado' ? '' : barra(pct, g.estado === 'reservado' ? 'ok' : '')}
      <div class="sub">${g.estado === 'pagado' ? 'Pagado' : `Apartado ${cop(res)} de ${cop(g.valor)}${res < g.valor ? ` · te faltan ${cop(g.valor - res)}` : ''}`}
        ${cuota > 0 ? `<br>Para llegar a tiempo, aparta ${cop(cuota)} cada quincena (${quedan === 1 ? 'queda 1' : 'quedan ' + quedan}).` : ''}</div>
      <div class="acciones">${insignia(g.estado === 'pagado' ? 'Pagado' : g.estado === 'reservado' ? 'Reservado' : 'Pendiente')}
        ${g.estado !== 'pagado' ? `<button class="btn sec chico" data-editar="${g.id}">Editar</button><button class="btn peligro chico" data-borrar="${g.id}">Eliminar</button>` : ''}</div>
    </li>`;
  };

  el.innerHTML = `
    <div class="titulo"><div><h1>Obligaciones del hogar</h1><p class="suave">Los gastos mensuales se reparten entre dos quincenas. Los pagos únicos pueden planearse en varias.</p></div>
      <button class="btn" id="nuevo">Agregar gasto</button></div>

    <div id="formulario"></div>

    <section class="panel">
      <h2>Cuánto apartar en ${nombreMes(Number(mes.slice(5, 7)) - 1)}</h2>
      <div class="fila"><span class="etiqueta">1.ª quincena (del 1 al 15)</span><span class="valor">${cop(totales.q1)}</span></div>
      <div class="fila"><span class="etiqueta">2.ª quincena (del 16 al fin de mes)</span><span class="valor">${cop(totales.q2)}</span></div>
      <div class="fila total"><span>Total de gastos del mes</span><span class="valor">${cop(totales.v)}</span></div>
    </section>

    <section class="panel">
      <h2>Gastos de este mes</h2>
      ${visibles.length ? `<ul class="filas">${visibles.map(filaGasto).join('')}</ul>` : '<p class="vacio">Todavía no hay gastos. Agrega el primero con el botón de arriba.</p>'}
    </section>

    <section class="panel">
      <h2>Gastos que se repiten cada mes</h2>
      <p class="suave">Se crean solos cada mes, sin duplicarse. Si pausas uno, deja de aparecer en los meses que vienen.</p>
      ${recurrentes.length ? recurrentes.map((g) => `<div class="fila"><span>${esc(g.nombre)}<span class="sub">${esc(g.categoria)} · vence el día ${g.dia_limite} · ${cop(g.valor)} al mes</span></span>
        <span class="valor">${g.activo ? insignia('Activo') : insignia('Pausado')}</span></div>
        <div class="acciones" style="margin-top:0;padding-bottom:.6rem"><button class="btn sec chico" data-editar-plantilla="${g.id}">Editar</button>
          <button class="btn sec chico" data-activo="${g.id}">${g.activo ? 'Pausar' : 'Activar'}</button>
          <button class="btn peligro chico" data-borrar-plantilla="${g.id}">Eliminar</button></div>`).join('')
        : '<p class="vacio">No hay gastos que se repitan todavía.</p>'}
    </section>`;

  // ------------------------------------------------------------ Form
  const cont = el.querySelector('#formulario');
  const cerrar = () => { cont.innerHTML = ''; };

  function abrirFormulario(plantilla, snapshot) {
    const edit = Boolean(plantilla || snapshot);
    const base = plantilla || {
      nombre: snapshot?.nombre || '', categoria: snapshot?.categoria || 'Vivienda', tipo: snapshot ? 'unico' : 'recurrente',
      valor: snapshot?.valor || '', fecha_limite: snapshot?.fecha_limite || '', quincenas: snapshot?.quincenas || 2, pct_q1: 50, descripcion: snapshot?.descripcion || '',
    };
    let tipo = base.tipo || 'recurrente';
    const pctInicial = Number(base.pct_q1 ?? 50);
    let modo = ['50', '100', '0'].includes(String(pctInicial)) ? String(pctInicial) : 'x';

    cont.innerHTML = `<section class="panel" id="panel-form"><h2>${edit ? 'Editar gasto' : 'Agregar un gasto'}</h2>
      <form id="f">
        <label for="nombre">Nombre del gasto</label>
        <input id="nombre" maxlength="80" value="${esc(base.nombre)}" placeholder="Ejemplo: arriendo, energía, seguro de la moto" required>
        <div class="dos">
          <div><label for="cat">Categoría</label><select id="cat">${opcionesCategoria(base.categoria)}</select></div>
          <div>${campoDinero('valor', tipo === 'unico' ? 'Valor total' : 'Valor mensual', base.valor)}</div>
        </div>
        ${edit ? '' : `<label>¿Cada cuánto se paga?</label>
        <div class="opciones" id="tipos">
          <button type="button" data-t="recurrente" aria-pressed="${tipo === 'recurrente'}">Se repite cada mes</button>
          <button type="button" data-t="unico" aria-pressed="${tipo === 'unico'}">Pago único o extraordinario</button></div>`}
        <div id="campo-fecha"></div>
        <div id="reparto" ${tipo === 'unico' ? 'hidden' : ''}>
          <label>¿Cómo se reparte entre las quincenas?</label>
          <div class="opciones" id="dist">${DISTRIBUCIONES.map(([v, t]) => `<button type="button" data-d="${v}" aria-pressed="${modo === v}">${t}</button>`).join('')}</div>
          <div id="campo-pct" ${modo === 'x' ? '' : 'hidden'}><label for="pct">Porcentaje para la 1.ª quincena (0 a 100)</label>
            <input id="pct" type="number" min="0" max="100" step="1" value="${pctInicial}"></div>
        </div>
        <p class="ayuda" id="vista-previa"></p>
        <label for="desc">Nota (opcional)</label>
        <input id="desc" maxlength="120" value="${esc(base.descripcion || '')}">
        <div class="acciones"><button class="btn" type="submit">${edit ? 'Guardar cambios' : 'Guardar gasto'}</button><button class="btn sec" type="button" id="cancelar">Cancelar</button></div>
        <div id="mf"></div>
      </form></section>`;
    activarDinero(cont);

    const pintarFecha = () => {
      cont.querySelector('#campo-fecha').innerHTML = tipo === 'recurrente'
        ? `<label for="dia">Día del mes en que vence</label><input id="dia" type="number" min="1" max="31" value="${base.dia_limite || ''}" required>`
        : `<label for="quincenas">¿En cuántas quincenas lo vas a pagar?</label><input id="quincenas" type="number" min="1" max="24" step="1" value="${base.quincenas || 2}" required>
           <p class="ayuda" id="fecha-calculada"></p>`;
      const etq = cont.querySelector('label[for="valor"]'); if (etq) etq.textContent = tipo === 'unico' ? 'Valor total' : 'Valor mensual';
    };
    const pctActual = () => (modo === 'x' ? Math.min(100, Math.max(0, Number(cont.querySelector('#pct')?.value) || 0)) : Number(modo));
    const fechaLimiteActual = () => tipo === 'unico'
      ? fechaLimiteQuincenas(hoy, Number(cont.querySelector('#quincenas')?.value) || 1)
      : null;
    const preview = () => {
      const v = leerCOP(cont.querySelector('#valor').value);
      const r = repartir(v, pctActual());
      const fecha = fechaLimiteActual();
      cont.querySelector('#vista-previa').textContent = tipo === 'unico'
        ? (v ? `${cop(v)} en ${cont.querySelector('#quincenas').value} quincenas · ${cop(cuotaSugerida(v, 0, hoy, fecha))} por quincena` : '')
        : (v ? `1.ª quincena ${cop(r.q1)} · 2.ª quincena ${cop(r.q2)} · suman ${cop(r.q1 + r.q2)}` : '');
      const fechaTexto = cont.querySelector('#fecha-calculada');
      if (fechaTexto) fechaTexto.textContent = `Fecha final estimada: ${fechaLarga(fecha)}.`;
    };
    pintarFecha(); preview();
    cont.querySelector('#valor').addEventListener('input', preview);
    cont.querySelector('#pct')?.addEventListener('input', preview);
    cont.querySelector('#quincenas')?.addEventListener('input', preview);
    cont.querySelectorAll('#tipos button').forEach((b) => b.addEventListener('click', () => {
      tipo = b.dataset.t; cont.querySelectorAll('#tipos button').forEach((x) => x.setAttribute('aria-pressed', x === b));
      cont.querySelector('#reparto').hidden = tipo === 'unico'; pintarFecha(); preview();
    }));
    cont.querySelectorAll('#dist button').forEach((b) => b.addEventListener('click', () => {
      modo = b.dataset.d; cont.querySelectorAll('#dist button').forEach((x) => x.setAttribute('aria-pressed', x === b));
      cont.querySelector('#campo-pct').hidden = modo !== 'x'; preview();
    }));
    cont.querySelector('#cancelar').addEventListener('click', cerrar);
    cont.scrollIntoView({ behavior: 'smooth', block: 'start' });

    const mf = cont.querySelector('#mf');
    cont.querySelector('#f').addEventListener('submit', (e) => {
      e.preventDefault();
      const valor = leerCOP(cont.querySelector('#valor').value);
      if (valor <= 0) return mensaje(mf, 'Escribe un valor mayor que cero.');
      const campos = {
        nombre: cont.querySelector('#nombre').value.trim(), categoria: cont.querySelector('#cat').value, valor,
        pct_q1: Math.round(pctActual()), descripcion: cont.querySelector('#desc').value.trim() || null,
      };
      if (tipo === 'recurrente') {
        const dia = Number(cont.querySelector('#dia').value);
        if (dia < 1 || dia > 31) return mensaje(mf, 'El día debe estar entre 1 y 31.');
        campos.dia_limite = dia; campos.fecha_limite = null;
      } else {
        campos.quincenas = Number(cont.querySelector('#quincenas').value);
        if (!Number.isInteger(campos.quincenas) || campos.quincenas < 1 || campos.quincenas > 24) return mensaje(mf, 'Elige entre 1 y 24 quincenas.');
        campos.fecha_limite = fechaLimiteQuincenas(hoy, campos.quincenas); campos.dia_limite = null;
      }
      conBoton(e.submitter, async () => {
        try {
          if (!edit) {
            await ok(db().from('gastos').insert({ cartera_id: id, tipo, ...campos }));
            if (tipo === 'recurrente') await db().rpc('generar_gastos_mes', { p_cartera: id, p_mes: mes });
          } else {
            await guardarEdicion(plantilla, snapshot, campos);
          }
          toast(edit ? 'Cambios guardados' : 'Gasto guardado');
          await render(el);
        } catch (err) { mensaje(mf, msgError(err)); }
      });
    });
  }

  // Edits the template and, if this month's copy is still untouched, that copy too.
  async function guardarEdicion(plantilla, snapshot, campos) {
    const r = repartir(campos.valor, campos.pct_q1);
    const copia = (g) => ok(db().from('gastos_mes').update({
      nombre: campos.nombre, categoria: campos.categoria, valor: campos.valor, valor_q1: r.q1, valor_q2: r.q2,
      fecha_limite: campos.fecha_limite || g.fecha_limite, descripcion: campos.descripcion,
    }).eq('id', g.id));
    const puedeEditar = (g) => {
      if (g.estado === 'pagado') return false;
      const res = reservado[g.id] || 0;
      if (campos.valor < res) throw new Error('No se puede reservar más que el valor del gasto');
      if (g.estado === 'reservado' && campos.valor !== Number(g.valor)) throw new Error('Este gasto ya tiene todo el dinero reservado. Libera la reserva en Pagos del hogar para cambiar el valor.');
      return true;
    };
    if (plantilla?.tipo === 'unico') {
      const g = gastosMes.find((x) => x.gasto_id === plantilla.id);
      if (g && campos.fecha_limite.slice(0, 7) !== g.mes.slice(0, 7)) throw new Error('No se puede cambiar el mes. Elimina el gasto y crea uno nuevo.');
      if (g && !puedeEditar(g)) throw new Error('Este gasto ya fue pagado.');
      await ok(db().from('gastos').update(campos).eq('id', plantilla.id));
      if (g) await copia(g);
    } else if (plantilla) {
      await ok(db().from('gastos').update(campos).eq('id', plantilla.id));
      const g = delMes.find((x) => x.gasto_id === plantilla.id);
      if (g && puedeEditar(g)) {
        const v = new Date(); const ultimo = new Date(v.getFullYear(), v.getMonth() + 1, 0).getDate();
        campos.fecha_limite = `${mes.slice(0, 8)}${String(Math.min(campos.dia_limite, ultimo)).padStart(2, '0')}`;
        await copia(g);
      }
    } else if (snapshot && puedeEditar(snapshot)) {
      await copia(snapshot); // a copy without template (its template was deleted)
    }
  }

  // ------------------------------------------------------------ Actions
  el.querySelector('#nuevo').addEventListener('click', () => abrirFormulario(null, null));
  el.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => {
    const g = gastosMes.find((x) => x.id === b.dataset.editar);
    const plantilla = gastos.find((x) => x.id === g.gasto_id);
    abrirFormulario(plantilla || null, plantilla ? null : g);
  }));
  el.querySelectorAll('[data-editar-plantilla]').forEach((b) => b.addEventListener('click', () => abrirFormulario(gastos.find((x) => x.id === b.dataset.editarPlantilla), null)));

  el.querySelectorAll('[data-activo]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const g = gastos.find((x) => x.id === b.dataset.activo);
    try {
      await ok(db().from('gastos').update({ activo: !g.activo }).eq('id', g.id));
      if (!g.activo) await db().rpc('generar_gastos_mes', { p_cartera: id, p_mes: mes });
      toast(g.activo ? 'Gasto pausado' : 'Gasto activado');
      await render(el);
    } catch (err) { toast(msgError(err), 'error'); }
  })));

  const eliminar = async (g, plantilla) => {
    if ((reservado[g?.id] || 0) > 0) return toast('Este gasto tiene dinero reservado. Libéralo primero en Pagos del hogar.', 'error');
    if (!(await confirmar('¿Eliminar este gasto?', `Se quitará "${(plantilla || g).nombre}". Los pagos que ya hiciste se conservan en el historial.`, 'Sí, eliminar'))) return;
    try {
      if (g && g.estado !== 'pagado') await ok(db().from('gastos_mes').delete().eq('id', g.id));
      if (plantilla) await ok(db().from('gastos').delete().eq('id', plantilla.id));
      toast('Gasto eliminado');
      await render(el);
    } catch (err) { toast(msgError(err), 'error'); }
  };
  el.querySelectorAll('[data-borrar]').forEach((b) => b.addEventListener('click', () => {
    const g = gastosMes.find((x) => x.id === b.dataset.borrar);
    eliminar(g, gastos.find((x) => x.id === g.gasto_id && x.tipo === 'unico'));
  }));
  el.querySelectorAll('[data-borrar-plantilla]').forEach((b) => b.addEventListener('click', () => {
    const p = gastos.find((x) => x.id === b.dataset.borrarPlantilla);
    eliminar(delMes.find((x) => x.gasto_id === p.id && x.estado !== 'pagado'), p);
  }));
}

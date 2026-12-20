// Payments: set money aside (reserve), release it, pay, and register one-off spending by category.
import { ctx } from '../estado.js';
import { cargar, ok } from '../data.js';
import { db, cop, esc, msgError } from '../api.js';
import { hoyISO, inicioMes, quincenaDe, fechaLarga, deISO, cuotaSugerida } from '../calc.js';
import { campoDinero, activarDinero, leerCOP, conBoton, mensaje, toast, confirmar, barra, insignia, opcionesCategoria, CATEGORIAS } from '../ui.js';

export async function render(el) {
  const id = ctx.cartera.id;
  const [gastosMes, movs, saldo] = await Promise.all([cargar.gastosMes(id), cargar.movs(id), cargar.saldo(id)]);
  const hoy = hoyISO();
  const mes = inicioMes(hoy);
  const libre = saldo.saldo - saldo.reservado;

  const reservado = {};
  for (const m of movs) {
    if (m.gasto_mes_id && (m.tipo === 'reserva' || m.tipo === 'liberacion')) {
      reservado[m.gasto_mes_id] = (reservado[m.gasto_mes_id] || 0) + (m.tipo === 'reserva' ? 1 : -1) * Number(m.valor);
    }
  }
  const porPagar = gastosMes.filter((g) => g.estado !== 'pagado' && g.mes <= mes)
    .concat(gastosMes.filter((g) => g.estado !== 'pagado' && g.mes > mes))
    .sort((a, b) => (a.fecha_limite || '').localeCompare(b.fecha_limite || ''));
  const pagados = gastosMes.filter((g) => g.estado === 'pagado' && g.mes === mes).sort((a, b) => (b.fecha_pago || '').localeCompare(a.fecha_pago || ''));

  const tarjeta = (g) => {
    const res = reservado[g.id] || 0;
    const falta = Number(g.valor) - res;
    const vencido = g.fecha_limite && deISO(g.fecha_limite) < deISO(hoy);
    const sugerida = g.extraordinario && g.fecha_limite
      ? cuotaSugerida(Number(g.valor), res, hoy, g.fecha_limite)
      : Math.ceil(falta / 2);
    return `<li class="gasto" data-id="${g.id}">
      <div class="fila"><span><strong>${esc(g.nombre)}</strong><span class="sub">${esc(g.categoria)}${g.fecha_limite ? ` · hasta el ${fechaLarga(g.fecha_limite)}` : ''}${vencido ? ' · ya venció' : ''}</span></span>
        <span class="valor">${cop(g.valor)}</span></div>
      ${barra(g.valor ? (res / g.valor) * 100 : 0, res >= g.valor ? 'ok' : '')}
      <div class="sub">Apartado ${cop(res)} · ${falta > 0 ? `te faltan ${cop(falta)}` : 'completo, listo para pagar'}</div>
      <div class="acciones">${insignia(g.estado === 'reservado' ? 'Reservado' : 'Pendiente')}
        ${falta > 0 ? `<button class="btn sol chico" data-acc="reservar" data-id="${g.id}" data-sug="${Math.min(falta, sugerida)}" data-falta="${falta}">Apartar dinero</button>` : ''}
        ${res > 0 ? `<button class="btn sec chico" data-acc="liberar" data-id="${g.id}" data-res="${res}">Liberar reserva</button>` : ''}
        <button class="btn chico" data-acc="pagar" data-id="${g.id}">Pagar ${cop(g.valor)}</button></div>
      <div class="caja-acc"></div>
    </li>`;
  };

  el.innerHTML = `
    <div class="titulo"><div><h1>Pagos del hogar</h1><p class="suave">Administra las obligaciones planificadas del hogar: reservas, vencimientos y pagos.</p></div>
      <a class="btn" href="#/gastos">Administrar obligaciones</a></div>

    <section class="panel">
      <div class="fila"><span class="etiqueta">Disponible para gastar</span><span class="valor">${cop(libre)}</span></div>
      <div class="fila"><span class="etiqueta">Apartado para pagos</span><span class="valor">${cop(saldo.reservado)}</span></div>
      <div class="fila"><span class="etiqueta">En la cartera</span><span class="valor">${cop(saldo.saldo)}</span></div>
    </section>

    <section class="panel"><h2>Por pagar</h2>
      ${porPagar.length ? `<ul class="filas">${porPagar.map(tarjeta).join('')}</ul>` : '<p class="vacio">No tienes pagos pendientes. Los gastos que agregues aparecerán aquí.</p>'}
    </section>

    ${pagados.length ? `<section class="panel"><h2>Pagados este mes</h2>${pagados.map((g) => `<div class="fila"><span>${esc(g.nombre)}<span class="sub">Pagado el ${fechaLarga(g.fecha_pago)}</span></span><span class="valor">${cop(g.valor)} ${insignia('Pagado')}</span></div>`).join('')}</section>` : ''}`;

  activarDinero(el);

  // ------------------------------------------------------------ Row actions
  el.querySelectorAll('[data-acc]').forEach((b) => b.addEventListener('click', async () => {
    const g = gastosMes.find((x) => x.id === b.dataset.id);
    const caja = b.closest('li').querySelector('.caja-acc');
    const acc = b.dataset.acc;

    if (acc === 'pagar') {
      const res = reservado[g.id] || 0;
      const aviso = Number(g.valor) - res > libre ? 'No hay suficiente dinero disponible para este pago.' : '';
      if (aviso) return toast(aviso, 'error');
      if (!(await confirmar(`¿Pagar ${g.nombre}?`, `Saldrán ${cop(g.valor)} de la cartera. Esto no se puede deshacer.`, 'Sí, pagar'))) return;
      return conBoton(b, async () => {
        try {
          await ok(db().from('movimientos').insert({
            cartera_id: id, tipo: 'pago', concepto: g.nombre, categoria: g.categoria, valor: g.valor,
            fecha: hoy, quincena: quincenaDe(hoy), gasto_mes_id: g.id, descripcion: g.descripcion,
          }));
          toast('Pago registrado');
          await render(el);
        } catch (err) { toast(msgError(err), 'error'); await render(el); }
      });
    }

    const reservar = acc === 'reservar';
    const tope = reservar ? Math.min(Number(b.dataset.falta), libre) : Number(b.dataset.res);
    const sugerido = reservar ? Math.min(Number(b.dataset.sug), tope) : tope;
    caja.innerHTML = `<form class="panel" style="margin:.75rem 0 0;background:var(--bruma)">
      ${campoDinero('av' + g.id, reservar ? '¿Cuánto vas a apartar?' : '¿Cuánto vas a liberar?', sugerido > 0 ? sugerido : '', reservar ? `Puedes apartar hasta ${cop(tope)}.` : `Hay ${cop(tope)} apartados.`)}
      <div class="acciones"><button class="btn" type="submit">${reservar ? 'Apartar' : 'Liberar'}</button><button class="btn sec" type="button" data-x>Cancelar</button></div><div class="mm"></div></form>`;
    activarDinero(caja);
    caja.querySelector('[data-x]').addEventListener('click', () => { caja.innerHTML = ''; });
    caja.querySelector('input').focus();
    caja.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const valor = leerCOP(caja.querySelector('input').value);
      const mm = caja.querySelector('.mm');
      if (valor <= 0) return mensaje(mm, 'Escribe un valor mayor que cero.');
      if (valor > tope) return mensaje(mm, reservar && tope < Number(b.dataset.falta) ? `Solo tienes ${cop(libre)} disponibles.` : `El máximo es ${cop(tope)}.`);
      conBoton(e.submitter, async () => {
        try {
          await ok(db().from('movimientos').insert({
            cartera_id: id, tipo: reservar ? 'reserva' : 'liberacion', concepto: reservar ? `Apartado para ${g.nombre}` : `Reserva liberada de ${g.nombre}`,
            categoria: g.categoria, valor, fecha: hoy, quincena: quincenaDe(hoy), gasto_mes_id: g.id,
          }));
          toast(reservar ? 'Dinero apartado' : 'Reserva liberada');
          await render(el);
        } catch (err) { mensaje(mm, msgError(err)); }
      });
    });
  }));

}
export { CATEGORIAS };

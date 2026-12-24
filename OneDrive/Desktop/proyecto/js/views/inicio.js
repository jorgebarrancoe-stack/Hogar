// Home: where the money is right now, the two fortnights of the month and the next payments.
import { ctx } from '../estado.js';
import { cargar } from '../data.js';
import { cop, esc } from '../api.js';
import { hoyISO, inicioMes, quincenaDe, deISO, fechaLarga, nombreMes, sumarDias } from '../calc.js';
import { insignia } from '../ui.js';

const suma = (arr, f) => arr.reduce((t, x) => t + Number(f(x)), 0);

export async function render(el) {
  const id = ctx.cartera.id;
  const [saldo, movs, gastosMes, aportes, tarjeta] = await Promise.all([cargar.saldo(id), cargar.movs(id), cargar.gastosMes(id), cargar.aportes(id), cargar.tarjeta(id)]);
  const cupo = await cargar.cupo(id);
  const deudaTarjeta = tarjeta.reduce((t, m) => t + (m.tipo === 'pago' ? -1 : 1) * Number(m.valor), 0);

  const hoy = hoyISO();
  const mes = inicioMes(hoy);
  const enMes = (m) => m.fecha.slice(0, 7) === mes.slice(0, 7);
  const gm = gastosMes.filter((g) => g.mes === mes);
  const salidas = (m) => m.tipo === 'pago' || m.tipo === 'gasto_extra';

  const disponible = saldo.saldo - saldo.reservado;
   const protegido = suma(aportes, (a) => a.tipo === 'retiro' ? -Number(a.valor) : Number(a.valor));
  const ingresosMes = suma(movs.filter((m) => enMes(m) && m.tipo === 'ingreso'), (m) => m.valor);
  const porPagar = suma(gm.filter((g) => g.estado !== 'pagado'), (g) => g.valor);
   const pagosHogarMes = suma(movs.filter((m) => enMes(m) && m.tipo === 'pago'), (m) => m.valor);
   const gastosDiaMes = suma(movs.filter((m) => enMes(m) && m.tipo === 'gasto_extra'), (m) => m.valor);
   const totalSalidasMes = pagosHogarMes + gastosDiaMes;

  const resumenQ = (n) => {
    const delMes = movs.filter(enMes);
    const ingresos = suma(delMes.filter((m) => m.tipo === 'ingreso' && m.quincena === n), (m) => m.valor);
    const programados = suma(gm, (g) => g[`valor_q${n}`]);
    // Lo que salió y no estaba programado este mes (así no se resta dos veces).
    const otros = suma(delMes.filter((m) => salidas(m) && quincenaDe(m.fecha) === n
      && !gm.some((g) => g.id === m.gasto_mes_id)), (m) => m.valor);
    return { ingresos, programados, otros, sobra: ingresos - programados - otros };
  };

  const libre = saldo.saldo > 0 ? Math.max(0, (disponible / saldo.saldo) * 100) : 0;
  const apartado = saldo.saldo > 0 ? Math.min(100 - libre, (saldo.reservado / saldo.saldo) * 100) : 0;
  const vacia = !movs.length && !gastosMes.length && !aportes.length;
  const proximos = gastosMes.filter((g) => g.estado !== 'pagado' && g.fecha_limite).sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite)).slice(0, 5);

  const limiteAviso = sumarDias(hoy, 5);
  const urgentes = gastosMes.filter((g) => g.estado !== 'pagado' && g.fecha_limite && g.fecha_limite <= limiteAviso);
  const vencidos = urgentes.filter((g) => g.fecha_limite < hoy).length;
  const aviso = urgentes.length ? `<a class="aviso ${vencidos ? 'vencido' : ''}" href="#/pagos">
    <strong>${urgentes.length === 1 ? 'Tienes 1 pago por atender' : `Tienes ${urgentes.length} pagos por atender`}: ${cop(suma(urgentes, (g) => g.valor))}</strong>
    <span>${vencidos ? `Vencidos: ${vencidos}. ` : ''}Ver pagos →</span></a>` : '';

  const fila = (t, v) => `<div class="fila"><span class="etiqueta">${t}</span><span class="valor">${cop(v)}</span></div>`;

  const tarjetaQ = (n) => {
    const r = resumenQ(n);
    const actual = quincenaDe(hoy) === n;
    const falta = r.sobra < 0;
    return `<section class="quincena ${actual ? 'actual' : ''}" aria-label="${n === 1 ? 'Primera' : 'Segunda'} quincena">
      <header><h2>${n === 1 ? '1.ª' : '2.ª'} quincena</h2><span class="suave">${actual ? 'Actual' : n === 1 ? 'del 1 al 15' : 'del 16 al fin de mes'}</span></header>
      ${fila('Ingresos', r.ingresos)}${fila('Pagos programados', r.programados)}${fila('Otros gastos', r.otros)}
      <div class="fila total"><span>${falta ? 'Falta por cubrir' : 'Te queda libre'}</span><span class="valor" style="${falta ? 'color:var(--alerta)' : ''}">${cop(Math.abs(r.sobra))}</span></div>
    </section>`;
  };

  el.innerHTML = `
    <h1 class="solo-lectores">Inicio</h1>
    <div class="cabecera-inicio">
      <section class="hero" aria-label="Dinero disponible">
        <p class="quien">${esc(ctx.cartera.tipo === 'hogar' ? 'Cartera del hogar' : 'Mi cartera')} · puedes gastar</p>
        <div class="gran cifra">${cop(disponible)}</div>
        <div class="reparto" role="img" aria-label="Disponible ${cop(disponible)}, apartado ${cop(saldo.reservado)}">
          <span class="libre" style="width:${libre}%"></span><span class="apartado" style="width:${apartado}%"></span>
        </div>
        <div class="leyenda"><span><i class="sol"></i>Apartado para pagos ${cop(saldo.reservado)}</span><span>En la cartera ${cop(saldo.saldo)}</span></div>
      </section>
      <section class="protegido-panel tarjeta-panel" aria-label="Tarjeta de crédito">
        <div><p>Tarjeta de crédito · saldo</p><div class="cifra">${cop(cupo ? cupo - deudaTarjeta : 0)}</div></div>
        <a class="btn sec" href="#/tarjeta">Ver tarjeta</a>
      </section>
      <section class="protegido-panel" aria-label="Dinero protegido">
        <div><p>Dinero protegido</p><div class="cifra">${cop(protegido)}</div></div>
        <a class="btn sec" href="#/protegido">Ver detalle</a>
      </section>
    </div>

    <nav class="rapidas" aria-label="Acciones rápidas">
      <a class="btn" href="#/gastos-dia">− Anotar gasto</a>
      <a class="btn sec" href="#/ingresos">+ Ingreso</a>
      <a class="btn sec" href="#/pagos">Pagar</a>
    </nav>
    ${aviso}

    ${vacia ? `<section class="panel"><h2>Para empezar</h2>
      <p>Anota el dinero que hay hoy en la cartera y luego tus gastos del mes.</p>
      <div class="acciones"><a class="btn" href="#/ingresos">Registrar dinero</a><a class="btn sec" href="#/pagos">Agregar obligaciones</a></div></section>` : ''}

    <div class="dos-paneles">
      <section class="panel"><h2>Este mes</h2>
        ${fila('Ingresos', ingresosMes)}${fila('Pagos del hogar', pagosHogarMes)}${fila('Gastos del día', gastosDiaMes)}${fila('Total gastado', totalSalidasMes)}${fila('Pagos pendientes', porPagar)}
      </section>
      <section class="panel"><h2>Próximos pagos</h2>
        ${proximos.length ? proximos.map((g) => `<div class="fila"><span>${esc(g.nombre)}<span class="sub">${fechaLarga(g.fecha_limite)}${deISO(g.fecha_limite) < deISO(hoy) ? ' · ya venció' : ''}</span></span><span class="valor">${cop(g.valor)} ${insignia(g.estado === 'reservado' ? 'Reservado' : 'Pendiente')}</span></div>`).join('') : '<p class="vacio">No tienes pagos pendientes.</p>'}
      </section>
    </div>

    <div class="quincenas">${tarjetaQ(1)}${tarjetaQ(2)}</div>`;
}

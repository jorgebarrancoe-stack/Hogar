// Home: where the money is right now, the two fortnights of the month and the next payments.
import { ctx } from '../estado.js';
import { cargar } from '../data.js';
import { cop, esc } from '../api.js';
import { hoyISO, inicioMes, quincenaDe, deISO, fechaLarga, nombreMes, sumarDias } from '../calc.js';
import { insignia } from '../ui.js';

const suma = (arr, f) => arr.reduce((t, x) => t + Number(f(x)), 0);

export async function render(el) {
  const id = ctx.cartera.id;
  const [saldo, movs, gastosMes, aportes] = await Promise.all([cargar.saldo(id), cargar.movs(id), cargar.gastosMes(id), cargar.aportes(id)]);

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
    const reservado = suma(delMes.filter((m) => m.tipo === 'reserva' && m.quincena === n), (m) => m.valor)
      - suma(delMes.filter((m) => m.tipo === 'liberacion' && m.quincena === n), (m) => m.valor);
    const ingresos = suma(delMes.filter((m) => m.tipo === 'ingreso' && m.quincena === n), (m) => m.valor);
    const programados = suma(gm, (g) => g[`valor_q${n}`]);
    return {
      ingresos, programados, reservado,
       pagosHogar: suma(delMes.filter((m) => m.tipo === 'pago' && quincenaDe(m.fecha) === n), (m) => m.valor),
       gastosDia: suma(delMes.filter((m) => m.tipo === 'gasto_extra' && quincenaDe(m.fecha) === n), (m) => m.valor),
       sobra: ingresos - programados - suma(delMes.filter((m) => salidas(m) && quincenaDe(m.fecha) === n
        && !gm.some((g) => g.id === m.gasto_mes_id)), (m) => m.valor),
    };
  };

  const libre = saldo.saldo > 0 ? Math.max(0, (disponible / saldo.saldo) * 100) : 0;
  const apartado = saldo.saldo > 0 ? Math.min(100 - libre, (saldo.reservado / saldo.saldo) * 100) : 0;
  const vacia = !movs.length && !gastosMes.length && !aportes.length;
  const proximos = gastosMes.filter((g) => g.estado !== 'pagado' && g.fecha_limite).sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite)).slice(0, 5);

  const limiteAviso = sumarDias(hoy, 5);
  const urgentes = gastosMes.filter((g) => g.estado !== 'pagado' && g.fecha_limite && g.fecha_limite <= limiteAviso);
  const vencidos = urgentes.filter((g) => g.fecha_limite < hoy).length;
  const aviso = urgentes.length ? `<a class="aviso ${vencidos ? 'vencido' : ''}" href="#/pagos">
    <strong>${vencidos ? `Pagos vencidos: ${vencidos}` : `Pagos que vencen pronto: ${urgentes.length}`}</strong>
    <span>${urgentes.length} por revisar · ${cop(suma(urgentes, (g) => g.valor))} →</span></a>` : '';

  const tarjetaQ = (n) => {
    const r = resumenQ(n);
    const actual = quincenaDe(hoy) === n;
    return `<section class="quincena ${actual ? 'actual' : ''}" aria-label="${n === 1 ? 'Primera' : 'Segunda'} quincena">
      <header><h2>${n === 1 ? '1.ª quincena' : '2.ª quincena'}</h2><span class="suave">${n === 1 ? 'del 1 al 15' : 'del 16 al fin de mes'}${actual ? ' · estamos aquí' : ''}</span></header>
      <div class="fila"><span class="etiqueta">Ingresos</span><span class="valor">${cop(r.ingresos)}</span></div>
       <div class="fila"><span class="etiqueta">Pagos del hogar</span><span class="valor">${cop(r.pagosHogar)}</span></div>
       <div class="fila"><span class="etiqueta">Gastos del día</span><span class="valor">${cop(r.gastosDia)}</span></div>
      <div class="fila"><span class="etiqueta">Dinero reservado</span><span class="valor">${cop(r.reservado)}</span></div>
       <div class="fila"><span class="etiqueta">Total de salidas</span><span class="valor">${cop(r.pagosHogar + r.gastosDia)}</span></div>
      <div class="fila total"><span>Te sobra después de pagar</span><span class="valor" style="${r.sobra < 0 ? 'color:var(--alerta)' : ''}">${cop(r.sobra)}</span></div>
    </section>`;
  };

  el.innerHTML = `
    <h1 class="solo-lectores">Inicio</h1>
    <section class="hero" aria-label="Dinero disponible">
      <p class="quien">${esc(ctx.cartera.tipo === 'hogar' ? 'Cartera del hogar' : 'Mi cartera')} · puedes gastar</p>
      <div class="gran cifra">${cop(disponible)}</div>
      <div class="reparto" role="img" aria-label="Disponible ${cop(disponible)}, apartado para pagos ${cop(saldo.reservado)}">
        <span class="libre" style="width:${libre}%"></span><span class="apartado" style="width:${apartado}%"></span>
      </div>
      <div class="leyenda"><span><i></i>Disponible ${cop(disponible)}</span><span><i class="sol"></i>Apartado para pagos ${cop(saldo.reservado)}</span><span>En la cartera ${cop(saldo.saldo)}</span></div>
    </section>

    <nav class="rapidas" aria-label="Acciones rápidas">
      <a class="btn" href="#/gastos-dia">− Anotar gasto</a>
      <a class="btn sec" href="#/ingresos">+ Ingreso</a>
      <a class="btn sec" href="#/pagos">Pagar</a>
    </nav>
    ${aviso}

    <section class="protegido-panel" aria-label="Dinero protegido">
      <div><p>Dinero protegido · no se toca para gastos</p><div class="cifra">${cop(protegido)}</div></div>
      <a class="btn sec" style="color:#fff;border-color:#ffffff88" href="#/protegido">Ver detalle</a>
    </section>

    ${vacia ? `<section class="panel"><h2>Para empezar</h2>
      <p>Primero anota el dinero que hay hoy en la cartera, luego tus gastos del mes. La app los reparte sola entre las dos quincenas.</p>
       <div class="acciones"><a class="btn" href="#/ingresos">Registrar dinero</a><a class="btn sec" href="#/pagos">Agregar obligaciones</a></div></section>` : ''}

    <section class="panel" aria-label="Resumen de ${nombreMes(Number(mes.slice(5, 7)) - 1)}">
      <h2>Este mes</h2>
      <div class="fila"><span class="etiqueta">Ingresos</span><span class="valor">${cop(ingresosMes)}</span></div>
       <div class="fila"><span class="etiqueta">Pagos del hogar</span><span class="valor">${cop(pagosHogarMes)}</span></div>
       <div class="fila"><span class="etiqueta">Gastos del día</span><span class="valor">${cop(gastosDiaMes)}</span></div>
       <div class="fila"><span class="etiqueta">Total de dinero gastado</span><span class="valor">${cop(totalSalidasMes)}</span></div>
       <div class="fila"><span class="etiqueta">Pagos pendientes</span><span class="valor">${cop(porPagar)}</span></div>
    </section>

    <div class="quincenas">${tarjetaQ(1)}${tarjetaQ(2)}</div>

    ${proximos.length ? `<section class="panel"><h2>Próximos pagos</h2>
      ${proximos.map((g) => `<div class="fila"><span>${esc(g.nombre)}<span class="sub">${fechaLarga(g.fecha_limite)}${deISO(g.fecha_limite) < deISO(hoy) ? ' · ya venció' : ''}</span></span><span class="valor">${cop(g.valor)} ${insignia(g.estado === 'reservado' ? 'Reservado' : 'Pendiente')}</span></div>`).join('')}
       <div class="acciones"><a class="btn sec" href="#/pagos">Ir a pagos del hogar</a></div></section>` : ''}`;
}

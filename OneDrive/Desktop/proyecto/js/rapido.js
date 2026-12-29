// Anotar un gasto con una frase: "camisa y zapatos 120 mil con tarjeta".
import { ctx } from './estado.js';
import { cargar, ok } from './data.js';
import { db, cop, esc, msgError } from './api.js';
import { hoyISO, quincenaDe } from './calc.js';
import { opcionesCategoria, conBoton, mensaje, toast } from './ui.js';

const PALABRAS = {
  Ropa: 'camisa camiseta pantalon jean zapato sapato zapatilla tenis medias vestido blusa falda chaqueta buzo ropa gorra bolso sandalia',
  Alimentación: 'mercado comida almuerzo desayuno cena pan leche huevo carne pollo arroz fruta verdura tienda restaurante hamburguesa pizza gaseosa cafe helado domicilio',
  Transporte: 'bus taxi uber didi moto gasolina pasaje peaje parqueadero transporte aceite llanta',
  Servicios: 'luz agua gas internet celular recarga telefono energia',
  'Cuidado personal': 'jabon shampoo champu crema desodorante peluqueria barberia corte uñas maquillaje perfume aseo cepillo',
  Salud: 'medicina medicamento pastilla droga drogueria medico cita examen odontologo',
  Educación: 'universidad colegio matricula libro cuaderno curso utiles fotocopia',
  Vivienda: 'arriendo administracion reparacion pintura mueble',
  Impuestos: 'impuesto predial soat rodamiento dian',
};

// Tolera tildes y faltas comunes (z/s, v/b, h muda, plurales).
const limpiar = (p) => p.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/z/g, 's').replace(/v/g, 'b').replace(/h/g, '').replace(/(.)\1/g, '$1').replace(/s$/, '');

function parecidas(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
}

const DICCIONARIO = Object.entries(PALABRAS).flatMap(([cat, lista]) => lista.split(' ').map((p) => [limpiar(p), cat]));
const palabrasDe = (t) => (t.match(/\p{L}{3,}/gu) || []).map(limpiar);

export function interpretar(texto, historial = []) {
  let valor = 0, trozo = '';
  for (const m of texto.matchAll(/\$?\s*(\d[\d.,]*)\s*(millones|millón|millon|mil|k)?(?!\p{L})/giu)) {
    const unidad = (m[2] || '').toLowerCase();
    const n = !unidad ? Number(m[1].replace(/[.,]/g, ''))
      : Math.round(parseFloat(m[1].replace(',', '.')) * (unidad.startsWith('mill') ? 1e6 : 1e3));
    if (n > valor) { valor = n; trozo = m[0]; }
  }
  const tarjeta = /tarjeta/i.test(texto);
  const concepto = texto.replace(trozo, ' ').replace(/(con\s+)?(la\s+)?tarjeta(\s+de\s+cr[eé]dito)?/i, ' ')
    .replace(/\s+/g, ' ').trim().replace(/\s+(por|en|de|a)$/i, '');
  const palabras = palabrasDe(concepto);
  // Primero lo que ya se clasificó antes; después el diccionario.
  let categoria = '';
  for (const p of palabras) {
    categoria = historial.find((h) => h.categoria && palabrasDe(h.concepto || '').includes(p))?.categoria || '';
    if (categoria) break;
  }
  if (!categoria) categoria = DICCIONARIO.find(([d]) => palabras.some((p) => parecidas(p, d)))?.[1] || 'Otros';
  return { valor, concepto: concepto ? concepto[0].toUpperCase() + concepto.slice(1) : '', categoria, tarjeta };
}

export function montarRapido(caja, alGuardar) {
  if (!caja) return;
  caja.innerHTML = `<form class="rapido">
      <input class="r-texto" maxlength="80" autocomplete="off" enterkeyhint="done" aria-label="¿Qué gastaste?" placeholder="Ej: camisa y zapatos 120 mil">
      <button class="btn" type="submit" aria-label="Revisar gasto">↑</button>
    </form><div class="r-revisar"></div>`;
  const texto = caja.querySelector('.r-texto'), zona = caja.querySelector('.r-revisar');

  caja.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = ctx.cartera.id;
    let movs;
    try { movs = await cargar.movs(id); } catch (err) { return toast(msgError(err), 'error'); }
    const g = interpretar(texto.value, [...movs].reverse());
    if (!g.concepto) return toast('Escribe qué compraste y cuánto costó', 'error');
    zona.innerHTML = `<form class="panel r-tarjeta">
        <strong>${esc(g.concepto)}</strong>
        <label>Valor<input class="r-valor" inputmode="numeric" value="${g.valor || ''}"></label>
        <label>Categoría<select class="r-cat">${opcionesCategoria(g.categoria)}</select></label>
        <label>Pagado con<select class="r-medio"><option value="">Dinero de la cartera</option><option value="t" ${g.tarjeta ? 'selected' : ''}>Tarjeta de crédito</option></select></label>
        <p class="ayuda r-vista"></p>
        <div class="acciones"><button class="btn" type="submit">Guardar</button><button class="btn sec" type="button">Cancelar</button></div>
        <div class="r-m"></div>
      </form>`;
    const f = zona.querySelector('form'), campo = f.querySelector('.r-valor'), m = f.querySelector('.r-m');
    const leer = () => Number(campo.value.replace(/\D/g, ''));
    const ver = () => { f.querySelector('.r-vista').textContent = leer() ? cop(leer()) : 'Escribe el valor'; };
    campo.addEventListener('input', ver);
    ver();
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    f.querySelector('[type=button]').addEventListener('click', () => { zona.innerHTML = ''; });
    f.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const valor = leer(), fecha = hoyISO(), categoria = f.querySelector('.r-cat').value;
      if (!valor) return mensaje(m, 'Escribe un valor mayor que cero.');
      conBoton(ev.submitter, async () => {
        try {
          if (f.querySelector('.r-medio').value) {
            const [cupo, lista] = await Promise.all([cargar.cupo(id), cargar.tarjeta(id)]);
            const deuda = lista.reduce((t, x) => t + (x.tipo === 'pago' ? -1 : 1) * Number(x.valor), 0);
            if (valor > cupo - deuda) return mensaje(m, 'La compra supera el saldo de la tarjeta.');
            await ok(db().from('tarjeta_movimientos').insert({ cartera_id: id, tipo: 'compra', concepto: g.concepto, categoria, valor, fecha }));
          } else {
            const s = await cargar.saldo(id);
            if (valor > s.saldo - s.reservado) return mensaje(m, 'No tienes suficiente dinero disponible.');
            await ok(db().from('movimientos').insert({ cartera_id: id, tipo: 'gasto_extra', concepto: g.concepto, categoria, valor, fecha, quincena: quincenaDe(fecha) }));
          }
          toast('Gasto guardado');
          await alGuardar();
        } catch (err) { mensaje(m, msgError(err)); }
      });
    });
  });
}

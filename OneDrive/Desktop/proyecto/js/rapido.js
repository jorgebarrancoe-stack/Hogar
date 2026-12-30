// Anotar un gasto con una frase: "camisa y zapatos 120 mil con tarjeta".
import { ctx } from './estado.js';
import { cargar, ok } from './data.js';
import { db, cop, msgError } from './api.js';
import { hoyISO, quincenaDe } from './calc.js';
import { opcionesCategoria, conBoton, mensaje, toast } from './ui.js';

const PALABRAS = {
  Ropa: 'camisa camiseta pantalon jean short pantaloneta zapato sapato zapatilla tenis chancla medias calzoncillo panty brasier pijama vestido blusa falda chaqueta buzo saco ropa gorra correa reloj bolso cartera morral sandalia',
  Alimentación: 'mercado comida almuerzo desayuno cena merienda corrientazo caliente hamburguesa salchipapa salchicha pizza arepa empanada pastel buñuelo chuzo asado pollo carne pescado cerdo chorizo arroz frijol lenteja pasta sopa papa platano yuca fruta verdura huevo leche queso yogur mantequilla pan galleta torta postre helado paleta dulce chocolate mecato paquete snack gaseosa jugo agua cerveza trago cafe tinto avena panela azucar sal tienda restaurante panaderia fruteria domicilio rappi shawarma sushi tacos',
  Transporte: 'bus buseta transmetro taxi uber didi indrive moto mototaxi carro bicicleta gasolina tanqueada pasaje peaje parqueadero aceite llanta repuesto taller lavada soat tecnomecanica',
  Servicios: 'luz agua gas internet celular recarga plan datos telefono energia televisión netflix spotify youtube disney suscripcion',
  'Cuidado personal': 'jabon shampoo champu acondicionador crema desodorante cepillo dental toalla afeitadora rasuradora peluqueria barberia corte uñas manicure maquillaje labial perfume colonia aseo pañal papel higienico detergente suavizante',
  Salud: 'medicina medicamento pastilla droga drogueria farmacia acetaminofen ibuprofeno vitamina medico doctor cita consulta examen odontologo gafas eps',
  Educación: 'universidad colegio matricula mensualidad semestre libro cuaderno lapicero lapiz curso utiles fotocopia impresion',
  Vivienda: 'arriendo administracion reparacion pintura mueble cama colchon bombillo ferreteria plomero electricista',
  Impuestos: 'impuesto predial rodamiento dian multa comparendo',
};

// Frases donde la primera palabra confunde.
const FRASES = [[/perros? calientes?|comida r[aá]pida|compras? (en|de) (la )?(tienda|teinda)/i, 'Alimentación'], [/papel higi[eé]nico/i, 'Cuidado personal'], [/(concentrado|cuido|veterinari)/i, 'Otros']];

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

// "4x1000", "4 por mil" o "cuatro por mil" es un impuesto: su 1000 no es el valor.
const CUATRO_POR_MIL = /(4|cuatro)\s*(x|por|\*)\s*(mil|1[.,]?000)/i;

export function interpretar(texto, historial = []) {
  if (!CUATRO_POR_MIL.test(texto)) return interpretarBase(texto, historial);
  const g = interpretarBase(texto.replace(CUATRO_POR_MIL, ' '), historial);
  return { ...g, concepto: '4 por mil', categoria: 'Impuestos' };
}

function interpretarBase(texto, historial = []) {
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
  if (!categoria) categoria = FRASES.find(([r]) => r.test(concepto))?.[1] || '';
  if (!categoria) categoria = DICCIONARIO.find(([d]) => palabras.some((p) => parecidas(p, d)))?.[1] || 'Otros';
  return { valor, concepto: concepto ? concepto[0].toUpperCase() + concepto.slice(1) : '', categoria, tarjeta };
}

export function montarRapido(caja, alGuardar) {
  if (!caja) return;
  caja.innerHTML = '<button type="button" class="btn bloque abrir-gasto">+ Anotar gasto</button>';
  let historial = [];
  cargar.movs(ctx.cartera.id).then((m) => { historial = [...m].reverse(); }).catch(() => {});
  caja.querySelector('button').addEventListener('click', () => abrirHoja(historial, alGuardar));
}

function abrirHoja(historial, alGuardar) {
  const id = ctx.cartera.id;
  const d = document.createElement('dialog');
  d.className = 'hoja';
  d.innerHTML = `<form novalidate>
      <button type="button" class="h-cerrar" aria-label="Cerrar">×</button>
      <input class="h-nombre" maxlength="80" autocomplete="off" enterkeyhint="next" placeholder="¿Qué compraste?" aria-label="Qué compraste">
      <input class="h-monto" inputmode="numeric" autocomplete="off" placeholder="Monto" aria-label="Monto">
      <input class="h-desc" maxlength="120" autocomplete="off" placeholder="Descripción (opcional)" aria-label="Descripción">
      <div class="h-chips">
        <select class="h-cat" aria-label="Categoría">${opcionesCategoria('Otros')}</select>
        <select class="h-medio" aria-label="Pagado con"><option value="">Cartera</option><option value="t">Tarjeta</option></select>
      </div>
      <button class="btn bloque" type="submit">Ingresar monto →</button>
      <div class="h-m"></div>
    </form>`;
  document.body.append(d);
  const q = (s) => d.querySelector(s);
  const nombre = q('.h-nombre'), monto = q('.h-monto'), cat = q('.h-cat'), medio = q('.h-medio'), boton = q('[type=submit]'), m = q('.h-m');
  const leer = () => Number(monto.value.replace(/\D/g, ''));
  let elegida = false;

  // Mantiene la hoja por encima del teclado del iPhone.
  const vv = window.visualViewport;
  const subir = () => { d.style.bottom = `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`; };
  vv?.addEventListener('resize', subir);
  vv?.addEventListener('scroll', subir);
  d.addEventListener('close', () => { vv?.removeEventListener('resize', subir); vv?.removeEventListener('scroll', subir); d.remove(); });
  q('.h-cerrar').addEventListener('click', () => d.close());

  nombre.addEventListener('input', () => {
    const g = interpretar(nombre.value, historial);
    if (!elegida) cat.value = g.categoria;
    if (g.tarjeta) medio.value = 't';
    if (g.valor) monto.value = g.valor.toLocaleString('es-CO');
    boton.textContent = leer() ? 'Guardar' : 'Ingresar monto →';
  });
  monto.addEventListener('input', () => {
    monto.value = leer() ? leer().toLocaleString('es-CO') : '';
    boton.textContent = leer() ? 'Guardar' : 'Ingresar monto →';
  });
  cat.addEventListener('change', () => { elegida = true; });

  q('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const concepto = interpretar(nombre.value, historial).concepto;
    if (!concepto) { nombre.focus(); return mensaje(m, 'Escribe qué compraste.'); }
    const valor = leer();
    if (!valor) return monto.focus(); // abre el teclado numérico
    const fecha = hoyISO(), categoria = cat.value, descripcion = q('.h-desc').value.trim();
    conBoton(boton, async () => {
      try {
        if (medio.value) {
          const [cupo, lista] = await Promise.all([cargar.cupo(id), cargar.tarjeta(id)]);
          const deuda = lista.reduce((t, x) => t + (x.tipo === 'pago' ? -1 : 1) * Number(x.valor), 0);
          if (valor > cupo - deuda) return mensaje(m, 'La compra supera el saldo de la tarjeta.');
          await ok(db().from('tarjeta_movimientos').insert({ cartera_id: id, tipo: 'compra', concepto: descripcion ? `${concepto} — ${descripcion}` : concepto, categoria, valor, fecha }));
        } else {
          const s = await cargar.saldo(id);
          if (valor > s.saldo - s.reservado) return mensaje(m, 'No tienes suficiente dinero disponible.');
          await ok(db().from('movimientos').insert({ cartera_id: id, tipo: 'gasto_extra', concepto, categoria, valor, fecha, quincena: quincenaDe(fecha), descripcion: descripcion || null }));
        }
        d.close();
        toast(`Gasto guardado: ${cop(valor)}`);
        await alGuardar();
      } catch (err) { mensaje(m, msgError(err)); }
    });
  });

  // Se enfoca dentro del mismo toque para que iPhone abra el teclado.
  d.showModal();
  nombre.focus();
}

// Entry point: login, forced password change, shell (menu, wallet selector) and hash router.
import { iniciar, db, emailDe, esc, msgError } from './api.js';
import { ctx } from './estado.js';
import { mensaje, conBoton, icono, toast } from './ui.js';
import { hoyISO, inicioMes } from './calc.js';
import './limpiar.js';

const app = document.getElementById('app');

function botonVerClave(...campos) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ver-clave';
  b.textContent = 'Mostrar contraseña';
  b.addEventListener('click', () => {
    const ver = campos[0].type === 'password';
    campos.forEach((c) => { c.type = ver ? 'text' : 'password'; });
    b.textContent = ver ? 'Ocultar contraseña' : 'Mostrar contraseña';
  });
  campos.at(-1).after(b);
}

window.addEventListener('offline', () => toast('Sin internet: no se pueden guardar cambios', 'error'));
window.addEventListener('online', () => toast('Volvió el internet'));

// ---------------------------------------------------------------- Login
function vistaLogin(aviso = '') {
  app.innerHTML = `
    <div class="centro"><div class="panel">
      <h1>Manejo de dinero</h1>
      <p class="suave">Escribe tu usuario y tu contraseña para entrar.</p>
      <form id="f">
        <label for="u">Usuario</label>
        <input id="u" name="username" autocomplete="username" autocapitalize="none" required>
        <label for="c">Contraseña</label>
        <input id="c" name="password" type="password" autocomplete="current-password" required>
        <button class="btn bloque" type="submit">Entrar</button>
        <div id="m"></div>
      </form>
    </div></div>`;
  const m = document.getElementById('m');
  if (aviso) mensaje(m, aviso);
  botonVerClave(document.getElementById('c'));
  document.getElementById('f').addEventListener('submit', (e) => {
    e.preventDefault();
    conBoton(e.submitter, async () => {
      const { error } = await db().auth.signInWithPassword({
        email: emailDe(document.getElementById('u').value), password: document.getElementById('c').value,
      });
      if (error) return mensaje(m, 'Usuario o contraseña incorrectos. Revisa e intenta de nuevo.');
      await arrancar();
    });
  });
}

// ---------------------------------------------------------------- First-login password change
function vistaCambioClave() {
  app.innerHTML = `
    <div class="centro"><div class="panel">
      <h1>Elige tu contraseña</h1>
      <p>Hola, ${esc(ctx.perfil.nombre)}. Escribe una contraseña nueva que solo tú conozcas. Debe tener al menos 8 caracteres.</p>
      <form id="f">
        <label for="n1">Contraseña nueva</label>
        <input id="n1" type="password" autocomplete="new-password" minlength="8" required>
        <label for="n2">Repite la contraseña</label>
        <input id="n2" type="password" autocomplete="new-password" minlength="8" required>
        <button class="btn bloque" type="submit">Guardar y entrar</button>
        <div id="m"></div>
      </form>
    </div></div>`;
  const m = document.getElementById('m');
  botonVerClave(document.getElementById('n1'), document.getElementById('n2'));
  document.getElementById('f').addEventListener('submit', (e) => {
    e.preventDefault();
    const n1 = document.getElementById('n1').value;
    if (n1.length < 8) return mensaje(m, 'La contraseña debe tener al menos 8 caracteres.');
    if (n1 !== document.getElementById('n2').value) return mensaje(m, 'Las dos contraseñas no son iguales.');
    conBoton(e.submitter, async () => {
      const { error } = await db().auth.updateUser({ password: n1 });
      if (error) return mensaje(m, 'No se pudo guardar. Prueba con una contraseña distinta.');
      await db().from('miembros').update({ debe_cambiar_clave: false }).eq('user_id', ctx.perfil.user_id);
      await arrancar();
    });
  });
}

// ---------------------------------------------------------------- Shell and router
const MENU = [
  { r: 'inicio', t: 'Inicio', movil: true },
  { r: 'gastos-dia', t: 'Gastos del día', movil: true, grupo: 'Día a día' },
  { r: 'ingresos', t: 'Ingresos', movil: true },
  { r: 'pagos', t: 'Pagos del hogar', movil: true },
  { r: 'protegido', t: 'Dinero protegido' },
  { r: 'tarjeta', t: 'Tarjeta de crédito' },
  { r: 'balances', t: 'Balances', movil: true, grupo: 'Consultar' },
  { r: 'reportes', t: 'Reportes' },
  { r: 'historial', t: 'Historial' },
  { r: 'usuarios', t: 'Usuarios', admin: true, grupo: 'Administración' },
];
const VISTAS = {
  inicio: () => import('./views/inicio.js'),
  ingresos: () => import('./views/ingresos.js'),
  gastos: () => import('./views/gastos.js'),
  pagos: () => import('./views/pagos.js'),
  'gastos-dia': () => import('./views/gastos-dia.js'),
  protegido: () => import('./views/protegido.js'),
  tarjeta: () => import('./views/tarjeta.js'),
  balances: () => import('./views/balances.js'),
  reportes: () => import('./views/reportes.js'),
  historial: () => import('./views/historial.js'),
  usuarios: () => import('./views/usuarios.js'),
};

const CORTO = { pagos: 'Pagos', 'gastos-dia': 'Gastos', balances: 'Balances' };

// Permite que iPhone muestre el efecto al tocar (:active).
document.addEventListener('touchstart', () => {}, { passive: true });

function dibujarShell() {
  const admin = ctx.perfil.rol === 'admin';
  const items = MENU.filter((i) => !i.admin || admin);
  const selector = ctx.carteras.length > 1
    ? `<div class="carteras" role="group" aria-label="Cartera">${ctx.carteras.map((c) => `<button type="button" data-cartera="${c.id}" aria-pressed="${c.id === ctx.cartera.id}">${c.tipo === 'hogar' ? 'Hogar' : 'Mi cartera'}</button>`).join('')}</div>`
    : `<span>${esc(ctx.perfil.nombre)}</span>`;
  app.innerHTML = `
    <div class="shell">
      <header class="superior"><span class="marca">${esc(ctx.perfil.hogares?.nombre || 'Manejo de dinero')}</span>${selector}</header>
      <nav class="menu" aria-label="Menú principal">
        ${items.map((i) => `${i.grupo ? `<span class="grupo solo-escritorio">${i.grupo}</span>` : ''}<a href="#/${i.r}" data-r="${i.r}" class="${i.movil ? '' : 'solo-escritorio'}">${icono(i.r)}<span class="largo">${i.t}</span><span class="corto">${CORTO[i.r] || i.t}</span></a>`).join('')}
        <a href="#/mas" data-r="mas" class="solo-movil">${icono('mas')}Más</a>
        <span class="separador solo-escritorio"></span>
        <button id="salir" class="solo-escritorio">${icono('salir')}Salir</button>
      </nav>
      <main id="contenido" tabindex="-1"></main>
    </div>`;
  document.getElementById('salir').addEventListener('click', salir);
  document.querySelectorAll('[data-cartera]').forEach((b) => b.addEventListener('click', async () => {
    ctx.cartera = ctx.carteras.find((c) => c.id === b.dataset.cartera);
    document.querySelectorAll('[data-cartera]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    try { localStorage.setItem('cartera', ctx.cartera.id); } catch { /* sin almacenamiento */ }
    await prepararCartera();
    await ruta();
  }));
}

async function salir() {
  await db().auth.signOut();
  ctx.perfil = null; ctx.carteras = []; ctx.cartera = null;
  vistaLogin();
}

function vistaMas(el) {
  const admin = ctx.perfil.rol === 'admin';
  const extra = MENU.filter((i) => !i.movil && (!i.admin || admin));
  el.innerHTML = `<div class="titulo"><h1>Más opciones</h1></div>
    <div class="lista-mas">
      ${extra.map((i) => `<a href="#/${i.r}">${icono(i.r)}${i.t}</a>`).join('')}
      <a href="#/mas" id="salir-movil">${icono('salir')}Salir</a>
    </div>`;
  document.getElementById('salir-movil').addEventListener('click', (e) => { e.preventDefault(); salir(); });
}

let versionRuta = 0;
async function ruta() {
  const el = document.getElementById('contenido');
  if (!el) return;
  const nombre = (location.hash.replace(/^#\/?/, '') || 'inicio').split('?')[0];
  const mia = ++versionRuta;
  document.querySelectorAll('nav.menu [data-r]').forEach((a) => a.classList.toggle('activo', a.dataset.r === (nombre === 'gastos' ? 'pagos' : nombre)));
  if (nombre === 'mas') return vistaMas(el);
  const cargarVista = VISTAS[nombre];
  if (!cargarVista || (nombre === 'usuarios' && ctx.perfil.rol !== 'admin')) { location.hash = '#/inicio'; return; }
  el.innerHTML = '<p class="cargando">Cargando…</p>';
  try {
    const modulo = await cargarVista();
    if (mia !== versionRuta) return; // the user already moved to another screen
    await modulo.render(el);
    window.scrollTo(0, 0);
  } catch (e) {
    if (mia === versionRuta) el.innerHTML = `<div class="msg error">${esc(msgError(e))}</div>`;
  }
}

// Each time a wallet is opened: create this month's expenses from the recurring ones (never duplicates)
// and, in the background, save the reports of the periods that have already ended.
async function prepararCartera() {
  try {
    await db().rpc('generar_gastos_mes', { p_cartera: ctx.cartera.id, p_mes: inicioMes(hoyISO()) });
  } catch { /* the screens still work with what exists */ }
  import('./reportes-auto.js').then((m) => m.asegurarReportes(ctx.cartera.id)).catch(() => {});
}

// ---------------------------------------------------------------- Start
async function arrancar() {
  const { data } = await db().auth.getSession();
  if (!data.session) return vistaLogin();

  const { data: yo, error } = await db().from('miembros')
    .select('user_id, nombre, rol, activo, debe_cambiar_clave, hogares(nombre)')
    .eq('user_id', data.session.user.id).single();
  if (error || !yo?.activo) {
    await db().auth.signOut();
    return vistaLogin('Tu usuario no está activo. Habla con el administrador de la casa.');
  }
  ctx.perfil = yo;
  if (yo.debe_cambiar_clave) return vistaCambioClave();

  const { data: carteras, error: ec } = await db().from('carteras').select('id, tipo, nombre').order('tipo');
  if (ec || !carteras?.length) {
    app.innerHTML = `<div class="centro"><div class="panel"><h1>Sin cartera</h1><p>No encontramos una cartera para tu usuario. Habla con el administrador.</p></div></div>`;
    return;
  }
  ctx.carteras = carteras;
  let guardada = null;
  try { guardada = localStorage.getItem('cartera'); } catch { /* ignore */ }
  ctx.cartera = carteras.find((c) => c.id === guardada) || carteras.find((c) => c.tipo === 'hogar') || carteras[0];

  dibujarShell();
  await prepararCartera();
  await ruta();
}

window.addEventListener('hashchange', ruta);
export { toast };

try {
  await iniciar();
  await arrancar();
} catch (e) {
  app.innerHTML = `<div class="centro"><div class="panel"><h1>No se pudo abrir la aplicación</h1><p>${esc(e.message)}</p></div></div>`;
}

// Pliega los formularios largos: se abren solo cuando se van a usar.
const TITULOS = { 'Registrar un ingreso': '+ Registrar ingreso', 'Retirar dinero': '− Retirar dinero', 'Registrar movimiento': '+ Movimiento de tarjeta' };

function plegar() {
  document.querySelectorAll('main section.panel:not([data-plegable])').forEach((p) => {
    const titulo = p.querySelector('h2')?.textContent.trim();
    const texto = p.querySelector('#modos') ? '+ Aporte o retiro' : TITULOS[titulo];
    if (!texto) return;
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'plegar';
    boton.textContent = texto;
    boton.setAttribute('aria-expanded', 'false');
    boton.addEventListener('click', () => boton.setAttribute('aria-expanded', !p.classList.toggle('plegado')));
    p.dataset.plegable = '';
    p.classList.add('plegado');
    p.prepend(boton);
  });
}

new MutationObserver(plegar).observe(document.body, { childList: true, subtree: true });

// Al editar un movimiento protegido se abre su formulario.
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-editar]')) document.querySelector('#modos')?.closest('.panel')?.classList.remove('plegado');
});

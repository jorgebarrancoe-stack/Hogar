// Chart.js helpers (loaded from a CDN only on the screens that need charts).
import { cargarScript, cop } from './api.js';

const URL_CHART = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js';
export const PALETA = ['#0f6b7a', '#e3a008', '#7a3e9d', '#c2410c', '#2f855a', '#b83280', '#3b5bdb', '#8a6d3b', '#0b7285', '#6b7280'];
const color = (i) => PALETA[i % PALETA.length];

async function cargarChart() {
  await cargarScript(URL_CHART);
  const C = window.Chart;
  C.defaults.font.family = '"Atkinson Hyperlegible", system-ui, sans-serif';
  C.defaults.font.size = 14;
  C.defaults.color = '#0f2a35';
  return C;
}

const fondoBlanco = { id: 'fondoBlanco', beforeDraw(c) { const x = c.ctx; x.save(); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.restore(); } };

// Pie chart of spending by category. onSelect(index) is called when a slice is clicked.
export async function torta(canvas, categorias, { onSelect, animar = true } = {}) {
  const C = await cargarChart();
  const total = categorias.reduce((t, c) => t + c.total, 0);
  return new C(canvas, {
    type: 'pie',
    data: { labels: categorias.map((c) => c.categoria), datasets: [{ data: categorias.map((c) => c.total), backgroundColor: categorias.map((_, i) => color(i)), borderColor: '#fff', borderWidth: 2 }] },
    options: {
      animation: animar ? undefined : false, responsive: !!animar, maintainAspectRatio: false,
      onClick: (_e, els) => { if (els.length && onSelect) onSelect(els[0].index); },
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 14, padding: 12 } },
        tooltip: { callbacks: { label: (i) => ` ${i.label}: ${cop(i.parsed)} (${total ? Math.round((i.parsed / total) * 100) : 0}%)` } },
      },
    },
    plugins: [fondoBlanco],
  });
}

// Bar chart. series = [{ nombre, valores, color? }]; horizontal for long category names.
export async function barras(canvas, etiquetas, series, { horizontal = false, animar = true } = {}) {
  const C = await cargarChart();
  return new C(canvas, {
    type: 'bar',
    data: { labels: etiquetas, datasets: series.map((s, i) => ({ label: s.nombre, data: s.valores, backgroundColor: s.color || color(i), borderRadius: 4 })) },
    options: {
      indexAxis: horizontal ? 'y' : 'x', animation: animar ? undefined : false, responsive: !!animar, maintainAspectRatio: false,
      plugins: { legend: { display: series.length > 1, position: 'bottom' }, tooltip: { callbacks: { label: (i) => ` ${i.dataset.label}: ${cop(i.parsed[horizontal ? 'x' : 'y'])}` } } },
      scales: { [horizontal ? 'x' : 'y']: { beginAtZero: true, ticks: { callback: (v) => cop(v) } } },
    },
    plugins: [fondoBlanco],
  });
}

// Renders a chart off-screen and returns a PNG data URL (used for the PDF).
export async function imagen(dibujar) {
  const canvas = document.createElement('canvas');
  canvas.width = 720; canvas.height = 400;
  canvas.style.cssText = 'position:fixed;left:-9999px;top:0';
  document.body.appendChild(canvas);
  try {
    const chart = await dibujar(canvas);
    const url = canvas.toDataURL('image/png');
    chart.destroy();
    return url;
  } finally { canvas.remove(); }
}

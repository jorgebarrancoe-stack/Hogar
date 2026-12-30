// PDF download of a saved report (jsPDF + autoTable from a CDN, charts rendered off-screen).
import { cargarScript, cop } from './api.js';
import { etiquetaPeriodo, fechaLarga } from './calc.js';
import { torta, barras, imagen } from './charts.js';

const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const AUTOTABLE = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js';

export async function descargarPDF(rep, nombreCartera) {
  await cargarScript(JSPDF);
  await cargarScript(AUTOTABLE);
  const b = rep.datos;
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  const ancho = doc.internal.pageSize.getWidth();
  const M = 40;
  const titulo = `${rep.periodo[0].toUpperCase()}${rep.periodo.slice(1)}: ${etiquetaPeriodo({ tipo: rep.periodo, desde: rep.desde, hasta: rep.hasta })}`;
  let y = 50;

  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text('Reporte financiero', M, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); y += 20;
  doc.text(`${nombreCartera} · ${titulo}`, M, y); y += 14;
  doc.setTextColor(90); doc.text(`Del ${fechaLarga(rep.desde)} al ${fechaLarga(rep.hasta)}`, M, y); doc.setTextColor(0); y += 16;

  const tabla = (opts) => { doc.autoTable({ margin: { left: M, right: M }, styles: { fontSize: 9.5, cellPadding: 4 }, headStyles: { fillColor: [15, 42, 53] }, startY: y, ...opts }); y = doc.lastAutoTable.finalY + 18; };
  const encabezado = (t) => { if (y > 740) { doc.addPage(); y = 50; } doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(t, M, y); y += 8; doc.setFont('helvetica', 'normal'); doc.setFontSize(11); };

  encabezado('Resumen');
  tabla({
    head: [['Concepto', 'Valor']], columnStyles: { 1: { halign: 'right' } },
    body: [
      ['Saldo al inicio', cop(b.saldoInicial)], ['Ingresos recibidos', cop(b.ingresos)],
      ...(b.ajustes ? [['Ajustes de saldo', cop(b.ajustes)]] : []),
       ['Pagos del hogar', cop(b.pagosHogar ?? b.pagado ?? 0)], ['Gastos del día', cop(b.gastosDia ?? 0)],
       ['Total de salidas', cop(b.totalSalidas ?? b.pagado ?? 0)], ['Dinero reservado', cop(b.reservado)], ['Pagos que faltan', cop(b.pendiente)],
      ['Saldo al final', cop(b.saldoFinal)], ['Ingresos menos gastos', cop(b.diferencia)],
       ['Dinero protegido (descontado de la cartera)', cop(b.protegido)],
    ],
  });

  if (b.categorias.length) {
    const grafTorta = await imagen((c) => torta(c, b.categorias, { animar: false }));
    const grafBarras = await imagen((c) => barras(c, b.categorias.map((x) => x.categoria), [{ nombre: 'Gastado', valores: b.categorias.map((x) => x.total) }], { horizontal: true, animar: false }));
    const alto = ((ancho - M * 2) * 400) / 720;
    for (const [t, img] of [['Gastos por categoría', grafTorta], ['Comparación de categorías', grafBarras]]) {
      if (y + alto + 30 > 800) { doc.addPage(); y = 50; }
      encabezado(t);
      doc.addImage(img, 'PNG', M, y, ancho - M * 2, alto); y += alto + 18;
    }
    encabezado('Detalle por categoría');
    tabla({
      head: [['Categoría / gasto', 'Fecha', 'Valor']], columnStyles: { 2: { halign: 'right' } },
      body: b.categorias.flatMap((c) => [
        [{ content: c.categoria, styles: { fontStyle: 'bold', fillColor: [237, 241, 242] } }, { content: '', styles: { fillColor: [237, 241, 242] } }, { content: cop(c.total), styles: { fontStyle: 'bold', halign: 'right', fillColor: [237, 241, 242] } }],
        ...c.items.map((i) => [`   ${i.concepto}${i.descripcion ? ' - ' + i.descripcion : ''}`, fechaLarga(i.fecha), cop(i.valor)]),
      ]),
    });
  }
  if (b.pendientes.length) {
    encabezado('Pagos que faltan');
    tabla({ head: [['Gasto', 'Vence', 'Estado', 'Valor']], columnStyles: { 3: { halign: 'right' } }, body: b.pendientes.map((g) => [g.nombre, fechaLarga(g.fecha_limite), g.estado, cop(g.valor)]) });
  }
  for (const [t, filas] of rep.extras || []) {
    if (!filas.length) continue;
    encabezado(t);
    tabla({ head: [['Fecha', 'Qué pasó', 'Valor']], columnStyles: { 2: { halign: 'right' } }, body: filas });
  }
  encabezado('Todos los movimientos');
  tabla({
    head: [['Fecha', 'Qué pasó', 'Categoría', 'Quinc.', 'Estado', 'Valor']], columnStyles: { 5: { halign: 'right' } },
    body: b.detalle.length ? b.detalle.map((m) => [fechaLarga(m.fecha), m.concepto + (m.descripcion ? ' - ' + m.descripcion : ''), m.categoria, `${m.quincena}.ª`, m.estado, cop(m.valor)]) : [['', 'No hubo movimientos', '', '', '', '']],
  });

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text(`Página ${i} de ${paginas}`, ancho - M, 820, { align: 'right' }); }
  doc.save(`Reporte ${rep.periodo} ${rep.desde}.pdf`);
}

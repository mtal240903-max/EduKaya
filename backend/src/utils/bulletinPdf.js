const PDFDocument = require('pdfkit');

// 🟢 PDF du bulletin, dans la mise en page de la « Table de Spéciation » :
// UE | ECU | Nombre de crédits | Note TD | Note Devoir | Moyenne | Crédits validés.
const fmt = (n) => (n === null || n === undefined ? '' : String(Math.round(n * 100) / 100).replace('.', ','));

const COLS = [
  { key: 'ue', w: 95, align: 'left' },
  { key: 'ecu', w: 150, align: 'left' },
  { key: 'credits', w: 48, align: 'center' },
  { key: 'td', w: 48, align: 'center' },
  { key: 'devoir', w: 48, align: 'center' },
  { key: 'moyenne', w: 48, align: 'center' },
  { key: 'valides', w: 86, align: 'center' },
];
const HEAD = ['UE', 'ECU', 'Nombre de crédits', 'Note TD', 'Note Devoir', 'Moyenne', 'Crédits validés'];
const MARGIN = 36;

// data : { titre, semestreNumero, semestreNom, etudiant, faculte, calc, ues:[{nom, items:[{cle,nom,credits}]}] }
function buildBulletinPdf(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: MARGIN, info: { Title: `Bulletin ${data.titre}`, Author: 'EduKaya' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const bottom = () => doc.page.height - MARGIN - 40;
    const tableW = COLS.reduce((a, c) => a + c.w, 0);

    // ---- En-tête
    doc.font('Helvetica-Bold').fontSize(15).text(String(data.titre).toUpperCase(), { align: 'center' });
    doc.moveDown(0.3).font('Helvetica-Bold').fontSize(10).text('Structure et contenu du programme (Table de Spéciation)', { align: 'center' });
    doc.moveDown(0.3).font('Helvetica').fontSize(10).text(`N° du Semestre : ${data.semestreNumero || data.semestreNom}`, { align: 'center' });
    doc.moveDown(0.3).fontSize(8).fillColor('#555555')
      .text(`${data.etudiant}${data.faculte ? ' · ' + data.faculte : ''} · édité le ${new Date().toLocaleDateString('fr-FR')}`, { align: 'center' })
      .fillColor('#000000');
    doc.moveDown(0.8);

    let y = doc.y;

    const drawRow = (cells, { fill, bold, height }) => {
      let x = MARGIN;
      COLS.forEach((col, i) => {
        if (fill) doc.rect(x, y, col.w, height).fillAndStroke(fill, '#000000');
        else doc.rect(x, y, col.w, height).stroke('#000000');
        doc.fillColor('#000000').font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8)
          .text(cells[i] ?? '', x + 3, y + 4, { width: col.w - 6, align: col.align });
        x += col.w;
      });
      y += height;
    };
    const heightOf = (cells, bold) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
      const h = Math.max(...cells.map((t, i) => doc.heightOfString(String(t ?? ''), { width: COLS[i].w - 6 })));
      return Math.max(18, h + 8);
    };
    const header = () => drawRow(HEAD, { fill: '#F3F4F6', bold: true, height: 28 });
    const ensure = (h) => {
      if (y + h > bottom()) { doc.addPage(); y = MARGIN; header(); }
    };

    header();

    // ---- Corps : une ligne par UE puis ses ECU
    data.calc.ues.forEach((ueCalc, ui) => {
      const ue = data.ues[ui];
      const ueCells = [ue.nom, '', fmt(ueCalc.credits), '', '', fmt(ueCalc.moyenne), ueCalc.valide === null ? '' : fmt(ueCalc.creditsValides)];
      let h = heightOf(ueCells, true);
      ensure(h + 18); // l'UE ne reste pas seule en bas de page
      drawRow(ueCells, { fill: '#E5E7EB', bold: true, height: h });

      // UE sans ECU : la ligne de l'UE porte directement les notes
      if (ue.items.length === 1 && ue.items[0].cle.startsWith('ue:')) {
        const it = ueCalc.items[0];
        const cells = ['', '', '', fmt(it.td), fmt(it.devoir), fmt(it.moyenne), ''];
        h = heightOf(cells, false);
        ensure(h);
        drawRow(cells, { height: h });
        return;
      }
      ue.items.forEach((item, ii) => {
        const it = ueCalc.items[ii];
        const cells = ['', item.nom, fmt(item.credits), fmt(it.td), fmt(it.devoir), fmt(it.moyenne), ''];
        h = heightOf(cells, false);
        ensure(h);
        drawRow(cells, { height: h });
      });
    });

    // ---- Total
    ensure(22);
    drawRow(['TOTAL', '', fmt(data.calc.totalCredits), '', '', fmt(data.calc.moyenneSemestre), fmt(data.calc.creditsValides)], { fill: '#7ED957', bold: true, height: 20 });

    // ---- Résultat
    ensure(70);
    y += 14;
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(10);
    doc.text(`Moyenne du semestre : ${data.calc.moyenneSemestre === null ? 'incomplète (il manque des notes)' : fmt(data.calc.moyenneSemestre) + ' / 20'}`, MARGIN, y, { width: tableW });
    doc.text(`Crédits validés : ${fmt(data.calc.creditsValides)} / ${fmt(data.calc.totalCredits)}`, MARGIN, doc.y + 2, { width: tableW });
    if (data.calc.mention) doc.text(`Mention : ${data.calc.mention}`, MARGIN, doc.y + 2, { width: tableW });
    doc.font('Helvetica').fontSize(8).fillColor('#555555');
    doc.text(
      `Une UE est validée si sa moyenne atteint ${fmt(data.calc.seuil)}/20 ; elle donne alors tous ses crédits. ` +
      'Document personnel établi par l’étudiant à titre indicatif : il ne constitue pas un relevé officiel.',
      MARGIN, doc.y + 8, { width: tableW }
    );

    doc.end();
  });
}

module.exports = { buildBulletinPdf };

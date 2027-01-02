import { jsPDF } from 'jspdf';
import bold from '../../assets/fonts/releve-bold.ttf?url';
import regular from '../../assets/fonts/releve-regular.ttf?url';
import { HEIGHT, WIDTH, type Measure, type Op } from './sheet';

const FONT = 'Releve';
let fonts: Promise<[string, string]> | null = null;

async function base64(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('police');
  let binary = '';
  for (const byte of new Uint8Array(await response.arrayBuffer())) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Le PDF est fabriqué dans le navigateur : aucune donnée n'est envoyée pour l'obtenir. */
async function blank(): Promise<jsPDF> {
  fonts ??= Promise.all([base64(regular), base64(bold)]);
  const [r, b] = await fonts.catch((e: unknown) => { fonts = null; throw e; });
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true, putOnlyUsedFonts: true });
  pdf.addFileToVFS('r.ttf', r); pdf.addFont('r.ttf', FONT, 'normal');
  pdf.addFileToVFS('b.ttf', b); pdf.addFont('b.ttf', FONT, 'bold');
  return pdf;
}

/** Caractères présents dans la police du relevé. Arabe et émojis passent par une image, avec les polices de l'appareil. */
const COVERED = /^[\x20-\x7e\xa0-\u017e\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac\u2212]*$/;
const SCALE = 4;
function brush(size: number, heavy: boolean): CanvasRenderingContext2D {
  const context = document.createElement('canvas').getContext('2d')!;
  context.font = `${heavy ? 680 : 420} ${size * SCALE}px 'Hanken Grotesk Variable', system-ui, sans-serif`;
  return context;
}
function drawAsImage(pdf: jsPDF, op: Extract<Op, { k: 'text' }>): void {
  const context = brush(op.size, op.bold), { canvas, font } = context;
  canvas.width = Math.ceil(context.measureText(op.text).width) + 2 * SCALE;
  canvas.height = Math.ceil(op.size * 1.7 * SCALE);
  Object.assign(context, { font, fillStyle: op.color });
  context.fillText(op.text, SCALE, op.size * 1.2 * SCALE);
  const w = canvas.width / SCALE;
  pdf.addImage(canvas.toDataURL('image/png'), 'PNG', op.x - 1 - (op.align === 'right' ? w - 2 : op.align === 'center' ? w / 2 - 1 : 0), op.y - op.size * 1.2, w, canvas.height / SCALE);
}

export async function createMeasure(): Promise<Measure> {
  const pdf = await blank();
  return (text, size, heavy) => {
    if (!COVERED.test(text)) return brush(size, heavy).measureText(text).width / SCALE;
    pdf.setFont(FONT, heavy ? 'bold' : 'normal'); pdf.setFontSize(size); return pdf.getTextWidth(text); };
}

export async function toPdf(pages: Op[][], title: string): Promise<Blob> {
  const pdf = await blank();
  pdf.setProperties({ title, creator: 'Mes finances' });
  pdf.setLanguage('fr-FR');
  pdf.setDisplayMode('fullwidth');
  pages.forEach((page, i) => {
    if (i > 0) pdf.addPage([WIDTH, HEIGHT]);
    for (const op of page) {
      if (op.k === 'text' && !COVERED.test(op.text)) drawAsImage(pdf, op);
      else if (op.k === 'text') {
        pdf.setFont(FONT, op.bold ? 'bold' : 'normal'); pdf.setFontSize(op.size); pdf.setTextColor(op.color);
        pdf.text(op.text, op.x, op.y, { align: op.align });
      } else if (op.k === 'rect') {
        pdf.setFillColor(op.fill);
        if (op.r) pdf.roundedRect(op.x, op.y, op.w, op.h, op.r, op.r, 'F'); else pdf.rect(op.x, op.y, op.w, op.h, 'F');
      } else {
        pdf.setDrawColor(op.color); pdf.setLineWidth(op.w); pdf.setLineDashPattern(op.dash ? [3, 2.5] : [], 0);
        pdf.line(op.x1, op.y1, op.x2, op.y2);
      }
    }
  });
  return pdf.output('blob');
}

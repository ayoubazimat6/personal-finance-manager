/**
 * Mise en page du relevé, indépendante du format de sortie.
 * Les mêmes instructions dessinent l'aperçu à l'écran (SVG) et le fichier PDF : les deux sont toujours identiques.
 */
export type Op =
  | { k: 'text'; x: number; y: number; text: string; size: number; bold: boolean; color: string; align: 'left' | 'right' | 'center' }
  | { k: 'rect'; x: number; y: number; w: number; h: number; fill: string; r: number }
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; w: number; dash: boolean };
export type Measure = (text: string, size: number, bold: boolean) => number;

/** A4 en points. */
export const WIDTH = 595.28, HEIGHT = 841.89;
export const LEFT = 44, RIGHT = WIDTH - 44, INNER = RIGHT - LEFT;
const TOP = 52, BOTTOM = HEIGHT - 54;

export const INK = {
  text: '#1b1a3d', muted: '#5d5c7d', line: '#e2e2f0', strong: '#c5c5da', soft: '#f3f3fb', accent: '#4b3fd1', accentSoft: '#ebe9fc',
  in: '#00b894', out: '#f47230', savings: '#257de0', goal: '#f2a600', good: '#006c3a', warn: '#8a5a00', bad: '#b8232a',
};

interface TextStyle { size?: number; bold?: boolean; color?: string; align?: 'left' | 'right' | 'center'; max?: number }
export interface Cell { text: string; sub?: string; bold?: boolean; color?: string; indent?: number }
export interface Column { label: string; width: number; align?: 'left' | 'right' }
export interface Row { cells: (string | Cell)[]; strong?: boolean }

export class Sheet {
  readonly pages: Op[][] = [[]];
  y = TOP;
  constructor(readonly measure: Measure) {}

  private get page(): Op[] { return this.pages.at(-1)!; }
  newPage(): void { this.pages.push([]); this.y = TOP; }
  /** Change de page s'il ne reste pas assez de place. */
  need(height: number): boolean {
    if (this.y + height <= BOTTOM) return false;
    this.newPage();
    return true;
  }

  fit(text: string, size: number, bold: boolean, max: number): string {
    if (this.measure(text, size, bold) <= max) return text;
    let cut = text;
    while (cut.length > 1 && this.measure(`${cut}…`, size, bold) > max) cut = cut.slice(0, -1);
    return `${cut.trimEnd()}…`;
  }
  wrap(text: string, size: number, bold: boolean, max: number): string[] {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (line && this.measure(longer, size, bold) > max) { lines.push(line); line = word; } else line = longer;
    }
    return [...lines, line];
  }

  text(text: string, x: number, y: number, { size = 9.5, bold = false, color = INK.text, align = 'left', max }: TextStyle = {}): void {
    this.page.push({ k: 'text', x, y, text: max ? this.fit(text, size, bold, max) : text, size, bold, color, align });
  }
  rect(x: number, y: number, w: number, h: number, fill: string, r = 0): void {
    if (w > 0 && h > 0) this.page.push({ k: 'rect', x, y, w, h, fill, r: Math.min(r, w / 2, h / 2) });
  }
  line(x1: number, y1: number, x2: number, y2: number, color = INK.line, w = 0.75, dash = false): void {
    this.page.push({ k: 'line', x1, y1, x2, y2, color, w, dash });
  }

  heading(title: string, note?: string): void {
    this.text(title, LEFT, this.y + 11, { size: 13, bold: true });
    if (note) this.text(note, RIGHT, this.y + 11, { size: 9, color: INK.muted, align: 'right' });
    this.y += 20;
  }
  paragraph(text: string, { size = 9.5, color = INK.muted, width = INNER }: { size?: number; color?: string; width?: number } = {}): void {
    for (const line of this.wrap(text, size, false, width)) { this.need(size * 1.45); this.text(line, LEFT, this.y + size, { size, color }); this.y += size * 1.45; }
  }

  /** Tableau : l'en-tête est répété en haut de chaque page, une ligne n'est jamais coupée. */
  table(columns: Column[], rows: Row[]): void {
    const x: number[] = [];
    let at = LEFT;
    for (const c of columns) { x.push(at); at += c.width; }
    const head = () => {
      columns.forEach((c, i) => this.text(c.label, c.align === 'right' ? x[i]! + c.width : x[i]!, this.y + 9, { size: 8.5, color: INK.muted, align: c.align }));
      this.y += 14;
      this.line(LEFT, this.y, RIGHT, this.y, INK.strong, 1);
    };
    head();
    rows.forEach((row, index) => {
      const cells = row.cells.map((c) => (typeof c === 'string' ? { text: c } : c) as Cell);
      const height = cells.some((c) => c.sub) ? 28 : 19;
      // Le total reste avec la ligne qui le précède.
      if (this.need(height + (rows[index + 1]?.strong ? 19 : 0))) head();
      if (row.strong) this.rect(LEFT, this.y, INNER, height, INK.soft);
      cells.forEach((c, i) => {
        const column = columns[i]!, right = column.align === 'right';
        const indent = (c.indent ?? 0) + (row.strong && i === 0 ? 6 : 0);
        const px = right ? x[i]! + column.width - (row.strong && i === columns.length - 1 ? 6 : 0) : x[i]! + indent;
        const style = { align: column.align, max: column.width - indent - (right ? 2 : 8) } as const;
        this.text(c.text, px, this.y + 12.5, { ...style, bold: c.bold ?? row.strong, color: c.color });
        if (c.sub) this.text(c.sub, px, this.y + 23, { ...style, size: 8.5, color: INK.muted });
      });
      this.y += height;
      if (index < rows.length - 1 || !row.strong) this.line(LEFT, this.y, RIGHT, this.y);
    });
    this.y += 24;
  }
}

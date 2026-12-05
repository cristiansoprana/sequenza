import { HEADER_H, type Layout, type Measure } from './layout';
import type { Diagram } from './model';
import { escapeXml, renderSvg } from './render';

// A4 at 96 dpi, which is also the unit of the diagram.
const SHORT = 794;
const LONG = 1123;
const MARGIN = 38;
const FOOTER = 20;
/** Space around the participants when they are repeated on the following pages. */
const PAD = 6;
export const REPEATED_HEADER = HEADER_H + PAD * 2;

export interface Slice {
  y: number;
  height: number;
}

/**
 * Cuts the diagram in vertical slices that fit a page, breaking between its rows.
 * The first slice includes title and participants; the others leave room to repeat the latter.
 */
export function paginate(layout: Layout, pageHeight: number): Slice[] {
  const { rows, height, contentEnd } = layout;
  // A page never starts right after the opening of a block or branch, nor with the closing of one.
  const breaks = rows
    .filter((r, n) => n > 0 && r.item.type !== 'close' && rows[n - 1].item.type !== 'open' && rows[n - 1].item.type !== 'else')
    .map((r) => r.top);

  const slices: Slice[] = [];
  let y = 0;
  for (;;) {
    const room = pageHeight - (slices.length ? REPEATED_HEADER : 0);
    if (contentEnd - y <= room) {
      slices.push({ y, height: Math.min(height - y, room) });
      return slices;
    }
    // Something taller than a whole page is cut where the page ends.
    const cut = breaks.filter((b) => b > y && b <= y + room).pop() ?? y + room;
    slices.push({ y, height: cut - y });
    y = cut;
  }
}

/** Builds a printable document with the diagram spread over A4 pages. */
export function pdfDocument(d: Diagram, layout: Layout, measure: Measure): string {
  // Landscape only when portrait would shrink the diagram too much.
  const landscape = layout.width > (SHORT - MARGIN * 2) / 0.75;
  const pageWidth = landscape ? LONG : SHORT;
  const pageHeight = landscape ? SHORT : LONG;
  const scale = Math.min(1, (pageWidth - MARGIN * 2) / layout.width);
  const slices = paginate(layout, (pageHeight - MARGIN * 2 - FOOTER) / scale);
  const draw = (view: Slice) => renderSvg(d, layout, { measure, background: null, scale, view });

  const pages = slices.map((slice, n) => {
    const header = n ? draw({ y: layout.headerTop - PAD, height: REPEATED_HEADER }) : '';
    const footer = slices.length > 1 ? `<footer>${n + 1} / ${slices.length}</footer>` : '';
    return `<section>${header}${draw(slice)}${footer}</section>`;
  });

  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<title>${escapeXml(d.title)}</title>
<style>
@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 0; }
html, body { margin: 0; background: #fff; }
section { position: relative; box-sizing: border-box; width: ${pageWidth}px; height: ${pageHeight - 2}px; padding: ${MARGIN}px 0; overflow: hidden; break-after: page; }
section:last-child { break-after: auto; }
svg { display: block; margin: 0 auto; }
footer { position: absolute; right: ${MARGIN}px; bottom: ${MARGIN / 2}px; font: 11px 'Segoe UI', Arial, sans-serif; color: #6b7280; }
</style>
</head>
<body>${pages.join('')}</body>
</html>`;
}

import { BAR_W, FONT, HEADER_H, LINE, refSpan, selfPath, SELF_W, TAB_W, type Block, type Column, type Layout, type Measure, type Row } from './layout';
import type { Diagram, Kind, Participant } from './model';

const INK = '#1f2937';
const LIFELINE = '#9ca3af';
const ACCENT = '#2563eb';
export const COLORS: Record<Kind, [fill: string, stroke: string]> = {
  actor: ['#fef3c7', '#b45309'],
  frontend: ['#dbeafe', '#1d4ed8'],
  mobile: ['#e0f2fe', '#0369a1'],
  backend: ['#ccfbf1', '#0f766e'],
  service: ['#dcfce7', '#15803d'],
  database: ['#f3e8ff', '#7e22ce'],
  cache: ['#fee2e2', '#b91c1c'],
  queue: ['#ffedd5', '#c2410c'],
  external: ['#f3f4f6', '#4b5563'],
};

/** Light version of a color, for backgrounds. */
function tint(color: string): string {
  const channels = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return `#${channels.map((c) => Math.round(c + (255 - c) * 0.84).toString(16).padStart(2, '0')).join('')}`;
}

export function participantColors(p: Participant): [fill: string, stroke: string] {
  return p.color ? [tint(p.color), p.color] : COLORS[p.kind];
}

export function escapeXml(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function text(x: number, y: number, content: string, attrs = ''): string {
  return `<text x="${x}" y="${y}" ${attrs}>${escapeXml(content)}</text>`;
}

/** Distance between the top of a header and the top of its shape, where a lifeline from above ends. */
const SHAPE_TOP: Record<Kind, number> = { actor: 3, frontend: 16, mobile: 8, backend: 8, service: 24, database: 8, cache: 12, queue: 22, external: 24 };

function header(c: Column, top: number, selected: boolean): string {
  const [fill, stroke] = participantColors(c.participant);
  const w = c.width;
  const x = c.x - w / 2;
  const style = `fill="${fill}" stroke="${selected ? ACCENT : stroke}" stroke-width="${selected ? 3 : 1.5}"`;
  const name = (y: number) => text(c.x, y, c.participant.name, `text-anchor="middle" font-size="14" font-weight="600" fill="${INK}"`);
  const bottom = top + HEADER_H;

  switch (c.participant.kind) {
    case 'actor': {
      const line = `fill="none" stroke="${selected ? ACCENT : stroke}" stroke-width="2" stroke-linecap="round"`;
      return (
        `<rect x="${x}" y="${top}" width="${w}" height="${HEADER_H}" rx="8" fill="${selected ? fill : 'transparent'}"/>` +
        `<circle cx="${c.x}" cy="${top + 13}" r="9" ${style}/>` +
        `<path d="M${c.x} ${top + 22}v17M${c.x - 13} ${top + 29}h26M${c.x} ${top + 39}l-11 13M${c.x} ${top + 39}l11 13" ${line}/>` +
        name(bottom - 6)
      );
    }
    case 'frontend':
      return (
        `<rect x="${x}" y="${top + 16}" width="${w}" height="${HEADER_H - 16}" rx="7" ${style}/>` +
        `<path d="M${x} ${top + 32}h${w}" stroke="${stroke}" stroke-width="1"/>` +
        [10, 19, 28].map((o) => `<circle cx="${x + o}" cy="${top + 24}" r="2.5" fill="${stroke}"/>`).join('') +
        name(bottom - 17)
      );
    case 'mobile':
      // A phone, as wide as its name needs: earpiece on top, home bar at the bottom.
      return (
        `<rect x="${x}" y="${top + 8}" width="${w}" height="${HEADER_H - 8}" rx="17" ${style}/>` +
        `<path d="M${c.x - 11} ${top + 18}h22M${c.x - 17} ${bottom - 8}h34" fill="none" stroke="${stroke}" stroke-width="3" stroke-linecap="round"/>` +
        name(bottom - 24)
      );
    case 'backend':
      // A server: two rack units above the name, each with its lights and vent.
      return (
        `<rect x="${x}" y="${top + 8}" width="${w}" height="${HEADER_H - 8}" rx="6" ${style}/>` +
        `<path d="M${x} ${top + 23}h${w}M${x} ${top + 38}h${w}M${x + w - 28} ${top + 15.5}h18M${x + w - 28} ${top + 30.5}h18" fill="none" stroke="${stroke}" stroke-width="1.2"/>` +
        [15.5, 30.5].map((y) => [11, 20].map((o) => `<circle cx="${x + o}" cy="${top + y}" r="2.5" fill="${stroke}"/>`).join('')).join('') +
        name(bottom - 14)
      );
    case 'cache':
      // A box marked with a lightning bolt, for fast memory.
      return (
        `<rect x="${x}" y="${top + 12}" width="${w}" height="${HEADER_H - 12}" rx="9" ${style}/>` +
        `<path d="M${c.x + 3} ${top + 18}l-10 13h6l-2 11l10-14h-6z" fill="${stroke}"/>` +
        name(bottom - 13)
      );
    case 'database':
      return (
        `<path d="M${x} ${top + 18}v${HEADER_H - 28}a${w / 2} 10 0 0 0 ${w} 0v${-(HEADER_H - 28)}" ${style}/>` +
        `<ellipse cx="${c.x}" cy="${top + 18}" rx="${w / 2}" ry="10" ${style}/>` +
        name(bottom - 19)
      );
    case 'queue':
      return (
        `<path d="M${x + 11} ${top + 22}h${w - 22}a11 27 0 0 1 0 54h${-(w - 22)}a11 27 0 0 1 0 -54z" ${style}/>` +
        `<path d="M${x + w - 11} ${top + 22}a11 27 0 0 0 0 54" fill="none" stroke="${stroke}" stroke-width="1.5"/>` +
        name(bottom - 22)
      );
    default: {
      const dashed = c.participant.kind === 'external' ? 'stroke-dasharray="6 4"' : '';
      return `<rect x="${x}" y="${top + 24}" width="${w}" height="${HEADER_H - 24}" rx="9" ${style} ${dashed}/>` + name(bottom - 21);
    }
  }
}

function arrowHead(x: number, y: number, direction: 1 | -1, filled: boolean, color: string): string {
  const back = x - 11 * direction;
  return filled
    ? `<path d="M${x} ${y}L${back} ${y - 5.5}V${y + 5.5}Z" fill="${color}"/>`
    : `<path d="M${back} ${y - 5.5}L${x} ${y}L${back} ${y + 5.5}" fill="none" stroke="${color}" stroke-width="1.5"/>`;
}

function row(r: Row, columns: Map<string, Column>, selected: boolean, pageWidth: number, measure: Measure): string {
  const color = selected ? ACCENT : INK;
  const item = r.item;
  const block = (x: number, y: number, anchor: string) =>
    r.lines.map((l, i) => text(x, y + i * LINE, l, `text-anchor="${anchor}" font-size="13" fill="${color}" xml:space="preserve"`)).join('');

  if (item.type === 'note') {
    const c = columns.get(item.over)!;
    const w = r.textWidth;
    const h = r.height - 12;
    const x = c.x - w / 2;
    const y = r.top + 6;
    return (
      `<path d="M${x} ${y}h${w - 10}l10 10v${h - 10}h${-w}z" fill="#fef9c3" stroke="${selected ? ACCENT : '#ca8a04'}" stroke-width="${selected ? 2.5 : 1.2}"/>` +
      block(c.x, y + 18, 'middle')
    );
  }

  if (item.type === 'ref') {
    const [x0, x1] = refSpan(columns.get(item.from)!.x, columns.get(item.to)!.x, r.textWidth);
    const y = r.top + 6;
    const center = (x0 + x1) / 2;
    return (
      `<rect x="${x0}" y="${y}" width="${x1 - x0}" height="${r.height - 12}" fill="#ffffff" stroke="${selected ? ACCENT : '#64748b'}" stroke-width="${selected ? 2.5 : 1.2}"/>` +
      `<path d="M${x0} ${y}h34v9l-6 6h-28z" fill="#e2e8f0" stroke="${selected ? ACCENT : '#64748b'}" stroke-width="1.2"/>` +
      text(x0 + 6, y + 11, 'ref', `font-size="11" font-weight="700" fill="${INK}"`) +
      block(center, y + 28, 'middle')
    );
  }

  if (item.type === 'divider') {
    const y = r.top + r.height / 2;
    const stroke = `stroke="${selected ? ACCENT : '#64748b'}" stroke-width="${selected ? 2 : 1}"`;
    const w = measure(r.lines[0], 13, true) + 28;
    const line = `<rect x="8" y="${y - 3}" width="${pageWidth - 16}" height="6" fill="#ffffff"/><path d="M8 ${y - 3}H${pageWidth - 8}M8 ${y + 3}H${pageWidth - 8}" ${stroke}/>`;
    if (!item.label) return line;
    return (
      line +
      `<rect x="${(pageWidth - w) / 2}" y="${y - 13}" width="${w}" height="26" rx="5" fill="#f1f5f9" ${stroke}/>` +
      text(pageWidth / 2, y + 5, r.lines[0], `text-anchor="middle" font-size="13" font-weight="600" fill="${color}" xml:space="preserve"`)
    );
  }

  if (item.type !== 'message') return '';
  const a = columns.get(item.from)!.x;
  const b = columns.get(item.to)!.x;
  const stroke = `fill="none" stroke="${color}" stroke-width="${selected ? 2.5 : 1.5}"${item.style === 'reply' ? ' stroke-dasharray="7 5"' : ''}`;
  const filled = item.style === 'sync';

  if (a === b) {
    return (
      block(a + 10, r.top + 14, 'start') +
      `<path d="${selfPath(a, r.x1, r.y1, filled ? r.x2 + 8 : r.x2, r.y2)}" ${stroke}/>` +
      arrowHead(r.x2, r.y2, -1, filled, color)
    );
  }

  const y = r.y1;
  const direction = b > a ? 1 : -1;
  return (
    block((a + b) / 2, y - 8 - (r.lines.length - 1) * LINE, 'middle') +
    `<path d="M${r.x1} ${y}H${filled ? r.x2 - 9 * direction : r.x2}" ${stroke}/>` +
    arrowHead(r.x2, y, direction, filled, color)
  );
}

/** Frame, kind tab and conditions of a block; in the editor, also the areas used to grab it. */
function frame(b: Block, selected: string | null, interactive: boolean, measure: Measure): string {
  const active = selected !== null && (selected === b.open.id || selected === b.closeId || b.branches.some((e) => e.id === selected));
  const color = active ? ACCENT : '#64748b';
  const width = b.x1 - b.x0;
  const condition = (x: number, y: number, label: string, ink: string) => {
    if (!label) return '';
    const content = `[${label}]`;
    return (
      `<rect x="${x - 3}" y="${y - 12}" width="${measure(content, 12) + 6}" height="16" rx="3" fill="#ffffff" fill-opacity="0.9"/>` +
      text(x, y, content, `font-size="12" font-style="italic" fill="${ink}" xml:space="preserve"`)
    );
  };
  const grab = (id: string, y: number, height: number, w: number, body: string, css = 'item') =>
    interactive ? `<g class="${css}" data-item="${id}"><rect x="${b.x0}" y="${y}" width="${w}" height="${height}" fill="transparent"/>${body}</g>` : body;

  const tab =
    `<path d="M${b.x0} ${b.y0}h${TAB_W}v12l-8 8h${8 - TAB_W}z" fill="#e2e8f0" stroke="${color}" stroke-width="1.2"/>` +
    text(b.x0 + 8, b.y0 + 14, b.open.block, `font-size="12" font-weight="700" fill="${INK}"`) +
    condition(b.x0 + TAB_W + 10, b.y0 + 15, b.open.label, active ? ACCENT : INK);
  const branches = b.branches.map((e) => {
    const highlighted = selected === e.id;
    const line = `<path d="M${b.x0} ${e.y}H${b.x1}" stroke="${highlighted ? ACCENT : color}" stroke-width="1.2" stroke-dasharray="7 4"/>`;
    return grab(e.id, e.y - 6, 26, width, line + condition(b.x0 + 10, e.y + 15, e.label, highlighted ? ACCENT : INK));
  });
  return (
    `<rect x="${b.x0}" y="${b.y0}" width="${width}" height="${b.y1 - b.y0}" fill="none" stroke="${color}" stroke-width="${active ? 2.2 : 1.2}"/>` +
    grab(b.open.id, b.y0, 24, width, tab) +
    branches.join('') +
    (interactive ? grab(b.closeId, b.y1 - 7, 14, width, '', 'item resize') : '')
  );
}

export interface RenderOptions {
  /** Measures texts, to put a backing behind the conditions of the blocks. */
  measure: Measure;
  /** Adds hit areas and data attributes used by the editor. */
  interactive?: boolean;
  selected?: string | null;
  background?: string | null;
  scale?: number;
  /** Draws only a horizontal band of the diagram. */
  view?: { y: number; height: number };
}

export function renderSvg(d: Diagram, layout: Layout, options: RenderOptions): string {
  const { interactive = false, selected = null, background = '#ffffff', scale = 1 } = options;
  const view = options.view ?? { y: 0, height: layout.height };
  const columns = new Map(layout.columns.map((c) => [c.participant.id, c]));
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width * scale}" height="${view.height * scale}" viewBox="0 ${view.y} ${layout.width} ${view.height}" font-family="${escapeXml(FONT)}">`,
  ];
  if (background) out.push(`<rect width="100%" height="100%" fill="${background}"/>`);
  if (d.title.trim()) {
    out.push(
      `<g${interactive ? ' data-title="1"' : ''}>` +
        text(layout.width / 2, layout.titleY, d.title, `text-anchor="middle" font-size="20" font-weight="700" fill="${INK}"`) +
        `</g>`,
    );
  }

  for (const c of layout.columns) {
    out.push(`<path d="M${c.x} ${layout.lifelineTop}V${layout.footerTop === null ? layout.lifelineBottom : layout.footerTop + SHAPE_TOP[c.participant.kind]}" stroke="${LIFELINE}" stroke-width="1.2" stroke-dasharray="5 5"/>`);
    if (interactive) {
      out.push(
        `<rect class="lifeline" data-lifeline="${c.participant.id}" x="${c.x - 14}" y="${layout.lifelineTop}" width="28" height="${layout.lifelineBottom - layout.lifelineTop}" rx="6" fill="transparent"/>`,
      );
    }
  }

  for (const b of layout.bars) {
    out.push(`<rect x="${b.x}" y="${b.y}" width="${BAR_W}" height="${b.height}" fill="#ffffff" stroke="#475569" stroke-width="1.2" pointer-events="none"/>`);
  }
  for (const b of layout.blocks) out.push(frame(b, selected, interactive, options.measure));

  for (const r of layout.rows) {
    if (r.item.type === 'open' || r.item.type === 'else' || r.item.type === 'close') continue;
    const body = row(r, columns, r.item.id === selected, layout.width, options.measure);
    if (!interactive) {
      out.push(body);
      continue;
    }
    let x: number;
    let w: number;
    if (r.item.type === 'divider') {
      x = 0;
      w = layout.width;
    } else if (r.item.type === 'ref') {
      const [x0, x1] = refSpan(columns.get(r.item.from)!.x, columns.get(r.item.to)!.x, r.textWidth);
      x = x0;
      w = x1 - x0;
    } else if (r.item.type === 'note') {
      w = r.textWidth;
      x = columns.get(r.item.over)!.x - w / 2;
    } else {
      const a = columns.get(r.item.from)!.x;
      const b = columns.get(r.item.to)!.x;
      x = Math.min(a, b) + (a === b ? 0 : 16);
      w = a === b ? Math.max(SELF_W + 8, r.textWidth) : Math.abs(b - a) - 32;
    }
    out.push(`<g class="item" data-item="${r.item.id}"><rect x="${x}" y="${r.top}" width="${w}" height="${r.height}" fill="transparent"/>${body}</g>`);
  }

  if (interactive) {
    const bottom = layout.lifelineTop + 6;
    out.push(
      '<g id="headers"><g id="headers-backing" visibility="hidden">' +
        `<rect x="0" y="${layout.headerTop - 6}" width="${layout.width}" height="${bottom - layout.headerTop + 6}" fill="#ffffff"/>` +
        `<path d="M0 ${bottom}H${layout.width}" stroke="#cbd5e1"/></g>`,
    );
  }
  for (const c of layout.columns) {
    const body = header(c, layout.headerTop, c.participant.id === selected);
    out.push(interactive ? `<g class="participant" data-participant="${c.participant.id}">${body}</g>` : body);
  }
  if (interactive) out.push('</g>');
  if (layout.footerTop !== null) {
    for (const c of layout.columns) {
      const body = header(c, layout.footerTop, c.participant.id === selected);
      out.push(interactive ? `<g class="participant" data-participant="${c.participant.id}">${body}</g>` : body);
    }
  }
  out.push('</svg>');
  return out.join('');
}

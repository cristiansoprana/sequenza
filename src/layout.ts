import { findActivations } from './activations';
import { blockOwners, type BlockOpen, type Diagram, type Item, type Participant } from './model';

export type Measure = (text: string, size: number, bold?: boolean) => number;

export const FONT = "'Segoe UI', Arial, sans-serif";
export const LINE = 17;
export const HEADER_H = 76;
export const SELF_W = 44;

/** Rounded loop of a self message, leaving `x1, y1` and coming back to `x2, y2`; it reaches SELF_W beyond `x`. */
export function selfPath(x: number, x1: number, y1: number, x2: number, y2: number): string {
  const bulge = x + Math.round((SELF_W * 4) / 3);
  return `M${x1} ${y1}C${bulge} ${y1 - 4} ${bulge} ${y2 + 4} ${x2} ${y2}`;
}
const MARGIN = 32;
const TITLE_H = 44;
export const BAR_W = 10;
const BAR_STEP = 5;
export const TAB_W = 46;
/** How far a reference reaches beyond the lifelines of its ends. */
export const REF_PAD = 40;

/** Items whose text may span several lines. */
export const isMultiline = (item: Item) => item.type === 'message' || item.type === 'note' || item.type === 'ref';

export interface Column {
  participant: Participant;
  x: number;
  width: number;
}

export interface Row {
  item: Item;
  /** Vertical band occupied by the item. */
  top: number;
  height: number;
  /** Text of the item split in lines, numbering included. */
  lines: string[];
  /** Width of the widest line plus padding. */
  textWidth: number;
  /** Ends of the arrow of a message: they touch the activation bars, when present. */
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

export interface Bar {
  x: number;
  y: number;
  height: number;
}

export interface Block {
  open: BlockOpen;
  closeId: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  branches: { id: string; label: string; y: number }[];
}

export interface Layout {
  width: number;
  height: number;
  titleY: number;
  headerTop: number;
  lifelineTop: number;
  lifelineBottom: number;
  /** Where the participants are repeated, if they are. */
  footerTop: number | null;
  /** Bottom of the last thing drawn. */
  contentEnd: number;
  columns: Column[];
  rows: Row[];
  bars: Bar[];
  /** Sorted from the top: outer blocks come before the ones they contain. */
  blocks: Block[];
}

export function layoutDiagram(d: Diagram, measure: Measure): Layout {
  let number = 0;
  const texts = d.items.map((item) => {
    const lines = isMultiline(item) ? item.label.split('\n') : [item.label];
    if (item.type === 'message' && d.autonumber) lines[0] = `${++number}. ${lines[0]}`;
    return lines;
  });
  const textWidth = (lines: string[]) => Math.max(0, ...lines.map((l) => measure(l, 13)));

  const widths = d.participants.map((p) => Math.max(120, Math.ceil(measure(p.name, 14, true)) + 32));
  const index = new Map(d.participants.map((p, i) => [p.id, i]));
  const count = widths.length;

  // gaps[i] is the distance between the centers of columns i and i + 1.
  const gaps = widths.slice(1).map((w, i) => Math.max(160, (widths[i] + w) / 2 + 40));
  let left = count ? widths[0] / 2 : 0;
  let right = count ? widths[count - 1] / 2 : 0;

  const spans: { a: number; b: number; need: number }[] = [];
  const require = (a: number, b: number, need: number) => spans.push({ a, b, need });
  d.items.forEach((item, n) => {
    if (item.type !== 'message' && item.type !== 'note' && item.type !== 'ref') return;
    const w = textWidth(texts[n]);
    if (item.type === 'ref' && item.from !== item.to) {
      const a = index.get(item.from)!;
      const b = index.get(item.to)!;
      require(Math.min(a, b), Math.max(a, b), w + 24 - REF_PAD * 2);
      return;
    }
    if (item.type !== 'message') {
      // A note, or a reference over a single participant, is centered on it.
      const i = index.get(item.type === 'note' ? item.over : item.from)!;
      const half = (w + 28) / 2;
      if (i > 0) require(i - 1, i, half + 16);
      else left = Math.max(left, half);
      if (i < count - 1) require(i, i + 1, half + 16);
      else right = Math.max(right, half);
      return;
    }
    const from = index.get(item.from)!;
    const to = index.get(item.to)!;
    if (from !== to) require(Math.min(from, to), Math.max(from, to), w + 40);
    else if (from < count - 1) require(from, from + 1, Math.max(w, SELF_W) + 28);
    else right = Math.max(right, Math.max(w, SELF_W) + 16);
  });

  // Narrow spans first, so that wider ones only add what is still missing.
  spans.sort((p, q) => p.b - p.a - (q.b - q.a));
  for (const { a, b, need } of spans) {
    let have = 0;
    for (let i = a; i < b; i++) have += gaps[i];
    if (need > have) for (let i = a; i < b; i++) gaps[i] += (need - have) / (b - a);
  }

  const headerTop = MARGIN + (d.title.trim() ? TITLE_H : 0);
  const lifelineTop = headerTop + HEADER_H;
  let x = MARGIN + left;
  const columns = d.participants.map((participant, i) => {
    if (i > 0) x += gaps[i - 1];
    return { participant, x: Math.round(x), width: widths[i] };
  });

  let y = lifelineTop + 16;
  const rows = d.items.map((item, n) => {
    const lines = texts[n];
    const extra = (lines.length - 1) * LINE;
    let height = 46 + extra;
    if (item.type === 'note') height = 40 + extra;
    else if (item.type === 'message' && item.from === item.to) height = 62 + extra;
    // Empty blocks and branches get some room to drop messages into.
    else if (item.type === 'open') height = d.items[n + 1]?.type === 'close' ? 62 : 36;
    else if (item.type === 'else') height = d.items[n + 1]?.type === 'close' ? 54 : 30;
    else if (item.type === 'close') height = 22;
    else if (item.type === 'ref') height = 58 + extra;
    else if (item.type === 'divider') height = 44;
    const row: Row = { item, top: y, height, lines, textWidth: Math.ceil(Math.max(60, textWidth(lines))) + 28, x1: 0, x2: 0, y1: 0, y2: 0 };
    y += height;
    return row;
  });

  const lifelineBottom = Math.max(y + 24, lifelineTop + 200);

  // Activation bars, and arrow ends adjusted to touch them.
  const activations = d.activations ? findActivations(d.items) : [];
  const edge = (participant: string, n: number, side: 1 | -1) => {
    const depth = activations.filter((a) => a.participant === participant && a.start <= n && n <= a.end).length;
    const cx = columns[index.get(participant)!].x;
    if (!depth) return cx;
    return side > 0 ? cx + BAR_W / 2 + (depth - 1) * BAR_STEP : cx - BAR_W / 2;
  };
  rows.forEach((r, n) => {
    const item = r.item;
    if (item.type !== 'message') return;
    const a = index.get(item.from)!;
    const b = index.get(item.to)!;
    if (a === b) {
      r.y1 = r.top + 22 + (r.lines.length - 1) * LINE;
      r.y2 = r.y1 + 24;
      // A self call opens its bar where the arrow comes back, a self reply closes it where it leaves.
      const opens = activations.some((v) => v.start === n);
      const closes = activations.some((v) => v.end === n);
      r.x1 = edge(item.from, opens ? n - 1 : n, 1);
      r.x2 = edge(item.from, closes ? n + 1 : n, 1);
    } else {
      r.y1 = r.y2 = r.top + r.height - 14;
      r.x1 = edge(item.from, n, b > a ? 1 : -1);
      r.x2 = edge(item.to, n, b > a ? -1 : 1);
    }
  });
  const bars = activations.map((v) => {
    const level = activations.filter((o) => o.participant === v.participant && o.start < v.start && o.end >= v.start).length;
    const top = rows[v.start].y2;
    return { x: columns[index.get(v.participant)!].x - BAR_W / 2 + level * BAR_STEP, y: top, height: Math.max(8, rows[v.end].y1 - top) };
  });

  // Block frames, sized on their content. Inner blocks close first, so they are known to the outer ones.
  const owners = blockOwners(d.items)!;
  const pending: { open: number; x0: number; x1: number }[] = [];
  const blocks: Block[] = [];
  const grow = (x0: number, x1: number) => {
    const e = pending[pending.length - 1];
    if (!e) return;
    e.x0 = Math.min(e.x0, x0);
    e.x1 = Math.max(e.x1, x1);
  };
  rows.forEach((r, n) => {
    const item = r.item;
    if (item.type === 'open') pending.push({ open: n, x0: Infinity, x1: -Infinity });
    else if (item.type === 'note') {
      const cx = columns[index.get(item.over)!].x;
      grow(cx - r.textWidth / 2 - 12, cx + r.textWidth / 2 + 12);
    } else if (item.type === 'ref') {
      const [x0, x1] = refSpan(columns[index.get(item.from)!].x, columns[index.get(item.to)!].x, r.textWidth);
      grow(x0 - 12, x1 + 12);
    } else if (item.type === 'message') {
      const a = columns[index.get(item.from)!].x;
      const b = columns[index.get(item.to)!].x;
      grow(Math.min(a, b) - 24, a === b ? a + Math.max(SELF_W, r.textWidth) + 12 : Math.max(a, b) + 24);
    } else if (item.type === 'close') {
      const e = pending.pop()!;
      const open = rows[e.open].item as BlockOpen;
      const branches = rows
        .filter((o) => o.item.type === 'else' && owners.get(o.item.id) === open.id)
        .map((o) => ({ id: o.item.id, label: o.item.label, y: o.top + 6 }));
      if (e.x0 > e.x1) {
        e.x0 = count ? columns[0].x - 24 : MARGIN;
        e.x1 = count ? columns[count - 1].x + 24 : MARGIN + 200;
      }
      // Room for the kind tab and the conditions.
      const labels = [TAB_W + measure(`[${open.label}]`, 12) + 24, ...branches.map((b) => measure(`[${b.label}]`, 12) + 24)];
      e.x1 = Math.max(e.x1, e.x0 + Math.max(...labels));
      blocks.push({ open, closeId: item.id, x0: e.x0, x1: e.x1, y0: rows[e.open].top + 6, y1: r.top + 10, branches });
      grow(e.x0 - 10, e.x1 + 10);
    }
  });
  blocks.sort((p, q) => p.y0 - q.y0);

  // Frames may stick out of the columns: shift everything to keep a left margin.
  const shift = Math.ceil(Math.max(0, ...blocks.map((b) => MARGIN / 2 - b.x0)));
  for (const c of columns) c.x += shift;
  for (const b of blocks) (b.x0 += shift), (b.x1 += shift);
  for (const b of bars) b.x += shift;
  for (const r of rows) (r.x1 += shift), (r.x2 += shift);
  const content = Math.max(count ? Math.round(x) + shift + right + MARGIN : 0, ...blocks.map((b) => b.x1 + MARGIN / 2));
  const titleWidth = measure(d.title, 20, true) + MARGIN * 2;
  const dividerWidth = Math.max(0, ...rows.filter((r) => r.item.type === 'divider').map((r) => r.textWidth + MARGIN * 3));
  const footerTop = d.footer && count ? lifelineBottom : null;
  const lastRow = rows[rows.length - 1];
  const rowsEnd = lastRow ? lastRow.top + lastRow.height : lifelineTop;
  return {
    footerTop,
    contentEnd: footerTop === null ? rowsEnd : footerTop + HEADER_H + 6,
    width: Math.ceil(Math.max(content, titleWidth, dividerWidth, 320)),
    height: Math.ceil(lifelineBottom + (footerTop === null ? 0 : HEADER_H) + MARGIN),
    titleY: MARGIN + 20,
    headerTop,
    lifelineTop,
    lifelineBottom,
    columns,
    rows,
    bars,
    blocks,
  };
}

/** Left and right edge of a reference between the lifelines at `a` and `b`. */
export function refSpan(a: number, b: number, textWidth: number): [number, number] {
  if (a !== b) return [Math.min(a, b) - REF_PAD, Math.max(a, b) + REF_PAD];
  const half = Math.max(textWidth, REF_PAD * 2) / 2;
  return [a - half, a + half];
}

/** Index at which an item dropped at height `y` should be inserted. */
export function insertionIndex(layout: Layout, y: number): number {
  const i = layout.rows.findIndex((r) => y < r.top + r.height / 2);
  return i < 0 ? layout.rows.length : i;
}

export function insertionY(layout: Layout, index: number): number {
  if (index < layout.rows.length) return layout.rows[index].top;
  const last = layout.rows[layout.rows.length - 1];
  return last ? last.top + last.height : layout.lifelineTop + 16;
}

export function nearestColumn(layout: Layout, x: number): number {
  let best = -1;
  layout.columns.forEach((c, i) => {
    if (best < 0 || Math.abs(c.x - x) < Math.abs(layout.columns[best].x - x)) best = i;
  });
  return best;
}

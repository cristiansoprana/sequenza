import { describe, expect, it } from 'vitest';
import { example } from '../src/example';
import { History } from '../src/history';
import { insertionIndex, layoutDiagram, type Measure } from '../src/layout';
import { findActivations } from '../src/activations';
import { addBlock, addParticipant, blockOwners, duplicateItem, emptyDiagram, moveItem, moveTo, parseDiagram, removeItem, removeParticipant, setBlockKind, type Diagram, KINDS, KIND_LABELS } from '../src/model';
import { paginate, pdfDocument, REPEATED_HEADER } from '../src/pdf';
import { renderSvg } from '../src/render';

const measure: Measure = (text, size) => text.length * size * 0.55;

describe('model', () => {
  it('gives distinct names to participants of the same kind', () => {
    const d = emptyDiagram();
    addParticipant(d, 'service');
    expect(addParticipant(d, 'service').name).toBe('Servizio 2');
  });

  it('removes the messages and notes of a removed participant', () => {
    const d = structuredClone(example);
    removeParticipant(d, 'fe');
    expect(d.items.map((i) => i.id)).toEqual(['m3', 'm4', 'b1', 'm5', 'm6', 'e1', 'c1']);
  });

  it('moves elements both ways', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    moveTo(list, 'a', 3);
    expect(list.map((e) => e.id)).toEqual(['b', 'c', 'a']);
    moveTo(list, 'a', 0);
    expect(list.map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });

  it('reads back a saved diagram', () => {
    expect(parseDiagram(JSON.stringify(example))).toEqual(example);
  });

  it('rejects broken or hostile files', () => {
    expect(() => parseDiagram('nope')).toThrow();
    const dangling = structuredClone(example) as any;
    dangling.items[0].to = 'missing';
    expect(() => parseDiagram(JSON.stringify(dangling))).toThrow();
    const injected = structuredClone(example) as any;
    injected.participants[4].id = '"><script>';
    expect(() => parseDiagram(JSON.stringify(injected))).toThrow();
  });
});

describe('layout', () => {
  it('widens columns to fit long labels, also across several participants', () => {
    const d = structuredClone(example);
    const label = 'x'.repeat(150);
    d.items = [{ id: 'long', type: 'message', from: 'user', to: 'auth', style: 'sync', label }];
    const l = layoutDiagram(d, measure);
    expect(l.columns[2].x - l.columns[0].x).toBeGreaterThanOrEqual(measure(label, 13) + 39);
  });

  it('keeps headers apart and everything inside the page', () => {
    const l = layoutDiagram(example, measure);
    l.columns.slice(1).forEach((c, i) => {
      const previous = l.columns[i];
      expect(c.x - c.width / 2).toBeGreaterThan(previous.x + previous.width / 2);
    });
    const last = l.columns[l.columns.length - 1];
    expect(last.x + last.width / 2).toBeLessThanOrEqual(l.width);
    expect(l.lifelineBottom).toBeLessThan(l.height);
  });

  it('numbers messages but not notes', () => {
    const l = layoutDiagram(example, measure);
    expect(l.rows[0].lines[0]).toBe('1. Inserisce le credenziali');
    expect(l.rows[l.rows.length - 1].lines[0]).toBe('9. Mostra la dashboard');
  });

  it('finds where to insert from a height', () => {
    const l = layoutDiagram(example, measure);
    expect(insertionIndex(l, 0)).toBe(0);
    expect(insertionIndex(l, l.height)).toBe(example.items.length);
    expect(insertionIndex(l, l.rows[2].top + 1)).toBe(2);
  });
});

describe('render', () => {
  it('escapes texts and leaves editor elements out of exports', () => {
    const d = structuredClone(example);
    d.title = '<A & "B">';
    const svg = renderSvg(d, layoutDiagram(d, measure), { measure });
    expect(svg).toContain('&lt;A &amp; &quot;B&quot;&gt;');
    expect(svg).not.toContain('data-');
    expect(svg).not.toContain('NaN');
  });

  it('omits the background when transparent', () => {
    const l = layoutDiagram(example, measure);
    expect(renderSvg(example, l, { background: null, measure })).not.toContain('width="100%"');
  });
});

describe('history', () => {
  it('undoes, redoes and drops the redo branch on a new change', () => {
    const h = new History('a');
    h.push('b');
    expect(h.undo()).toBe('a');
    expect(h.redo()).toBe('b');
    h.undo();
    h.push('c');
    expect(h.canRedo).toBe(false);
    expect(h.push('c')).toBe(false);
  });
});

const ids = (d: Diagram) => d.items.map((i) => i.id);

describe('blocks', () => {
  it('wraps a message, adding a branch only to alt and par', () => {
    const d = structuredClone(example);
    const open = addBlock(d, 'loop', 'm2');
    expect(d.items[1]).toBe(open);
    expect(d.items.slice(2, 4).map((i) => i.type)).toEqual(['message', 'close']);
    addBlock(d, 'alt', 'm1');
    expect(d.items.slice(0, 4).map((i) => i.type)).toEqual(['open', 'message', 'else', 'close']);
    expect(blockOwners(d.items)).not.toBeNull();
  });

  it('moves a whole block, and resizes it from its end', () => {
    const d = structuredClone(example);
    expect(moveItem(d, 'b1', 0)).toBe(true);
    expect(ids(d).slice(0, 6)).toEqual(['b1', 'm5', 'm6', 'm7', 'e1', 'm9']);
    expect(moveItem(d, 'c1', d.items.length)).toBe(true);
    expect(ids(d)[d.items.length - 1]).toBe('c1');
  });

  it('refuses moves that break the nesting', () => {
    const d = structuredClone(example);
    const before = ids(d);
    expect(moveItem(d, 'c1', 0)).toBe(false);
    expect(moveItem(d, 'e1', 0)).toBe(false);
    expect(ids(d)).toEqual(before);
    addBlock(d, 'opt', 'm6');
    expect(moveItem(d, 'e1', ids(d).indexOf('m6'))).toBe(false);
  });

  it('removes a block keeping or dropping its content', () => {
    const kept = structuredClone(example);
    removeItem(kept, 'c1');
    expect(ids(kept)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm9', 'n1', 'm8']);
    const dropped = structuredClone(example);
    removeItem(dropped, 'b1', true);
    expect(ids(dropped)).toEqual(['m1', 'm2', 'm3', 'm4', 'n1', 'm8']);
  });

  it('duplicates a block and drops branches when the kind has none', () => {
    const d = structuredClone(example);
    duplicateItem(d, 'b1');
    expect(blockOwners(d.items)).not.toBeNull();
    expect(new Set(ids(d)).size).toBe(d.items.length);
    setBlockKind(d, 'b1', 'opt');
    expect(ids(d)).not.toContain('e1');
    expect(blockOwners(d.items)).not.toBeNull();
  });

  it('rejects files with unbalanced blocks', () => {
    const d = structuredClone(example);
    d.items = d.items.filter((i) => i.id !== 'c1');
    expect(() => parseDiagram(JSON.stringify(d))).toThrow();
  });

  it('frames nested blocks and keeps them inside the page', () => {
    const d = structuredClone(example);
    addBlock(d, 'loop', 'm1');
    const outer = addBlock(d, 'opt', 'b1');
    const l = layoutDiagram(d, measure);
    for (const b of l.blocks) {
      expect(b.x0).toBeGreaterThanOrEqual(0);
      expect(b.x1).toBeLessThanOrEqual(l.width);
    }
    const frame = (id: string) => l.blocks.find((b) => b.open.id === id)!;
    expect(frame(outer.id).x0).toBeLessThan(frame('b1').x0);
    expect(frame(outer.id).x1).toBeGreaterThan(frame('b1').x1);
  });
});

describe('activations', () => {
  it('last from a call to its reply, across the branches of a block', () => {
    const at = (id: string) => ids(example).indexOf(id);
    expect(findActivations(example.items)).toEqual([
      { participant: 'fe', start: at('m1'), end: at('m8') },
      { participant: 'auth', start: at('m2'), end: at('m9') },
      { participant: 'db', start: at('m3'), end: at('m4') },
    ]);
  });

  it('survive a block that separates a call from its reply', () => {
    const d = structuredClone(example);
    addBlock(d, 'loop', 'm3');
    expect(findActivations(d.items).map((a) => a.participant)).toEqual(['fe', 'auth', 'db']);
  });

  it('are not drawn when switched off', () => {
    expect(layoutDiagram({ ...example, activations: false }, measure).bars).toEqual([]);
  });
});

describe('pdf', () => {
  const long = structuredClone(example);
  for (let i = 0; i < 6; i++) duplicateItem(long, 'b1');
  const layout = layoutDiagram(long, measure);

  it('cuts a long diagram between rows, without gaps, in slices that fit', () => {
    const slices = paginate(layout, 600);
    expect(slices.length).toBeGreaterThan(2);
    slices.forEach((s, n) => {
      expect(s.height).toBeLessThanOrEqual(600 - (n ? REPEATED_HEADER : 0));
      if (!n) return;
      expect(s.y).toBe(slices[n - 1].y + slices[n - 1].height);
      expect(layout.rows.map((r) => r.top)).toContain(s.y);
    });
    const end = slices[slices.length - 1];
    const lastRow = layout.rows[layout.rows.length - 1];
    expect(end.y + end.height).toBeGreaterThanOrEqual(lastRow.top + lastRow.height);
  });

  it('never leaves the opening of a block at the bottom of a page', () => {
    for (let height = 400; height < 900; height += 7) {
      for (const s of paginate(layout, height).slice(1)) {
        const n = layout.rows.findIndex((r) => r.top === s.y);
        expect(layout.rows[n].item.type).not.toBe('close');
        expect(['open', 'else']).not.toContain(layout.rows[n - 1].item.type);
      }
    }
  });

  it('keeps a short diagram on one page, without page numbers', () => {
    const html = pdfDocument(example, layoutDiagram(example, measure), measure);
    expect(html.match(/<section>/g)).toHaveLength(1);
    expect(html).not.toContain('<footer>');
  });
});

describe('references, dividers and break', () => {
  const build = () => {
    const d = structuredClone(example);
    d.items.unshift({ id: 'r1', type: 'ref', from: 'fe', to: 'db', label: 'Verifica sessione' });
    d.items.unshift({ id: 'd1', type: 'divider', label: 'Autenticazione' });
    return d;
  };

  it('are saved and read back', () => {
    const d = build();
    addBlock(d, 'break', 'm9');
    expect(parseDiagram(JSON.stringify(d))).toEqual(d);
    expect(d.items.filter((i) => i.type === 'else')).toHaveLength(1);
  });

  it('shrink a reference when an end is removed', () => {
    const d = build();
    removeParticipant(d, 'fe');
    expect(d.items[1]).toMatchObject({ type: 'ref', from: 'db', to: 'db' });
    removeParticipant(d, 'db');
    expect(ids(d)).not.toContain('r1');
    expect(ids(d)).toContain('d1');
  });

  it('are drawn, with a block around them covering the reference', () => {
    const d = build();
    const block = addBlock(d, 'opt', 'r1');
    const l = layoutDiagram(d, measure);
    const frame = l.blocks.find((b) => b.open.id === block.id)!;
    expect(frame.x0).toBeLessThan(l.columns[1].x - 40);
    expect(frame.x1).toBeGreaterThan(l.columns[3].x + 40);
    const svg = renderSvg(d, l, { measure });
    expect(svg).toContain('Autenticazione');
    expect(svg).toContain('Verifica sessione');
    expect(svg).not.toContain('NaN');
  });
});

describe('participants at the bottom', () => {
  it('are repeated, and can be switched off', () => {
    const count = (d: Diagram) => renderSvg(d, layoutDiagram(d, measure), { measure }).split('>Auth Service<').length - 1;
    expect(count(example)).toBe(2);
    expect(count({ ...example, footer: false })).toBe(1);
    expect(parseDiagram(JSON.stringify({ ...example, footer: undefined })).footer).toBe(true);
  });

  it('fit in the page and in the last page of the PDF', () => {
    const l = layoutDiagram(example, measure);
    expect(l.footerTop! + 76).toBeLessThan(l.height);
    for (let height = 400; height < 1000; height += 13) {
      const end = paginate(l, height).pop()!;
      expect(end.y + end.height).toBeGreaterThanOrEqual(l.contentEnd);
    }
  });
});

describe('participant colors', () => {
  const colored = () => {
    const d = structuredClone(example);
    d.participants[2].color = '#b91c1c';
    return d;
  };

  it('are saved and drawn on both headers', () => {
    const d = colored();
    expect(parseDiagram(JSON.stringify(d))).toEqual(d);
    const svg = renderSvg(d, layoutDiagram(d, measure), { measure });
    expect(svg.split('stroke="#b91c1c"').length - 1).toBe(2);
    expect(svg).not.toContain('#15803d');
  });

  it('are rejected if they are not plain colors', () => {
    const d = colored();
    d.participants[2].color = '"/><script>';
    expect(() => parseDiagram(JSON.stringify(d))).toThrow();
  });
});

describe('participant kinds', () => {
  it('are all saved, drawn and given a distinct name', () => {
    const d = emptyDiagram();
    for (const kind of KINDS) addParticipant(d, kind);
    expect(parseDiagram(JSON.stringify(d))).toEqual(d);
    const svg = renderSvg(d, layoutDiagram(d, measure), { measure });
    for (const kind of KINDS) expect(svg).toContain(`>${KIND_LABELS[kind]}</text>`);
    expect(svg).not.toContain('undefined');
  });
});

describe('retired participant kinds', () => {
  it('are turned into the closest one when a file is opened', () => {
    const d = emptyDiagram();
    addParticipant(d, 'service');
    addParticipant(d, 'service');
    const old = JSON.stringify(d).replace('"service"', '"mobile"').replace('"service"', '"cache"');
    expect(parseDiagram(old).participants.map((p) => p.kind)).toEqual(['frontend', 'database']);
    expect(() => parseDiagram(JSON.stringify(d).replace('"service"', '"toString"'))).toThrow();
  });
});

describe('message details', () => {
  it('are not shared between a message and its copy', () => {
    const d = structuredClone(example);
    const original = d.items.find((i) => i.type === 'message')!;
    if (original.type !== 'message') return;
    original.details = [{ title: 'Campi', body: 'id' }];
    const copyId = duplicateItem(d, original.id);
    const copy = d.items.find((i) => i.id === copyId)!;
    expect(copy.type === 'message' && copy.details).toEqual(original.details);
    original.details[0].body = 'altro';
    expect(copy.type === 'message' && copy.details![0].body).toBe('id');
  });
});

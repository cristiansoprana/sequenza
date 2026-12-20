import { example } from './example';
import { svgToPng } from './export';
import { History } from './history';
import { FONT, HEADER_H, insertionIndex, insertionY, isMultiline, layoutDiagram, nearestColumn, selfPath, type Layout, type Measure } from './layout';
import {
  addBlock, addBranch, addParticipant, BLOCK_KINDS, BLOCK_LABELS, blockOwners, duplicateItem, emptyDiagram, hasBranches, KIND_LABELS, KINDS, MESSAGE_TYPES, moveItem, moveTo, newId, parseDiagram, removeItem, removeParticipant, setBlockKind, TYPE_LABELS, type BlockKind, type Diagram, type Item, type Kind, type MessageType, type Participant, type Detail, type Message,
} from './model';
import { pdfDocument } from './pdf';
import { detailBoxes } from './details';
import { askHarImport, chooseFile } from './har-import';
import { platform } from './platform';
import { setupWeb } from './web';
import { COLORS, escapeXml, participantColors, renderSvg } from './render';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector(selector) as T;
const canvas = $('#canvas');
const inspector = $('#inspector');

const context = document.createElement('canvas').getContext('2d')!;
const measure: Measure = (text, size, bold) => {
  context.font = `${bold ? 700 : 400} ${size}px ${FONT}`;
  return context.measureText(text).width;
};

const DRAFT = 'sequenza.draft';
const serialize = (d: Diagram) => JSON.stringify(d, null, 2);

let diagram = emptyDiagram();
let filePath: string | null = null;
let fileName: string | null = null;
let saved = serialize(diagram);
let selected: string | null = null;
let messageType: MessageType = 'sync';
let zoom = 1;
let layout: Layout;

// Restores the work in progress of the previous session.
try {
  const draft = JSON.parse(localStorage.getItem(DRAFT) ?? 'null');
  if (draft) {
    diagram = parseDiagram(draft.content);
    ({ filePath, fileName } = draft);
    // Normalized, so that a file written by an older version does not look modified.
    saved = serialize(parseDiagram(draft.saved));
  }
} catch {
  localStorage.removeItem(DRAFT);
}
const history = new History(serialize(diagram));
const isDirty = () => serialize(diagram) !== saved;

function status(message: string, error = false): void {
  const bar = $('#status');
  bar.textContent = message;
  bar.classList.toggle('error', error);
}

function findItem(id: string | null): Item | undefined {
  return diagram.items.find((i) => i.id === id);
}

function findParticipant(id: string | null): Participant | undefined {
  return diagram.participants.find((p) => p.id === id);
}

function draw(): void {
  layout = layoutDiagram(diagram, measure);
  const { scrollLeft, scrollTop } = canvas;
  canvas.innerHTML = renderSvg(diagram, layout, { interactive: true, selected, scale: zoom, measure });
  canvas.scrollTo(scrollLeft, scrollTop);
  stickHeaders();
  $('#empty').hidden = diagram.participants.length > 0;
  $('#zoom').textContent = `${Math.round(zoom * 100)}%`;
  $<HTMLInputElement>('#autonumber').checked = diagram.autonumber;
  $<HTMLInputElement>('#activations').checked = diagram.activations;
  $('#footer').setAttribute('aria-pressed', String(diagram.footer));
  for (const b of $('#blocks').querySelectorAll('button')) b.disabled = !diagram.participants.length;
  $<HTMLButtonElement>('[data-action=undo]').disabled = !history.canUndo;
  $<HTMLButtonElement>('[data-action=redo]').disabled = !history.canRedo;
  for (const a of ['png', 'svg', 'pdf', 'copy', 'note', 'ref', 'divider']) $<HTMLButtonElement>(`[data-action=${a}]`).disabled = !diagram.participants.length;
  for (const b of $('#types').querySelectorAll('button')) b.classList.toggle('active', b.dataset.type === messageType);
}

/** Moves the participants down to the top of the visible area once they scroll out of it. */
function stickHeaders(): void {
  const svg = canvas.querySelector('svg');
  const headers = svg?.querySelector('#headers');
  if (!svg || !headers) return;
  const hidden = (canvas.getBoundingClientRect().top - svg.getBoundingClientRect().top) / zoom;
  const offset = Math.max(0, Math.min(hidden - layout.headerTop + 6, layout.lifelineBottom - layout.headerTop - HEADER_H));
  headers.setAttribute('transform', `translate(0 ${offset})`);
  headers.querySelector('#headers-backing')!.setAttribute('visibility', offset ? 'visible' : 'hidden');
}

canvas.addEventListener('scroll', stickHeaders);
window.addEventListener('resize', stickHeaders);

function persist(): void {
  try {
    localStorage.setItem(DRAFT, JSON.stringify({ content: serialize(diagram), filePath, fileName, saved }));
  } catch {
    // An older draft would be worse than none.
    localStorage.removeItem(DRAFT);
    status('Diagramma troppo grande per la copia di recupero automatica: salvalo su file.', true);
  }
  platform.setState(`${isDirty() ? '• ' : ''}${fileName ?? 'Senza nome'} - Sequenza`, isDirty());
}

function refresh(): void {
  draw();
  drawInspector();
  persist();
}

/** Applies a change to the diagram, recording it in the undo history. */
function commit(change?: () => void, keepInspector = false): void {
  change?.();
  history.push(serialize(diagram));
  draw();
  if (!keepInspector) drawInspector();
  persist();
}

function select(id: string | null): void {
  selected = id;
  draw();
  drawInspector();
}

function travel(state: string | null): void {
  if (state === null) return;
  diagram = parseDiagram(state);
  if (!findItem(selected) && !findParticipant(selected)) selected = null;
  refresh();
}

// ---------- Inspector ----------

function field(label: string, control: HTMLElement): HTMLElement {
  const wrapper = document.createElement('label');
  wrapper.className = 'field';
  const caption = document.createElement('span');
  caption.textContent = label;
  wrapper.append(caption, control);
  return wrapper;
}

function textControl(value: string, multiline: boolean, apply: (v: string) => void): HTMLElement {
  const control = document.createElement(multiline ? 'textarea' : 'input');
  control.value = value;
  // The diagram follows while typing; a single undo step is recorded on leaving the field.
  control.addEventListener('input', () => {
    apply(control.value);
    draw();
    persist();
  });
  control.addEventListener('change', () => commit(undefined, true));
  return control;
}

function selectControl(value: string, options: [string, string][], apply: (v: string) => void): HTMLElement {
  const control = document.createElement('select');
  for (const [v, label] of options) control.add(new Option(label, v, false, v === value));
  control.addEventListener('change', () => commit(() => apply(control.value)));
  return control;
}

function button(label: string, run: () => void, className = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  b.className = className;
  b.addEventListener('click', run);
  return b;
}

function heading(text: string): HTMLElement {
  const h = document.createElement('h2');
  h.textContent = text;
  return h;
}

function note(content: string): HTMLElement {
  const p = document.createElement('p');
  p.className = 'hint';
  p.textContent = content;
  return p;
}

const SWATCHES: [string, string][] = [
  ['Rosso', '#dc2626'], ['Arancione', '#f97316'], ['Giallo', '#eab308'], ['Verde', '#16a34a'], ['Turchese', '#06b6d4'],
  ['Blu', '#2563eb'], ['Viola', '#9333ea'], ['Rosa', '#ec4899'], ['Marrone', '#92400e'], ['Grigio', '#6b7280'],
];

function colorControl(participant: Participant): HTMLElement {
  const group = document.createElement('div');
  group.className = 'field';
  const caption = document.createElement('span');
  caption.textContent = 'Colore';
  const grid = document.createElement('div');
  grid.className = 'colors';
  for (const [name, value] of SWATCHES) {
    const b = button('', () => commit(() => (participant.color = value)));
    b.title = name;
    b.style.background = value;
    b.setAttribute('aria-pressed', String(participant.color === value));
    grid.append(b);
  }
  const custom = document.createElement('input');
  custom.type = 'color';
  custom.value = participantColors(participant)[1];
  // The diagram follows while choosing; a single undo step is recorded at the end.
  custom.addEventListener('input', () => {
    participant.color = custom.value;
    draw();
    persist();
  });
  custom.addEventListener('change', () => commit());
  const other = field('Altro colore', custom);
  const reset = button('Colore predefinito', () => commit(() => delete participant.color));
  reset.disabled = !participant.color;
  group.append(caption, grid, other, reset);
  return group;
}

/** The optional boxes of a message: the ones it has, and the buttons for the others. */
function detailControls(message: Message): HTMLElement[] {
  // API calls have an address, parameters and a body; calls between internal components have fields.
  const titles = message.style === 'reply' ? ['Esito', 'Corpo', 'Campi'] : ['Indirizzo', 'Parametri', 'Corpo', 'Campi'];
  const details = message.details ?? [];
  const boxes = detailBoxes(details, {
    typed: persist,
    done: () => commit(undefined, true),
    copied: () => status('Copiato negli appunti.'),
    remove: (detail) =>
      commit(() => {
        details.splice(details.indexOf(detail), 1);
        if (!details.length) delete message.details;
      }),
    invalidJson: (title) => status(`${title}: il testo non è un JSON valido, l’ho lasciato com’è.`, true),
  });
  const missing = titles.filter((title) => !details.some((d) => d.title === title));
  const add = missing.map((title) =>
    button(`+ ${title}`, () => {
      commit(() => {
        const list = (message.details ??= []);
        list.push({ title, body: '', ...(title === 'Corpo' ? { json: true } : {}) });
        list.sort((x, y) => titles.indexOf(x.title) - titles.indexOf(y.title));
      });
      // Ready to be written in.
      const added = message.details!.findIndex((d) => d.title === title);
      inspector.querySelectorAll<HTMLElement>('.detail pre')[added]?.focus();
    }),
  );
  return [...boxes, ...add];
}

function drawInspector(): void {
  inspector.replaceChildren();
  // Wider for the whole diagram, not per selection: the drawing must not move when clicking a message.
  inspector.classList.toggle('wide', diagram.items.some((i) => i.type === 'message' && i.details));
  const people: [string, string][] = diagram.participants.map((p) => [p.id, p.name]);
  const participant = findParticipant(selected);
  const item = findItem(selected);

  if (participant) {
    const i = diagram.participants.indexOf(participant);
    const left = button('← Sposta', () => commit(() => moveTo(diagram.participants, participant.id, i - 1)));
    const right = button('Sposta →', () => commit(() => moveTo(diagram.participants, participant.id, i + 2)));
    left.disabled = i === 0;
    right.disabled = i === diagram.participants.length - 1;
    inspector.append(
      heading('Partecipante'),
      field('Nome', textControl(participant.name, false, (v) => (participant.name = v))),
      field('Tipo', selectControl(participant.kind, KINDS.map((k) => [k, KIND_LABELS[k]]), (v) => (participant.kind = v as Kind))),
      colorControl(participant),
      left,
      right,
      button('Elimina (Canc)', () => removeSelected(), 'danger'),
    );
  } else if (item?.type === 'message') {
    const label = field('Testo sulla freccia', textControl(item.label, true, (v) => (item.label = v)));
    const controls = [
      field('Tipo', selectControl(item.style, MESSAGE_TYPES.map((t) => [t, TYPE_LABELS[t]]), (v) => (item.style = v as MessageType))),
      button('Inverti direzione', () => commit(() => ([item.from, item.to] = [item.to, item.from]))),
      button('Duplica (Ctrl+D)', duplicateSelected),
      button('Elimina (Canc)', () => removeSelected(), 'danger'),
    ];
    const kind = item.style === 'reply' ? 'Risposta' : 'Richiesta';
    if (item.details) inspector.append(heading(kind), label, ...detailControls(item), heading('Messaggio'), ...controls);
    else inspector.append(heading('Messaggio'), label, ...controls, heading(`Dettagli della ${kind.toLowerCase()} (facoltativi)`), ...detailControls(item));
  } else if (item?.type === 'ref') {
    inspector.append(
      heading('Riferimento'),
      field('Diagramma richiamato', textControl(item.label, true, (v) => (item.label = v))),
      field('Da', selectControl(item.from, people, (v) => (item.from = v))),
      field('A', selectControl(item.to, people, (v) => (item.to = v))),
      button('Duplica (Ctrl+D)', duplicateSelected),
      button('Elimina (Canc)', () => removeSelected(), 'danger'),
    );
  } else if (item?.type === 'divider') {
    inspector.append(
      heading('Separatore'),
      field('Nome della fase', textControl(item.label, false, (v) => (item.label = v))),
      button('Duplica (Ctrl+D)', duplicateSelected),
      button('Elimina (Canc)', () => removeSelected(), 'danger'),
    );
  } else if (item?.type === 'open') {
    inspector.append(
      heading('Blocco'),
      field('Tipo', selectControl(item.block, BLOCK_KINDS.map((k) => [k, `${k} - ${BLOCK_LABELS[k]}`]), (v) => setBlockKind(diagram, item.id, v as BlockKind))),
      field('Condizione', textControl(item.label, false, (v) => (item.label = v))),
      ...(hasBranches(item.block) ? [button('+ Ramo', () => commit(() => (selected = addBranch(diagram, item.id).id)))] : []),
      button('Duplica (Ctrl+D)', duplicateSelected),
      button('Togli il blocco (Canc)', () => removeSelected(), 'danger'),
      button('Elimina con il contenuto', () => removeSelected(true), 'danger'),
      note('Trascina l’intestazione per spostare il blocco, il bordo inferiore per ridimensionarlo.'),
    );
  } else if (item?.type === 'else') {
    inspector.append(
      heading('Ramo'),
      field('Condizione', textControl(item.label, false, (v) => (item.label = v))),
      button('Elimina ramo (Canc)', () => removeSelected(), 'danger'),
      note('Trascina la linea tratteggiata per spostare i messaggi da un ramo all’altro.'),
    );
  } else if (item?.type === 'close') {
    const openId = blockOwners(diagram.items)!.get(item.id)!;
    inspector.append(
      heading('Fine del blocco'),
      button('Modifica il blocco', () => select(openId)),
      button('Togli il blocco (Canc)', () => removeSelected(), 'danger'),
      note('Trascina questo bordo per includere o escludere messaggi.'),
    );
  } else if (item) {
    inspector.append(
      heading('Nota'),
      field('Testo', textControl(item.label, true, (v) => (item.label = v))),
      field('Sopra', selectControl(item.over, people, (v) => (item.over = v))),
      button('Duplica (Ctrl+D)', duplicateSelected),
      button('Elimina (Canc)', () => removeSelected(), 'danger'),
    );
  } else {
    inspector.append(
      heading('Diagramma'),
      field('Titolo', textControl(diagram.title, false, (v) => (diagram.title = v))),
      note('Seleziona un elemento per modificarlo. Doppio clic per cambiare il testo. Trascina partecipanti, messaggi e note per riordinarli; le note anche da una colonna all’altra.'),
    );
  }
}

function removeSelected(withContent = false): void {
  if (!selected) return;
  const id = selected;
  selected = null;
  commit(() => {
    if (findParticipant(id)) removeParticipant(diagram, id);
    else removeItem(diagram, id, withContent);
  });
}

function duplicateSelected(): void {
  const copy = selected && duplicateItem(diagram, selected);
  if (!copy) return;
  selected = copy;
  commit();
}

// ---------- Inline editing ----------

function editInline(id: string | null, x: number, y: number): void {
  const participant = findParticipant(id);
  const item = findItem(id);
  if (item?.type === 'close') return;
  const multiline = !!item && isMultiline(item);
  const value = participant ? participant.name : item ? item.label : diagram.title;
  const box = document.createElement('textarea');
  box.className = 'editor';
  box.value = value;
  box.rows = value.split('\n').length;
  box.style.left = `${Math.max(8, Math.min(x - 130, window.innerWidth - 280))}px`;
  box.style.top = `${y - 18}px`;
  box.style.width = '260px';
  let done = false;
  const close = (keep: boolean) => {
    if (done) return;
    done = true;
    box.remove();
    if (!keep) return;
    commit(() => {
      if (participant) participant.name = box.value.replace(/\n/g, ' ').trim() || participant.name;
      else if (item) item.label = multiline ? box.value : box.value.replace(/\n/g, ' ');
      else diagram.title = box.value.replace(/\n/g, ' ');
    });
  };
  box.addEventListener('keydown', (e) => {
    // Ctrl shortcuts still reach the application.
    if (!e.ctrlKey) e.stopPropagation();
    if (e.key === 'Escape') close(false);
    // Shift+Enter adds a line (messages and notes only).
    if (e.key === 'Enter' && !(e.shiftKey && multiline)) {
      e.preventDefault();
      close(true);
    }
  });
  box.addEventListener('input', () => (box.rows = box.value.split('\n').length));
  box.addEventListener('blur', () => close(true));
  document.body.append(box);
  box.focus();
  box.select();
}

function editInlineOnScreen(id: string): void {
  const element = canvas.querySelector(`[data-item="${id}"], [data-participant="${id}"]`);
  if (!element) return;
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const r = element.getBoundingClientRect();
  editInline(id, r.left + r.width / 2, r.top + r.height / 2);
}

// ---------- Mouse on the board ----------

type Drag = { kind: 'link' | 'participant' | 'item'; id: string; startX: number; startY: number; x: number; y: number; moved: boolean };
let drag: Drag | null = null;
// The board is redrawn on selection, which loses native dblclick events: they are detected here.
let lastPress = { id: '', time: 0 };

function point(e: { clientX: number; clientY: number }): { x: number; y: number } {
  const r = canvas.querySelector('svg')!.getBoundingClientRect();
  return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
}

function preview(content: string): void {
  const svg = canvas.querySelector('svg')!;
  svg.querySelector('#preview')?.remove();
  if (!content) return;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.id = 'preview';
  g.setAttribute('pointer-events', 'none');
  g.innerHTML = content;
  svg.append(g);
}

/** Where the current drag would lead if released now. */
function linkTarget(d: Drag): { from: string; to: string; index: number } | null {
  const target = layout.columns[nearestColumn(layout, d.x)];
  if (!target || d.y < layout.lifelineTop) return null;
  const self = target.participant.id === d.id;
  if (self && Math.hypot(d.x - d.startX, d.y - d.startY) < 20) return null;
  return { from: d.id, to: target.participant.id, index: insertionIndex(layout, self ? d.startY : d.y) };
}

function columnSlot(x: number): number {
  const i = layout.columns.findIndex((c) => x < c.x);
  return i < 0 ? layout.columns.length : i;
}

/**
 * Column a dragged note would end up over. It follows how far the note was moved,
 * so that grabbing a wide note by its edge does not make it jump.
 */
function noteColumn(d: Drag) {
  const note = findItem(d.id);
  if (note?.type !== 'note') return null;
  const origin = layout.columns.find((c) => c.participant.id === note.over)!;
  const row = layout.rows.find((r) => r.item === note)!;
  return { note, column: layout.columns[nearestColumn(layout, origin.x + d.x - d.startX)], width: row.textWidth, height: row.height - 12 };
}

function drawPreview(d: Drag): void {
  const line = (path: string) => preview(`<path d="${path}" fill="none" stroke="#2563eb" stroke-width="2" stroke-dasharray="6 4"/>`);
  if (d.kind === 'link') {
    const t = linkTarget(d);
    if (!t) return preview('');
    const a = layout.columns.find((c) => c.participant.id === t.from)!.x;
    const b = layout.columns.find((c) => c.participant.id === t.to)!.x;
    const y = insertionY(layout, t.index) + 12;
    const back = b > a ? -10 : 10;
    line(a === b ? `${selfPath(a, a, y, a, y + 24)}l9 -5m-9 5l9 5` : `M${a} ${y}H${b}l${back} -6m${-back} 6l${back} 6`);
  } else if (d.kind === 'item') {
    const y = insertionY(layout, insertionIndex(layout, d.y));
    const target = noteColumn(d);
    // A note also shows the column it is going to.
    const box = target ? `M${target.column.x - target.width / 2} ${y + 6}h${target.width}v${target.height}h${-target.width}z` : '';
    line(`M8 ${y}H${layout.width - 8}${box}`);
  } else {
    const slot = columnSlot(d.x);
    const before = layout.columns[slot - 1];
    const after = layout.columns[slot];
    const x = before && after ? (before.x + after.x) / 2 : before ? before.x + before.width / 2 + 12 : after.x - after.width / 2 - 12;
    line(`M${x} ${layout.headerTop}V${layout.lifelineBottom}`);
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const target = e.target as Element;
  if (!target.closest('svg')) {
    if (target === canvas) select(null);
    return;
  }
  e.preventDefault();
  status('');
  (document.activeElement as HTMLElement | null)?.blur();
  const lifeline = target.closest<SVGElement>('[data-lifeline]')?.dataset.lifeline;
  const participant = target.closest<SVGElement>('[data-participant]')?.dataset.participant;
  const item = target.closest<SVGElement>('[data-item]')?.dataset.item;
  const id = participant ?? item ?? null;
  const kind = lifeline ? 'link' : participant ? 'participant' : item ? 'item' : null;
  const pressed = id ?? (target.closest('[data-title]') ? 'title' : '');
  const double = pressed !== '' && pressed === lastPress.id && e.timeStamp - lastPress.time < 450;
  lastPress = { id: double ? '' : pressed, time: e.timeStamp };
  if (double) {
    select(id);
    editInline(id, e.clientX, e.clientY);
    return;
  }
  if (!lifeline) select(id);
  if (!kind) return;
  const p = point(e);
  drag = { kind, id: (lifeline ?? id)!, startX: p.x, startY: p.y, ...p, moved: false };
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  Object.assign(drag, point(e));
  drag.moved ||= Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 5;
  if (drag.moved) drawPreview(drag);
});

canvas.addEventListener('pointerup', () => {
  const d = drag;
  drag = null;
  if (!d) return;
  preview('');
  if (d.moved) lastPress.id = '';
  if (!d.moved) {
    if (d.kind === 'link') select(null);
    return;
  }
  if (d.kind === 'participant') commit(() => moveTo(diagram.participants, d.id, columnSlot(d.x)));
  else if (d.kind === 'item') {
    let moved = true;
    const target = noteColumn(d);
    const index = insertionIndex(layout, d.y);
    commit(() => {
      moved = moveItem(diagram, d.id, index);
      if (target) target.note.over = target.column.participant.id;
    });
    status(moved ? '' : 'Spostamento non possibile: i blocchi non possono accavallarsi.', !moved);
  }
  else {
    const t = linkTarget(d);
    if (!t) return;
    const id = newId();
    selected = id;
    commit(() => diagram.items.splice(t.index, 0, { id, type: 'message', from: t.from, to: t.to, style: messageType, label: 'messaggio' }));
    editInlineOnScreen(id);
  }
});

canvas.addEventListener('pointercancel', () => {
  drag = null;
  preview('');
});

canvas.addEventListener(
  'wheel',
  (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  },
  { passive: false },
);

function setZoom(value: number): void {
  zoom = Math.min(3, Math.max(0.3, value));
  draw();
}

// ---------- Files and export ----------

const fileStem = () => (fileName?.replace(/\.(seqd|json)$/i, '') ?? diagram.title.replace(/[<>:"/\\|?*\n]+/g, ' ').trim()) || 'diagramma';

async function save(as = false): Promise<boolean> {
  const content = serialize(diagram);
  const result = await platform.save(content, as ? null : filePath, fileStem());
  if (!result) return false;
  filePath = result.path;
  fileName = result.name;
  saved = content;
  persist();
  status(`Salvato: ${'desktop' in window ? result.path : result.name}`);
  return true;
}

/** Asks what to do with unsaved changes; returns false if the user wants to stay. */
async function mayDiscard(): Promise<boolean> {
  if (!isDirty()) return true;
  const answer = await platform.confirmDiscard();
  if (answer === 'save') return save();
  return answer === 'discard';
}

function load(next: Diagram, path: string | null, name: string | null): void {
  diagram = next;
  filePath = path;
  fileName = name;
  saved = serialize(diagram);
  selected = null;
  history.reset(saved);
  refresh();
}

function exportImage() {
  const exportLayout = layoutDiagram(diagram, measure);
  const background = $<HTMLInputElement>('#transparent').checked ? null : '#ffffff';
  const svg = renderSvg(diagram, exportLayout, { background, measure });
  return { svg, png: () => svgToPng(svg, exportLayout) };
}

/** Adds an item after the selected one, or at the end, and starts editing its text. */
function addItem(create: (id: string) => Item): void {
  const current = findItem(selected);
  const index = current ? diagram.items.indexOf(current) + 1 : diagram.items.length;
  const item = create(newId());
  selected = item.id;
  commit(() => diagram.items.splice(index, 0, item));
  editInlineOnScreen(item.id);
}

function addNote(): void {
  const item = findItem(selected);
  const near = item?.type === 'note' ? item.over : item?.type === 'message' ? item.to : undefined;
  const over = findParticipant(selected)?.id ?? near ?? diagram.participants[0]?.id;
  if (over) addItem((id) => ({ id, type: 'note', over, label: 'Nota' }));
}

function addReference(): void {
  const first = diagram.participants[0];
  const last = diagram.participants[diagram.participants.length - 1];
  if (first) addItem((id) => ({ id, type: 'ref', from: first.id, to: last.id, label: 'Nome del diagramma' }));
}

function addDivider(): void {
  if (diagram.participants.length) addItem((id) => ({ id, type: 'divider', label: 'Nuova fase' }));
}

async function exportAs(extension: 'png' | 'svg'): Promise<void> {
  const image = exportImage();
  const result = await platform.exportFile(extension === 'png' ? await image.png() : image.svg, fileStem(), extension);
  if (result) status(`Immagine esportata: ${result.path}`);
}

const actions: Record<string, () => unknown> = {
  new: async () => (await mayDiscard()) && load(emptyDiagram(), null, null),
  open: async () => {
    if (!(await mayDiscard())) return;
    const file = await platform.open();
    if (file) load(parseDiagram(file.content), file.path, file.name);
  },
  importHar: async () => {
    const file = await chooseFile('.har,.json,application/json');
    if (!file) return;
    const next = await askHarImport(await file.text(), file.name);
    if (!next || !(await mayDiscard())) return;
    load(next, null, null);
    // Not saved yet: closing the application must ask about it.
    saved = serialize(emptyDiagram());
    persist();
    status(`Diagramma creato da ${file.name}. Salvalo per non perderlo.`);
  },
  example: () => commit(() => (diagram = structuredClone(example))),
  save: () => save(),
  saveAs: () => save(true),
  undo: () => travel(history.undo()),
  redo: () => travel(history.redo()),
  zoomIn: () => setZoom(zoom * 1.2),
  zoomOut: () => setZoom(zoom / 1.2),
  zoomReset: () => setZoom(1),
  pdf: async () => {
    const result = await platform.exportPdf(pdfDocument(diagram, layoutDiagram(diagram, measure), measure), fileStem());
    if (result) status(`PDF esportato: ${result.path}`);
  },
  png: () => exportAs('png'),
  svg: () => exportAs('svg'),
  copy: async () => {
    await platform.copyImage(await exportImage().png());
    status('Immagine copiata negli appunti.');
  },
  note: addNote,
  footer: () => commit(() => (diagram.footer = !diagram.footer)),
  ref: addReference,
  divider: addDivider,
};

/** Runs a command, reporting failures in the status bar; returns false if it failed. */
async function attempt(command: () => unknown): Promise<boolean> {
  status('');
  try {
    await command();
    return true;
  } catch (error) {
    status(error instanceof Error ? error.message : String(error), true);
    return false;
  }
}

async function run(action: string): Promise<void> {
  if (['png', 'svg', 'pdf', 'copy'].includes(action) && !diagram.participants.length) return;
  await attempt(actions[action]);
}

document.addEventListener('click', (e) => {
  const action = (e.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action;
  if (action) void run(action);
});

document.addEventListener('keydown', (e) => {
  const target = e.target as Element;
  const typing = target.matches('input:not([type=checkbox]):not([type=color]), textarea, select, [contenteditable]');
  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    let action: string | undefined;
    if (key === 's') action = e.shiftKey ? 'saveAs' : 'save';
    else if (key === 'o') action = 'open';
    else if (key === 'n') action = 'new';
    else if (key === 'c' && e.shiftKey) action = 'copy';
    else if (key === '+' || key === '=') action = 'zoomIn';
    else if (key === '-') action = 'zoomOut';
    else if (key === '0') action = 'zoomReset';
    else if (!typing && key === 'z') action = e.shiftKey ? 'redo' : 'undo';
    else if (!typing && key === 'y') action = 'redo';
    else if (!typing && key === 'd') {
      e.preventDefault();
      duplicateSelected();
    }
    if (!action) return;
    e.preventDefault();
    // Records the text being typed before acting on the diagram.
    if (typing) (target as HTMLElement).blur();
    void run(action);
  } else if (!typing) {
    if (e.key === 'Delete' || e.key === 'Backspace') removeSelected();
    else if (e.key === 'Escape') select(null);
    else if ((e.key === 'Enter' || e.key === 'F2') && selected && !target.matches('button')) {
      e.preventDefault();
      editInlineOnScreen(selected);
    }
  }
});

// ---------- Setup ----------

for (const kind of KINDS) {
  const b = button('', () => commit(() => (selected = addParticipant(diagram, kind).id)));
  const [fill, stroke] = COLORS[kind];
  b.innerHTML = `<span class="swatch" style="border-color:${stroke};background:${fill}"></span>${escapeXml(KIND_LABELS[kind])}`;
  $('#kinds').append(b);
}

const symbols: Record<MessageType, string> = { sync: '─▶', async: '─>', reply: '┄>' };
for (const type of MESSAGE_TYPES) {
  const b = button('', () => {
    messageType = type;
    draw();
  });
  b.dataset.type = type;
  b.innerHTML = `<span>${TYPE_LABELS[type]}</span><span>${escapeXml(symbols[type])}</span>`;
  $('#types').append(b);
}

$<HTMLInputElement>('#autonumber').addEventListener('change', (e) => commit(() => (diagram.autonumber = (e.target as HTMLInputElement).checked)));

for (const kind of BLOCK_KINDS) {
  const b = button('', () => commit(() => (selected = addBlock(diagram, kind, selected).id)));
  b.textContent = kind;
  b.title = BLOCK_LABELS[kind];
  $('#blocks').append(b);
}

$<HTMLInputElement>('#activations').addEventListener('change', (e) => commit(() => (diagram.activations = (e.target as HTMLInputElement).checked)));

platform.onCloseRequest(async (answer) => {
  if (answer === 'save') {
    let done = false;
    await attempt(async () => (done = await save()));
    return done;
  }
  // Without this the discarded changes would come back from the recovery copy.
  diagram = parseDiagram(saved);
  refresh();
  return true;
});
refresh();
setupWeb();
platform.onOpenFile((file) =>
  void attempt(async () => {
    const next = parseDiagram(file.content);
    if (await mayDiscard()) load(next, file.path, file.name);
  }),
);

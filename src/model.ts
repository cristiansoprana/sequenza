export const KINDS = ['actor', 'frontend', 'backend', 'service', 'database', 'queue', 'external'] as const;
export type Kind = (typeof KINDS)[number];

/** Kinds of earlier versions, turned into the closest one when a file is opened. */
const RETIRED_KINDS: Record<string, Kind> = { mobile: 'frontend', cache: 'database' };

export const MESSAGE_TYPES = ['sync', 'async', 'reply'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const BLOCK_KINDS = ['alt', 'opt', 'loop', 'par', 'break'] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

export const BLOCK_LABELS: Record<BlockKind, string> = {
  alt: 'Alternative',
  opt: 'Opzionale',
  loop: 'Ciclo',
  par: 'In parallelo',
  break: 'Interruzione',
};

/** Only these blocks are divided in branches. */
export const hasBranches = (kind: BlockKind) => kind === 'alt' || kind === 'par';

export const KIND_LABELS: Record<Kind, string> = {
  actor: 'Utente',
  frontend: 'Frontend',
  backend: 'Backend',
  service: 'Servizio',
  database: 'Database',
  queue: 'Coda',
  external: 'Servizio esterno',
};

export const TYPE_LABELS: Record<MessageType, string> = {
  sync: 'Sincrono',
  async: 'Asincrono',
  reply: 'Risposta',
};

export interface Participant {
  id: string;
  name: string;
  kind: Kind;
  /** Replaces the color of the kind, as #rrggbb. */
  color?: string;
}

/** A part of what a message carries, too long to be written on the diagram. */
export interface Detail {
  title: string;
  body: string;
  /** The body is indented JSON. */
  json?: boolean;
}

export interface Message {
  id: string;
  type: 'message';
  from: string;
  to: string;
  style: MessageType;
  label: string;
  /** Shown beside the diagram when the message is selected. */
  details?: Detail[];
}

export interface Note {
  id: string;
  type: 'note';
  over: string;
  label: string;
}

/** Points to an interaction described in another diagram, across a range of participants. */
export interface Reference {
  id: string;
  type: 'ref';
  from: string;
  to: string;
  label: string;
}

/** Separates the phases of a flow. */
export interface Divider {
  id: string;
  type: 'divider';
  label: string;
}

/** A block spans from its opening marker to the matching closing one. */
export interface BlockOpen {
  id: string;
  type: 'open';
  block: BlockKind;
  label: string;
}

/** Starts a new branch of the enclosing block. */
export interface BlockElse {
  id: string;
  type: 'else';
  label: string;
}

export interface BlockClose {
  id: string;
  type: 'close';
  label: string;
}

export type Item = Message | Note | Reference | Divider | BlockOpen | BlockElse | BlockClose;

export interface Diagram {
  version: 1;
  title: string;
  autonumber: boolean;
  activations: boolean;
  /** Repeats the participants at the bottom. */
  footer: boolean;
  participants: Participant[];
  items: Item[];
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function emptyDiagram(): Diagram {
  return { version: 1, title: 'Nuovo diagramma', autonumber: false, activations: true, footer: true, participants: [], items: [] };
}

export function addParticipant(d: Diagram, kind: Kind): Participant {
  const base = KIND_LABELS[kind];
  let name = base;
  for (let n = 2; d.participants.some((p) => p.name === name); n++) name = `${base} ${n}`;
  const participant = { id: newId(), name, kind };
  d.participants.push(participant);
  return participant;
}

export function removeParticipant(d: Diagram, id: string): void {
  d.participants = d.participants.filter((p) => p.id !== id);
  d.items = d.items.filter((i) => {
    if (i.type === 'note') return i.over !== id;
    if (i.type === 'message') return i.from !== id && i.to !== id;
    if (i.type !== 'ref') return true;
    // A reference shrinks to its other end.
    if (i.from === id) i.from = i.to;
    if (i.to === id) i.to = i.from;
    return i.from !== id;
  });
}

/** Moves an element so that it ends up before the element currently at `index`. */
export function moveTo<T extends { id: string }>(list: T[], id: string, index: number): void {
  const from = list.findIndex((e) => e.id === id);
  if (from < 0) return;
  const [element] = list.splice(from, 1);
  list.splice(index > from ? index - 1 : index, 0, element);
}

/** Validates the content of a project file; throws an Error with a readable message. */
export function parseDiagram(text: string): Diagram {
  const fail = (): never => {
    throw new Error('Il file non è un diagramma Sequenza valido.');
  };
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    return fail();
  }
  if (data?.version !== 1 || !Array.isArray(data.participants) || !Array.isArray(data.items)) fail();
  const str = (v: unknown): string => (typeof v === 'string' ? v : fail());
  // Ids end up inside SVG attributes, so only plain ones are accepted.
  const id = (v: unknown): string => (/^[\w-]+$/.test(str(v)) ? (v as string) : fail());

  // Colors end up inside SVG attributes too.
  const color = (v: unknown): string => (/^#[0-9a-f]{6}$/i.test(str(v)) ? (v as string) : fail());
  const kind = (v: any): Kind => (KINDS.includes(v) ? v : v === 'mobile' || v === 'cache' ? RETIRED_KINDS[v] : fail());
  const participants: Participant[] = data.participants.map((p: any) => ({
    id: id(p?.id),
    name: str(p.name),
    kind: kind(p.kind),
    ...(p.color === undefined ? {} : { color: color(p.color) }),
  }));
  const known = new Set(participants.map((p) => p.id));
  const ref = (v: unknown): string => (known.has(v as string) ? (v as string) : fail());

  const items: Item[] = data.items.map((i: any): Item => {
    if (i?.type === 'ref') return { id: id(i.id), type: 'ref', from: ref(i.from), to: ref(i.to), label: str(i.label) };
    if (i?.type === 'divider') return { id: id(i.id), type: 'divider', label: str(i.label) };
    if (i?.type === 'open') {
      if (!BLOCK_KINDS.includes(i.block)) return fail();
      return { id: id(i.id), type: 'open', block: i.block, label: str(i.label) };
    }
    if (i?.type === 'else' || i?.type === 'close') return { id: id(i.id), type: i.type, label: str(i.label) };
    if (i?.type === 'note') return { id: id(i.id), type: 'note', over: ref(i.over), label: str(i.label) };
    if (i?.type !== 'message' || !MESSAGE_TYPES.includes(i.style)) return fail();
    const message: Item = { id: id(i.id), type: 'message', from: ref(i.from), to: ref(i.to), style: i.style, label: str(i.label) };
    if (i.details === undefined) return message;
    if (!Array.isArray(i.details)) return fail();
    const details = i.details.map((d: any) => ({ title: str(d?.title), body: str(d?.body), ...(d.json === true ? { json: true } : {}) }));
    return { ...message, details };
  });

  if (!blockOwners(items)) fail();
  return {
    version: 1,
    title: str(data.title),
    autonumber: data.autonumber === true,
    activations: data.activations !== false,
    footer: data.footer !== false,
    participants,
    items,
  };
}

/**
 * Maps every branch and closing marker to the id of its block.
 * Returns null if the markers are not properly nested.
 */
export function blockOwners(items: Item[]): Map<string, string> | null {
  const owners = new Map<string, string>();
  const stack: BlockOpen[] = [];
  for (const item of items) {
    if (item.type === 'open') stack.push(item);
    else if (item.type === 'else' || item.type === 'close') {
      const open = stack[stack.length - 1];
      if (!open || (item.type === 'else' && !hasBranches(open.block))) return null;
      owners.set(item.id, open.id);
      if (item.type === 'close') stack.pop();
    }
  }
  return stack.length ? null : owners;
}

/** First and last index of the block opened by `openId`. */
export function blockRange(items: Item[], openId: string): [number, number] {
  const owners = blockOwners(items)!;
  const start = items.findIndex((i) => i.id === openId);
  const end = items.findIndex((i) => i.type === 'close' && owners.get(i.id) === openId);
  return [start, end];
}

/**
 * Creates a block around the target (a message, a note or a whole block).
 * Without a target the block is empty and goes at the end.
 */
export function addBlock(d: Diagram, kind: BlockKind, targetId: string | null): BlockOpen {
  const target = d.items.findIndex((i) => i.id === targetId);
  const start = target < 0 ? d.items.length : target;
  const type = d.items[target]?.type;
  let length = 0;
  if (type === 'open') length = blockRange(d.items, targetId!)[1] - start + 1;
  else if (type && type !== 'else' && type !== 'close') length = 1;
  const open: BlockOpen = { id: newId(), type: 'open', block: kind, label: kind === 'loop' ? 'ripeti' : 'condizione' };
  const inside = d.items.slice(start, start + length);
  if (hasBranches(kind)) inside.push({ id: newId(), type: 'else', label: kind === 'alt' ? 'altrimenti' : '' });
  d.items.splice(start, length, open, ...inside, { id: newId(), type: 'close', label: '' });
  return open;
}

export function addBranch(d: Diagram, openId: string): BlockElse {
  const branch: BlockElse = { id: newId(), type: 'else', label: 'altrimenti' };
  d.items.splice(blockRange(d.items, openId)[1], 0, branch);
  return branch;
}

export function setBlockKind(d: Diagram, openId: string, kind: BlockKind): void {
  const owners = blockOwners(d.items)!;
  const open = d.items.find((i) => i.id === openId) as BlockOpen;
  open.block = kind;
  if (!hasBranches(kind)) d.items = d.items.filter((i) => i.type !== 'else' || owners.get(i.id) !== openId);
}

/** Removes an item. Removing a block (from its start or end) keeps its content unless `withContent` is set. */
export function removeItem(d: Diagram, id: string, withContent = false): void {
  const item = d.items.find((i) => i.id === id);
  if (!item) return;
  if (item.type !== 'open' && item.type !== 'close') {
    d.items = d.items.filter((i) => i !== item);
    return;
  }
  const owners = blockOwners(d.items)!;
  const openId = item.type === 'open' ? id : owners.get(id)!;
  if (withContent) {
    const [start, end] = blockRange(d.items, openId);
    d.items.splice(start, end - start + 1);
  } else d.items = d.items.filter((i) => i.id !== openId && owners.get(i.id) !== openId);
}

/** Copies an item, or a whole block, right after the original. Returns the id of the copy. */
export function duplicateItem(d: Diagram, id: string): string | null {
  const start = d.items.findIndex((i) => i.id === id);
  const type = d.items[start]?.type;
  if (!type || type === 'else' || type === 'close') return null;
  const end = type === 'open' ? blockRange(d.items, id)[1] : start;
  const copies = d.items.slice(start, end + 1).map((i) => ({ ...structuredClone(i), id: newId() }));
  d.items.splice(end + 1, 0, ...copies);
  return copies[0].id;
}

/**
 * Moves an item before the one at `index`; the start of a block carries the whole block along.
 * Returns false if the move would break the nesting of the blocks.
 */
export function moveItem(d: Diagram, id: string, index: number): boolean {
  const start = d.items.findIndex((i) => i.id === id);
  if (start < 0) return false;
  const end = d.items[start].type === 'open' ? blockRange(d.items, id)[1] : start;
  if (index >= start && index <= end + 1) return true;
  const items = [...d.items];
  const moved = items.splice(start, end - start + 1);
  items.splice(index > end ? index - moved.length : index, 0, ...moved);
  const before = blockOwners(d.items)!;
  const after = blockOwners(items);
  if (!after || [...before].some(([marker, owner]) => after.get(marker) !== owner)) return false;
  d.items = items;
  return true;
}

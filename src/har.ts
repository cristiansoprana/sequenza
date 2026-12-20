import { newId, type Detail, type Diagram, type Item, type Participant } from './model';

/** A request and its response, as recorded in a HAR file. */
export interface HarCall {
  started: number;
  page: string | null;
  method: string;
  scheme: string;
  host: string;
  path: string;
  query: [name: string, value: string][];
  requestBody: Body | null;
  status: number;
  statusText: string;
  responseHeaders: [name: string, value: string][];
  responseBody: Body | null;
  mime: string;
  size: number;
  time: number;
  resource: string;
  error: string;
}

interface Body {
  mime: string;
  text: string;
  params: [name: string, value: string][];
}

export interface Har {
  title: string;
  /** Titles of the pages, by the identifier the calls refer to. */
  pages: Map<string, string>;
  calls: HarCall[];
}

export interface HarOptions {
  /** Keeps pages and API calls, leaving out images, styles, scripts and fonts. */
  apiOnly: boolean;
  /** What is written on the diagram. `summary`: method, path and outcome. `fields`: also parameters and the fields of the bodies. */
  // Everything else is always kept in the details of the messages.
  detail: 'summary' | 'fields';
  /** Fields shown for each section of a message. */
  maxFields: number;
  /** Hosts to keep; all of them if null. */
  hosts: string[] | null;
}

export const DEFAULT_HAR_OPTIONS: HarOptions = { apiOnly: true, detail: 'summary', maxFields: 10, hosts: null };

const MAX_LINE = 60;
const MAX_VALUE = 40;
/** Stops the exploration of huge bodies. */
const MAX_LEAVES = 500;
/** Characters kept for each body, so that the project stays light. */
const MAX_BODY = 20_000;
const MASK = '***';
const SENSITIVE = /pass(word|wd)?|pwd|secret|token|authori[sz]ation|api[-_]?key|cookie|session|credential|otp|\bpin\b|cvv|iban|card|signature/i;
const KEPT_RESOURCES = new Set(['document', 'xhr', 'fetch', 'websocket', 'eventsource']);
const STATIC_MIME = /^(image|font|audio|video)\/|css|javascript|ecmascript|wasm/i;

// ---------- Reading ----------

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const pairs = (v: unknown): [string, string][] =>
  Array.isArray(v) ? v.filter((p) => p && typeof p.name === 'string').map((p) => [p.name, text(p.value)]) : [];

function decode(content: { text?: unknown; encoding?: unknown } | undefined): string {
  const raw = text(content?.text);
  if (content?.encoding !== 'base64') return raw;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)));
  } catch {
    return '';
  }
}

function toCall(entry: any, page: string | null): HarCall | null {
  const request = entry?.request;
  let url: URL;
  try {
    url = new URL(text(request?.url));
  } catch {
    return null;
  }
  if (!/^(https?|wss?):$/.test(url.protocol)) return null;
  const response = entry.response ?? {};
  const post = request.postData;
  const content = response.content;
  const bodySize = Number(content?.size) > 0 ? Number(content.size) : Number(response.bodySize) > 0 ? Number(response.bodySize) : -1;
  let path = url.pathname;
  try {
    path = decodeURI(path);
  } catch {
    // Keeps it as it was written.
  }
  return {
    started: Date.parse(text(entry.startedDateTime)) || 0,
    page,
    method: text(request.method).toUpperCase() || 'GET',
    scheme: url.protocol.slice(0, -1),
    host: url.host,
    path,
    query: Array.isArray(request.queryString) ? pairs(request.queryString) : [...url.searchParams],
    requestBody: post ? { mime: text(post.mimeType), text: text(post.text), params: pairs(post.params) } : null,
    status: Number(response.status) || 0,
    statusText: text(response.statusText),
    responseHeaders: pairs(response.headers),
    responseBody: content?.text ? { mime: text(content.mimeType), text: decode(content), params: [] } : null,
    mime: text(content?.mimeType),
    size: bodySize,
    time: Number(entry.time) >= 0 ? Number(entry.time) : -1,
    resource: text(entry._resourceType).toLowerCase(),
    error: text(response._error) || text(entry._error),
  };
}

export function parseHar(source: string): Har {
  let data: any;
  try {
    data = JSON.parse(source);
  } catch {
    throw new Error('Il file non è un HAR valido: non è un JSON.');
  }
  const entries = data?.log?.entries;
  if (!Array.isArray(entries)) throw new Error('Il file non è un HAR valido: mancano le chiamate (log.entries).');

  const pages = new Map<string, string>();
  for (const p of Array.isArray(data.log.pages) ? data.log.pages : []) if (typeof p?.id === 'string') pages.set(p.id, text(p.title));
  const calls = entries.flatMap((e: any) => toCall(e, typeof e?.pageref === 'string' ? e.pageref : null) ?? []);
  if (!calls.length) throw new Error('Il file non contiene chiamate HTTP.');
  return { title: [...pages.values()].find(Boolean) ?? '', pages, calls };
}

// ---------- Choosing ----------

/** Images, styles, scripts and fonts are noise in a flow of communication. */
export function isApiCall(c: HarCall): boolean {
  if (c.resource === 'preflight' || (c.method === 'OPTIONS' && c.resource !== 'xhr' && c.resource !== 'fetch')) return false;
  if (KEPT_RESOURCES.has(c.resource)) return true;
  if (c.resource && c.resource !== 'other') return false;
  return !STATIC_MIME.test(c.mime);
}

/** Hosts of the calls that pass the filter, in order of appearance, with how many calls each has. */
export function harHosts(har: Har, apiOnly: boolean): [host: string, count: number][] {
  const counts = new Map<string, number>();
  for (const c of ordered(har)) if (!apiOnly || isApiCall(c)) counts.set(c.host, (counts.get(c.host) ?? 0) + 1);
  return [...counts];
}

function ordered(har: Har): HarCall[] {
  return har.calls.map((c, i) => ({ c, i })).sort((a, b) => a.c.started - b.c.started || a.i - b.i).map((x) => x.c);
}

// ---------- Writing ----------

/** Hides the sensitive parameters of an address, also inside redirections. */
const maskUrl = (s: string) => s.replace(/([?&#])([^=&#\s]+)=([^&#\s]*)/g, (match, sep, name) => (SENSITIVE.test(name) ? `${sep}${name}=${MASK}` : match));
const safeValue = (name: string, value: string) => (SENSITIVE.test(name) ? MASK : maskUrl(value));
const queryOf = (c: HarCall) => (c.query.length ? `?${c.query.map(([k, v]) => `${k}=${safeValue(k, v)}`).join('&')}` : '');

const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
const shorten = (s: string, max = MAX_LINE) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const format = (n: number) => n.toFixed(1).replace('.', ',');

function size(bytes: number): string {
  if (bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  return bytes < 1024 * 1024 ? `${format(bytes / 1024)} KB` : `${format(bytes / 1024 / 1024)} MB`;
}

const duration = (ms: number) => (ms < 0 ? '' : ms >= 1000 ? `${format(ms / 1000)} s` : `${Math.round(ms)} ms`);

function scalar(v: unknown): string {
  if (typeof v !== 'string') return String(v);
  const quoted = JSON.stringify(clean(v));
  return v.length > MAX_VALUE ? `${JSON.stringify(clean(v).slice(0, MAX_VALUE)).slice(0, -1)}…"` : quoted;
}

function flatten(value: unknown, path: string, out: [string, string][], depth = 0): void {
  if (out.length >= MAX_LEAVES) return;
  if (Array.isArray(value)) {
    if (!value.length) return void out.push([path, '[]']);
    value.slice(0, 3).forEach((v, i) => flatten(v, `${path}[${i}]`, out, depth + 1));
    if (value.length > 3) out.push([`${path}[…]`, `altri ${value.length - 3} elementi`]);
  } else if (value && typeof value === 'object') {
    const entries = Object.entries(value);
    if (!entries.length) return void out.push([path, '{}']);
    if (depth >= 4) return void out.push([path, '{…}']);
    for (const [key, v] of entries) flatten(v, path ? `${path}.${key}` : key, out, depth + 1);
  } else {
    out.push([path, scalar(value)]);
  }
}

/** Lines such as `name: value`, with the sensitive values hidden and the excess summed up. */
function fieldLines(fields: [string, string][], prefix: string, max: number, separator = ': '): string[] {
  const lines = fields.slice(0, max).map(([name, value]) => shorten(`${prefix} ${clean(name)}${separator}${clean(safeValue(name, value))}`));
  if (fields.length > max) lines.push(`${prefix} … altri ${fields.length - max} campi`);
  return lines;
}

function bodyLines(body: Body | null, max: number): string[] {
  if (!body?.text && !body?.params.length) return [];
  if (body.params.length) return fieldLines(body.params, '•', max);
  const trimmed = body.text.trim();
  if (/json/i.test(body.mime) || /^[[{]/.test(trimmed)) {
    try {
      const leaves: [string, string][] = [];
      flatten(JSON.parse(trimmed), '', leaves);
      const shown = leaves.map(([path, value]): [string, string] => [path, SENSITIVE.test(path) ? MASK : value]);
      return fieldLines(shown, '•', max);
    } catch {
      // Not really JSON: described as text.
    }
  }
  if (/x-www-form-urlencoded/i.test(body.mime)) return fieldLines([...new URLSearchParams(body.text)], '•', max);
  return body.mime ? [`• (${body.mime.split(';')[0]}, ${size(body.text.length)})`] : [];
}

/** A request is described by its body if it sends data, otherwise by its parameters. */
const sendsData = (c: HarCall) => c.method !== 'GET' && c.method !== 'HEAD';

function requestLabel(c: HarCall, o: HarOptions): string {
  if (o.detail === 'summary') return shorten(clean(`${c.method} ${c.path}${queryOf(c)}`));
  const body = sendsData(c) ? bodyLines(c.requestBody, o.maxFields) : [];
  return [shorten(clean(`${c.method} ${c.path}`)), ...(body.length ? body : fieldLines(c.query, '?', o.maxFields, ' = '))].join('\n');
}

function responseLabel(c: HarCall, o: HarOptions): string {
  if (!c.status) return clean(`Nessuna risposta${c.error ? `: ${c.error}` : ''}`);
  // Only the outcome: type, size and duration are in the details.
  const head = clean(`${c.status} ${c.statusText}`);
  if (o.detail === 'summary') return head;
  const location = c.responseHeaders.find(([name]) => name.toLowerCase() === 'location')?.[1];
  return [
    shorten(head),
    ...(location && c.status >= 300 && c.status < 400 ? [shorten(`→ ${clean(maskUrl(location))}`)] : []),
    ...bodyLines(c.responseBody, o.maxFields),
  ].join('\n');
}

function maskJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskJson);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SENSITIVE.test(k) ? MASK : maskJson(v)]));
}

const limit = (s: string) => (s.length > MAX_BODY ? `${s.slice(0, MAX_BODY)}\n… troncato: altri ${s.length - MAX_BODY} caratteri` : s);
const list = (fields: [string, string][], separator: string) => fields.map(([name, value]) => `${name}${separator}${safeValue(name, value)}`).join('\n');

/** The body, indented and with the secrets hidden. Only formats that can be masked are shown. */
function bodyDetail(body: Body | null): Detail[] {
  if (!body?.text && !body?.params.length) return [];
  const title = 'Corpo';
  if (body.params.length) return [{ title, body: limit(list(body.params, ' = ')) }];
  const trimmed = body.text.trim();
  if (/json/i.test(body.mime) || /^[[{]/.test(trimmed)) {
    try {
      return [{ title, body: limit(JSON.stringify(maskJson(JSON.parse(trimmed)), null, 2)), json: true }];
    } catch {
      // Not really JSON: described below.
    }
  }
  if (/x-www-form-urlencoded/i.test(body.mime)) return [{ title, body: limit(list([...new URLSearchParams(body.text)], ' = ')) }];
  return [{ title, body: `Contenuto ${body.mime.split(';')[0] || 'di tipo sconosciuto'} di ${size(body.text.length)}, non mostrato.` }];
}

function requestDetails(c: HarCall): Detail[] {
  const body = sendsData(c) ? bodyDetail(c.requestBody) : [];
  const params: Detail[] = !body.length && c.query.length ? [{ title: 'Parametri', body: limit(list(c.query, ' = ')) }] : [];
  return [{ title: 'Indirizzo', body: `${c.method} ${c.scheme}://${c.host}${c.path}${queryOf(c)}` }, ...params, ...body];
}

function responseDetails(c: HarCall): Detail[] {
  if (!c.status) return [{ title: 'Esito', body: responseLabel(c, DEFAULT_HAR_OPTIONS) }];
  const outcome = [`${c.status} ${c.statusText}`.trim(), c.mime && `Tipo: ${c.mime}`, size(c.size) && `Dimensione: ${size(c.size)}`, duration(c.time) && `Durata: ${duration(c.time)}`];
  return [{ title: 'Esito', body: outcome.filter(Boolean).join('\n') }, ...bodyDetail(c.responseBody)];
}

export function harToDiagram(har: Har, options: HarOptions, title: string): Diagram {
  const keep = (c: HarCall) => (!options.apiOnly || isApiCall(c)) && (!options.hosts || options.hosts.includes(c.host));
  const calls = ordered(har).filter(keep);

  const client: Participant = { id: 'client', name: 'Client', kind: 'frontend' };
  const hosts = new Map<string, Participant>();
  for (const c of calls) if (!hosts.has(c.host)) hosts.set(c.host, { id: `h${hosts.size + 1}`, name: c.host, kind: hosts.size ? 'service' : 'backend' });

  const items: Item[] = [];
  let page: string | null = null;
  for (const c of calls) {
    const heading = c.page !== null && c.page !== page ? har.pages.get(c.page) : undefined;
    if (heading) items.push({ id: newId(), type: 'divider', label: shorten(clean(heading)) });
    page = c.page;
    const server = hosts.get(c.host)!.id;
    items.push({ id: newId(), type: 'message', from: client.id, to: server, style: 'sync', label: requestLabel(c, options), details: requestDetails(c) });
    items.push({ id: newId(), type: 'message', from: server, to: client.id, style: 'reply', label: responseLabel(c, options), details: responseDetails(c) });
  }

  return {
    version: 1,
    title: shorten(clean(title)) || 'Traffico HAR',
    autonumber: false,
    activations: true,
    footer: true,
    participants: calls.length ? [client, ...hosts.values()] : [],
    items,
  };
}

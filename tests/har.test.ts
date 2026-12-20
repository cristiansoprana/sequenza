import { describe, expect, it } from 'vitest';
import { harHosts, harToDiagram, parseHar, DEFAULT_HAR_OPTIONS } from '../src/har';
import { layoutDiagram, type Measure } from '../src/layout';
import { parseDiagram, type Message } from '../src/model';
import { renderSvg } from '../src/render';

const measure: Measure = (text, size) => text.length * size * 0.55;

function entry(over: Record<string, unknown>) {
  return {
    startedDateTime: '2026-01-01T10:00:00.000Z',
    time: 85.4,
    request: { method: 'GET', url: 'https://shop.example.com/', headers: [], queryString: [] },
    response: { status: 200, statusText: 'OK', headers: [], content: { size: 1234, mimeType: 'application/json' } },
    ...over,
  };
}

const body = (value: unknown) => ({ size: 1234, mimeType: 'application/json; charset=utf-8', text: JSON.stringify(value) });

const har = JSON.stringify({
  log: {
    pages: [{ id: 'p1', title: 'Checkout' }, { id: 'p2', title: 'Conferma' }],
    entries: [
      entry({
        pageref: 'p1',
        _resourceType: 'xhr',
        startedDateTime: '2026-01-01T10:00:01.000Z',
        request: {
          method: 'POST',
          url: 'https://api.example.com/orders?page=2&token=abc',
          queryString: [{ name: 'page', value: '2' }, { name: 'token', value: 'abc' }],
          headers: [{ name: 'Authorization', value: 'Bearer secret' }, { name: 'Content-Type', value: 'application/json' }, { name: 'User-Agent', value: 'x' }],
          postData: { mimeType: 'application/json', text: JSON.stringify({ customer: { id: 42, password: 'hunter2' }, items: [{ sku: 'A1' }, { sku: 'B2' }, { sku: 'C3' }, { sku: 'D4' }] }) },
        },
        response: { status: 201, statusText: 'Created', headers: [{ name: 'Set-Cookie', value: 'sid=1' }], content: body({ id: 7, status: 'new' }) },
      }),
      entry({ pageref: 'p1', _resourceType: 'image', startedDateTime: '2026-01-01T10:00:00.500Z', request: { method: 'GET', url: 'https://cdn.example.com/logo.png', headers: [] }, response: { status: 200, statusText: 'OK', headers: [], content: { size: 10, mimeType: 'image/png' } } }),
      entry({ pageref: 'p2', _resourceType: 'fetch', startedDateTime: '2026-01-01T10:00:02.000Z', request: { method: 'GET', url: 'https://shop.example.com/api/me', headers: [] }, response: { status: 0, statusText: '', headers: [], content: { size: 0 }, _error: 'net::ERR_FAILED' } }),
    ],
  },
});

const labels = (d: ReturnType<typeof harToDiagram>) => d.items.flatMap((i) => (i.type === 'message' ? [i.label] : []));

describe('HAR import', () => {
  it('rejects files that are not HAR', () => {
    expect(() => parseHar('not json')).toThrow(/JSON/);
    expect(() => parseHar('{}')).toThrow(/log\.entries/);
    expect(() => parseHar(JSON.stringify({ log: { entries: [] } }))).toThrow(/nessuna|non contiene/i);
  });

  it('keeps API calls only, in order, with one participant per host', () => {
    const parsed = parseHar(har);
    expect(harHosts(parsed, true).map(([h]) => h)).toEqual(['api.example.com', 'shop.example.com']);
    expect(harHosts(parsed, false).map(([h]) => h)).toContain('cdn.example.com');
    const d = harToDiagram(parsed, DEFAULT_HAR_OPTIONS, 'prova');
    expect(d.participants.map((p) => p.name)).toEqual(['Client', 'api.example.com', 'shop.example.com']);
    expect(d.participants.map((p) => p.kind)).toEqual(['frontend', 'backend', 'service']);
    expect(d.autonumber).toBe(false);
    expect(d.items.filter((i) => i.type === 'message')).toHaveLength(4);
    expect(d.items.filter((i) => i.type === 'divider').map((i) => i.label)).toEqual(['Checkout', 'Conferma']);
  });

  it('describes the request fields and hides what is sensitive', () => {
    const d = harToDiagram(parseHar(har), { ...DEFAULT_HAR_OPTIONS, detail: 'fields' }, 'prova');
    const [request, reply] = labels(d);
    expect(request.split('\n')).toEqual([
      'POST /orders',
      '• customer.id: 42',
      '• customer.password: ***',
      '• items[0].sku: "A1"',
      '• items[1].sku: "B2"',
      '• items[2].sku: "C3"',
      '• items[…]: altri 1 elementi',
    ]);
    expect(reply.split('\n')).toEqual(['201 Created', '• id: 7', '• status: "new"']);
    expect(JSON.stringify(d)).not.toMatch(/hunter2|secret|abc"/);
  });

  it('never shows the headers, and describes a GET by its parameters', () => {
    const d = harToDiagram(parseHar(har), { ...DEFAULT_HAR_OPTIONS, detail: 'fields' }, 'x');
    expect(JSON.stringify(d)).not.toMatch(/Authorization|Content-Type|Set-Cookie|User-Agent|Intestazioni/);
    const get = parseHar(JSON.stringify({ log: { entries: [entry({ request: { method: 'GET', url: 'https://a.example.com/x?q=1', headers: [] } })] } }));
    const [request] = harToDiagram(get, { ...DEFAULT_HAR_OPTIONS, detail: 'fields' }, 'x').items as Message[];
    expect(request.label).toBe('GET /x\n? q = 1');
    expect(request.details!.map((x) => x.title)).toEqual(['Indirizzo', 'Parametri']);
  });

  it('limits the fields and can be reduced to method and path', () => {
    const limited = harToDiagram(parseHar(har), { ...DEFAULT_HAR_OPTIONS, detail: 'fields', maxFields: 2 }, 'x');
    expect(labels(limited)[0]).toContain('• … altri 4 campi');
    const summary = harToDiagram(parseHar(har), { ...DEFAULT_HAR_OPTIONS, detail: 'summary' }, 'x');
    expect(labels(summary).slice(0, 2)).toEqual(['POST /orders?page=2&token=***', '201 Created']);
  });

  it('chooses the hosts and reports a call without response', () => {
    const d = harToDiagram(parseHar(har), { ...DEFAULT_HAR_OPTIONS, hosts: ['shop.example.com'] }, 'x');
    expect(d.participants.map((p) => p.name)).toEqual(['Client', 'shop.example.com']);
    expect(labels(d)).toEqual(['GET /api/me', 'Nessuna risposta: net::ERR_FAILED']);
  });

  it('produces a diagram that can be saved, opened and drawn', () => {
    const d = harToDiagram(parseHar(har), DEFAULT_HAR_OPTIONS, 'x');
    expect(parseDiagram(JSON.stringify(d))).toEqual(d);
    const svg = renderSvg(d, layoutDiagram(d, measure), { measure });
    expect(svg).toContain('POST /orders');
    expect((d.items.find((i) => i.type === 'message') as Message).from).toBe('client');
  });

  it('keeps the whole bodies, formatted and masked, beside compact arrows', () => {
    const d = harToDiagram(parseHar(har), DEFAULT_HAR_OPTIONS, 'x');
    expect(labels(d)[0]).toBe('POST /orders?page=2&token=***');
    const [request, reply] = d.items.filter((i): i is Message => i.type === 'message');
    expect(request.details!.map((x) => x.title)).toEqual(['Indirizzo', 'Corpo']);
    expect(request.details![0].body).toBe('POST https://api.example.com/orders?page=2&token=***');
    const sent = JSON.parse(request.details![1].body);
    expect(sent.customer).toEqual({ id: 42, password: '***' });
    expect(sent.items).toHaveLength(4);
    expect(reply.details!.map((x) => x.title)).toEqual(['Esito', 'Corpo']);
    expect(reply.details![1]).toEqual({ title: 'Corpo', body: '{\n  "id": 7,\n  "status": "new"\n}', json: true });
    expect(JSON.stringify(d)).not.toMatch(/hunter2|secret|sid=1|token=abc/);
  });

  it('hides secrets inside addresses, and does not show what it cannot mask', () => {
    const parsed = parseHar(JSON.stringify({ log: { entries: [entry({
      request: { method: 'GET', url: 'https://a.example.com/x', headers: [{ name: 'Referer', value: 'https://a.example.com/cb?access_token=zzz&p=1' }] },
      response: { status: 302, statusText: 'Found', headers: [{ name: 'Location', value: '/next?token=qqq' }], content: { size: 9, mimeType: 'text/html', text: '<input value=csrf123>' } },
    })] } }));
    const d = harToDiagram(parsed, { ...DEFAULT_HAR_OPTIONS, detail: 'fields' }, 'x');
    expect(JSON.stringify(d)).not.toMatch(/zzz|qqq|csrf123/);
    expect(JSON.stringify(d)).toContain('→ /next?token=***');
  });

  it('reads base64 bodies and ignores noisy requests without type', () => {
    const encoded = btoa(JSON.stringify({ ok: true }));
    const parsed = parseHar(JSON.stringify({ log: { entries: [
      entry({ response: { status: 200, statusText: 'OK', headers: [], content: { size: 5, mimeType: 'application/json', encoding: 'base64', text: encoded } } }),
      entry({ request: { method: 'GET', url: 'https://shop.example.com/app.js', headers: [] }, response: { status: 200, statusText: 'OK', headers: [], content: { size: 5, mimeType: 'text/javascript' } } }),
      entry({ request: { method: 'GET', url: 'data:text/plain,hi', headers: [] } }),
    ] } }));
    const d = harToDiagram(parsed, { ...DEFAULT_HAR_OPTIONS, detail: 'fields' }, 'x');
    expect(d.items).toHaveLength(2);
    expect(labels(d)[1]).toContain('• ok: true');
  });
});

import { DEFAULT_HAR_OPTIONS, harHosts, harToDiagram, parseHar, type HarOptions } from './har';
import type { Diagram } from './model';

/** Lets the user choose a file; resolves to null if the picker is closed. */
export function chooseFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function check(label: string, checked: boolean, onChange: (value: boolean) => void): { row: HTMLLabelElement; input: HTMLInputElement } {
  const input = el('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return { row: el('label', {}, input, label), input };
}

/**
 * Shows the choices for turning a HAR file into a diagram.
 * Resolves to the diagram, or to null if the user gives up. Throws if the file is not a HAR.
 */
export function askHarImport(source: string, fileName: string): Promise<Diagram | null> {
  const har = parseHar(source);
  const title = har.title || fileName.replace(/\.[^.]+$/, '');
  const options: HarOptions = { ...DEFAULT_HAR_OPTIONS };
  /** Hosts the user switched off. */
  const off = new Set<string>();

  const dialog = el('dialog');
  const hostList = el('div', { className: 'hosts' });
  const summary = el('p', { className: 'hint' });
  const create = el('button', { className: 'primary', textContent: 'Crea il diagramma' });

  const current = (): HarOptions => ({ ...options, hosts: harHosts(har, options.apiOnly).map(([h]) => h).filter((h) => !off.has(h)) });

  function update(): void {
    const hosts = harHosts(har, options.apiOnly);
    hostList.replaceChildren(
      ...hosts.map(([host, count]) =>
        check(`${host} (${count})`, !off.has(host), (on) => {
          if (on) off.delete(host);
          else off.add(host);
          update();
        }).row,
      ),
    );
    const chosen = hosts.filter(([h]) => !off.has(h));
    const calls = chosen.reduce((n, [, c]) => n + c, 0);
    summary.textContent = calls
      ? `${calls === 1 ? '1 chiamata' : `${calls} chiamate`} verso ${chosen.length} server: il diagramma avrà ${calls * 2} messaggi.${calls > 150 ? ' È lungo: per leggerlo meglio togli dei server.' : ''}`
      : 'Nessuna chiamata selezionata.';
    create.disabled = !calls;
  }

  const select = (values: [string, string][], value: string, onChange: (v: string) => void) => {
    const s = el('select');
    for (const [v, label] of values) s.append(el('option', { value: v, textContent: label, selected: v === value }));
    s.addEventListener('change', () => onChange(s.value));
    return s;
  };
  const field = (label: string, control: HTMLElement) => el('label', { className: 'field' }, el('span', { textContent: label }), control);

  const apiOnly = check('Solo pagine e chiamate API (senza immagini, stili, script e font)', options.apiOnly, (v) => {
    options.apiOnly = v;
    update();
  });

  const maxFields = field('Campi mostrati per ogni sezione', select([['5', '5'], ['10', '10'], ['20', '20'], ['1000', 'Tutti']], String(options.maxFields), (v) => (options.maxFields = Number(v))));
  // These only concern what is written on the diagram.
  const onDiagram = el('div', { className: 'group-fields', hidden: options.detail !== 'fields' }, maxFields);
  const detail = field('Testo sulle frecce', select([['summary', 'Compatto: metodo, percorso ed esito'], ['fields', 'Esteso: anche i campi di richieste e risposte']], options.detail, (v) => {
    options.detail = v as HarOptions['detail'];
    onDiagram.hidden = v !== 'fields';
  }));

  dialog.append(
    el('div', { className: 'har' },
      el('h3', { textContent: 'Importa un file HAR' }),
      el('p', { className: 'hint', textContent: `${fileName}: richieste registrate ${har.calls.length}.` }),
      apiOnly.row,
      el('span', { className: 'caption', textContent: 'Server da mostrare' }),
      hostList,
      detail,
      onDiagram,
      el('p', { className: 'hint', textContent: 'Cliccando una freccia, a destra compaiono indirizzo, esito, parametri o corpo formattati, tutti modificabili. Sono salvati nel file del diagramma.' }),
      el('p', { className: 'hint', textContent: 'Password, token, cookie e simili vengono sostituiti da ***. I nomi dei campi e i percorsi restano così come sono: controlla il risultato prima di condividerlo.' }),
      summary,
      (() => {
        const cancel = el('button', { textContent: 'Annulla' });
        cancel.addEventListener('click', () => dialog.close());
        create.addEventListener('click', () => dialog.close('create'));
        return el('div', { className: 'actions' }, cancel, create);
      })(),
    ),
  );
  update();

  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'create' ? harToDiagram(har, current(), title) : null);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

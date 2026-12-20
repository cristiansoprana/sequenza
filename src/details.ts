import type { Detail } from './model';

const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

function span(className: string, content: string): HTMLSpanElement {
  const node = document.createElement('span');
  node.className = className;
  node.textContent = content;
  return node;
}

/** Colors the parts of a JSON text. Only text nodes are created: the content comes from a file. */
function highlight(target: HTMLElement, json: string): void {
  let done = 0;
  for (const match of json.matchAll(TOKEN)) {
    const [whole, string, colon, literal] = match;
    target.append(json.slice(done, match.index));
    if (string) target.append(span(colon ? 'json-key' : 'json-string', string), colon ?? '');
    else target.append(span(literal ? 'json-literal' : 'json-number', whole));
    done = match.index + whole.length;
  }
  target.append(json.slice(done));
}

export interface DetailActions {
  /** While typing. */
  typed(): void;
  /** On leaving a box. */
  done(): void;
  copied(): void;
  remove(detail: Detail): void;
  invalidJson(title: string): void;
}

function smallButton(label: string, title: string, run: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  b.title = title;
  b.addEventListener('click', run);
  return b;
}

/** One titled, editable and copyable box for each detail. */
export function detailBoxes(details: Detail[], actions: DetailActions): HTMLElement[] {
  return details.map((detail) => {
    const box = document.createElement('section');
    box.className = 'detail';
    const content = document.createElement('pre');
    content.contentEditable = 'plaintext-only';
    content.spellcheck = false;
    const show = () => {
      content.replaceChildren();
      if (detail.json) highlight(content, detail.body);
      else content.textContent = detail.body;
    };
    // The model follows each keystroke, so nothing is lost whatever happens next.
    content.addEventListener('input', () => {
      detail.body = content.innerText.replace(/\n$/, '');
      actions.typed();
    });
    content.addEventListener('blur', () => {
      if (detail.json && detail.body.trim()) {
        try {
          detail.body = JSON.stringify(JSON.parse(detail.body), null, 2);
        } catch {
          actions.invalidJson(detail.title);
        }
      }
      show();
      actions.done();
    });
    show();

    const head = document.createElement('header');
    const buttons = document.createElement('span');
    buttons.append(
      smallButton('Copia', 'Copia il contenuto', () => void navigator.clipboard.writeText(detail.body).then(actions.copied)),
      smallButton('✕', 'Togli questo riquadro', () => actions.remove(detail)),
    );
    head.append(span('', detail.title), buttons);
    box.append(head, content);
    return box;
  });
}

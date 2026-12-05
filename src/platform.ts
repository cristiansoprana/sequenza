/** Access to files and clipboard: native dialogs in the desktop app, browser fallbacks otherwise. */
export interface FileResult {
  path: string;
  name: string;
}

export interface Platform {
  open(): Promise<(FileResult & { content: string }) | null>;
  save(content: string, path: string | null, suggestedName: string): Promise<FileResult | null>;
  exportFile(data: string | Uint8Array, suggestedName: string, extension: 'png' | 'svg'): Promise<FileResult | null>;
  /** Prints an HTML document to PDF; returns null if nothing was written. */
  exportPdf(html: string, suggestedName: string): Promise<FileResult | null>;
  copyImage(png: Uint8Array): Promise<void>;
  confirmDiscard(): Promise<'save' | 'discard' | 'cancel'>;
  setState(title: string, dirty: boolean): void;
  /** The window is closing with unsaved changes; the handler returns true when it may close. */
  onCloseRequest(handler: (answer: 'save' | 'discard') => Promise<boolean>): void;
  /** A project was opened from outside the application. */
  onOpenFile(handler: (file: FileResult & { content: string }) => void): void;
}

function download(data: string | Uint8Array, name: string, type: string): FileResult {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return { path: name, name };
}

/** Subset of the File System Access API, available in Chromium based browsers. */
interface FileHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}
interface FilePickers {
  showOpenFilePicker?(options: object): Promise<FileHandle[]>;
  showSaveFilePicker?(options: object): Promise<FileHandle>;
}

const pickers = window as unknown as FilePickers;
const TYPES = [{ description: 'Diagramma Sequenza', accept: { 'application/json': ['.seqd'] } }];
/** Files chosen in this session, by the path given to the application. They are lost on reload. */
const handles = new Map<string, FileHandle>();

function remember(handle: FileHandle): FileResult {
  const path = crypto.randomUUID();
  handles.set(path, handle);
  return { path, name: handle.name };
}

/** Returns null if the user closes the picker. */
async function pick<T>(show: () => Promise<T>): Promise<T | null> {
  try {
    return await show();
  } catch (error) {
    if ((error as Error).name === 'AbortError') return null;
    throw error;
  }
}

function openWithInput(): Promise<(FileResult & { content: string }) | null> {
  return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.seqd,.json';
      input.onchange = async () => {
        const file = input.files?.[0];
        resolve(file ? { path: file.name, name: file.name, content: await file.text() } : null);
      };
      input.oncancel = () => resolve(null);
      input.click();
  });
}

const browser: Platform = {
  open: async () => {
    if (!pickers.showOpenFilePicker) return openWithInput();
    const chosen = await pick(() => pickers.showOpenFilePicker!({ types: TYPES }));
    if (!chosen) return null;
    const content = await (await chosen[0].getFile()).text();
    return { ...remember(chosen[0]), content };
  },
  // Where the browser allows it, saving again writes over the same file; otherwise it downloads a copy.
  save: async (content, path, name) => {
    if (!pickers.showSaveFilePicker) return download(content, `${name}.seqd`, 'application/json');
    let handle = path ? handles.get(path) : undefined;
    const known = !!handle;
    handle ??= (await pick(() => pickers.showSaveFilePicker!({ suggestedName: `${name}.seqd`, types: TYPES }))) ?? undefined;
    if (!handle) return null;
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
    return known ? { path: path!, name: handle.name } : remember(handle);
  },
  exportFile: async (data, name, ext) => download(data, `${name}.${ext}`, ext === 'png' ? 'image/png' : 'image/svg+xml'),
  // Without the desktop shell the PDF is saved from the print dialog.
  exportPdf: async (html) => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
    frame.srcdoc = html;
    frame.onload = () => {
      frame.contentWindow!.onafterprint = () => frame.remove();
      frame.contentWindow!.print();
    };
    document.body.append(frame);
    return null;
  },
  copyImage: async (png) => {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([png as BlobPart], { type: 'image/png' }) })]);
  },
  confirmDiscard: async () => (window.confirm('Scartare le modifiche non salvate?') ? 'discard' : 'cancel'),
  setState: (title) => {
    document.title = title;
  },
  onCloseRequest: () => {},
  onOpenFile: () => {},
};

export const platform: Platform = (window as unknown as { desktop?: Platform }).desktop ?? browser;

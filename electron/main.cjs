const { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, nativeImage } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

let window;
let dirty = false;
let closing = false;

const PROJECT = [{ name: 'Diagramma Sequenza', extensions: ['seqd'] }];
const result = (filePath) => ({ path: filePath, name: path.basename(filePath) });

// Paths the user picked in a dialog: the only ones the page may overwrite without asking.
const granted = new Set();
const grantedFile = () => path.join(app.getPath('userData'), 'files.json');

async function grant(filePath) {
  granted.add(filePath);
  await fs.writeFile(grantedFile(), JSON.stringify([...granted].slice(-50))).catch(() => {});
}

async function askPath(suggestedName, extension, filters) {
  const choice = await dialog.showSaveDialog(window, { defaultPath: `${suggestedName}.${extension}`, filters });
  return choice.canceled ? null : choice.filePath;
}

function askDiscard() {
  const answer = dialog.showMessageBoxSync(window, {
    type: 'question',
    message: 'Salvare le modifiche al diagramma?',
    buttons: ['Salva', 'Non salvare', 'Annulla'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  return ['save', 'discard', 'cancel'][answer];
}

async function readProject(filePath) {
  const content = await fs.readFile(filePath, 'utf8');
  await grant(filePath);
  return { ...result(filePath), content };
}

ipcMain.handle('open', async () => {
  const choice = await dialog.showOpenDialog(window, { properties: ['openFile'], filters: PROJECT });
  return choice.canceled ? null : readProject(choice.filePaths[0]);
});

// Files opened from Explorer, by double click on a project.
const projectArgument = (argv, folder) => {
  const found = argv.slice(1).find((a) => a.toLowerCase().endsWith('.seqd'));
  return found ? path.resolve(folder, found) : null;
};
let waiting = projectArgument(process.argv, process.cwd());
let ready = false;

async function sendWaitingFile() {
  if (!ready || !waiting) return;
  const filePath = waiting;
  waiting = null;
  try {
    window.webContents.send('open-file', await readProject(filePath));
  } catch (error) {
    dialog.showErrorBox('Impossibile aprire il file', error.message);
  }
}

ipcMain.on('ready', () => {
  ready = true;
  void sendWaitingFile();
});

ipcMain.handle('save', async (_event, content, current, suggestedName) => {
  const filePath = current && granted.has(current) ? current : await askPath(suggestedName, 'seqd', PROJECT);
  if (!filePath) return null;
  await fs.writeFile(filePath, content, 'utf8');
  await grant(filePath);
  return result(filePath);
});

ipcMain.handle('export', async (_event, data, suggestedName, extension) => {
  if (!['png', 'svg'].includes(extension)) throw new Error('Formato non supportato.');
  const filePath = await askPath(suggestedName, extension, [{ name: extension.toUpperCase(), extensions: [extension] }]);
  if (!filePath) return null;
  await fs.writeFile(filePath, data);
  return result(filePath);
});

ipcMain.handle('export-pdf', async (_event, html, suggestedName) => {
  const filePath = await askPath(suggestedName, 'pdf', [{ name: 'PDF', extensions: ['pdf'] }]);
  if (!filePath) return null;
  await fs.writeFile(filePath, await printToPdf(html));
  return result(filePath);
});

/** Lays out the document in a hidden window, with scripts disabled, and prints it. */
async function printToPdf(html) {
  const folder = await fs.mkdtemp(path.join(app.getPath('temp'), 'sequenza-'));
  const printer = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
  try {
    const page = path.join(folder, 'diagram.html');
    await fs.writeFile(page, html, 'utf8');
    await printer.loadFile(page);
    return await printer.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
  } finally {
    printer.destroy();
    await fs.rm(folder, { recursive: true, force: true });
  }
}

ipcMain.handle('copy-image', (_event, png) => clipboard.writeImage(nativeImage.createFromBuffer(Buffer.from(png))));
ipcMain.handle('confirm-discard', () => askDiscard());
ipcMain.on('state', (_event, title, isDirty) => {
  dirty = isDirty;
  window.setTitle(title);
});
ipcMain.on('close-now', () => {
  closing = true;
  window.close();
});

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 860,
    minHeight: 520,
    title: 'Sequenza',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  });
  window.on('page-title-updated', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.on('close', (event) => {
    if (closing || !dirty) return;
    const answer = askDiscard();
    event.preventDefault();
    // The page saves, or drops its recovery copy, and then asks to close.
    if (answer !== 'cancel') window.webContents.send('close-request', answer);
  });
  window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

// A single window: opening another project reuses it, and the recovery copy has a single owner.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_event, argv, folder) => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
    waiting = projectArgument(argv, folder) ?? waiting;
    void sendWaitingFile();
  });

  app.whenReady().then(async () => {
    try {
      for (const p of JSON.parse(await fs.readFile(grantedFile(), 'utf8'))) granted.add(p);
    } catch {}
    Menu.setApplicationMenu(null);
    createWindow();
  });

  app.on('window-all-closed', () => app.quit());
}

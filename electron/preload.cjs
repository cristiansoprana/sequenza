const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  open: () => ipcRenderer.invoke('open'),
  save: (content, path, suggestedName) => ipcRenderer.invoke('save', content, path, suggestedName),
  exportFile: (data, suggestedName, extension) => ipcRenderer.invoke('export', data, suggestedName, extension),
  exportPdf: (html, suggestedName) => ipcRenderer.invoke('export-pdf', html, suggestedName),
  copyImage: (png) => ipcRenderer.invoke('copy-image', png),
  confirmDiscard: () => ipcRenderer.invoke('confirm-discard'),
  setState: (title, dirty) => ipcRenderer.send('state', title, dirty),
  onCloseRequest: (handler) =>
    ipcRenderer.on('close-request', async (_event, answer) => {
      if (await handler(answer)) ipcRenderer.send('close-now');
    }),
  onOpenFile: (handler) => {
    ipcRenderer.on('open-file', (_event, file) => handler(file));
    ipcRenderer.send('ready');
  },
});

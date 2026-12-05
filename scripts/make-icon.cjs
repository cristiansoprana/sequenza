// Renders build/icon.svg to build/icon.png, which the installer turns into the Windows icon.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const folder = path.join(__dirname, '..', 'build');

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false });
  await window.loadURL('about:blank');
  const svg = fs.readFileSync(path.join(folder, 'icon.svg'), 'utf8');
  const png = await window.webContents.executeJavaScript(`(async () => {
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(svg)});
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    canvas.getContext('2d').drawImage(image, 0, 0, 512, 512);
    return canvas.toDataURL('image/png').split(',')[1];
  })()`);
  fs.writeFileSync(path.join(folder, 'icon.png'), Buffer.from(png, 'base64'));
  app.quit();
});

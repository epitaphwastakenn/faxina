'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const art = require('./icon-art');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const here = (...p) => path.join(__dirname, ...p);
const full = art.sponge({ detail: true });
const tray = art.tray();

app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

let win = null;
async function render(svgText, size) {
  const svg = svgText.replace(/<svg([^>]*?)width="\d+"([^>]*?)height="\d+"/, `<svg$1width="${size}"$2height="${size}"`);
  const html = `<!doctype html><html><head><style>html,body{margin:0;background:transparent;overflow:hidden}svg{display:block}</style></head><body>${svg}</body></html>`;
  const tmp = path.join(os.tmpdir(), `faxina-icon-${process.pid}-${size}.html`);
  fs.writeFileSync(tmp, html);
  await win.loadFile(tmp);
  fs.unlinkSync(tmp);
  await wait(250);
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size });
  return img.getSize().width === size ? img : img.resize({ width: size, height: size, quality: 'best' });
}

function ico(list) {
  const head = Buffer.alloc(6);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(list.length, 4);
  const dir = Buffer.alloc(16 * list.length);
  let offset = head.length + dir.length;
  list.forEach((e, i) => {
    const o = i * 16;
    dir.writeUInt8(e.size >= 256 ? 0 : e.size, o);
    dir.writeUInt8(e.size >= 256 ? 0 : e.size, o + 1);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(e.buf.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += e.buf.length;
  });
  return Buffer.concat([head, dir, ...list.map((e) => e.buf)]);
}

app.whenReady().then(async () => {
  win = new BrowserWindow({ width: 600, height: 600, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  fs.writeFileSync(here('icon.svg'), full);
  fs.writeFileSync(here('tray.svg'), tray);
  fs.writeFileSync(here('..', 'renderer', 'brand.svg'), tray);
  fs.writeFileSync(here('..', 'renderer', 'brand-full.svg'), full);
  if (fs.existsSync(here('icon-small.svg'))) fs.unlinkSync(here('icon-small.svg'));
  for (const [name, size] of [['icon.png', 512], ['icon-256.png', 256]]) {
    fs.writeFileSync(here(name), (await render(full, size)).toPNG());
    console.log(name);
  }
  for (const [name, size] of [['tray.png', 16], ['tray-20.png', 20], ['tray-24.png', 24], ['tray@2x.png', 32]]) {
    fs.writeFileSync(here(name), (await render(tray, size)).toPNG());
    console.log(name);
  }
  const entries = [];
  for (const size of [16, 20, 24, 32, 40, 48, 64, 128, 256]) {
    const src = size <= 48 ? tray : full;
    entries.push({ size, buf: (await render(src, size)).toPNG() });
  }
  fs.writeFileSync(here('icon.ico'), ico(entries));
  console.log('icon.ico', entries.map((e) => e.size).join(','));
  win.destroy();
  app.quit();
});

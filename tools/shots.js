'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;

const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'shots'));
const scanRoot = process.argv[3] || '';
const pageList = (process.env.PAGES || 'overview,disk,clean,clean/suggest,clean/auto,clean/problems,large,history,boost,memory,monitor,apps,ai,settings').split(',');
const holdMs = +(process.env.HOLD_MS || 3500);
const size = (process.env.SIZE || '').split('x').map(Number);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
if (process.env.USER_DATA) app.setPath('userData', path.resolve(process.env.USER_DATA));
app.disableHardwareAcceleration();

const t0 = Date.now();
const stamp = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
const logs = [];
const log = (s) => logs.push(s);

if (process.env.TRACE) {
  const cp = require('child_process');
  for (const fn of Object.keys(fs).filter((k) => k.endsWith('Sync'))) {
    const orig = fs[fn];
    fs[fn] = function (...a) {
      const s = Date.now();
      const r = orig.apply(this, a);
      const d = Date.now() - s;
      if (d > 30) log(`[sync-fs] ${stamp()} ${d}ms ${fn} ${String(a[0]).slice(0, 80)}`);
      return r;
    };
  }
  for (const fn of ['spawn', 'execFile', 'execSync', 'spawnSync', 'execFileSync', 'exec']) {
    const orig = cp[fn];
    cp[fn] = function (...a) {
      const s = Date.now();
      const r = orig.apply(this, a);
      const d = Date.now() - s;
      if (d > 50) log(`[sync-${fn}] ${stamp()} ${d}ms ${a[0]}`);
      return r;
    };
  }
  const { ipcMain } = require('electron');
  const origHandle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (ch, h) => origHandle(ch, (...a) => {
    const s = Date.now();
    const r = h(...a);
    const d = Date.now() - s;
    if (d > 50) log(`[sync-ipc] ${stamp()} ${d}ms ${ch}`);
    return r;
  });
}

let page = '-';
let last = Date.now();
let worstLag = 0;
setInterval(() => {
  const lag = Date.now() - last - 50;
  if (lag > worstLag) worstLag = lag;
  if (lag > 150) log(`[main-lag] ${stamp()} ${lag}ms page=${page}`);
  last = Date.now();
}, 50);

async function capture(win, name) {
  win.webContents.invalidate();
  await wait(250);
  await win.webContents.capturePage();
  await wait(250);
  const img = await win.webContents.capturePage();
  await fsp.writeFile(path.join(out, name.replace(/[\\/]/g, '-') + '.png'), img.toPNG());
}

async function flyoutShot(name, mainWin) {
  if (mainWin) mainWin.setAlwaysOnTop(false);
  const fly = new BrowserWindow({ width: 376, height: 568, show: true, frame: false, resizable: false, alwaysOnTop: true, webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), contextIsolation: true, sandbox: true } });
  fly.webContents.setBackgroundThrottling(false);
  fly.webContents.on('console-message', (_ev, level, message) => { if (level >= 2) log(`[flyout] ${message}`); });
  await fly.loadFile(path.join(__dirname, '..', 'renderer', 'flyout.html'));
  await wait(4000);
  await capture(fly, name);
  fly.destroy();
}

let attached = false;
app.on('browser-window-created', (_e, win) => {
  if (attached) return;
  attached = true;
  win.webContents.on('render-process-gone', (_ev, d) => log(`[renderer-gone] ${stamp()} ${JSON.stringify(d)}`));
  win.on('unresponsive', () => log(`[unresponsive] ${stamp()} page=${page}`));
  win.webContents.on('console-message', (_ev, level, message) => { if (level >= 2) log(`[renderer] ${message}`); });
  win.webContents.once('did-finish-load', async () => {
    const js = (s) => win.webContents.executeJavaScript(s);
    await fsp.mkdir(out, { recursive: true });
    win.webContents.setBackgroundThrottling(false);
    win.setAlwaysOnTop(true);
    win.show();
    if (size.length === 2 && size[0]) win.setSize(size[0], size[1]);
    if (process.env.THEME) await js(`saveTheme({ preset: ${JSON.stringify(process.env.THEME)}, accent: ${JSON.stringify(process.env.ACCENT || null)} }); 1`);
    await js(`window.__long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.duration>150)window.__long.push([Math.round(performance.now()/100)/10,Math.round(e.duration),state.page])}).observe({entryTypes:['longtask']});1`);
    await wait(+(process.env.BOOT_MS || 9000));
    for (const p of pageList) {
      page = p;
      log(`[page] ${stamp()} ${p}`);
      if (p === 'disk' && scanRoot) {
        const s = Date.now();
        await js(`startScan(${JSON.stringify(scanRoot)}); 1`);
        await wait(1500);
        await capture(win, 'disk-progress');
        for (let i = 0; i < 600 && !(await js('!!state.diskNode')); i++) await wait(500);
        log(`[scan] ${stamp()} done in ${((Date.now() - s) / 1000).toFixed(1)}s`);
      }
      await js(`go(${JSON.stringify(p)}); 1`);
      if (process.env.PRE) await js(process.env.PRE).catch((e) => log(`[pre] ${e}`));
      await wait(p === 'apps' ? 9000 : holdMs);
      await capture(win, p);
      if (process.env.EVAL) log(`[eval] ${p} ${JSON.stringify(await js(process.env.EVAL).catch((e) => String(e)))}`);
      if (p === 'disk' && (await js('!!state.diskNode'))) {
        await js(`(() => { const el = document.querySelectorAll('.sb path[data-a]')[1]; if (el) el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); return 1; })()`);
        await wait(500);
        await capture(win, 'disk-hover');
        await js(`(() => { const el = document.querySelector('.sb path[data-a]'); if (!el) return 0; const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); return 1; })()`);
        await wait(500);
        await capture(win, 'disk-menu');
        await js('closeMenu(); 1');
        for (const v of ['map', 'list', 'types']) {
          await js(`state.diskView=${JSON.stringify(v)}; loaders.disk(); render(); 1`);
          await wait(1800);
          await capture(win, 'disk-' + v);
        }
        await js(`state.diskView='sun'; render(); 1`);
      }
    }
    if (process.env.FLYOUT) await flyoutShot('flyout', win);
    for (const [t, d, p] of await js('window.__long')) log(`[renderer-long] t=${t}s ${d}ms page=${p}`);
    const m = process.memoryUsage();
    log(`[summary] worst main lag ${worstLag}ms, main rss ${(m.rss / 1e6) | 0}MB`);
    await fsp.writeFile(path.join(out, 'log.txt'), logs.join('\n'));
    app.quit();
  });
});

require('../main.js');

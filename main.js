'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, nativeTheme, utilityProcess, Tray, Menu, nativeImage, clipboard, screen } = require('electron');
const os = require('os');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { P } = require('./lib/util');

let win = null;
let flyout = null;
let tray = null;
let quitting = false;
let flyoutHiddenAt = 0;

const windows = () => [win, flyout].filter((w) => w && !w.isDestroyed());
const send = (ch, data) => { for (const w of windows()) w.webContents.send(ch, data); };

let backend = null;
let nextId = 1;
const pending = new Map();

function startBackend() {
  const child = utilityProcess.fork(path.join(__dirname, 'lib', 'backend.js'), [], {
    serviceName: 'Faxina (análise)',
    env: { ...process.env, FAXINA_RESOURCES: process.resourcesPath || '', FAXINA_DATA: app.getPath('userData') }
  });
  backend = child;
  setImmediate(() => call('mem:config', settings.mem).catch(() => {}));
  child.on('message', (m) => {
    if (m.event) return send(m.event, m.data);
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    m.error ? p.reject(new Error(m.error)) : p.resolve(m.result);
  });
  child.on('exit', (code) => {
    if (backend === child) backend = null;
    for (const [id, p] of pending) { pending.delete(id); p.reject(new Error('A análise foi interrompida. Tente de novo.')); }
    if (!quitting) {
      send('backend:restarted', { code });
      setTimeout(() => { if (!quitting && !backend) startBackend(); }, 500);
    }
  });
}

function call(method, ...args) {
  return new Promise((resolve, reject) => {
    if (!backend) startBackend();
    const id = nextId++;
    pending.set(id, { resolve, reject });
    backend.postMessage({ id, method, args });
  });
}

for (const ch of [
  'disk:start', 'disk:cancel', 'disk:node', 'disk:tree', 'disk:large', 'disk:ext', 'disk:status',
  'clean:analyze', 'clean:cached', 'clean:emptyRecycle', 'clean:purgeBins', 'clean:suggestions',
  'autoclean:config', 'autoclean:run', 'autoclean:log',
  'problems:get', 'problems:scanVolume', 'problems:chkdsk', 'problems:locks',
  'history:get', 'history:diff', 'history:snapshot',
  'boost:list', 'boost:set', 'boost:revertAll',
  'apps:list', 'apps:measure', 'apps:related', 'apps:leftovers', 'apps:uninstall',
  'ai:runtime', 'ai:ollamaRm', 'sys:monitor', 'sys:drives', 'proc:kill',
  'mem:status', 'mem:optimize', 'mem:trimPid', 'mem:history'
]) ipcMain.handle(ch, (_e, ...args) => call(ch, ...args));

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const memDefaults = { trim: true, protectFg: true, standby: true, modified: false, fileCache: false, autoEnabled: false, threshold: 85, intervalMin: 0, exclude: [] };
let settings = { aiPaths: [], permanentCaches: false, mem: { ...memDefaults }, theme: { preset: 'anil', mode: 'dark', v: 2 }, closeToTray: true, trayEnabled: true };

async function loadSettings() {
  try {
    const saved = JSON.parse(await fsp.readFile(settingsFile(), 'utf8'));
    settings = { ...settings, ...saved, mem: { ...memDefaults, ...(saved.mem || {}) } };
    if (saved.closeToTray === undefined && saved.mem && saved.mem.tray !== undefined) settings.closeToTray = !!saved.mem.tray;
    if (!settings.theme || settings.theme.v !== 2) { settings.theme = { preset: 'anil', mode: 'dark', v: 2, titleBar: { color: '#111936', symbolColor: '#b0b9da' } }; saveSettings(); }
  } catch { }
}

function saveSettings() {
  fsp.mkdir(path.dirname(settingsFile()), { recursive: true })
    .then(() => fsp.writeFile(settingsFile(), JSON.stringify(settings, null, 2)))
    .catch(() => {});
  send('settings:changed', { settings });
}

const protectedPaths = new Set([
  P.home, P.APPDATA, P.LOCALAPPDATA, P.PROGRAMDATA, P.WINDIR, P.SYSTEMDRIVE, P.PROGRAMFILES, P.PROGRAMFILES86, P.TEMP,
  path.join(P.WINDIR, 'System32'), path.join(P.WINDIR, 'SysWOW64'), path.join(P.WINDIR, 'WinSxS'), path.join(P.home, 'Documents'),
  path.join(P.home, 'Desktop'), path.join(P.home, 'Downloads'), path.join(P.home, 'Pictures'), path.join(P.home, 'Videos'), path.join(P.home, 'Music'),
  path.join(P.home, 'AppData'), path.join(P.LOCALAPPDATA, 'Packages'), path.join(P.LOCALAPPDATA, 'Microsoft'), path.join(P.APPDATA, 'Microsoft')
].map((p) => path.resolve(p).toLowerCase().replace(/\\$/, '')));

function isSafeTarget(p) {
  if (!p || typeof p !== 'string' || !path.isAbsolute(p)) return false;
  const r = path.resolve(p).toLowerCase().replace(/\\$/, '');
  if (protectedPaths.has(r)) return false;
  if (/^[a-z]:$/.test(r)) return false;
  if (r.split('\\').length < 3) return false;
  if (r.startsWith(path.join(P.WINDIR, 'system32').toLowerCase())) return false;
  return true;
}

ipcMain.handle('clean:run', async (_e, { items, permanent }) => {
  let freed = 0, moved = 0;
  const failed = [];
  let i = 0;
  for (const it of items) {
    i++;
    send('clean:progress', { done: i, total: items.length, path: it.path });
    if (!isSafeTarget(it.path)) { failed.push({ path: it.path, error: 'Caminho protegido' }); continue; }
    try {
      if (permanent) {
        const left = await call('util:rm', it.path);
        freed += Math.max(0, (it.size || 0) - left.size);
        if (left.exists && left.size > 0) failed.push({ path: it.path, error: 'Alguns arquivos estão em uso' });
      } else {
        await shell.trashItem(it.path);
        moved += it.size || 0;
      }
    } catch (err) {
      if (!permanent) {
        try {
          const st = await fsp.lstat(it.path);
          if (st.isDirectory()) {
            const kids = await fsp.readdir(it.path);
            let ok = 0;
            for (const k of kids) { try { await shell.trashItem(path.join(it.path, k)); ok++; } catch { } }
            const left = await call('util:size', it.path);
            moved += Math.max(0, (it.size || 0) - left.size);
            if (ok < kids.length) failed.push({ path: it.path, error: 'Alguns arquivos estão em uso' });
            continue;
          }
        } catch { }
      }
      failed.push({ path: it.path, error: String(err.message || err) });
    }
  }
  const enriched = await call('clean:recordRun', { freed, moved, failed, permanent }).catch(() => []);
  for (const f of failed) {
    const e = enriched.find((x) => x.path === f.path);
    if (e && e.lockedBy && e.lockedBy.length) f.lockedBy = e.lockedBy;
  }
  return { freed, moved, failed };
});
ipcMain.handle('clean:cleanmgr', () => { shell.openPath(path.join(P.WINDIR, 'System32', 'cleanmgr.exe')); return true; });

ipcMain.handle('ai:analyze', () => call('ai:analyze', settings.aiPaths));
ipcMain.handle('ai:addFolder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Adicionar pasta de IA (modelos, ComfyUI, etc.)' });
  if (r.canceled || !r.filePaths[0]) return settings.aiPaths;
  if (!settings.aiPaths.includes(r.filePaths[0])) settings.aiPaths.push(r.filePaths[0]);
  saveSettings();
  return settings.aiPaths;
});
ipcMain.handle('ai:removeFolder', (_e, p) => { settings.aiPaths = settings.aiPaths.filter((x) => x !== p); saveSettings(); return settings.aiPaths; });

ipcMain.handle('mem:config', async (_e, patch) => {
  settings.mem = { ...settings.mem, ...(patch || {}) };
  if (patch && patch.tray !== undefined) settings.closeToTray = !!patch.tray;
  saveSettings();
  await call('mem:config', settings.mem).catch(() => {});
  return { ...settings.mem, tray: settings.closeToTray };
});

const exePath = () => process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
const loginArgs = () => (app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden']);
const runKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const loginOpts = () => ({ path: exePath(), args: loginArgs(), name: 'Faxina' });

async function loginEntries() {
  const r = await call('util:run', 'reg.exe', ['query', runKey]).catch(() => ({ stdout: '' }));
  return String(r.stdout || '').split(/\r?\n/).map((l) => l.match(/^\s{4}(.+?)\s{4}REG_\w+\s{4}(.*)$/)).filter(Boolean)
    .map((m) => ({ name: m[1], data: m[2] })).filter((e) => /faxina/i.test(e.name) || /faxina/i.test(e.data));
}

async function tidyLoginItem() {
  if (!app.isPackaged) return;
  const list = await loginEntries();
  if (!list.length) return;
  const target = (e) => { const m = e.data.match(/^"([^"]+)"/) || e.data.match(/^(\S+\.exe)/i); return m ? m[1] : ''; };
  const valid = list.filter((e) => target(e) && fs.existsSync(target(e)));
  const keep = valid.find((e) => !/portable/i.test(target(e))) || valid.find((e) => target(e).toLowerCase() === exePath().toLowerCase()) || null;
  for (const e of list) if (e !== keep) await call('util:run', 'reg.exe', ['delete', runKey, '/v', e.name, '/f']).catch(() => {});
  if (!keep) app.setLoginItemSettings({ ...loginOpts(), openAtLogin: true });
}

ipcMain.handle('app:loginItem', async (_e, enable) => {
  if (typeof enable === 'boolean') {
    if (!enable) for (const e of await loginEntries()) await call('util:run', 'reg.exe', ['delete', runKey, '/v', e.name, '/f']).catch(() => {});
    else app.setLoginItemSettings({ ...loginOpts(), openAtLogin: true });
  }
  return app.getLoginItemSettings(loginOpts()).openAtLogin;
});

function showWindow(page) {
  if (!win) createWindow(true);
  else {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  if (page) {
    const go = () => send('app:navigate', { page });
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', go);
    else go();
  }
}

const themeBg = () => (settings.theme && settings.theme.titleBar && settings.theme.titleBar.color) || (settings.theme && settings.theme.mode === 'light' ? '#f4f5f7' : '#0c0e13');
const themeFg = () => (settings.theme && settings.theme.titleBar && settings.theme.titleBar.symbolColor) || (settings.theme && settings.theme.mode === 'light' ? '#2b2f38' : '#c9cdd8');

function applyTheme() {
  nativeTheme.themeSource = settings.theme && settings.theme.mode === 'light' ? 'light' : 'dark';
  if (win && !win.isDestroyed()) {
    try { win.setTitleBarOverlay({ color: themeBg(), symbolColor: themeFg(), height: 48 }); } catch { }
    win.setBackgroundColor(themeBg());
  }
  if (flyout && !flyout.isDestroyed()) flyout.setBackgroundColor(themeBg());
}

function createFlyout() {
  flyout = new BrowserWindow({
    width: 376, height: 568, show: false, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, backgroundColor: themeBg(), title: 'Faxina',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  flyout.removeMenu();
  flyout.loadFile(path.join(__dirname, 'renderer', 'flyout.html'));
  flyout.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  flyout.webContents.on('will-navigate', (e) => e.preventDefault());
  flyout.on('blur', () => { if (flyout && flyout.isVisible()) { flyout.hide(); flyoutHiddenAt = Date.now(); } });
  flyout.on('closed', () => { flyout = null; });
}

function positionFlyout() {
  const b = tray ? tray.getBounds() : { x: 0, y: 0, width: 0, height: 0 };
  const display = screen.getDisplayNearestPoint({ x: b.x, y: b.y });
  const wa = display.workArea;
  const [w, h] = flyout.getSize();
  const gap = 10;
  let x = Math.round(b.x + b.width / 2 - w / 2);
  let y;
  if (b.y > wa.y + wa.height / 2) y = wa.y + wa.height - h - gap;
  else y = wa.y + gap;
  if (b.x > wa.x + wa.width) x = wa.x + wa.width - w - gap;
  if (b.x + b.width < wa.x) x = wa.x + gap;
  x = Math.max(wa.x + gap, Math.min(x, wa.x + wa.width - w - gap));
  flyout.setPosition(x, y, false);
}

function toggleFlyout() {
  if (!flyout) createFlyout();
  if (flyout.isVisible()) { flyout.hide(); return; }
  if (Date.now() - flyoutHiddenAt < 300) return;
  positionFlyout();
  const show = () => { flyout.show(); flyout.focus(); flyout.webContents.send('app:navigate', { page: 'flyout', at: Date.now() }); };
  if (flyout.webContents.isLoading()) flyout.webContents.once('did-finish-load', show);
  else show();
}

function trayIcon() {
  const out = nativeImage.createEmpty();
  for (const [file, scaleFactor, size] of [['tray.png', 1, 16], ['tray-20.png', 1.25, 20], ['tray-24.png', 1.5, 24], ['tray@2x.png', 2, 32]]) {
    const p = path.join(__dirname, 'build', file);
    if (!fs.existsSync(p)) continue;
    const img = nativeImage.createFromPath(p);
    if (!img.isEmpty()) out.addRepresentation({ scaleFactor, width: size, height: size, buffer: img.toPNG() });
  }
  return out.isEmpty() ? nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 16, height: 16, quality: 'best' }) : out;
}

async function quickOptimize() {
  try {
    const r = await call('mem:optimize', settings.mem);
    if (tray) tray.displayBalloon({ title: 'Faxina', content: `Memória otimizada: uso foi de ${(r.usedBefore / 1073741824).toFixed(1)} para ${(r.usedAfter / 1073741824).toFixed(1)} GB.`, iconType: 'info' });
  } catch (err) { if (tray) tray.displayBalloon({ title: 'Faxina', content: String(err.message || err), iconType: 'error' }); }
}

function updateTray() {
  if (!settings.trayEnabled) { if (tray) { tray.destroy(); tray = null; } return; }
  if (tray) return;
  tray = new Tray(trayIcon());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir Faxina', click: () => showWindow() },
    { label: 'Otimizar memória agora', click: quickOptimize },
    { label: 'Limpar caches agora', click: () => call('autoclean:run').catch(() => {}) },
    { type: 'separator' },
    { label: 'Sair', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('click', toggleFlyout);
  tray.on('double-click', () => showWindow());
  const tip = () => { if (tray) tray.setToolTip(`Faxina — RAM em uso: ${Math.round((1 - os.freemem() / os.totalmem()) * 100)}%`); };
  tip();
  const t = setInterval(() => (tray ? tip() : clearInterval(t)), 10000);
}

ipcMain.handle('app:info', async () => ({ admin: await call('util:isAdmin').catch(() => false), version: app.getVersion(), home: P.home, sysDrive: P.SYSTEMDRIVE, settings }));
ipcMain.handle('app:setting', (_e, k, v) => {
  settings[k] = v;
  saveSettings();
  if (k === 'theme') applyTheme();
  if (k === 'trayEnabled') updateTray();
  return settings;
});
ipcMain.handle('app:copyText', (_e, text) => { clipboard.writeText(String(text || '')); return true; });
ipcMain.handle('app:openMain', (_e, page) => { if (flyout && flyout.isVisible()) flyout.hide(); showWindow(page); return true; });
ipcMain.handle('app:hideFlyout', () => { if (flyout && flyout.isVisible()) flyout.hide(); return true; });
ipcMain.handle('app:quit', () => { quitting = true; app.quit(); return true; });
ipcMain.handle('app:relaunchAdmin', async () => {
  const exe = exePath();
  const args = app.isPackaged ? '' : ` -ArgumentList '"${app.getAppPath().replace(/'/g, "''")}"'`;
  const r = await call('util:run', 'powershell.exe', ['-NoProfile', '-Command', `Start-Process -FilePath '${exe.replace(/'/g, "''")}'${args} -Verb RunAs`]);
  if (r.code === 0) { quitting = true; app.quit(); }
  return r.code === 0;
});
ipcMain.handle('fs:reveal', (_e, p) => { shell.showItemInFolder(p); return true; });
ipcMain.handle('fs:open', (_e, p) => shell.openPath(p));
ipcMain.handle('fs:icon', async (_e, p) => {
  try {
    if (!p) return null;
    await fsp.access(p);
    if (/\.(ico|png)$/i.test(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img.resize({ width: 32, height: 32, quality: 'best' }).toDataURL();
    }
    return (await app.getFileIcon(p, { size: 'normal' })).toDataURL();
  } catch { return null; }
});
ipcMain.handle('fs:pickFolder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Escolha uma pasta ou unidade para analisar' });
  return r.canceled ? null : r.filePaths[0];
});

function createWindow(show = true) {
  nativeTheme.themeSource = settings.theme && settings.theme.mode === 'light' ? 'light' : 'dark';
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 980, minHeight: 640,
    backgroundColor: themeBg(),
    title: 'Faxina',
    icon: path.join(__dirname, 'build', fs.existsSync(path.join(__dirname, 'build', 'icon.ico')) ? 'icon.ico' : 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: themeBg(), symbolColor: themeFg(), height: 48 },
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.removeMenu();
  if (show) win.once('ready-to-show', () => win.show());
  win.on('close', (e) => { if (!quitting && settings.closeToTray && tray) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('render-process-gone', (_e, d) => { if (!quitting && d.reason !== 'clean-exit' && win) win.reload(); });
  if (process.env.FAXINA_DEVTOOLS) win.webContents.openDevTools({ mode: 'detach' });
}

app.disableHardwareAcceleration();
app.setAppUserModelId(process.env.PORTABLE_EXECUTABLE_FILE ? 'app.faxina.portable' : 'app.faxina.desktop');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(async () => {
    await loadSettings();
    startBackend();
    updateTray();
    createWindow(!(process.argv.includes('--hidden') && tray));
    setTimeout(() => tidyLoginItem().catch(() => {}), 8000);
  });
  app.on('window-all-closed', () => { if (!tray || quitting) app.quit(); });
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { if (backend) backend.kill(); });
}

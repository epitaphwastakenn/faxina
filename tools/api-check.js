'use strict';
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'shots', 'api-check.txt'));
app.disableHardwareAcceleration();

const calls = [
  ['info', 'api.info().then((r) => ({ admin: r.admin, keys: Object.keys(r.settings) }))'],
  ['boostList', 'api.boostList().then((l) => l.map((x) => x.id + ":" + x.state + (x.available ? "" : "*")))'],
  ['autoCleanConfig', 'api.autoCleanConfig()'],
  ['autoCleanLog', 'api.autoCleanLog().then((l) => l.length)'],
  ['problems', 'api.problems().then((r) => ({ admin: r.admin, volumes: r.volumes, files: r.files.length }))'],
  ['historyGet', 'api.historyGet().then((r) => ({ drives: Object.fromEntries(Object.entries(r.drives).map(([k, v]) => [k, v.length])), events: r.events.length }))'],
  ['cleanSuggestions', 'api.cleanSuggestions().then((r) => ({ apps: r.oldApps.length, first: r.oldApps[0] && r.oldApps[0].sentence, folders: r.oldFolders.length }))'],
  ['appsList', 'api.appsList().then((l) => l.filter((a) => /steam/i.test(a.name)).slice(0, 2).map((a) => [a.name, a.drive, a.launcher, a.nestedCount]))'],
  ['drives', 'api.drives()'],
  ['memStatus', 'api.memStatus().then((m) => ({ total: m.total, avail: m.avail }))']
];

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const lines = [];
    await new Promise((r) => setTimeout(r, 3000));
    for (const [name, expr] of calls) {
      const t = Date.now();
      try {
        const v = await win.webContents.executeJavaScript(expr);
        lines.push(`${name} (${Date.now() - t} ms): ${JSON.stringify(v)}`);
      } catch (err) {
        lines.push(`${name} FAILED: ${err.message}`);
      }
    }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, lines.join('\n'));
    app.quit();
  });
});

require('../main.js');

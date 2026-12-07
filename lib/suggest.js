'use strict';
const fsp = require('fs').promises;
const path = require('path');
const { home, dirSize, entryKind, sinceText, monthYear } = require('./util');
const apps = require('./apps');

const day = 86400000;
const runtime = /redistributable|runtime|\bsdk\b|driver|\.net|visual c\+\+|webview2|directx|vcredist|update for|hotfix|language pack|microsoft edge|windows/i;

async function oldApps() {
  let list = apps.getCache();
  if (!list) { await apps.list(); await apps.measure(); list = apps.getCache(); }
  const now = Date.now();
  return list
    .filter((a) => a.lastUsed && a.lastUsed < now - 90 * day && (a.size || 0) >= 100 * 1024 * 1024 && !runtime.test(a.name))
    .sort((a, b) => b.size - a.size)
    .slice(0, 25)
    .map((a) => ({
      id: a.id, name: a.name, publisher: a.publisher, drive: a.drive, size: a.size, lastUsed: a.lastUsed, lastUsedSource: a.lastUsedSource, uninstall: !!a.uninstall,
      sentence: `Você não abre ${a.name} desde ${monthYear(a.lastUsed)} (${sinceText(a.lastUsed, now)}).`
    }));
}

const placeNames = { Downloads: 'Downloads', Desktop: 'Área de Trabalho', Documents: 'Documentos' };

async function oldFolders() {
  const now = Date.now();
  const out = [];
  for (const [dirName, label] of Object.entries(placeNames)) {
    const dir = path.join(home, dirName);
    let ents = [];
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    const kids = [];
    for (const e of ents) {
      const fp = path.join(dir, e.name);
      const k = await entryKind(e, fp);
      if (k.kind === 'dir' && !/^(my games|my music|my pictures|my videos|desktop\.ini)$/i.test(e.name)) kids.push(fp);
    }
    const sized = await Promise.all(kids.map(async (p) => ({ path: p, name: path.basename(p), ...(await dirSize(p)) })));
    for (const s of sized) {
      if (s.size < 300 * 1024 * 1024 || !s.mtime || s.mtime > now - 180 * day) continue;
      out.push({
        path: s.path, name: s.name, place: label, size: s.size, mtime: s.mtime, files: s.files,
        sentence: `A pasta “${s.name}” em ${label} não muda desde ${monthYear(s.mtime)} (${sinceText(s.mtime, now)}).`
      });
    }
  }
  return out.sort((a, b) => b.size - a.size).slice(0, 25);
}

async function suggestions() {
  const [a, f] = await Promise.all([oldApps().catch(() => []), oldFolders().catch(() => [])]);
  return { oldApps: a, oldFolders: f };
}

module.exports = { suggestions };

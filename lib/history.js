'use strict';
const path = require('path');
const { P, home } = require('./util');
const store = require('./store');

const file = 'history.json';
const minFolder = 200 * 1024 * 1024;
const maxFoldersPerDay = 400;
const keepFolderDays = 120;
const keepDays = 730;

let data = null;
const load = () => (data || (data = store.read(file, { days: {}, apps: {}, events: [] })));
const save = () => store.write(file, data);

const dayOf = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function recordDrives(drives) {
  const h = load();
  const day = dayOf();
  for (const d of drives) {
    const byDay = h.days[d.mount] || (h.days[d.mount] = {});
    const cur = byDay[day] || {};
    byDay[day] = { ...cur, at: Date.now(), size: d.size, used: d.used, free: d.free };
  }
  prune();
  save();
}

function folderMapFromTree(root, nodes) {
  const out = {};
  const depth = new Map();
  const homeLower = home.toLowerCase();
  const paths = new Map();
  for (const n of nodes) {
    if (!n) continue;
    const parentPath = n.parent >= 0 ? paths.get(n.parent) : null;
    const p = n.parent < 0 ? root : path.join(parentPath, n.name);
    paths.set(n.id, p);
    const dp = n.parent < 0 ? 0 : depth.get(n.parent) + 1;
    depth.set(n.id, dp);
    const inHome = p.toLowerCase().startsWith(homeLower);
    const limit = inHome ? 5 : 3;
    if (dp >= 1 && dp <= limit && n.size >= minFolder) out[p] = n.size;
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, maxFoldersPerDay));
}

function recordFolders(drive, folders, totals) {
  const h = load();
  const day = dayOf();
  const byDay = h.days[drive] || (h.days[drive] = {});
  const cur = byDay[day] || { at: Date.now() };
  const t = totals && totals.size ? { at: Date.now(), size: totals.size, used: totals.used, free: totals.free } : {};
  byDay[day] = { ...cur, ...(cur.size ? {} : t), folders, foldersAt: Date.now() };
  save();
}

function hasFolders(drive, day = dayOf()) {
  const h = load();
  return !!(h.days[drive] && h.days[drive][day] && h.days[drive][day].folders);
}

function recordApps(apps) {
  const h = load();
  const day = dayOf();
  const map = {};
  for (const a of apps) map[a.name] = a.size || 0;
  const days = Object.keys(h.apps).sort();
  const prevDay = days.filter((d) => d < day).pop();
  if (prevDay) {
    const prev = h.apps[prevDay];
    for (const [name, size] of Object.entries(map)) {
      if (!(name in prev)) addEvent({ type: 'install', text: `Você instalou ${name}`, delta: size, name }, false);
    }
    for (const [name, size] of Object.entries(prev)) {
      if (!(name in map)) addEvent({ type: 'uninstall', text: `Você desinstalou ${name}`, delta: -size, name }, false);
    }
  }
  h.apps[day] = map;
  prune();
  save();
}

function addEvent(ev, persist = true) {
  const h = load();
  h.events.push({ at: Date.now(), day: dayOf(), ...ev });
  if (h.events.length > 2000) h.events = h.events.slice(-2000);
  if (persist) save();
}

function prune() {
  const h = load();
  const now = Date.now();
  const cutFolders = dayOf(now - keepFolderDays * 86400000);
  const cutAll = dayOf(now - keepDays * 86400000);
  for (const byDay of Object.values(h.days)) {
    for (const d of Object.keys(byDay)) {
      if (d < cutAll) delete byDay[d];
      else if (d < cutFolders && byDay[d].folders) delete byDay[d].folders;
    }
  }
  for (const d of Object.keys(h.apps)) if (d < cutFolders) delete h.apps[d];
}

function get() {
  const h = load();
  const drives = {};
  for (const [drive, byDay] of Object.entries(h.days)) {
    drives[drive] = Object.keys(byDay).sort().map((day) => ({ day, at: byDay[day].at, size: byDay[day].size, used: byDay[day].used, free: byDay[day].free, detailed: !!byDay[day].folders }));
  }
  const cut = dayOf(Date.now() - 180 * 86400000);
  return { drives, events: h.events.filter((e) => e.day >= cut) };
}

const friendlyNames = [
  [/\\appdata\\local\\temp$/i, 'Arquivos temporários'],
  [/\\windows\\softwaredistribution$/i, 'Atualizações do Windows'],
  [/\\windows\\winsxs$/i, 'Componentes do Windows (WinSxS)'],
  [/\\windows$/i, 'Windows'],
  [/\\program files$/i, 'Programas'],
  [/\\program files \(x86\)$/i, 'Programas (32 bits)'],
  [/\\programdata$/i, 'Dados de programas'],
  [/\\appdata\\local$/i, 'Dados locais dos apps'],
  [/\\appdata\\roaming$/i, 'Dados dos apps'],
  [/\\appdata$/i, 'Dados dos apps (AppData)'],
  [/\\downloads$/i, 'Downloads'],
  [/\\desktop$/i, 'Área de Trabalho'],
  [/\\documents$/i, 'Documentos'],
  [/\\pictures$/i, 'Imagens'],
  [/\\videos$/i, 'Vídeos'],
  [/\\music$/i, 'Músicas'],
  [/\\\$recycle\.bin$/i, 'Lixeira']
];

function friendly(p) {
  if (p.toLowerCase() === home.toLowerCase()) return 'Sua pasta de usuário';
  for (const [re, name] of friendlyNames) if (re.test(p)) return name;
  const game = p.match(/\\steamapps\\common\\([^\\]+)$/i);
  if (game) return `${game[1]} (jogo da Steam)`;
  const parts = p.split('\\').filter(Boolean);
  const name = parts[parts.length - 1];
  const parent = parts[parts.length - 2];
  return parent && parts.length > 2 ? `${name} (em ${parent})` : name;
}

function diff(drive, fromDay, toDay) {
  const h = load();
  const byDay = h.days[drive] || {};
  const days = Object.keys(byDay).sort();
  const withFolders = days.filter((d) => byDay[d].folders);
  const pick = (target, before) => {
    const list = before ? withFolders.filter((d) => d <= target) : withFolders.filter((d) => d >= target);
    return before ? list[list.length - 1] : list[0];
  };
  const fromKey = pick(fromDay, true) || withFolders[0];
  const toKey = pick(toDay, true) || withFolders[withFolders.length - 1];
  const result = {
    from: fromDay, to: toDay, fromDetailed: fromKey || null, toDetailed: toKey || null,
    delta: byDay[toDay] && byDay[fromDay] ? byDay[toDay].used - byDay[fromDay].used : null,
    changes: [],
    events: h.events.filter((e) => e.day > fromDay && e.day <= toDay && (!e.drive || e.drive === drive))
  };
  if (!fromKey || !toKey || fromKey === toKey) return result;
  const a = byDay[fromKey].folders;
  const b = byDay[toKey].folders;
  const total = (byDay[toKey].size || 1);
  const threshold = Math.max(100 * 1024 * 1024, total * 0.002);
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let changes = [];
  for (const k of keys) {
    const before = a[k];
    const after = b[k];
    if (before === undefined && (after || 0) < 1024 ** 3) continue;
    if (after === undefined && (before || 0) < 1024 ** 3) continue;
    const delta = (after || 0) - (before || 0);
    if (Math.abs(delta) < threshold) continue;
    changes.push({ path: k, label: friendly(k), before: before ?? null, after: after ?? null, delta, depth: k.split('\\').length });
  }
  changes.sort((x, y) => y.depth - x.depth);
  const kept = [];
  for (const c of changes) {
    const explained = kept.filter((k) => k.path.toLowerCase().startsWith(c.path.toLowerCase() + '\\') && Math.sign(k.delta) === Math.sign(c.delta)).reduce((s, k) => s + k.delta, 0);
    if (Math.abs(explained) >= Math.abs(c.delta) * 0.7) continue;
    kept.push(c);
  }
  result.changes = kept.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)).slice(0, 20).map(({ depth, ...c }) => c);
  return result;
}

module.exports = { dayOf, recordDrives, recordFolders, hasFolders, folderMapFromTree, recordApps, addEvent, get, diff, friendly, systemDrive: P.SYSTEMDRIVE };

'use strict';
const path = require('path');
const fsp = require('fs').promises;
const { Worker } = require('worker_threads');

const util = require('./util');
const clean = require('./clean');
const apps = require('./apps');
const ai = require('./ai');
const sys = require('./sys');
const native = require('./native');
const extcat = require('./extcat');
const memory = require('./memory');
const boost = require('./boost');
const history = require('./history');
const autoclean = require('./autoclean');
const problems = require('./problems');
const suggest = require('./suggest');

const port = process.parentPort;
const emit = (event, data) => port.postMessage({ event, data });
memory.configure(null, emit);

let scan = null;
let scanWorker = null;
let nativeScan = null;
let snapshotBusy = null;

function nodePath(id, nodes = scan.nodes) {
  const parts = [];
  let n = nodes[id];
  while (n) { parts.unshift(n.name); n = n.parent >= 0 ? nodes[n.parent] : null; }
  return path.join(...parts);
}

function childrenOf(n, limit) {
  const list = n.dirs.map((cid) => { const c = scan.nodes[cid]; return { id: c.id, name: c.name, size: c.size, files: c.files, kind: 'dir' }; });
  for (const b of n.big) list.push({ name: b.name, size: b.size, kind: 'file' });
  if (n.own > 0) list.push({ name: 'Arquivos menores', size: n.own, kind: 'other' });
  list.sort((a, b) => b.size - a.size);
  return list.filter((c) => c.size > 0).slice(0, limit);
}

const isDriveRoot = (p) => /^[a-z]:\\?$/i.test(p);

async function finishScan(root, data, problemList) {
  let drive = null;
  try {
    const ds = await sys.drives();
    drive = ds.find((d) => d.mount.toLowerCase() === path.resolve(root).toLowerCase()) || null;
  } catch { }
  scan = { ...data, drive, at: Date.now() };
  if (problemList) problems.recordScan(root, problemList);
  if (isDriveRoot(root) && !data.cancelled) {
    try { history.recordFolders(path.resolve(root), history.folderMapFromTree(path.resolve(root), data.nodes), drive); emit('history:updated', {}); } catch { }
  }
  emit('disk:done', { root, totals: data.totals, cancelled: data.cancelled, drive, rootId: 0 });
}

function diskStart(root) {
  if (scanWorker) { scanWorker.postMessage('cancel'); scanWorker = null; }
  if (nativeScan) { nativeScan.cancel(); nativeScan = null; }
  if (native.binary) {
    const job = native.tree(root, (p) => { if (nativeScan === job) emit('disk:progress', p); });
    nativeScan = job;
    job.promise.then((r) => {
      if (nativeScan !== job) return;
      nativeScan = null;
      scan = { nodes: r.nodes };
      const large = r.bigs.filter((b) => b.size >= 100 * 1024 * 1024).sort((a, b) => b.size - a.size).slice(0, 3000)
        .map((b) => ({ path: path.join(nodePath(b.parent), b.name), name: b.name, size: b.size, mtime: b.mtime, atime: b.atime }));
      const s = r.summary;
      finishScan(root, { root, nodes: r.nodes, large, ext: extcat.group(r.ext), cancelled: s.cancelled, totals: { size: s.size, files: s.files, dirs: s.dirs, errors: s.errors, ms: s.ms } }, r.problems);
    }).catch((err) => { if (nativeScan === job) { nativeScan = null; emit('disk:done', { root, error: String(err.message || err) }); } });
    return true;
  }
  const w = new Worker(path.join(__dirname, 'scanWorker.js'), { workerData: { root } });
  scanWorker = w;
  w.on('message', (m) => {
    if (scanWorker !== w) return;
    if (m.type === 'progress') return emit('disk:progress', m);
    if (m.type === 'done') { scanWorker = null; w.terminate(); finishScan(root, m); }
  });
  w.on('error', (err) => emit('disk:done', { root, error: String(err) }));
  return true;
}

function diskNode(id) {
  if (!scan) return null;
  const n = scan.nodes[id];
  if (!n) return null;
  const children = childrenOf(n, 150).map((c) => (c.kind === 'dir' ? { ...c, children: childrenOf(scan.nodes[c.id], 30) } : c));
  if (id === 0 && scan.drive && !scan.cancelled) {
    const unaccounted = scan.drive.used - n.size;
    if (unaccounted > 256 * 1024 * 1024) {
      children.push({ name: 'Sistema e itens sem acesso', size: unaccounted, kind: 'system' });
      children.sort((a, b) => b.size - a.size);
    }
  }
  const crumbs = [];
  let c = n;
  while (c) { crumbs.unshift({ id: c.id, name: c.name }); c = c.parent >= 0 ? scan.nodes[c.parent] : null; }
  return { id, name: n.name, path: nodePath(id), size: n.size, files: n.files, children, crumbs, root: scan.root, drive: scan.drive, totals: scan.totals };
}

function diskTree(id = 0, depth = 4) {
  if (!scan || !scan.nodes[id]) return null;
  const top = scan.nodes[id];
  const minSize = Math.max(1, top.size * 0.003);
  const basePath = nodePath(id);
  const build = (n, d, p) => {
    const node = { id: n.id, name: n.name, path: p, size: n.size, files: n.files, kind: 'dir' };
    if (d <= 0) return node;
    const kids = [];
    let rest = 0;
    for (const cid of n.dirs) {
      const c = scan.nodes[cid];
      if (c.size >= minSize) kids.push(build(c, d - 1, path.join(p, c.name)));
      else rest += c.size;
    }
    for (const b of n.big) {
      if (b.size >= minSize) kids.push({ name: b.name, path: path.join(p, b.name), size: b.size, kind: 'file' });
      else rest += b.size;
    }
    rest += n.own;
    if (rest >= minSize) kids.push({ name: 'Outros', size: rest, kind: 'other' });
    node.children = kids.sort((a, b) => b.size - a.size);
    return node;
  };
  const tree = build(top, depth, basePath);
  if (id === 0 && scan.drive && !scan.cancelled) {
    const unaccounted = scan.drive.used - top.size;
    if (unaccounted > minSize) { tree.children.push({ name: 'Sistema e itens sem acesso', size: unaccounted, kind: 'system' }); tree.children.sort((a, b) => b.size - a.size); }
  }
  return tree;
}

async function processNames() {
  const list = await sys.processes();
  return new Set(list.map((p) => String(p.name || '').toLowerCase().replace(/\.exe$/, '')));
}

async function snapshot(force = false) {
  if (snapshotBusy) return snapshotBusy;
  snapshotBusy = (async () => {
    const drives = await sys.drives();
    history.recordDrives(drives);
    emit('history:updated', {});
    const today = history.dayOf();
    try {
      const list = apps.getCache() || await apps.list();
      const store = require('./store');
      const marker = store.read('history-apps-day.json', {});
      if (force || marker.day !== today) { history.recordApps(list); store.write('history-apps-day.json', { day: today }); }
    } catch { }
    if (!native.binary) return;
    for (const d of drives) {
      if (!force && history.hasFolders(d.mount, today)) continue;
      if (nativeScan || scanWorker) break;
      try {
        const job = native.tree(d.mount, null);
        const r = await job.promise;
        if (!r.summary.cancelled) {
          history.recordFolders(d.mount, history.folderMapFromTree(d.mount, r.nodes), d);
          if (d.mount.toLowerCase() === util.P.SYSTEMDRIVE.toLowerCase()) problems.recordScan(d.mount, r.problems);
          emit('history:updated', {});
        }
      } catch { }
    }
  })();
  try { return await snapshotBusy; } finally { snapshotBusy = null; }
}

function startSchedulers() {
  setTimeout(() => snapshot().catch(() => {}), 2 * 60 * 1000);
  setInterval(() => snapshot().catch(() => {}), 3 * 60 * 60 * 1000);
  autoclean.start(emit, processNames);
}

let cleanCache = null;
const handlers = {
  'disk:start': diskStart,
  'disk:cancel': () => { if (scanWorker) scanWorker.postMessage('cancel'); if (nativeScan) nativeScan.cancel(); return true; },
  'disk:node': diskNode,
  'disk:tree': diskTree,
  'disk:large': () => (scan ? scan.large : []),
  'disk:ext': () => (scan ? scan.ext : null),
  'disk:status': () => (scan ? { root: scan.root, totals: scan.totals, drive: scan.drive, at: scan.at, cancelled: scan.cancelled } : null),

  'clean:analyze': async () => { cleanCache = await clean.analyze((r) => emit('clean:partial', r)); return cleanCache; },
  'clean:cached': () => cleanCache,
  'clean:emptyRecycle': async () => {
    const r = await clean.emptyRecycleBin();
    if (r.ok) history.addEvent({ type: 'clean', text: 'Você esvaziou a Lixeira' });
    return r;
  },
  'clean:purgeBins': async (paths) => {
    const r = await clean.purgeBins(paths);
    if (r.freed > 0) history.addEvent({ type: 'clean', text: `O Faxina apagou ${util.fmtBytes(r.freed)} de Lixeiras antigas`, delta: -r.freed });
    return r;
  },
  'clean:suggestions': () => suggest.suggestions(),
  'clean:recordRun': async (r) => {
    const freed = (r.freed || 0) + (r.moved || 0);
    if (freed > 0) history.addEvent({ type: 'clean', text: r.permanent ? `O Faxina liberou ${util.fmtBytes(freed)}` : `O Faxina moveu ${util.fmtBytes(freed)} para a Lixeira`, delta: r.permanent ? -freed : 0 });
    if (r.failed && r.failed.length) return problems.recordFailures(r.failed);
    return [];
  },

  'autoclean:config': (patch) => (patch ? autoclean.configure(patch) : autoclean.get()),
  'autoclean:run': () => autoclean.run('manual'),
  'autoclean:log': () => autoclean.log(),

  'problems:get': () => problems.get(),
  'problems:scanVolume': (d) => problems.scanVolume(d),
  'problems:chkdsk': (d) => problems.scheduleChkdsk(d),
  'problems:locks': (p) => problems.locks(p),

  'history:get': () => history.get(),
  'history:diff': (drive, from, to) => history.diff(drive, from, to),
  'history:snapshot': () => snapshot(true).then(() => history.get()),

  'boost:list': () => boost.list(),
  'boost:set': (id, on) => boost.set(id, on),
  'boost:revertAll': () => boost.revertAll(),

  'apps:list': () => apps.list(),
  'apps:measure': () => apps.measure((u) => emit('apps:size', u)),
  'apps:related': (id) => apps.related(id),
  'apps:leftovers': () => apps.leftovers(),
  'apps:uninstall': (id) => apps.uninstall(id),

  'ai:analyze': (paths) => ai.analyze(paths || [], (r) => emit('ai:partial', r)),
  'ai:runtime': () => sys.aiRuntime(),
  'ai:ollamaRm': async (name) => {
    const r = await ai.ollamaRemove(name);
    if (r.ok) history.addEvent({ type: 'clean', text: `Você removeu o modelo ${name} do Ollama` });
    return r;
  },

  'sys:monitor': () => sys.monitor(),
  'sys:drives': () => sys.drives(),
  'proc:kill': (pids) => Promise.all([].concat(pids).map((p) => sys.killPid(p))),

  'mem:status': () => memory.status(),
  'mem:optimize': (opts) => memory.optimize(opts ? { ...memory.defaults, ...opts } : undefined),
  'mem:trimPid': async (pid) => { const before = await memory.status(); const r = await memory.trimPid(pid); await new Promise((s) => setTimeout(s, 800)); const after = await memory.status(); return { ...r, freed: Math.max(0, after.avail - before.avail) }; },
  'mem:config': (cfg) => memory.configure(cfg),
  'mem:history': () => memory.history(),

  'util:isAdmin': () => util.isAdmin(),
  'util:size': (p) => util.dirSize(p),
  'util:rm': async (p) => { await fsp.rm(p, { recursive: true, force: true, maxRetries: 1 }); return util.dirSize(p); },
  'util:run': (cmd, args) => util.run(cmd, args)
};

port.on('message', async (e) => {
  const { id, method, args } = e.data || {};
  const h = handlers[method];
  if (!h) return port.postMessage({ id, error: `Método desconhecido: ${method}` });
  try {
    const result = await h(...(args || []));
    port.postMessage({ id, result });
  } catch (err) {
    port.postMessage({ id, error: String((err && err.message) || err) });
  }
});

startSchedulers();

process.on('exit', () => { sys.shutdown(); if (nativeScan) nativeScan.cancel(); });

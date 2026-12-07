'use strict';
const { parentPort, workerData } = require('worker_threads');
const fsp = require('fs').promises;
const path = require('path');
const { limiter, entryKind } = require('./util');

const bigFile = 32 * 1024 * 1024;
const largeFile = 100 * 1024 * 1024;

const { extCat } = require('./extcat');

const root = workerData.root;
const lim = limiter(64);
const nodes = [];
const large = [];
const ext = {};
let files = 0, dirsCount = 0, bytes = 0, errors = 0, current = root;
let cancelled = false;

parentPort.on('message', (m) => { if (m === 'cancel') cancelled = true; });

const progress = setInterval(() => {
  parentPort.postMessage({ type: 'progress', files, dirs: dirsCount, bytes, current });
}, 200);

function addExt(name, size) {
  const i = name.lastIndexOf('.');
  const e = i > 0 ? name.slice(i + 1).toLowerCase() : '';
  const c = extCat[e] || 'other';
  const s = ext[c] || (ext[c] = { size: 0, count: 0, exts: {} });
  s.size += size; s.count++;
  if (e && e.length <= 8) s.exts[e] = (s.exts[e] || 0) + size;
}

async function walk(dir, name, parent) {
  const node = { id: nodes.length, name, parent, size: 0, files: 0, own: 0, dirs: [], big: [] };
  nodes.push(node);
  dirsCount++;
  if (cancelled) return node;
  current = dir;
  let ents;
  try { ents = await lim(() => fsp.readdir(dir, { withFileTypes: true })); } catch { errors++; return node; }
  const subs = [];
  await Promise.all(ents.map(async (e) => {
    if (cancelled) return;
    const fp = path.join(dir, e.name);
    const k = await entryKind(e, fp, lim);
    if (k.kind === 'dir') { subs.push([fp, e.name]); return; }
    if (k.kind !== 'file') return;
    let st = k.st;
    if (!st) { try { st = await lim(() => fsp.lstat(fp)); } catch { errors++; return; } }
    const size = st.size;
    files++; bytes += size; node.files++;
    addExt(e.name, size);
    if (size >= bigFile) node.big.push({ name: e.name, size });
    else node.own += size;
    if (size >= largeFile) large.push({ path: fp, name: e.name, size, mtime: st.mtimeMs, atime: st.atimeMs });
  }));
  const children = await Promise.all(subs.map(([fp, n]) => walk(fp, n, node.id)));
  let size = node.own;
  for (const b of node.big) size += b.size;
  for (const c of children) { size += c.size; node.files += c.files; node.dirs.push(c.id); }
  node.size = size;
  return node;
}

(async () => {
  const t0 = Date.now();
  const top = await walk(root, root, -1);
  clearInterval(progress);
  large.sort((a, b) => b.size - a.size);
  parentPort.postMessage({
    type: 'done', cancelled, root, nodes, large: large.slice(0, 3000), ext,
    totals: { size: top.size, files, dirs: dirsCount, errors, ms: Date.now() - t0 },
  });
})();

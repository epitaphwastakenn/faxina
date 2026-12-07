'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');

const candidates = [
  process.env.FAXINA_RESOURCES && path.join(process.env.FAXINA_RESOURCES, 'fxscan.exe'),
  process.resourcesPath && path.join(process.resourcesPath, 'fxscan.exe'),
  path.join(__dirname, '..', 'native', 'fxscan.exe'),
].filter(Boolean);
const binary = candidates.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;

let server = null;
let nextId = 1;
const pending = new Map();

function getServer() {
  if (server) return server;
  const child = spawn(binary, ['serve'], { windowsHide: true });
  server = child;
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const f = line.split('\t');
    if (f[0] === 'S') {
      const p = pending.get(f[1]);
      if (!p) return;
      pending.delete(f[1]);
      p.resolve({ size: +f[2], files: +f[3], mtime: +f[4], exists: f[5] === '1', isFile: f[6] === '1' });
    } else if (f[0] === 'C') {
      const p = pending.get(f[1]);
      if (p) p.rows.push({ pid: +f[2], name: f[3], path: f[4], command: f.slice(5).join('\t') });
    } else if (f[0] === 'L' || f[0] === 'V') {
      const p = pending.get(f[1]);
      if (!p) return;
      pending.delete(f[1]);
      p.resolve(f[0] === 'L' ? (f[2] ? f[2].split('|').filter(Boolean) : []) : f[2] === '1');
    } else if (f[0] === 'M' || f[0] === 'B') {
      const p = pending.get(f[1]);
      if (!p) return;
      pending.delete(f[1]);
      if (f[0] === 'M') {
        p.resolve({ total: +f[2], avail: +f[3], cache: +f[4], commit: +f[5], commitLimit: +f[6], hasLists: f[7] === '1', standby: +f[8], modified: +f[9], free: +f[10] });
      } else {
        p.resolve({ trimmed: +f[2], failed: +f[3], standby: +f[4], modified: +f[5], cache: +f[6] });
      }
    } else if (f[0] === 'CEND') {
      const p = pending.get(f[1]);
      if (!p) return;
      pending.delete(f[1]);
      p.resolve(p.rows);
    }
  });
  const fail = (err) => {
    if (server === child) server = null;
    for (const [id, p] of pending) { pending.delete(id); p.reject(err || new Error('fxscan saiu')); }
  };
  child.on('error', fail);
  child.on('exit', () => fail());
  child.stdin.on('error', () => { });
  return child;
}

function request(cmd, arg, extra = {}) {
  return new Promise((resolve, reject) => {
    const id = String(nextId++);
    pending.set(id, { resolve, reject, ...extra });
    try { getServer().stdin.write(arg == null ? `${cmd}\t${id}\n` : `${cmd}\t${id}\t${arg}\n`, 'utf8'); } catch (err) { pending.delete(id); reject(err); }
  });
}

const sizeOf = (p) => request('size', p);
const cmdlines = () => request('cmd', null, { rows: [] });
const memStatus = () => request('mem', null);
const boost = (flags, exclude = []) => request('boost', `${flags || '-'}\t${exclude.join('|')}`);
const trimPid = (pid) => request('trim', String(pid));
const lockers = (p) => request('locks', p);
const spi = (what, ...values) => request('spi', `${what}\t${values.join('\t')}`);

function tree(root, onProgress) {
  const child = spawn(binary, ['tree', root], { windowsHide: true });
  const nodes = [];
  const bigs = [];
  const ext = {};
  const problems = [];
  let summary = null;
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const t = line.charCodeAt(0);
    const f = line.split('\t');
    if (t === 68) {
      nodes[+f[1]] = { id: +f[1], parent: +f[2], size: +f[3], files: +f[4], own: +f[5], name: f.slice(6).join('\t'), dirs: [], big: [] };
    } else if (t === 66) bigs.push({ parent: +f[1], size: +f[2], mtime: +f[3], atime: +f[4], name: f.slice(5).join('\t') });
    else if (t === 80) onProgress && onProgress({ files: +f[1], dirs: +f[2], bytes: +f[3], current: f.slice(4).join('\t') });
    else if (t === 69) ext[f[1]] = { size: +f[2], count: +f[3] };
    else if (t === 81) problems.push({ code: +f[1], path: f.slice(2).join('\t') });
    else if (t === 88) summary = { size: +f[1], files: +f[2], dirs: +f[3], errors: +f[4], ms: +f[5], cancelled: f[6] === '1' };
  });
  const promise = new Promise((resolve, reject) => {
    child.on('error', reject);
    rl.on('close', () => {
      if (!summary) return reject(new Error('A análise foi interrompida.'));
      for (const n of nodes) if (n && n.parent >= 0) nodes[n.parent].dirs.push(n.id);
      for (const b of bigs) nodes[b.parent].big.push({ name: b.name, size: b.size });
      resolve({ nodes, bigs, ext, summary, problems });
    });
  });
  return { promise, cancel: () => { try { child.stdin.write('cancel\n'); } catch { } } };
}

function stop() { if (server) { try { server.stdin.end(); server.kill(); } catch { } server = null; } }

module.exports = { binary, sizeOf, cmdlines, memStatus, boost, trimPid, lockers, spi, tree, stop };

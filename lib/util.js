'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const home = os.homedir();
const env = process.env;
const P = {
  home,
  APPDATA: env.APPDATA || path.join(home, 'AppData', 'Roaming'),
  LOCALAPPDATA: env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'),
  PROGRAMDATA: env.ProgramData || env.PROGRAMDATA || 'C:\\ProgramData',
  TEMP: env.TEMP || os.tmpdir(),
  WINDIR: env.windir || env.WINDIR || 'C:\\Windows',
  SYSTEMDRIVE: (env.SystemDrive || 'C:') + '\\',
  PROGRAMFILES: env.ProgramFiles || 'C:\\Program Files',
  PROGRAMFILES86: env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
};

function limiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || !queue.length) return;
    active++;
    const { fn, res, rej } = queue.shift();
    Promise.resolve().then(fn).then(res, rej).finally(() => { active--; next(); });
  };
  return (fn) => new Promise((res, rej) => { queue.push({ fn, res, rej }); next(); });
}

const ioLimit = limiter(48);

async function exists(p) {
  try { await fsp.access(p); return true; } catch { return false; }
}

async function entryKind(dirent, full, lim = ioLimit) {
  if (dirent.isDirectory()) return { kind: 'dir' };
  if (dirent.isFile()) return { kind: 'file' };
  if (dirent.isSymbolicLink()) {
    try {
      const st = await lim(() => fsp.lstat(full));
      if (st.isSymbolicLink()) return { kind: null };
      if (st.isDirectory()) return { kind: 'dir' };
      if (st.isFile()) return { kind: 'file', st };
    } catch { }
  }
  return { kind: null };
}

async function dirSize(p, lim = ioLimit) {
  const native = require('./native');
  if (native.binary) {
    try { return await native.sizeOf(p); } catch { }
  }
  return jsDirSize(p, lim);
}

async function jsDirSize(p, lim = ioLimit) {
  let size = 0, files = 0, newest = 0;
  let st;
  try { st = await lim(() => fsp.lstat(p)); } catch { return { size: 0, files: 0, exists: false, mtime: 0 }; }
  if (st.isSymbolicLink()) return { size: 0, files: 0, exists: true, mtime: st.mtimeMs };
  if (!st.isDirectory()) return { size: st.size, files: 1, exists: true, mtime: st.mtimeMs, isFile: true };
  newest = st.mtimeMs;
  async function walk(d) {
    let ents;
    try { ents = await lim(() => fsp.readdir(d, { withFileTypes: true })); } catch { return; }
    await Promise.all(ents.map(async (e) => {
      const fp = path.join(d, e.name);
      const k = await entryKind(e, fp, lim);
      if (k.kind === 'dir') return walk(fp);
      if (k.kind === 'file') {
        try {
          const s = k.st || await lim(() => fsp.lstat(fp));
          size += s.size; files++;
          if (s.mtimeMs > newest) newest = s.mtimeMs;
        } catch { }
      }
    }));
  }
  await walk(p);
  return { size, files, exists: true, mtime: newest };
}

async function childrenSizes(dir, { limit = 0 } = {}) {
  let ents;
  try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
  const out = await Promise.all(ents.map(async (e) => {
    const fp = path.join(dir, e.name);
    const k = await entryKind(e, fp);
    if (!k.kind) return null;
    const s = await dirSize(fp);
    return { path: fp, name: e.name, size: s.size, files: s.files, mtime: s.mtime, isDir: k.kind === 'dir' };
  }));
  const list = out.filter(Boolean).sort((a, b) => b.size - a.size);
  return limit ? list.slice(0, limit) : list;
}

function runPS(script, { timeout = 120000 } = {}) {
  const full = '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;$ProgressPreference="SilentlyContinue";' + script;
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', full],
      { maxBuffer: 128 * 1024 * 1024, windowsHide: true, timeout, encoding: 'utf8' },
      (err, stdout, stderr) => {
        if (err && !stdout) return reject(new Error(stderr || err.message));
        resolve(stdout);
      });
  });
}

async function runPSJson(script, opts) {
  const out = (await runPS(script, opts)).trim();
  if (!out) return [];
  const v = JSON.parse(out);
  return Array.isArray(v) ? v : [v];
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 60000, ...opts },
      (err, stdout, stderr) => resolve({ code: err ? (err.code ?? 1) : 0, stdout: stdout || '', stderr: stderr || '' }));
  });
}

let adminCache = null;
async function isAdmin() {
  if (adminCache !== null) return adminCache;
  const r = await run('fltmc.exe', []);
  adminCache = r.code === 0;
  return adminCache;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function fmtBytes(b) {
  if (!b || b < 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(4, Math.floor(Math.log(b) / Math.log(1024)));
  const v = b / 1024 ** i;
  return v.toLocaleString('pt-BR', { maximumFractionDigits: i === 0 || v >= 100 ? 0 : v >= 10 ? 1 : 2 }) + ' ' + u[i];
}

const monthsPt = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function sinceText(t, now = Date.now()) {
  const days = Math.floor((now - t) / 86400000);
  if (days < 1) return 'hoje';
  if (days < 2) return 'ontem';
  if (days < 45) return `há ${days} dias`;
  const months = Math.round(days / 30.4);
  if (months < 12) return `há ${months} ${months === 1 ? 'mês' : 'meses'}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return `há ${years} ${years === 1 ? 'ano' : 'anos'}${rest ? ` e ${rest} ${rest === 1 ? 'mês' : 'meses'}` : ''}`;
}

function monthYear(t) {
  const d = new Date(t);
  return `${monthsPt[d.getMonth()]} de ${d.getFullYear()}`;
}

module.exports = { P, home, limiter, ioLimit, exists, entryKind, dirSize, childrenSizes, runPS, runPSJson, run, isAdmin, norm, fmtBytes, sinceText, monthYear };

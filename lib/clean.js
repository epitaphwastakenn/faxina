'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { P, home, exists, dirSize, childrenSizes, entryKind, run, monthYear } = require('./util');

const dayMs = 86400000;
const j = (...a) => path.join(...a);

async function browserCachePaths() {
  const out = [];
  const chromium = [
    ['Chrome', j(P.LOCALAPPDATA, 'Google', 'Chrome', 'User Data')],
    ['Edge', j(P.LOCALAPPDATA, 'Microsoft', 'Edge', 'User Data')],
    ['Brave', j(P.LOCALAPPDATA, 'BraveSoftware', 'Brave-Browser', 'User Data')],
    ['Vivaldi', j(P.LOCALAPPDATA, 'Vivaldi', 'User Data')],
    ['Opera', j(P.APPDATA, 'Opera Software', 'Opera Stable')],
    ['Opera GX', j(P.APPDATA, 'Opera Software', 'Opera GX Stable')],
  ];
  const cacheDirs = ['Cache', 'Code Cache', 'GPUCache', j('Service Worker', 'CacheStorage'), 'DawnCache', 'GrShaderCache', 'ShaderCache'];
  for (const [label, base] of chromium) {
    if (!(await exists(base))) continue;
    let profiles = [base];
    try {
      const ents = await fsp.readdir(base, { withFileTypes: true });
      profiles = profiles.concat(ents.filter((e) => e.isDirectory() && (e.name === 'Default' || /^Profile \d+$/.test(e.name) || e.name === 'Guest Profile')).map((e) => j(base, e.name)));
    } catch { }
    for (const pr of profiles) for (const c of cacheDirs) out.push({ path: j(pr, c), label: `${label} — ${path.basename(pr) === path.basename(base) ? 'geral' : path.basename(pr)} — ${c}` });
  }
  const ff = j(P.LOCALAPPDATA, 'Mozilla', 'Firefox', 'Profiles');
  try {
    for (const e of await fsp.readdir(ff, { withFileTypes: true })) {
      if (e.isDirectory()) out.push({ path: j(ff, e.name, 'cache2'), label: `Firefox — ${e.name} — cache2` });
    }
  } catch { }
  return out;
}

let sidCache = null;
async function sids() {
  if (sidCache) return sidCache;
  const me = await run('whoami.exe', ['/user', '/fo', 'csv', '/nh']);
  const mine = ((me.stdout.match(/S-1-5-[\d-]+/i) || [])[0] || '').toUpperCase();
  const r = await run('reg.exe', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList', '/s', '/v', 'ProfileImagePath']);
  const users = new Map();
  let cur = null;
  for (const line of r.stdout.split(/\r?\n/)) {
    const k = line.match(/ProfileList\\(S-1-5-[\d-]+)\s*$/i);
    if (k) { cur = k[1].toUpperCase(); continue; }
    const v = line.match(/ProfileImagePath\s+REG_\w+\s+(.+)$/i);
    if (v && cur) users.set(cur, path.basename(v[1].trim()));
  }
  sidCache = { mine, users };
  return sidCache;
}

function binKind(sid, info) {
  if (info.mine && sid === info.mine) return 'mine';
  if (sid.startsWith('S-1-5-21-')) return info.users.has(sid) ? 'other' : 'orphan';
  return 'system';
}

async function recycleBins() {
  const info = await sids();
  const out = [];
  for (let c = 67; c <= 90; c++) {
    const drive = String.fromCharCode(c) + ':';
    const bin = drive + '\\$Recycle.Bin';
    let ents;
    try { ents = await fsp.readdir(bin, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      if (!/^s-1-5-[\d-]+$/i.test(e.name)) continue;
      const p = j(bin, e.name);
      const sid = e.name.toUpperCase();
      let mtime = 0;
      try { mtime = (await fsp.stat(p)).mtimeMs; } catch { }
      let readable = true;
      try { await fsp.readdir(p); } catch { readable = false; }
      out.push({ path: p, drive, sid, kind: binKind(sid, info), mtime, readable, user: info.users.get(sid) || '' });
    }
  }
  return out;
}

async function myBins() {
  return (await recycleBins()).filter((b) => b.kind === 'mine' && b.readable).map((b) => ({ path: b.path, label: `Lixeira ${b.drive}` }));
}

async function oldBins() {
  return (await recycleBins()).filter((b) => b.kind === 'orphan' || b.kind === 'system').map((b) => ({
    path: b.path, mtime: b.mtime, readable: b.readable,
    label: b.kind === 'system' ? `Lixeira do sistema em ${b.drive}` : `Lixeira antiga em ${b.drive}${b.mtime ? `, de ${monthYear(b.mtime)}` : ''}`
  }));
}

async function purgeBins(paths) {
  const info = await sids();
  let freed = 0;
  const failed = [];
  for (const p of [].concat(paths || [])) {
    const m = String(p).match(/^[a-z]:\\\$recycle\.bin\\(s-1-5-[\d-]+)$/i);
    const kind = m ? binKind(m[1].toUpperCase(), info) : null;
    if (kind !== 'orphan' && kind !== 'system') { failed.push({ path: p, error: 'Esta Lixeira pertence a um usuário deste PC' }); continue; }
    const before = await dirSize(p);
    try { await fsp.rm(p, { recursive: true, force: true, maxRetries: 2 }); } catch (e) { failed.push({ path: p, error: String(e.code || e.message) }); }
    const after = await dirSize(p);
    freed += Math.max(0, before.size - (after.exists ? after.size : 0));
    if (after.exists && after.size > 0 && !failed.some((f) => f.path === p)) failed.push({ path: p, error: 'Alguns arquivos não puderam ser apagados' });
  }
  return { freed, failed };
}

const safeDefs = [
  { id: 'user-temp', name: 'Arquivos temporários', desc: 'Pasta %TEMP%, com sobras que os apps deixam para trás', sources: async () => [{ path: P.TEMP, label: 'Temp do usuário' }], mode: 'contents', minAgeDays: 1 },
  { id: 'win-temp', name: 'Temporários do Windows', desc: 'C:\\Windows\\Temp', admin: true, sources: async () => [{ path: j(P.WINDIR, 'Temp'), label: 'Windows\\Temp' }], mode: 'contents', minAgeDays: 1 },
  { id: 'browser-cache', name: 'Cache dos navegadores', desc: 'Chrome, Edge, Brave, Opera, Vivaldi e Firefox. Logins e histórico ficam intactos', sources: browserCachePaths, mode: 'contents' },
  {
    id: 'app-cache', name: 'Cache de apps', desc: 'Discord, Spotify, Slack, Teams, VS Code, Steam (shaders)', mode: 'contents',
    sources: async () => [
      [j(P.APPDATA, 'discord', 'Cache'), 'Discord'], [j(P.APPDATA, 'discord', 'Code Cache'), 'Discord'],
      [j(P.LOCALAPPDATA, 'Spotify', 'Data'), 'Spotify'], [j(P.APPDATA, 'Slack', 'Cache'), 'Slack'],
      [j(P.APPDATA, 'Slack', 'Code Cache'), 'Slack'], [j(P.APPDATA, 'Microsoft', 'Teams', 'Cache'), 'Teams (clássico)'],
      [j(P.LOCALAPPDATA, 'Packages', 'MSTeams_8wekyb3d8bbwe', 'LocalCache'), 'Teams'],
      [j(P.APPDATA, 'Code', 'Cache'), 'VS Code'], [j(P.APPDATA, 'Code', 'CachedData'), 'VS Code'],
      [j(P.APPDATA, 'Code', 'CachedExtensionVSIXs'), 'VS Code'], [j(P.APPDATA, 'Code', 'Code Cache'), 'VS Code'],
      [j(P.PROGRAMFILES86, 'Steam', 'steamapps', 'shadercache'), 'Steam (shaders)'],
      [j(P.LOCALAPPDATA, 'NVIDIA', 'DXCache'), 'NVIDIA DXCache'], [j(P.LOCALAPPDATA, 'NVIDIA', 'GLCache'), 'NVIDIA GLCache'],
      [j(P.LOCALAPPDATA, 'AMD', 'DxCache'), 'AMD DxCache'], [j(P.LOCALAPPDATA, 'D3DSCache'), 'DirectX shader cache'],
    ].map(([p, label]) => ({ path: p, label })),
  },
  {
    id: 'dev-cache', name: 'Caches de desenvolvimento', desc: 'npm, Yarn, pip, NuGet (http), Gradle, Go build. São baixados de novo quando precisar', mode: 'contents',
    sources: async () => [
      [j(P.LOCALAPPDATA, 'npm-cache'), 'npm'], [j(P.LOCALAPPDATA, 'Yarn', 'Cache'), 'Yarn'],
      [j(P.LOCALAPPDATA, 'pip', 'Cache'), 'pip'], [j(P.LOCALAPPDATA, 'NuGet', 'v3-cache'), 'NuGet http'],
      [j(P.LOCALAPPDATA, 'NuGet', 'plugins-cache'), 'NuGet plugins'], [j(home, '.gradle', 'caches'), 'Gradle'],
      [j(P.LOCALAPPDATA, 'go-build'), 'Go build'], [j(P.LOCALAPPDATA, 'uv', 'cache'), 'uv (Python)'],
      [j(home, '.cache', 'pip'), 'pip'],
    ].map(([p, label]) => ({ path: p, label })),
  },
  {
    id: 'crash', name: 'Relatórios de erro e despejos', desc: 'Crash dumps e relatórios do Windows Error Reporting', mode: 'contents',
    sources: async () => [
      [j(P.LOCALAPPDATA, 'CrashDumps'), 'CrashDumps'], [j(P.LOCALAPPDATA, 'Microsoft', 'Windows', 'WER'), 'WER do usuário'],
      [j(P.PROGRAMDATA, 'Microsoft', 'Windows', 'WER', 'ReportArchive'), 'WER arquivo'],
      [j(P.PROGRAMDATA, 'Microsoft', 'Windows', 'WER', 'ReportQueue'), 'WER fila'],
      [j(P.WINDIR, 'Minidump'), 'Minidump'],
    ].map(([p, label]) => ({ path: p, label })),
    extra: async () => [j(P.WINDIR, 'MEMORY.DMP')],
  },
  { id: 'update-cache', name: 'Downloads do Windows Update', desc: 'Pacotes de atualização já instalados', admin: true, mode: 'contents', sources: async () => [{ path: j(P.WINDIR, 'SoftwareDistribution', 'Download'), label: 'SoftwareDistribution' }] },
  { id: 'delivery', name: 'Otimização de Entrega', desc: 'Cache de atualizações compartilhado', admin: true, mode: 'contents', sources: async () => [{ path: j(P.WINDIR, 'ServiceProfiles', 'NetworkService', 'AppData', 'Local', 'Microsoft', 'Windows', 'DeliveryOptimization', 'Cache'), label: 'DeliveryOptimization' }] },
  { id: 'recycle', name: 'Lixeira', desc: 'Itens que você já apagou e ainda estão na Lixeira', mode: 'recycle', sources: myBins },
  { id: 'old-recycle', name: 'Lixeiras antigas', desc: 'Sobraram de instalações anteriores do Windows. Não aparecem na sua Lixeira e só saem apagando a pasta', admin: true, mode: 'orphan-bins', sources: oldBins },
];

async function analyzeSafe(def) {
  const sources = await def.sources();
  const items = [];
  const now = Date.now();
  await Promise.all(sources.map(async (s) => {
    if (def.mode === 'orphan-bins') {
      if (!s.readable) { items.push({ path: s.path, label: s.label, size: 0, files: 0, mtime: s.mtime, unreadable: true }); return; }
      const d = await dirSize(s.path);
      items.push({ path: s.path, label: s.label, size: d.size, files: Math.floor(d.files / 2), mtime: s.mtime });
      return;
    }
    if (!(await exists(s.path))) return;
    if (def.mode === 'recycle') {
      const d = await dirSize(s.path);
      if (d.size > 0) items.push({ path: s.path, label: s.label, size: d.size, files: Math.floor(d.files / 2), action: 'none' });
      return;
    }
    const kids = await childrenSizes(s.path);
    const cut = def.minAgeDays ? now - def.minAgeDays * dayMs : Infinity;
    const usable = kids.filter((k) => k.mtime <= cut);
    const size = usable.reduce((a, k) => a + k.size, 0);
    const files = usable.reduce((a, k) => a + k.files, 0);
    if (size > 0) items.push({ path: s.path, label: s.label, size, files, children: usable.map((k) => ({ path: k.path, size: k.size })) });
  }));
  if (def.extra) {
    for (const f of await def.extra()) {
      const d = await dirSize(f);
      if (d.exists && d.size) items.push({ path: f, label: path.basename(f), size: d.size, files: 1, children: [{ path: f, size: d.size }] });
    }
  }
  items.sort((a, b) => b.size - a.size);
  return {
    id: def.id, group: 'safe', name: def.name, desc: def.desc, admin: !!def.admin,
    action: def.mode === 'recycle' ? 'empty-recycle' : def.mode === 'orphan-bins' ? 'purge-bins' : 'clean',
    size: items.reduce((a, i) => a + i.size, 0), files: items.reduce((a, i) => a + i.files, 0), items,
    unreadable: items.filter((i) => i.unreadable).length,
  };
}

async function listFiles(dir, depth = 3, out = []) {
  let ents;
  try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const fp = j(dir, e.name);
    const k = await entryKind(e, fp);
    if (k.kind === 'dir' && depth > 0) await listFiles(fp, depth - 1, out);
    else if (k.kind === 'file') {
      try { const st = k.st || await fsp.lstat(fp); out.push({ path: fp, name: e.name, size: st.size, mtime: st.mtimeMs }); } catch { }
    }
  }
  return out;
}

async function hashFile(p) {
  return new Promise((resolve) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(p).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', () => resolve(null));
  });
}

async function analyzeReview() {
  const downloads = j(home, 'Downloads');
  const userDirs = ['Desktop', 'Documents', 'Videos', 'Pictures', 'Music', 'Downloads'].map((d) => j(home, d));
  const now = Date.now();
  const taken = new Set();

  const dl = await listFiles(downloads, 2);

  const bySize = new Map();
  for (const f of dl) if (f.size > 1024 * 1024) (bySize.get(f.size) || bySize.set(f.size, []).get(f.size)).push(f);
  const dups = [];
  for (const group of bySize.values()) {
    if (group.length < 2 || group[0].size > 4 * 1024 ** 3) continue;
    const byHash = new Map();
    for (const f of group) {
      const h = await hashFile(f.path);
      if (h) (byHash.get(h) || byHash.set(h, []).get(h)).push(f);
    }
    for (const same of byHash.values()) {
      if (same.length < 2) continue;
      same.sort((a, b) => a.mtime - b.mtime);
      for (const f of same.slice(1)) { dups.push({ ...f, note: `cópia de ${same[0].name}` }); taken.add(f.path); }
    }
  }

  const installers = dl.filter((f) => !taken.has(f.path) && /\.(exe|msi|msix|msixbundle|appx|iso)$/i.test(f.name) && f.size > 5 * 1024 * 1024);
  installers.forEach((f) => taken.add(f.path));

  const old = dl.filter((f) => !taken.has(f.path) && f.mtime < now - 90 * dayMs && f.size > 1024 * 1024);
  old.forEach((f) => taken.add(f.path));

  const big = [];
  for (const d of userDirs) {
    for (const f of await listFiles(d, 4)) if (f.size >= 500 * 1024 * 1024 && !taken.has(f.path)) { big.push(f); taken.add(f.path); }
  }

  const mk = (id, name, desc, list) => {
    list.sort((a, b) => b.size - a.size);
    return {
      id, group: 'review', name, desc, action: 'clean',
      size: list.reduce((a, f) => a + f.size, 0), files: list.length,
      items: list.map((f) => ({ path: f.path, label: f.name, size: f.size, files: 1, mtime: f.mtime, note: f.note, children: [{ path: f.path, size: f.size }] })),
    };
  };
  const out = [
    mk('large', 'Arquivos grandes', 'Acima de 500 MB nas suas pastas pessoais', big),
    mk('old-downloads', 'Downloads antigos', 'Na pasta Downloads há mais de 90 dias', old),
    mk('dup-downloads', 'Downloads duplicados', 'Mesmo conteúdo baixado mais de uma vez', dups),
    mk('installers', 'Instaladores baixados', 'Arquivos .exe, .msi e .iso em Downloads', installers),
  ];
  const winOld = j(P.SYSTEMDRIVE, 'Windows.old');
  if (await exists(winOld)) {
    const d = await dirSize(winOld);
    out.push({ id: 'windows-old', group: 'review', name: 'Windows.old', desc: 'Instalação anterior do Windows. Remova pela Limpeza de Disco', action: 'cleanmgr', size: d.size, files: d.files, items: [{ path: winOld, label: 'Windows.old', size: d.size, files: d.files }] });
  }
  return out;
}

async function analyzeCare() {
  const out = [];
  const backups = [];
  for (const b of [j(P.APPDATA, 'Apple Computer', 'MobileSync', 'Backup'), j(home, 'Apple', 'MobileSync', 'Backup')]) {
    for (const k of await childrenSizes(b)) backups.push({ path: k.path, label: `Backup ${k.name.slice(0, 12)}…`, size: k.size, files: k.files, mtime: k.mtime, children: [{ path: k.path, size: k.size }] });
  }
  out.push({ id: 'ios-backup', group: 'care', name: 'Backups do iPhone e iPad', desc: 'Não podem ser recriados se o aparelho não existir mais', action: 'clean', size: backups.reduce((a, i) => a + i.size, 0), files: backups.length, items: backups });

  const vms = [];
  const statFile = async (f) => { try { const st = await fsp.stat(f); return st.isFile() ? st : null; } catch { return null; } };
  const pk = j(P.LOCALAPPDATA, 'Packages');
  let pkgs = [];
  try { pkgs = (await fsp.readdir(pk, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name); } catch { }
  const wsl = await Promise.all(pkgs.map(async (name) => {
    const f = j(pk, name, 'LocalState', 'ext4.vhdx');
    const st = await statFile(f);
    return st && { path: f, label: `WSL — ${name.split('_')[0]}`, size: st.size, files: 1, action: 'reveal' };
  }));
  vms.push(...wsl.filter(Boolean));
  for (const f of [j(P.LOCALAPPDATA, 'Docker', 'wsl', 'disk', 'docker_data.vhdx'), j(P.LOCALAPPDATA, 'Docker', 'wsl', 'data', 'ext4.vhdx'), j(P.LOCALAPPDATA, 'Docker', 'wsl', 'main', 'ext4.vhdx')]) {
    const st = await statFile(f);
    if (st) vms.push({ path: f, label: 'Docker Desktop', size: st.size, files: 1, action: 'reveal' });
  }
  for (const k of await childrenSizes(j(home, '.android', 'avd'))) if (k.isDir) vms.push({ path: k.path, label: `Emulador Android — ${k.name}`, size: k.size, files: k.files, action: 'reveal' });
  out.push({ id: 'vm-disks', group: 'care', name: 'Discos virtuais', desc: 'WSL, Docker e emuladores Android. Remova pelo próprio app (ex.: wsl --unregister)', action: 'reveal', size: vms.reduce((a, i) => a + i.size, 0), files: vms.length, items: vms });
  return out;
}

async function analyze(onPartial) {
  const results = [];
  const push = (r) => { results.push(r); onPartial && onPartial(r); };
  await Promise.all(safeDefs.map(async (d) => push(await analyzeSafe(d))));
  for (const r of await analyzeCare()) push(r);
  for (const r of await analyzeReview()) push(r);
  return results;
}

async function emptyRecycleBin() {
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Clear-RecycleBin -Force -ErrorAction SilentlyContinue']);
  return { ok: r.code === 0 };
}

module.exports = { analyze, emptyRecycleBin, purgeBins, safeDefs };

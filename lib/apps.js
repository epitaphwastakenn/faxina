'use strict';
const fsp = require('fs').promises;
const path = require('path');
const { P, home, runPS, runPSJson, run, dirSize, norm, exists, isAdmin } = require('./util');

const dayMs = 86400000;

let cache = null;

const driveOf = (...candidates) => {
  for (const c of candidates) {
    const m = String(c || '').replace(/"/g, '').trim().match(/^([a-z]):\\/i);
    if (m) return m[1].toUpperCase() + ':\\';
  }
  return '';
};

const isSteamGame = (a) => /steam:\/\/uninstall/i.test(a.uninstall) || /\\steamapps\\common\\/i.test(a.location);

async function list() {
  const script = `
$keys='HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
Get-ItemProperty $keys -ErrorAction SilentlyContinue |
 Where-Object { $_.DisplayName -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName -and $_.ReleaseType -notmatch 'Update|Hotfix' } |
 ForEach-Object { [pscustomobject]@{ name=$_.DisplayName; version=$_.DisplayVersion; publisher=$_.Publisher; date=$_.InstallDate; kb=$_.EstimatedSize; location=$_.InstallLocation; uninstall=$_.UninstallString; quiet=$_.QuietUninstallString; icon=$_.DisplayIcon; key=$_.PSChildName; hive=($_.PSPath -replace '^.*::','') } } |
 ConvertTo-Json -Compress -Depth 2`;
  const rows = await runPSJson(script);
  const seen = new Map();
  for (const r of rows) {
    const id = norm(r.name) + '|' + (r.version || '');
    if (seen.has(id)) continue;
    let loc = (r.location || '').replace(/"/g, '').trim().replace(/\\+$/, '');
    const icon = r.icon ? String(r.icon).replace(/"/g, '').split(',')[0] : '';
    if (!loc && icon && /\.exe$/i.test(icon) && !/\\(windows|system32)\\/i.test(icon)) loc = path.dirname(icon);
    let date = 0;
    if (/^\d{8}$/.test(r.date || '')) date = new Date(+r.date.slice(0, 4), +r.date.slice(4, 6) - 1, +r.date.slice(6, 8)).getTime();
    const size = (r.kb || 0) * 1024;
    seen.set(id, {
      id, name: r.name, version: r.version || '', publisher: r.publisher || '', date,
      size, totalSize: size, sizeEstimated: true, location: loc, uninstall: r.uninstall || '', quiet: r.quiet || '',
      icon, hive: r.hive, key: r.key || '', drive: driveOf(loc, icon, String(r.uninstall || '').replace(/^"/, '')),
      lastUsed: 0, lastUsedSource: ''
    });
  }
  const previous = cache ? new Map(cache.map((a) => [a.id, a])) : new Map();
  cache = [...seen.values()].map((a) => {
    const p = previous.get(a.id);
    return p && !p.sizeEstimated ? { ...a, size: p.size, totalSize: p.totalSize, sizeEstimated: false, ownSize: p.ownSize, nestedSize: p.nestedSize, nestedCount: p.nestedCount, nestedNames: p.nestedNames, launcher: p.launcher } : a;
  });
  applyNesting();
  await lastUsed().catch(() => {});
  cache.sort((a, b) => b.size - a.size);
  return cache;
}

function applyNesting() {
  const located = cache.filter((a) => a.location);
  const broad = /^[a-z]:(\\(windows|program files( \(x86\))?|programdata|users))?\\?$/i;
  for (const a of cache) {
    if (!a.location || broad.test(a.location)) continue;
    const base = a.location.toLowerCase() + '\\';
    const inside = located.filter((b) => b !== a && b.location.toLowerCase().startsWith(base));
    const games = /steam/i.test(a.name) && !isSteamGame(a) ? cache.filter(isSteamGame) : [];
    const nested = [...new Set([...inside, ...games])];
    if (!nested.length && !a.steamappsSize) continue;
    const insideSize = inside.reduce((s, b) => s + (b.totalSize || b.size || 0), 0);
    const nestedSize = Math.max(a.steamappsSize || 0, insideSize) + games.filter((g) => !inside.includes(g)).reduce((s, g) => s + (g.totalSize || g.size || 0), 0);
    const total = a.totalSize || a.size;
    a.ownSize = Math.max(0, total - Math.max(a.steamappsSize || 0, insideSize));
    a.nestedSize = nestedSize;
    a.nestedCount = nested.length;
    a.nestedNames = nested.sort((x, y) => (y.size || 0) - (x.size || 0)).slice(0, 8).map((b) => b.name);
    a.launcher = true;
    a.size = a.ownSize;
  }
}

async function measure(onUpdate) {
  if (!cache) await list();
  const sys = /^[a-z]:\\(windows|program files( \(x86\))?|programdata)\\?$/i;
  const queue = cache.filter((a) => a.location && !sys.test(a.location));
  await Promise.all(queue.map(async (a) => {
    if (!(await exists(a.location))) return;
    const d = await dirSize(a.location);
    if (d.size > 0) { a.totalSize = d.size; a.size = d.size; a.sizeEstimated = false; }
    if (/steam/i.test(a.name) && !isSteamGame(a) && (await exists(path.join(a.location, 'steamapps')))) {
      const s = await dirSize(path.join(a.location, 'steamapps'));
      a.steamappsSize = s.size;
    }
  }));
  applyNesting();
  for (const a of cache) if (!a.sizeEstimated || a.launcher) onUpdate && onUpdate({ id: a.id, size: a.size, totalSize: a.totalSize, ownSize: a.ownSize, nestedSize: a.nestedSize, nestedCount: a.nestedCount, nestedNames: a.nestedNames, launcher: !!a.launcher });
  await lastUsedFromData(onUpdate);
  return cache;
}

const knownFolders = {
  '{6D809377-6AF0-444B-8957-A3773F02200E}': P.PROGRAMFILES,
  '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}': P.PROGRAMFILES86,
  '{F38BF404-1D43-42F2-9305-67DE0B28FC23}': P.WINDIR,
  '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}': path.join(P.WINDIR, 'System32'),
  '{D65231B0-B2F1-4857-A4CE-A8E7C6EA7D27}': path.join(P.WINDIR, 'SysWOW64'),
  '{F1B32785-6FBA-4FCF-9D55-7B8E7F157091}': P.LOCALAPPDATA,
  '{3EB685DB-65F9-4CF6-A03A-E3EF65729F3D}': P.APPDATA,
  '{62AB5D82-FDC1-4DC3-A9DD-070D1D495D97}': P.PROGRAMDATA,
  '{374DE290-123F-4565-9164-39C4925E467B}': path.join(home, 'Downloads'),
  '{B4BFCC3A-DB2C-424C-B029-7FE99A87C641}': path.join(home, 'Desktop')
};

const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26));

async function userAssist() {
  const script = "$k='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist\\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\\Count'; $i=Get-Item $k -ErrorAction SilentlyContinue; if ($i) { $i.GetValueNames() | ForEach-Object { $v=$i.GetValue($_); if ($v -is [byte[]] -and $v.Length -ge 68) { [pscustomobject]@{ n=$_; t=[BitConverter]::ToInt64($v,60) } } } | ConvertTo-Json -Compress }";
  const rows = await runPSJson(script, { timeout: 30000 });
  const out = [];
  for (const r of rows) {
    if (!r.t || r.t <= 0) continue;
    let p = rot13(String(r.n));
    const g = p.match(/^\{[0-9A-F-]{36}\}/i);
    if (g && knownFolders[g[0].toUpperCase()]) p = knownFolders[g[0].toUpperCase()] + p.slice(g[0].length);
    const ms = Math.round(r.t / 10000 - 11644473600000);
    if (ms > 0 && /^[a-z]:\\/i.test(p)) out.push({ path: p.toLowerCase(), t: ms });
  }
  return out;
}

async function prefetch() {
  const dir = path.join(P.WINDIR, 'Prefetch');
  const out = new Map();
  let names = [];
  try { names = await fsp.readdir(dir); } catch { return out; }
  await Promise.all(names.filter((n) => /\.pf$/i.test(n)).map(async (n) => {
    try {
      const st = await fsp.stat(path.join(dir, n));
      const exe = n.replace(/-[0-9A-F]{8}\.pf$/i, '').toLowerCase();
      if ((out.get(exe) || 0) < st.mtimeMs) out.set(exe, st.mtimeMs);
    } catch { }
  }));
  return out;
}

async function exesIn(dir, depth = 1) {
  const out = [];
  let ents = [];
  try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (e.isFile() && /\.exe$/i.test(e.name) && !/unins|setup|update|crash|helper|install/i.test(e.name)) out.push(e.name.toLowerCase());
    else if (e.isDirectory() && depth > 0 && !/^(locales|resources|redist|_commonredist|uninstall)$/i.test(e.name)) out.push(...(await exesIn(path.join(dir, e.name), depth - 1)));
  }
  return out;
}

async function steamLastPlayed() {
  const steam = cache.find((a) => /^steam$/i.test(a.name.trim()) && a.location);
  const out = new Map();
  if (!steam) return out;
  const userdata = path.join(steam.location, 'userdata');
  let users = [];
  try { users = await fsp.readdir(userdata); } catch { return out; }
  for (const u of users) {
    let text = '';
    try { text = await fsp.readFile(path.join(userdata, u, 'config', 'localconfig.vdf'), 'utf8'); } catch { continue; }
    const re = /"LastPlayed"\s*"(\d+)"/g;
    let m;
    while ((m = re.exec(text))) {
      const before = text.slice(Math.max(0, m.index - 4000), m.index);
      const ids = [...before.matchAll(/"(\d{2,10})"\s*\{/g)];
      if (!ids.length) continue;
      const id = ids[ids.length - 1][1];
      const t = Number(m[1]) * 1000;
      if (t > (out.get(id) || 0)) out.set(id, t);
    }
  }
  return out;
}

async function lastUsed() {
  const ua = await userAssist().catch(() => []);
  const pf = (await isAdmin()) ? await prefetch() : new Map();
  const steam = await steamLastPlayed().catch(() => new Map());
  for (const a of cache) {
    let t = 0;
    let source = '';
    const sid = (a.key.match(/^Steam App (\d+)$/i) || [])[1];
    if (sid && steam.get(sid)) { t = steam.get(sid); source = 'steam'; }
    if (a.location) {
      const base = a.location.toLowerCase() + '\\';
      for (const u of ua) if (u.path.startsWith(base) && u.t > t) { t = u.t; source = 'userassist'; }
      if (pf.size) {
        for (const exe of await exesIn(a.location)) {
          const m = pf.get(exe);
          if (m && m > t) { t = m; source = 'prefetch'; }
        }
      }
    }
    a.lastUsed = t;
    a.lastUsedSource = source;
  }
}

async function lastUsedFromData(onUpdate) {
  const pending = cache.filter((a) => !a.lastUsed && !isSteamGame(a));
  let i = 0;
  const worker = async () => {
    while (i < pending.length) {
      const a = pending[i++];
      try {
        const folders = await related(a.id);
        const newest = Math.max(0, ...folders.map((f) => f.mtime || 0));
        if (newest > 0) {
          a.lastUsed = newest;
          a.lastUsedSource = 'data';
          onUpdate && onUpdate({ id: a.id, lastUsed: a.lastUsed, lastUsedSource: a.lastUsedSource });
        }
      } catch { }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

const getCache = () => cache;

const ignoredNames = new Set(['microsoft', 'packages', 'temp', 'windows', 'programs', 'comms', 'connecteddevicesplatform', 'crashdumps', 'd3dscache', 'virtualstore', 'publisher', 'history', 'microsoftedge', 'package cache', 'packagecache', 'ssh', 'nvidia', 'nvidiacorporation', 'intel', 'amd', 'apple', 'appleinc', 'applecomputer', 'google', 'mozilla', 'adobe', 'identities', 'squirreltemp', 'pip', 'npm', 'npmcache', 'nuget', 'mozillamaintenanceservice', 'regid1991060com.microsoft', 'ssl', 'usoshared', 'usoprivate', 'softwaredistribution', 'desktop', 'documents', 'downloads', 'pictures', 'music', 'videos', 'onedrive', 'favorites', 'links', 'contacts', 'searches', 'savedgames', '3dobjects', 'source', 'appdata', 'iconcache', 'peernet', 'placeholdertilelogofolder', 'electron', 'cache', 'config', 'local', 'roaming', 'locallow', 'node', 'yarn', 'gradle', 'cargo', 'rustup', 'vscode', 'code', 'docker', 'wsl']);

function matchers(app) {
  const words = [];
  const n = norm(app.name.replace(/\(.*?\)|\bv?\d+(\.\d+)*\b|x64|x86|64-bit|32-bit/gi, ''));
  if (n.length >= 3) words.push(n);
  const first = norm(app.name.split(/[\s\-–:]+/)[0]);
  if (first.length >= 4) words.push(first);
  if (app.location) { const b = norm(path.basename(app.location)); if (b.length >= 3) words.push(b); }
  return [...new Set(words)];
}

const dataRoots = () => [P.APPDATA, P.LOCALAPPDATA, path.join(P.LOCALAPPDATA, 'Programs'), P.PROGRAMDATA, path.join(home, 'AppData', 'LocalLow'), home];

async function related(appId) {
  const app = cache && cache.find((a) => a.id === appId);
  if (!app) return [];
  const ms = matchers(app);
  const pub = norm(app.publisher).replace(/(inc|llc|ltd|corporation|corp|gmbh|software|technologies|co)$/g, '');
  const out = [];
  const consider = async (dir, depthPub) => {
    let ents;
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (!e.isDirectory()) continue;
      const nn = norm(e.name);
      if (!nn || ignoredNames.has(nn)) continue;
      const fp = path.join(dir, e.name);
      if (app.location && fp.toLowerCase() === app.location.toLowerCase().replace(/\\$/, '')) continue;
      if (ms.some((m) => nn === m || (nn.length >= 4 && (m.includes(nn) || nn.includes(m))))) out.push(fp);
      else if (depthPub && pub.length >= 3 && (nn === pub || nn.startsWith(pub))) await consider(fp, false);
    }
  };
  for (const r of dataRoots()) await consider(r, true);
  const sized = await Promise.all([...new Set(out)].map(async (p) => ({ path: p, ...(await dirSize(p)) })));
  return sized.filter((s) => s.size > 0).sort((a, b) => b.size - a.size);
}

async function leftovers() {
  if (!cache) await list();
  const keys = [];
  for (const a of cache) { keys.push(...matchers(a)); const p = norm(a.publisher); if (p.length >= 3) keys.push(p); }
  const keySet = new Set(keys);
  const owned = (nn) => keySet.has(nn) || keys.some((k) => k.length >= 4 && nn.length >= 4 && (k.includes(nn) || nn.includes(k)));
  const now = Date.now();
  const cands = [];
  for (const r of [P.APPDATA, P.LOCALAPPDATA, P.PROGRAMDATA, path.join(home, 'AppData', 'LocalLow')]) {
    let ents;
    try { ents = await fsp.readdir(r, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      if (!e.isDirectory()) continue;
      const nn = norm(e.name);
      if (!nn || ignoredNames.has(nn) || nn.startsWith('microsoft') || nn.startsWith('windows') || /^\{?[0-9a-f-]{20,}\}?$/i.test(e.name) || owned(nn)) continue;
      cands.push(path.join(r, e.name));
    }
  }
  const sized = await Promise.all(cands.map(async (p) => ({ path: p, name: path.basename(p), ...(await dirSize(p)) })));
  return sized.filter((s) => s.size > 5 * 1024 * 1024 && s.mtime < now - 60 * dayMs).sort((a, b) => b.size - a.size).slice(0, 40);
}

function splitCommand(cmd) {
  cmd = cmd.trim();
  if (cmd.startsWith('"')) {
    const end = cmd.indexOf('"', 1);
    return [cmd.slice(1, end), cmd.slice(end + 1).trim()];
  }
  const m = cmd.match(/^(.*?\.exe)\s*(.*)$/i);
  return m ? [m[1], m[2]] : [cmd, ''];
}

async function uninstall(appId) {
  const app = cache && cache.find((a) => a.id === appId);
  if (!app || !app.uninstall) return { ok: false, error: 'Desinstalador não encontrado.' };
  let [file, args] = splitCommand(app.uninstall);
  if (/msiexec/i.test(file)) args = args.replace(/\/I\s*\{/i, '/X{');
  const q = (s) => "'" + s.replace(/'/g, "''") + "'";
  const ps = `Start-Process -FilePath ${q(file)}${args ? ' -ArgumentList ' + q(args) : ''} -Wait`;
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 0 });
  return { ok: r.code === 0, error: r.code ? (r.stderr || 'O desinstalador foi cancelado ou falhou.') : null };
}

module.exports = { list, measure, related, leftovers, uninstall, getCache, driveOf };

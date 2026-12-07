'use strict';
const { runPSJson, runPS, isAdmin, dirSize } = require('./util');
const native = require('./native');

const corruptCodes = new Set([23, 483, 1117, 1392, 1393, 6008]);
const lockedCodes = new Set([32, 33]);
const deniedCodes = new Set([5, 1920]);
const benign = [/\\system volume information$/i, /\\\$recycle\.bin\\s-1-5-[\d-]+$/i, /\\config\.msi$/i, /\\windows\\csc$/i, /\\programdata\\microsoft\\windows\\wer\\/i, /\\windows\\system32\\logfiles\\wmi\\rtbackup$/i, /\\windows\\(serviceprofiles|system32\\config|minidump|appcompat\\programs|ModemLogs)/i, /\\appdata\\local\\microsoft\\windows\\inetcache\\/i];

const messages = {
  corrupt: (c) => `A estrutura desta pasta está danificada no disco (erro ${c}). Nem o Windows consegue abri-la; é preciso verificar e reparar o disco.`,
  locked: () => 'Está em uso por outro programa neste momento.',
  denied: () => 'Acesso negado: pertence ao sistema ou a outro usuário.',
  other: (c) => `O Windows não conseguiu ler este item (erro ${c}).`
};

const kindOf = (code) => (corruptCodes.has(code) ? 'corrupt' : lockedCodes.has(code) ? 'locked' : deniedCodes.has(code) ? 'denied' : 'other');

let scan = { at: 0, root: null, items: [] };
let failures = [];

function recordScan(root, list) {
  scan = { at: Date.now(), root, items: list.map((p) => ({ path: p.path, code: p.code })) };
}

async function recordFailures(list) {
  const now = Date.now();
  const enriched = [];
  for (const f of list.slice(0, 30)) {
    let lockedBy = [];
    try { lockedBy = await native.lockers(f.path); } catch { }
    const code = /EBUSY|EPERM|in use|em uso/i.test(f.error || '') ? 32 : /EACCES|denied|negado/i.test(f.error || '') ? 5 : 0;
    enriched.push({ path: f.path, at: now, code, error: f.error, lockedBy });
  }
  const keep = failures.filter((f) => !enriched.some((e) => e.path === f.path));
  failures = [...enriched, ...keep].slice(0, 200);
  return enriched;
}

async function volumes() {
  try {
    const rows = await runPSJson("Get-Volume -ErrorAction Stop | Where-Object DriveLetter | ForEach-Object { [pscustomobject]@{ drive=\"$($_.DriveLetter):\\\"; health=\"$($_.HealthStatus)\"; status=\"$($_.OperationalStatus)\"; fs=\"$($_.FileSystemType)\" } } | ConvertTo-Json -Compress", { timeout: 30000 });
    return rows.map((r) => ({ drive: r.drive, health: r.health || 'Unknown', status: r.status, fs: r.fs }));
  } catch {
    return [];
  }
}

async function get() {
  const admin = await isAdmin();
  const files = [];
  for (const it of scan.items) {
    const kind = kindOf(it.code);
    files.push({ path: it.path, kind, code: it.code, message: messages[kind](it.code), source: 'scan', benign: kind === 'denied' && benign.some((re) => re.test(it.path)) });
  }
  for (const f of failures) {
    const kind = f.lockedBy && f.lockedBy.length ? 'locked' : f.code ? kindOf(f.code) : 'other';
    const msg = kind === 'locked' && f.lockedBy.length ? `Está em uso por ${f.lockedBy.join(', ')}. Feche ${f.lockedBy.length > 1 ? 'esses programas' : 'o programa'} e tente de novo.` : f.error || messages[kind](f.code);
    files.push({ path: f.path, kind, code: f.code, message: msg, lockedBy: f.lockedBy, source: 'clean', at: f.at });
  }
  const order = { corrupt: 0, locked: 1, other: 2, denied: 3 };
  files.sort((a, b) => order[a.kind] - order[b.kind] || (a.benign ? 1 : 0) - (b.benign ? 1 : 0));
  return { admin, volumes: await volumes(), files, scannedAt: scan.at, scanRoot: scan.root };
}

async function scanVolume(drive) {
  if (!(await isAdmin())) return { ok: false, message: 'Requer o modo administrador.' };
  const letter = String(drive || 'C').replace(/[^a-z]/gi, '').slice(0, 1).toUpperCase();
  try {
    const out = (await runPS(`Repair-Volume -DriveLetter ${letter} -Scan -ErrorAction Stop`, { timeout: 30 * 60 * 1000 })).trim();
    const result = out.split(/\r?\n/).pop() || 'Unknown';
    const msg = /NoErrorsFound/i.test(result) ? `Nenhum erro encontrado em ${letter}:.` : /ErrorsFound|SpotFix|Offline/i.test(result) ? `Foram encontrados erros em ${letter}:. Agende a verificação para repará-los ao reiniciar.` : result;
    return { ok: true, result, message: msg };
  } catch (err) {
    return { ok: false, message: String(err.message || err).trim() };
  }
}

async function scheduleChkdsk(drive) {
  if (!(await isAdmin())) return { ok: false, message: 'Requer o modo administrador.' };
  const letter = String(drive || 'C').replace(/[^a-z]/gi, '').slice(0, 1).toUpperCase();
  try {
    const out = (await runPS(`Repair-Volume -DriveLetter ${letter} -OfflineScanAndFix -ErrorAction Stop`, { timeout: 10 * 60 * 1000 })).trim();
    return { ok: true, result: out, message: `A verificação de ${letter}: vai rodar na próxima vez que o Windows reiniciar.` };
  } catch (err) {
    return { ok: false, message: String(err.message || err).trim() };
  }
}

async function locks(p) {
  try { return await native.lockers(p); } catch { return []; }
}

module.exports = { recordScan, recordFailures, get, scanVolume, scheduleChkdsk, locks, dirSize };

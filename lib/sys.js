'use strict';
const si = () => require('systeminformation');
const fsp = require('fs').promises;
const { spawn } = require('child_process');
const ai = require('./ai');
const native = require('./native');
const { run } = require('./util');

const cores = require('os').cpus().length || 1;

let sampler = null;
let snapshot = [];
let totals = null;
let lastPoll = 0;
let idleTimer = null;
function startSampler() {
  if (sampler || !native.binary) return;
  sampler = spawn(native.binary, ['procs', '2000'], { windowsHide: true });
  let buf = '';
  sampler.stdout.setEncoding('utf8');
  sampler.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('END\n')) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 4);
      const lines = block.split('\n');
      const s = lines.find((l) => l.startsWith('S\t'));
      if (s) {
        const f = s.split('\t');
        totals = { cpu: +f[1], memTotal: +f[2], memAvail: +f[3], rx: +f[4], tx: +f[5], hasBat: f[6] === '1', batPct: +f[7], ac: f[8] === '1', charging: f[9] === '1', life: +f[10] };
      }
      snapshot = lines.filter((l) => l.startsWith('R\t')).map((l) => {
        const f = l.split('\t');
        return { pid: +f[1], cpu: +f[2], mem: +f[3], name: f[4], path: f.slice(5).join('\t') };
      });
    }
  });
  sampler.on('exit', () => { sampler = null; });
}

let wmi = { at: 0, list: [] };
let wmiBusy = null;
function wmiProcesses() {
  if (Date.now() - wmi.at < 15000) return Promise.resolve(wmi.list);
  if (!wmiBusy) {
    const get = native.binary
      ? native.cmdlines()
      : si().processes().then((r) => r.list.map((p) => ({ pid: p.pid, name: p.name, path: p.path, command: `${p.command || ''} ${p.params || ''}`, memRss: p.memRss })));
    wmiBusy = get.then((list) => { wmi = { at: Date.now(), list }; wmiBusy = null; return list; })
      .catch(() => { wmiBusy = null; return wmi.list; });
  }
  return wmiBusy;
}

function touchSampler() {
  lastPoll = Date.now();
  startSampler();
  if (!idleTimer) {
    idleTimer = setInterval(() => {
      if (Date.now() - lastPoll > 15000) { stop(); clearInterval(idleTimer); idleTimer = null; }
    }, 5000);
  }
}

async function processes() {
  touchSampler();
  for (let i = 0; i < 20 && sampler && !snapshot.length; i++) await new Promise((r) => setTimeout(r, 100));
  if (snapshot.length) return snapshot;
  const list = await wmiProcesses();
  return list.map((p) => ({ pid: p.pid, cpu: 0, mem: (p.memRss || 0) * 1024, name: (p.name || '').replace(/\.exe$/i, ''), path: p.path || '' }));
}

function group(list, keyFn) {
  const g = new Map();
  for (const p of list) {
    const key = keyFn(p);
    if (!key) continue;
    const e = g.get(key) || { name: key, count: 0, cpu: 0, mem: 0, pids: [], path: p.path };
    e.count++; e.cpu += p.cpu || 0; e.mem += p.mem || 0; e.pids.push(p.pid);
    if (!e.path && p.path) e.path = p.path;
    g.set(key, e);
  }
  return [...g.values()];
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);

async function drives() {
  const letters = [];
  for (let c = 67; c <= 90; c++) letters.push(String.fromCharCode(c) + ':\\');
  const res = await Promise.all(letters.map(async (m) => {
    const s = await withTimeout(fsp.statfs(m).catch(() => null), 6000);
    if (!s || !s.blocks) return null;
    const size = s.blocks * s.bsize, free = s.bavail * s.bsize;
    return { mount: m, size, used: size - free, free };
  }));
  driveCache = { at: Date.now(), list: res.filter(Boolean) };
  return driveCache.list;
}

let driveCache = { at: 0, list: [] };
async function cachedDrives() {
  if (!driveCache.list.length) return drives();
  if (Date.now() - driveCache.at > 10000) drives().catch(() => {});
  return driveCache.list;
}

async function systemTotals() {
  if (totals) return totals;
  if (native.binary) {
    const os = require('os');
    return { cpu: 0, memTotal: os.totalmem(), memAvail: os.freemem(), rx: 0, tx: 0, hasBat: false };
  }
  const S = si();
  const [load, mem, net, bat] = await Promise.all([S.currentLoad(), S.mem(), S.networkStats('*').catch(() => []), S.battery().catch(() => ({}))]);
  return {
    cpu: load.currentLoad, memTotal: mem.total, memAvail: mem.available,
    rx: net.reduce((a, n) => a + (n.rx_sec > 0 ? n.rx_sec : 0), 0), tx: net.reduce((a, n) => a + (n.tx_sec > 0 ? n.tx_sec : 0), 0),
    hasBat: !!bat.hasBattery, batPct: bat.percent, ac: bat.acConnected, charging: bat.isCharging, life: (bat.timeRemaining || 0) * 60,
  };
}

async function monitor() {
  const [list, ds] = await Promise.all([processes(), cachedDrives()]);
  const t = await systemTotals();
  const sysDrive = ((process.env.SystemDrive || 'C:') + '\\').toUpperCase();
  const d = ds.find((x) => x.mount.toUpperCase() === sysDrive) || ds[0] || null;
  const procs = group(list.filter((p) => p.pid > 0), (p) => p.name || null);
  return {
    cpu: t.cpu, cores,
    mem: { total: t.memTotal, used: t.memTotal - t.memAvail, available: t.memAvail },
    disk: d,
    net: { rx: t.rx, tx: t.tx },
    battery: t.hasBat ? { percent: t.batPct, charging: t.charging, ac: t.ac, remaining: t.life > 0 ? t.life / 60 : -1 } : null,
    uptime: require('os').uptime(),
    procCount: list.length,
    topCpu: procs.slice().sort((a, b) => b.cpu - a.cpu).slice(0, 14),
    topMem: procs.slice().sort((a, b) => b.mem - a.mem).slice(0, 14),
  };
}

async function aiRuntime() {
  const [wmiList, ports, snap] = await Promise.all([wmiProcesses(), ai.listeningPorts(), processes()]);
  const live = new Map(snap.map((p) => [p.pid, p]));
  const merged = wmiList.map((p) => {
    const s = live.get(p.pid);
    return { pid: p.pid, name: p.name, path: p.path, command: p.command, cpu: s ? s.cpu : 0, mem: s ? s.mem : (p.memRss || 0) * 1024 };
  });
  const running = group(merged, ai.classify).sort((a, b) => b.mem - a.mem);
  const aiPids = new Map();
  for (const r of running) for (const pid of r.pids) aiPids.set(pid, r.name);
  const byPid = new Map(merged.map((p) => [p.pid, p]));
  const skip = /^(system|svchost|lsass|wininit|services|spoolsv|System Idle Process|Idle)(\.exe)?$/i;
  const servers = ports.map((p) => {
    const proc = byPid.get(p.pid) || live.get(p.pid);
    const pname = proc ? String(proc.name).replace(/\.exe$/i, '') : `PID ${p.pid}`;
    return { ...p, process: pname, ai: aiPids.get(p.pid) || null, known: ai.knownPorts[p.port] || null, path: proc ? proc.path : '' };
  }).filter((s) => !skip.test(s.process) && s.pid > 4)
    .sort((a, b) => (!!b.ai - !!a.ai) || (!!b.known - !!a.known) || a.port - b.port);
  return { running, servers };
}

async function killPid(pid) {
  const r = await run('taskkill.exe', ['/PID', String(pid), '/T', '/F']);
  return { ok: r.code === 0, error: r.code ? (r.stderr || r.stdout).trim() : null };
}

function stop() {
  if (sampler) { try { sampler.kill(); } catch { } }
  sampler = null; snapshot = []; totals = null;
}

function shutdown() { stop(); native.stop(); }

module.exports = { monitor, aiRuntime, drives, killPid, stop, shutdown, processes };

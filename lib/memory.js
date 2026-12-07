'use strict';
const os = require('os');
const native = require('./native');

const defaults = {
  trim: true,
  protectFg: true,
  standby: true,
  modified: false,
  fileCache: false,
  autoEnabled: false,
  threshold: 85,
  intervalMin: 0,
  exclude: [],
};
const cooldown = 90 * 1000;

let cfg = { ...defaults };
let emit = () => {};
let busy = null;
let lastRun = 0;
let intervalBase = Date.now();
let timer = null;
const history = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function status() {
  if (native.binary) {
    try { return await native.memStatus(); } catch { }
  }
  return { total: os.totalmem(), avail: os.freemem(), cache: 0, commit: 0, commitLimit: 0, hasLists: false, standby: 0, modified: 0, free: 0 };
}

function flagsFor(o) {
  return (o.trim ? 't' : '') + (o.protectFg ? 'f' : '') + (o.modified ? 'm' : '') + (o.fileCache ? 'c' : '') + (o.standby ? 's' : '');
}

async function optimize(opts = cfg, reason = 'manual') {
  if (busy) return busy;
  if (!native.binary) throw new Error('Otimização de memória indisponível (fxscan.exe não encontrado).');
  busy = (async () => {
    const before = await status();
    const r = await native.boost(flagsFor(opts), opts.exclude || []);
    await sleep(1200);
    const after = await status();
    lastRun = Date.now();
    intervalBase = lastRun;
    const entry = {
      at: lastRun, reason,
      usedBefore: before.total - before.avail, usedAfter: after.total - after.avail, total: after.total,
      freed: Math.max(0, after.avail - before.avail),
      freeGain: before.hasLists && after.hasLists ? Math.max(0, after.free - before.free) : null,
      trimmed: r.trimmed, failed: r.failed, standby: r.standby, modified: r.modified, cache: r.cache,
    };
    history.unshift(entry);
    history.length = Math.min(history.length, 30);
    emit('mem:optimized', entry);
    return entry;
  })();
  try { return await busy; } finally { busy = null; }
}

async function tick() {
  if (!cfg.autoEnabled || busy) return;
  const now = Date.now();
  if (now - lastRun < cooldown) return;
  const usedPct = (1 - os.freemem() / os.totalmem()) * 100;
  let reason = null;
  if (usedPct >= cfg.threshold) reason = 'auto-limite';
  else if (cfg.intervalMin > 0 && now - intervalBase >= cfg.intervalMin * 60000) reason = 'auto-intervalo';
  if (reason) optimize(cfg, reason).catch(() => {});
}

function configure(next, emitter) {
  if (emitter) emit = emitter;
  const wasAuto = cfg.autoEnabled;
  cfg = { ...defaults, ...cfg, ...(next || {}) };
  if (cfg.autoEnabled && !wasAuto) intervalBase = Date.now();
  if (!timer) timer = setInterval(tick, 5000);
  return cfg;
}

module.exports = { defaults, status, optimize, configure, trimPid: (pid) => native.trimPid(pid), history: () => history };

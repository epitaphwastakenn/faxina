'use strict';
const fsp = require('fs').promises;
const { exists, childrenSizes, dirSize, isAdmin, fmtBytes } = require('./util');
const store = require('./store');
const history = require('./history');

const cfgFile = 'autoclean.json';
const logFile = 'autoclean-log.json';
const day = 86400000;
const defaults = { enabled: false, everyDays: 7, unusedDays: 7, skipRunning: true, categories: ['user-temp', 'browser-cache', 'app-cache', 'crash', 'dev-cache'], lastRun: 0 };

const processesOf = {
  Chrome: ['chrome'], Edge: ['msedge'], Brave: ['brave'], Vivaldi: ['vivaldi'], Opera: ['opera'], 'Opera GX': ['opera'], Firefox: ['firefox'],
  Discord: ['discord'], Spotify: ['spotify'], Slack: ['slack'], 'Teams (clássico)': ['teams'], Teams: ['ms-teams', 'msteams'], 'VS Code': ['code'],
  'Steam (shaders)': ['steam', 'steamwebhelper'], npm: ['node'], Yarn: ['node'], pip: ['python', 'pythonw'], 'uv (Python)': ['uv', 'python'],
  Gradle: ['java', 'javaw', 'studio64'], 'Go build': ['go'], 'NuGet http': ['dotnet', 'devenv', 'msbuild'], 'NuGet plugins': ['dotnet', 'devenv', 'msbuild']
};

let emit = () => {};
let running = null;
let timer = null;
let processNames = async () => new Set();

const config = () => ({ ...defaults, ...store.read(cfgFile, {}) });

function withNext(c) {
  return { ...c, nextRun: c.enabled ? (c.lastRun ? c.lastRun + c.everyDays * day : Date.now()) : null };
}

function configure(patch) {
  const next = { ...config(), ...(patch || {}) };
  next.everyDays = Math.max(1, Math.min(90, Number(next.everyDays) || 7));
  next.unusedDays = Math.max(0, Math.min(365, Number(next.unusedDays) || 0));
  store.write(cfgFile, next);
  return withNext(next);
}

const appKey = (label) => String(label || '').split(' — ')[0].trim();

async function run(reason = 'manual') {
  if (running) return running;
  running = (async () => {
    const cfg = config();
    const { safeDefs } = require('./clean');
    const admin = await isAdmin();
    const procs = cfg.skipRunning ? await processNames().catch(() => new Set()) : new Set();
    const now = Date.now();
    const cleaned = new Map();
    const skipped = new Map();
    const skip = (name, why) => { if (!skipped.has(name)) skipped.set(name, why); };
    for (const id of cfg.categories) {
      const def = safeDefs.find((d) => d.id === id);
      if (!def || def.mode === 'recycle') continue;
      if (def.admin && !admin) { skip(def.name, 'requer o modo administrador'); continue; }
      let sources = [];
      try { sources = await def.sources(); } catch { continue; }
      for (const s of sources) {
        if (!(await exists(s.path))) continue;
        const name = id === 'user-temp' ? 'Arquivos temporários' : id === 'crash' ? 'Relatórios de erro' : appKey(s.label);
        const exe = processesOf[name] || [];
        if (exe.some((e) => procs.has(e))) { skip(name, 'está aberto agora'); continue; }
        const kids = await childrenSizes(s.path);
        if (!kids.length) continue;
        let targets = kids;
        if (id === 'user-temp' || id === 'win-temp') {
          const cut = now - Math.max(1, cfg.unusedDays) * day;
          targets = kids.filter((k) => k.mtime < cut);
        } else if (cfg.unusedDays > 0) {
          const newest = Math.max(...kids.map((k) => k.mtime));
          if (newest > now - cfg.unusedDays * day) { skip(name, `foi usado nos últimos ${cfg.unusedDays} dias`); continue; }
        }
        let freed = 0;
        for (const k of targets) {
          try {
            await fsp.rm(k.path, { recursive: true, force: true, maxRetries: 1 });
            const left = await dirSize(k.path);
            freed += Math.max(0, k.size - (left.exists ? left.size : 0));
          } catch { }
        }
        if (freed > 0) cleaned.set(name, (cleaned.get(name) || 0) + freed);
      }
    }
    const report = {
      at: Date.now(), reason,
      freed: [...cleaned.values()].reduce((a, b) => a + b, 0),
      cleaned: [...cleaned.entries()].map(([name, size]) => ({ name, size })).sort((a, b) => b.size - a.size),
      skipped: [...skipped.entries()].map(([name, why]) => ({ name, reason: why }))
    };
    store.write(cfgFile, { ...cfg, lastRun: report.at });
    const log = store.read(logFile, []);
    log.unshift(report);
    store.write(logFile, log.slice(0, 50));
    if (report.freed > 0) history.addEvent({ type: 'autoclean', text: `A limpeza automática liberou ${fmtBytes(report.freed)}`, delta: -report.freed });
    emit('autoclean:done', report);
    return report;
  })();
  try { return await running; } finally { running = null; }
}

function start(emitter, names) {
  emit = emitter;
  if (names) processNames = names;
  if (timer) return;
  const tick = () => {
    const c = config();
    if (c.enabled && Date.now() - (c.lastRun || 0) >= c.everyDays * day) run('agendada').catch(() => {});
  };
  setTimeout(tick, 3 * 60 * 1000);
  timer = setInterval(tick, 30 * 60 * 1000);
}

module.exports = { configure, run, start, log: () => store.read(logFile, []), get: () => withNext(config()) };

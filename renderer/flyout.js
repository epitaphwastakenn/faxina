'use strict';

const fly = document.getElementById('fly');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const nfx = (v, d = 0) => (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
function fmtx(b) {
  if (!b || b < 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(4, Math.floor(Math.log(b) / Math.log(1024)));
  const v = b / 1024 ** i;
  return nfx(v, i === 0 || v >= 100 ? 0 : v >= 10 ? 1 : 2) + ' ' + u[i];
}
const pctx = (a, b) => (b ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
const gbx = (b) => nfx(b / 1024 ** 3, 1);
const escx = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const loadTone = (p) => (p > 90 ? 'var(--bad)' : p > 75 ? 'var(--warn)' : 'var(--accent)');
const waterTone = (p) => (p > 90 ? 'var(--bad)' : p > 78 ? 'var(--warn)' : 'var(--info)');
async function callx(name, ...a) { if (!window.api || typeof api[name] !== 'function') throw new Error('Indisponível'); return api[name](...a); }

const fs = { mon: null, mem: null, recycle: null, boost: null, busy: {}, confirm: {}, done: {}, info: null };
let confirmTimer = 0;

function build() {
  fly.innerHTML = `<header class="fly-h"><span class="fly-brand">${brandMark(28)}<b>Faxina</b></span><span class="sp"></span>
      <button class="fly-ic" data-act="openMain" title="Abrir o Faxina">${ic('external', 16)}</button></header>
    <section class="fly-ram"><div class="ftank" id="ftank"><svg viewBox="0 0 104 104" width="104" height="104"><path class="wb" fill="currentColor" opacity=".35"/><path class="wf" fill="currentColor" opacity=".85"/><g class="bb"></g></svg><div class="ftank-c" id="ftankC">—</div></div>
      <div class="fly-ram-t"><div class="over">Memória</div><div class="fly-big num" id="ramBig">—</div><span class="chip" id="ramMood">…</span></div></section>
    <section class="fly-metrics">
      <div class="fly-metric">${ic('cpu', 15)}<span>CPU</span><span class="bar"><i id="cpuBar"></i></span><b class="num" id="cpuVal">—</b></div>
      <div class="fly-metric">${ic('drive', 15)}<span id="diskLbl">Disco</span><span class="bar"><i id="diskBar"></i></span><b class="num" id="diskVal">—</b></div>
      <div class="fly-net">${ic('arrowDown', 13)}<span id="rxVal">—</span>${ic('arrowUp', 13)}<span id="txVal">—</span></div>
    </section>
    <section class="fly-actions" id="flyActs"></section>
    <footer class="fly-f"><button class="btn primary grow" data-act="openMain">Abrir Faxina</button><button class="btn ghost" data-act="quit" title="Fechar o Faxina de vez">${ic('power', 15)}Sair</button></footer>`;
}

const wave = { level: null, from: 0, target: 0, t0: 0, phase: 0, raf: 0, last: 0, bubbles: [], p: 0 };
function wavePath(w, level, amp, phase, len) {
  const base = w * (1 - level);
  let d = `M0,${w}L0,${(base + Math.sin(phase) * amp).toFixed(2)}`;
  for (let x = 4; x <= w; x += 4) d += `L${x},${(base + Math.sin(phase + (x / w) * Math.PI * 2 * len) * amp).toFixed(2)}`;
  return d + `L${w},${w}Z`;
}
function drawWave(amp) {
  const svg = document.querySelector('#ftank svg');
  if (!svg) return;
  svg.style.color = waterTone(wave.p);
  const lv = Math.max(0.05, Math.min(0.96, wave.level));
  svg.querySelector('.wb').setAttribute('d', wavePath(104, lv + 0.015, amp * 0.8, wave.phase * 0.8 + 1.6, 1.3));
  svg.querySelector('.wf').setAttribute('d', wavePath(104, lv, amp, wave.phase, 1));
  svg.querySelector('.bb').innerHTML = wave.bubbles.map((b) => `<circle cx="${b.x.toFixed(1)}" cy="${b.y.toFixed(1)}" r="${b.r.toFixed(1)}" fill="none" stroke="#fff" stroke-opacity="${(0.6 * b.a).toFixed(2)}" stroke-width="1"/>`).join('');
  document.getElementById('ftankC').innerHTML = `${nfx(wave.level * 100)}<small>%</small>`;
}
function waveFrame(t) {
  const dt = Math.min(50, t - (wave.last || t));
  wave.last = t;
  const k = Math.min(1, (t - wave.t0) / 1000);
  const e = 1 - Math.pow(1 - k, 3);
  wave.level = wave.from + (wave.target - wave.from) * e;
  const busy = !!fs.busy.memOpt;
  wave.phase += dt * (busy ? 0.01 : 0.005);
  if ((busy || (k < 1 && wave.target < wave.from)) && Math.random() < 0.3) wave.bubbles.push({ x: 12 + Math.random() * 80, y: 104, r: 1.2 + Math.random() * 2.6, v: 0.6 + Math.random(), a: 1 });
  const surface = 104 * (1 - wave.level);
  wave.bubbles = wave.bubbles.filter((b) => { b.y -= b.v * dt * 0.05; b.x += Math.sin(b.y / 7) * 0.2; if (b.y < surface + 3) b.a -= 0.1; return b.a > 0 && b.y > 0; });
  const moving = k < 1 || busy || wave.bubbles.length;
  drawWave(moving ? (busy ? 4.5 : 3) : 1.8);
  wave.raf = moving && !reduceMotion.matches ? requestAnimationFrame(waveFrame) : 0;
}
function setWave(p) {
  wave.p = p;
  const target = p / 100;
  if (wave.level == null) wave.level = reduceMotion.matches ? target : 0;
  if (Math.abs(target - wave.target) > 0.001 || fs.busy.memOpt) { wave.from = wave.level; wave.target = target; wave.t0 = performance.now(); }
  if (!wave.raf) { wave.last = 0; wave.raf = requestAnimationFrame(waveFrame); }
}

function tile(id, icon, title, sub, extra = '') {
  const busy = fs.busy[id], conf = fs.confirm[id], done = fs.done[id];
  return `<button class="fly-tile${conf ? ' confirm' : ''}${busy ? ' busy' : ''}${done ? ' done' : ''}" data-act="${id}" ${busy ? 'disabled' : ''}>
    <span class="tile ${conf ? 'bad' : done ? 'good' : 'accent'}">${ic(done ? 'check' : icon, 18)}</span>${extra}
    <span class="ft-t">${title}</span><span class="ft-s">${busy ? 'Trabalhando…' : conf ? 'Clique de novo para confirmar' : escx(done || sub)}</span></button>`;
}

function paintActions() {
  const game = (fs.boost || []).find((b) => b.id === 'gameMode');
  const nOn = (fs.boost || []).filter((b) => b.state === 'on').length;
  const recycleSub = fs.recycle == null ? 'Apaga de vez o que está lá' : fs.recycle > 0 ? `${fmtx(fs.recycle)} lá dentro` : 'Já está vazia';
  document.getElementById('flyActs').innerHTML = `
    ${tile('memOpt', 'bolt', 'Otimizar memória', 'Libera RAM sem fechar nada')}
    ${tile('caches', 'broom', 'Limpar caches', 'Só o que é seguro')}
    ${tile('recycle', 'trash', 'Esvaziar Lixeira', recycleSub)}
    ${game ? tile('game', 'gamepad', 'Modo de Jogo', game.state === 'on' ? 'Ligado' : 'Desligado') : tile('boost', 'gamepad', 'PC Boost', nOn ? `${nOn} ${nOn === 1 ? 'ajuste ligado' : 'ajustes ligados'}` : 'Ajustes para jogar')}`;
}

function paint() {
  const m = fs.mon;
  const s = fs.mem;
  const total = s ? s.total : m ? m.mem.total : 0;
  const used = s ? s.total - s.avail : m ? m.mem.used : 0;
  const p = pctx(used, total);
  const mood = p > 90 ? ['Quase cheia', 'bad'] : p > 75 ? ['Pesada', 'warn'] : ['Tranquila', 'good'];
  if (m || s) {
    document.getElementById('ramBig').innerHTML = `${gbx(used)} GB<small>em uso, de ${gbx(total)} GB</small>`;
    const moodEl = document.getElementById('ramMood');
    moodEl.className = 'chip ' + mood[1];
    moodEl.textContent = mood[0];
    setWave(p);
  }
  if (m) {
    const cb = document.getElementById('cpuBar');
    cb.style.width = m.cpu + '%';
    cb.style.background = loadTone(m.cpu);
    document.getElementById('cpuVal').textContent = nfx(m.cpu) + '%';
    const d = m.disk;
    if (d) {
      const dp = pctx(d.used, d.size);
      document.getElementById('diskLbl').textContent = `Disco ${d.mount.replace('\\', '')}`;
      const db = document.getElementById('diskBar');
      db.style.width = dp + '%';
      db.style.background = dp > 90 ? 'var(--bad)' : 'var(--text3)';
      document.getElementById('diskVal').textContent = `${fmtx(d.free)} livres`;
    }
    document.getElementById('rxVal').textContent = fmtx(m.net.rx) + '/s';
    document.getElementById('txVal').textContent = fmtx(m.net.tx) + '/s';
  }
}

async function refresh() {
  const [m, s] = await Promise.all([callx('monitor').catch(() => null), callx('memStatus').catch(() => null)]);
  if (m) fs.mon = m;
  if (s) fs.mem = s;
  paint();
}
async function refreshSlow() {
  try { const c = await callx('cleanCached'); const rc = Array.isArray(c) ? c.find((x) => x.id === 'recycle') : null; if (rc) fs.recycle = rc.size; } catch { fs.recycle = fs.recycle ?? null; }
  try { fs.boost = await callx('boostList'); } catch { fs.boost = fs.boost || []; }
  paintActions();
}

function armConfirm(id) {
  fs.confirm = { [id]: true };
  clearTimeout(confirmTimer);
  confirmTimer = setTimeout(() => { fs.confirm = {}; paintActions(); }, 4000);
  paintActions();
}
function finish(id, text) {
  fs.busy[id] = false;
  fs.done[id] = text;
  paintActions();
  setTimeout(() => { delete fs.done[id]; paintActions(); }, 5000);
}

const flyActions = {
  openMain: () => callx('openMain').catch(() => {}),
  quit: () => callx('quitApp').catch(() => {}),
  boost: () => callx('openMain', 'boost').catch(() => {}),
  memOpt: async () => {
    fs.busy.memOpt = true; paintActions(); setWave(wave.p);
    try {
      const cfg = await callx('memConfig').catch(() => ({}));
      const r = await callx('memOptimize', cfg);
      finish('memOpt', r.usedBefore > r.usedAfter ? `−${gbx(r.usedBefore - r.usedAfter)} GB em uso` : 'Já estava enxuta');
    } catch (e) { finish('memOpt', e.message); }
    refresh();
  },
  caches: async () => {
    if (!fs.confirm.caches) return armConfirm('caches');
    fs.confirm = {}; fs.busy.caches = true; paintActions();
    try { const r = await callx('autoCleanRun'); finish('caches', r && r.freed > 0 ? `${fmtx(r.freed)} liberados` : 'Nada para limpar'); } catch (e) { finish('caches', e.message); }
    refresh();
  },
  recycle: async () => {
    if (!fs.confirm.recycle) return armConfirm('recycle');
    fs.confirm = {}; fs.busy.recycle = true; paintActions();
    try { await callx('emptyRecycle'); fs.recycle = 0; finish('recycle', 'Lixeira vazia'); } catch (e) { finish('recycle', e.message); }
    refresh();
  },
  game: async () => {
    const g = (fs.boost || []).find((b) => b.id === 'gameMode');
    if (!g) return;
    fs.busy.game = true; paintActions();
    try { const r = await callx('boostSet', 'gameMode', g.state !== 'on'); if (r && r.ok) g.state = r.state; finish('game', r && r.ok ? (g.state === 'on' ? 'Ligado' : 'Desligado') : (r && r.error) || 'Não deu certo'); } catch (e) { finish('game', e.message); }
  }
};

fly.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  e.preventDefault();
  const fn = flyActions[t.dataset.act];
  if (fn) fn();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') callx('hideFlyout').catch(() => {}); });

function enter() {
  fly.classList.remove('in');
  void fly.offsetWidth;
  fly.classList.add('in');
}

function themeFrom(settings) { applyTheme(settings && settings.theme); }
if (window.api) {
  try { api.onSettings(({ settings }) => { themeFrom(settings); paint(); }); } catch { fs.info = null; }
  try { api.onNavigate(({ page }) => { if (page === 'flyout') { fs.confirm = {}; enter(); refresh(); refreshSlow(); } }); } catch { fs.info = null; }
}
setInterval(() => { if (!document.hidden) refresh(); }, 2000);

(async () => {
  build();
  paintActions();
  try { fs.info = await callx('info'); themeFrom(fs.info.settings); } catch { applyTheme(null); }
  enter();
  refresh();
  refreshSlow();
})();

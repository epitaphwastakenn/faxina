'use strict';

const memReason = { manual: 'manual', 'auto-limite': 'automática, por limite', 'auto-intervalo': 'automática, por horário' };
const memCfg = () => state.memCfg || (state.info && state.info.settings && state.info.settings.mem) || {};

async function loadMem() {
  try { state.memStatus = await call('memStatus'); } catch { return; }
  if (state.page === 'memory') render();
}
loaders.memory = () => {
  loadMem();
  if (!state.mon) loadMonitor();
  if (!state.memCfg) call('memConfig').then((c) => { state.memCfg = c; render(); }).catch(() => {});
  if (!state.memHist) call('memHistory').then((h) => { state.memHist = h; render(); }).catch(() => { state.memHist = []; });
};
listen('onMemOptimized', (e) => {
  state.memHist = [e, ...(state.memHist || [])].slice(0, 30);
  state.memLast = e;
  if (e.reason !== 'manual') toast(`Memória otimizada automaticamente: ${fmtGb(e.usedBefore)} → ${fmtGb(e.usedAfter)}`);
  loadMem();
});
setInterval(() => { if (isVisible() && state.page === 'memory') { loadMem(); loadMonitor(); } }, 2000);

function memOpt(key, title, sub, { admin = false } = {}) {
  const needAdmin = admin && !(state.info && state.info.admin);
  return `<div class="opt${needAdmin ? ' locked' : ''}"><div class="grow"><div class="t1">${title} ${admin ? chip(needAdmin ? 'Requer admin' : 'Admin', needAdmin ? '' : 'warn') : ''}</div><div class="t2">${sub}</div></div>${sw(`data-act="memToggle" data-key="${key}" ${needAdmin ? 'disabled' : ''}`, memCfg()[key] && !needAdmin)}</div>`;
}

pages.memory = () => {
  const s = state.memStatus;
  const c = memCfg();
  const acts = `${!(state.info && state.info.admin) ? `<button class="btn" data-act="relaunchAdmin">${ic('shield', 15)}Modo admin</button>` : ''}`;
  const head = pageHead('Memória', 'Devolve ao Windows a RAM que os programas reservaram e não estão usando, sem fechar nada', acts);
  if (!s) return head + `<section class="panel mem-hero"><div class="sk" style="width:176px;height:176px;border-radius:50%"></div><div class="grow">${skLine('40%', 40)}<div style="height:16px"></div>${skLine('100%', 12)}</div></section>`;
  const used = s.total - s.avail;
  const p = pct(used, s.total);
  const last = state.memLast;
  let segs;
  if (s.hasLists) {
    const inUse = Math.max(0, s.total - s.standby - s.free - s.modified);
    segs = [['Em uso', inUse, 'var(--info)'], ['Modificada', s.modified, 'var(--warn)'], ['Em espera (cache)', s.standby, vizColor(5)], ['Livre', s.free, 'var(--track)']];
  } else segs = [['Em uso', used, 'var(--info)'], ['Disponível', s.avail, 'var(--track)']];
  const capsule = segs.filter(([, v]) => v > 0).map(([n, v, col]) => `<i style="flex:${v};background:${col}" data-tip="${esc(n)}: ${fmtGb(v)}"></i>`).join('');
  const legend = segs.map(([n, v, col]) => `<span style="--c:${col}">${n}<b class="num">${fmtGb(v)}</b></span>`).join('');
  const result = last ? `<div class="mem-result">${ic('check', 15)}<span>${fmtGb(last.usedBefore)} → <b>${fmtGb(last.usedAfter)}</b>${last.usedBefore > last.usedAfter ? ` <span class="t-good">(−${fmtGb(last.usedBefore - last.usedAfter)})</span>` : ''}, ${plural(last.trimmed || 0, 'programa reduzido', 'programas reduzidos')}</span></div>` : `<div class="t-dim mem-result">${(state.memHist || [])[0] ? `Última vez ${ago(state.memHist[0].at)}` : 'Nenhuma otimização ainda'}</div>`;
  const hero = `<section class="panel mem-hero"><div class="tank" id="memTank" data-host></div>
    <div class="grow mem-main"><div class="over">Memória em uso</div><div class="display num">${fmtBig(used)}<span class="of">de ${fmtGb(s.total)}</span></div>
      <div class="t-dim">${fmtGb(s.avail)} disponíveis${s.commitLimit ? `, com ${fmtGb(s.commit)} de ${fmtGb(s.commitLimit)} comprometidos` : ''}</div>
      <div class="capsule">${capsule}</div><div class="legend">${legend}</div>
      ${!s.hasLists ? '<div class="t-dim note">No modo administrador aparecem também a memória em espera (cache) e a modificada.</div>' : ''}</div>
    <div class="mem-go"><button class="btn primary lg" data-act="memOptimize" ${state.memBusy ? 'disabled' : ''}>${ic('bolt', 17)}${state.memBusy ? 'Otimizando…' : 'Otimizar agora'}</button>${result}</div></section>`;
  const options = `<section class="panel form"><div class="panel-h"><h3>O que otimizar</h3></div>
    ${memOpt('trim', 'Reduzir a memória dos programas abertos', 'Devolve ao Windows a RAM reservada que os apps não estão usando')}
    ${memOpt('protectFg', 'Não mexer no app em primeiro plano', 'Recomendado para jogos: evita travadinhas no que você está usando')}
    ${memOpt('standby', 'Limpar a memória em espera', 'O mesmo truque do ExitLag e do ISLC para reduzir stutter', { admin: true })}
    ${memOpt('modified', 'Gravar a memória modificada no disco', 'Libera páginas que estavam esperando para ir ao arquivo de paginação', { admin: true })}
    ${memOpt('fileCache', 'Reduzir o cache de arquivos do Windows', 'Esvazia o cache de leitura de arquivos do sistema', { admin: true })}</section>`;
  const dis = c.autoEnabled ? '' : 'disabled';
  const auto = `<section class="panel form"><div class="panel-h"><h3>Automático</h3></div>
    <div class="opt"><div class="grow"><div class="t1">Otimizar sozinho</div><div class="t2">Funciona com o Faxina aberto ou na bandeja</div></div>${sw('data-act="memToggle" data-key="autoEnabled"', c.autoEnabled)}</div>
    <div class="opt col ${dis}"><div class="range-h"><span class="t1">Quando o uso passar de</span><b id="thrLabel" class="num">${c.threshold || 85}%</b></div><input type="range" min="60" max="95" step="5" value="${c.threshold || 85}" data-input="memThrLive" data-change="memThreshold" ${dis}></div>
    <div class="opt ${dis}"><div class="grow t1">E também a cada</div>${seg('memInterval', [[0, 'Nunca'], [5, '5 min'], [15, '15 min'], [30, '30 min'], [60, '1 h']], c.intervalMin || 0)}</div>
    <div class="opt foot"><div class="grow t2">${ic('info', 13)} O Windows já usa a RAM sobrando como cache. Otimizar ajuda mais quando ela está quase cheia ou antes de abrir um jogo pesado.</div></div></section>`;
  const ex = c.exclude || [];
  const top = ((state.mon && state.mon.topMem) || []).slice(0, 10);
  const maxMem = Math.max(...top.map((x) => x.mem), 1);
  const procs = `<section class="panel"><div class="panel-h"><h3>Programas que mais usam memória</h3></div>${top.map((x) => {
    const excluded = ex.some((n) => n.toLowerCase() === x.name.toLowerCase());
    const crit = criticalProc.test(x.name);
    return `<div class="row" data-k="${esc(x.name)}">${appIcon(x.name, x.path, 26)}<div class="grow"><div class="t1 ellip">${esc(x.name)} ${x.count > 1 ? `<span class="t-dim">×${x.count}</span>` : ''} ${excluded ? chip('Protegido') : ''}</div><div class="bar mem-bar"><i style="width:${pct(x.mem, maxMem)}%;background:${'var(--accent)'}"></i></div></div>
      <span class="size num">${fmt(x.mem)}</span>${crit ? '<span class="t-dim mem-sys">sistema</span>' : `<button class="btn sm" data-act="memTrimGroup" data-name="${esc(x.name)}" data-pids="${x.pids.join(',')}" ${excluded ? 'disabled' : ''}>Reduzir</button>${excluded ? '' : `<button class="btn ghost sm icon" data-act="memExQuick" data-name="${esc(x.name)}" data-tip="Nunca otimizar ${esc(x.name)}">${ic('shield', 14)}</button>`}`}</div>`;
  }).join('') || skRows(5)}</section>`;
  const exCard = `<section class="panel"><div class="panel-h"><h3>Nunca otimizar</h3><span class="r">${plural(ex.length, 'programa', 'programas')}</span></div><div class="panel-b">
    <div class="chips">${ex.map((n) => `<span class="chip-x">${esc(n)}<button data-act="memExDel" data-name="${esc(n)}" data-tip="Remover">${ic('close', 12)}</button></span>`).join('') || '<span class="t-dim">Nenhum ainda. Jogos e apps sensíveis podem ficar de fora.</span>'}</div>
    <div class="inline-add"><label class="search grow">${ic('plus', 15)}<input id="memExIn" placeholder="Nome do processo, ex.: FortniteClient-Win64-Shipping"></label><button class="btn" data-act="memExAdd">Adicionar</button></div></div></section>`;
  const hist = state.memHist || [];
  const histCard = `<section class="panel"><div class="panel-h"><h3>Histórico</h3></div>${hist.slice(0, 8).map((h) => `<div class="row"><span class="t-dim num when">${new Date(h.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span><span class="grow num">${fmtGb(h.usedBefore)} → ${fmtGb(h.usedAfter)} <span class="t-dim">${memReason[h.reason] || esc(h.reason)}</span></span><span class="size num t-good">${h.usedBefore > h.usedAfter ? '−' + fmtGb(h.usedBefore - h.usedAfter) : '—'}</span></div>`).join('') || emptyState({ icon: 'memory', title: 'Nenhuma otimização ainda' })}</section>`;
  return head + hero + `<div class="cols2">${options}${auto}</div><div class="cols2">${procs}<div class="stack">${exCard}${histCard}</div></div>`;
};

const tank = { level: null, from: 0, target: 0, t0: 0, phase: 0, raf: 0, last: 0, bubbles: [], p: 0 };
function tankColor(p) { return p > 90 ? 'var(--bad)' : p > 78 ? 'var(--warn)' : 'var(--info)'; }
function wavePath(w, h, level, amp, phase, len) {
  const base = h * (1 - level);
  let d = `M0,${h}L0,${(base + Math.sin(phase) * amp).toFixed(2)}`;
  for (let x = 6; x <= w; x += 6) d += `L${x},${(base + Math.sin(phase + (x / w) * Math.PI * 2 * len) * amp).toFixed(2)}`;
  return d + `L${w},${h}Z`;
}
function tankDraw(amp) {
  const host = $('#memTank');
  if (!host) return false;
  if (!host.firstChild) host.innerHTML = `<svg viewBox="0 0 176 176" width="176" height="176"><defs><linearGradient id="tankG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".95"/><stop offset="1" stop-color="currentColor" stop-opacity=".55"/></linearGradient></defs><path class="wb" fill="currentColor" opacity=".35"/><path class="wf" fill="url(#tankG)"/><g class="bb"></g></svg><div class="tank-c"><b class="num"></b><span>em uso</span></div>`;
  const svg = host.firstChild;
  svg.style.color = tankColor(tank.p);
  const lv = Math.max(0.04, Math.min(0.97, tank.level));
  svg.querySelector('.wb').setAttribute('d', wavePath(176, 176, lv + 0.012, amp * 0.8, tank.phase * 0.8 + 1.7, 1.3));
  svg.querySelector('.wf').setAttribute('d', wavePath(176, 176, lv, amp, tank.phase, 1));
  svg.querySelector('.bb').innerHTML = tank.bubbles.map((b) => `<circle cx="${b.x.toFixed(1)}" cy="${b.y.toFixed(1)}" r="${b.r.toFixed(1)}" fill="none" stroke="#fff" stroke-opacity="${(0.55 * b.a).toFixed(2)}" stroke-width="1.2"/>`).join('');
  host.querySelector('.tank-c b').innerHTML = `${nf(tank.level * 100)}<small>%</small>`;
  return true;
}
function tankFrame(t) {
  const dt = Math.min(50, t - (tank.last || t));
  tank.last = t;
  const k = Math.min(1, (t - tank.t0) / 1100);
  const e = 1 - Math.pow(1 - k, 3);
  tank.level = tank.from + (tank.target - tank.from) * e;
  tank.phase += dt * (state.memBusy ? 0.009 : 0.005);
  if (state.memBusy || (k < 1 && tank.target < tank.from)) if (Math.random() < 0.3) tank.bubbles.push({ x: 20 + Math.random() * 136, y: 176, r: 1.5 + Math.random() * 3.5, v: 0.6 + Math.random() * 1.2, a: 1 });
  const surface = 176 * (1 - tank.level);
  tank.bubbles = tank.bubbles.filter((b) => { b.y -= b.v * dt * 0.06; b.x += Math.sin(b.y / 9) * 0.25; if (b.y < surface + 4) b.a -= 0.08; return b.a > 0 && b.y > 0; });
  const moving = k < 1 || state.memBusy || tank.bubbles.length;
  if (!tankDraw(moving ? (state.memBusy ? 5.5 : 3.6) : 2.2)) { tank.raf = 0; return; }
  tank.raf = moving && !reduceMotion.matches ? requestAnimationFrame(tankFrame) : 0;
}
afterRender.memory = () => {
  const s = state.memStatus;
  if (!s) return;
  const p = pct(s.total - s.avail, s.total);
  tank.p = p;
  const target = p / 100;
  const host = $('#memTank');
  if (tank.level == null || !host.firstChild) { tank.level = reduceMotion.matches ? target : 0; }
  if (Math.abs(target - tank.target) > 0.001 || !host.firstChild || state.memBusy) {
    tank.from = tank.level;
    tank.target = target;
    tank.t0 = performance.now();
  }
  if (!tank.raf) { tank.last = 0; tank.raf = requestAnimationFrame(tankFrame); }
};

async function saveMem(patch) {
  try { state.memCfg = await call('memConfig', patch); if (state.info && state.info.settings) state.info.settings.mem = state.memCfg; } catch (e) { toast(e.message, true); }
  render();
}
actions.memOptimize = async () => {
  state.memBusy = true; render();
  try { const r = await call('memOptimize', memCfg()); state.memLast = r; toast(`Memória otimizada: ${fmtGb(r.usedBefore)} → ${fmtGb(r.usedAfter)}`); } catch (e) { toast(e.message, true); }
  state.memBusy = false;
  loadMem(); loadMonitor();
  render();
};
actions.memToggle = (t) => saveMem({ [t.dataset.key]: t.checked });
actions.memThrLive = (t) => { const l = $('#thrLabel'); if (l) l.textContent = t.value + '%'; };
actions.memThreshold = (t) => saveMem({ threshold: +t.value });
actions.memInterval = (t) => saveMem({ intervalMin: +t.dataset.v });
function addExclusion(name) {
  const n = String(name || '').trim().replace(/\.exe$/i, '');
  const ex = memCfg().exclude || [];
  if (!n || ex.some((x) => x.toLowerCase() === n.toLowerCase())) return;
  saveMem({ exclude: [...ex, n] });
}
actions.memExAdd = () => { const i = $('#memExIn'); addExclusion(i && i.value); };
actions.memExQuick = (t) => addExclusion(t.dataset.name);
actions.memExDel = (t) => saveMem({ exclude: (memCfg().exclude || []).filter((n) => n !== t.dataset.name) });
actions.memTrimGroup = async (t) => {
  const pids = t.dataset.pids.split(',').map(Number);
  t.disabled = true;
  let freed = 0;
  for (const pid of pids) { try { freed += (await call('memTrimPid', pid)).freed; } catch { freed += 0; } }
  toast(`${t.dataset.name}: ${freed > 0 ? fmt(freed) + ' devolvidos ao Windows' : 'já estava enxuto'}.`);
  loadMem(); loadMonitor();
};
main.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'memExIn') actions.memExAdd(); });

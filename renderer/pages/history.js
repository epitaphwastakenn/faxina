'use strict';

const eventIcons = { install: ['download', 'accent'], uninstall: ['trash', ''], clean: ['broom', 'good'], autoclean: ['clock', 'good'], grow: ['trendUp', 'warn'], shrink: ['trendDown', 'good'] };
let acGeom = null;
let acPoints = [];

async function loadHistory() {
  if (state.historyLoading) return;
  state.historyLoading = true;
  if (state.page === 'history') render();
  try { state.history = await call('historyGet'); state.historyErr = null; } catch (e) { state.historyErr = e.message; }
  state.historyLoading = false;
  pickHistoryDefaults();
  render();
  if (state.page === 'history') loadHistoryDiff();
}
listen('onHistory', () => { if (state.history || state.page === 'history' || state.page === 'overview') { state.historyDiff = null; loadHistory(); } });

loaders.history = () => { if (!state.history && !state.historyLoading) loadHistory(); else if (!state.historyDiff) loadHistoryDiff(); };

function historyKeys() { return state.history && state.history.drives ? Object.keys(state.history.drives).filter((k) => (state.history.drives[k] || []).some((p) => p.size > 0)) : []; }
function historySeries() {
  const k = state.historyDrive;
  const all = ((k && state.history && state.history.drives[k]) || []).filter((p) => p.size > 0 && p.used > 0);
  return state.historyRange ? all.slice(-state.historyRange) : all;
}
function pickHistoryDefaults() {
  const keys = historyKeys();
  if (!keys.length) return;
  if (!keys.includes(state.historyDrive)) {
    const sys = sysDrive();
    state.historyDrive = keys.find((k) => sys && k.toUpperCase() === sys.mount.toUpperCase()) || keys[0];
  }
  const s = historySeries();
  const days = s.map((p) => p.day);
  if (!days.includes(state.historyTo)) state.historyTo = days[days.length - 1] || null;
  if (!days.includes(state.historyFrom) || state.historyFrom >= state.historyTo) state.historyFrom = days.length > 1 ? days[Math.max(0, days.length - 8)] : null;
}

async function loadHistoryDiff() {
  const d = state.historyDrive, f = state.historyFrom, t = state.historyTo;
  if (!d || !f || !t || f === t) { state.historyDiff = null; return; }
  state.historyDiffLoading = true;
  render();
  try { state.historyDiff = await call('historyDiff', d, f, t); } catch { state.historyDiff = { error: true, changes: [], events: [] }; }
  state.historyDiffLoading = false;
  render();
}

pages.history = () => {
  const keys = historyKeys();
  const acts = keys.length > 1 ? seg('histDrive', keys.map((k) => [k, k.replace('\\', '')]), state.historyDrive) : '';
  const head = pageHead('Histórico', 'Como o espaço em cada unidade mudou, dia a dia', acts);
  if (state.historyLoading && !state.history) return head + `<section class="panel chart-panel"><div class="chart-top">${skLine('180px', 36)}</div><div class="sk" style="height:240px;margin:0 20px 20px"></div></section>`;
  if (!state.history) return head + `<section class="panel">${emptyState({ icon: 'history', title: 'Histórico indisponível', text: 'Esta versão ainda não guarda o histórico de uso do disco.', action: '<button class="btn" data-act="histRetry">Tentar de novo</button>' })}</section>`;
  const s = historySeries();
  const drive = state.historyDrive ? state.historyDrive.replace('\\', '') : '';
  const last = s[s.length - 1];
  const first = s[0];
  const delta = last && first ? last.used - first.used : 0;
  const ranges = seg('histRange', [[7, '7 dias'], [30, '30 dias'], [0, 'Tudo']], state.historyRange);
  const deltaChip = s.length > 1 ? `<span class="delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}">${ic(delta > 0 ? 'trendUp' : 'trendDown', 14)}${fmtSigned(delta)} <span class="t-dim">em ${plural(s.length, 'dia', 'dias')}</span></span>` : '';
  const chart = !last ? `<section class="panel chart-panel"><div class="ac-host tall" id="acHost" data-host></div></section>` : `<section class="panel chart-panel"><div class="chart-top"><div><div class="over">Em uso em ${esc(drive)}</div><div class="display num">${last ? fmtBig(last.used) : '—'}</div><div class="chart-sub">${deltaChip}${last ? `<span class="t-dim">${fmt(last.free)} livres de ${fmt(last.size)}</span>` : ''}</div></div><div class="sp"></div>${s.length > 1 ? ranges : ''}</div>
    <div class="ac-host" id="acHost" data-host></div>${s.length > 1 ? '<div class="chart-hint t-dim">Clique num dia para ver o que mudou desde o dia anterior. Com Shift, escolhe o começo da comparação.</div>' : ''}</section>`;
  return head + chart + `<div class="cols2 hist-grid"><section class="panel">${diffPanel(s)}</section><section class="panel">${eventsPanel()}</section></div>`;
};

function diffPanel(s) {
  if (s.length < 2) return `<div class="panel-h"><h3>O que mudou</h3></div>${emptyState({ icon: 'calendar', title: 'Ainda não dá para comparar', text: 'Com dois dias registrados você vê aqui quais pastas cresceram ou diminuíram, em frases simples.' })}`;
  const opts = (sel, max) => s.filter((p) => !max || p.day < max).map((p) => `<option value="${p.day}" ${p.day === sel ? 'selected' : ''}>${fmtDay(p.day, true)}${p.detailed ? ' •' : ''}</option>`).join('');
  const optsTo = (sel, min) => s.filter((p) => !min || p.day > min).map((p) => `<option value="${p.day}" ${p.day === sel ? 'selected' : ''}>${fmtDay(p.day, true)}${p.detailed ? ' •' : ''}</option>`).join('');
  const pickers = `<div class="day-pick"><select data-change="histFrom">${opts(state.historyFrom, state.historyTo)}</select>${ic('chevronRight', 13)}<select data-change="histTo">${optsTo(state.historyTo, state.historyFrom)}</select></div>`;
  const d = state.historyDiff;
  let body;
  if (state.historyDiffLoading && !d) body = skRows(4);
  else if (!d || d.error) body = emptyState({ icon: 'info', title: 'Sem detalhes para esse período', text: 'Escolha outros dias acima.' });
  else {
    const ch = (d.changes || []).filter((c) => c.delta).slice(0, 14);
    const maxD = Math.max(1, ...ch.map((c) => Math.abs(c.delta)));
    const sentence = `De ${fmtDay(d.from || state.historyFrom)} a ${fmtDay(d.to || state.historyTo)}, ${esc(state.historyDrive.replace('\\', ''))} ${d.delta > 0 ? `ganhou <b>${fmt(d.delta)}</b> de arquivos` : d.delta < 0 ? `ficou <b>${fmt(-d.delta)}</b> mais leve` : 'ficou do mesmo tamanho'}.`;
    const rows = ch.map((c) => `<div class="row chg" data-k="${esc(c.path)}"><span class="tile sm ${c.delta > 0 ? 'warn' : 'good'}">${ic(c.delta > 0 ? 'arrowUp' : 'arrowDown', 14)}</span><div class="grow"><div class="t1">${esc(c.label || `${baseName(c.path)} ${c.delta > 0 ? 'cresceu' : 'diminuiu'} ${fmt(Math.abs(c.delta))}`)}</div><div class="mono t2 ellip" title="${esc(c.path)}">${esc(midPath(c.path, 80))}</div></div>
      <span class="chg-bar"><i style="width:${pct(Math.abs(c.delta), maxD)}%" class="${c.delta > 0 ? 'bg-warn' : 'bg-good'}"></i></span><span class="size num ${c.delta > 0 ? 't-warn' : 't-good'}">${fmtSigned(c.delta)}</span></div>`).join('');
    const noDetail = !ch.length ? `<div class="hint-row">${ic('info', 14)}<span>Não há detalhe por pasta nesses dias. Ele aparece nos dias marcados com • (quando o Faxina mapeou a unidade).</span></div>` : '';
    body = `<p class="diff-sentence">${sentence}</p>${rows}${noDetail}`;
  }
  return `<div class="panel-h"><h3>O que mudou</h3><div class="sp"></div>${pickers}</div>${body}`;
}

function eventsPanel() {
  const ev = ((state.history && state.history.events) || []).filter((e) => !state.historyDrive || !e.drive || e.drive.toUpperCase() === state.historyDrive.toUpperCase()).slice().sort((a, b) => b.at - a.at);
  if (!ev.length) return `<div class="panel-h"><h3>Acontecimentos</h3></div>${emptyState({ icon: 'bell', title: 'Nada registrado ainda', text: 'Apps instalados ou removidos e limpezas do Faxina aparecem aqui, com quanto espaço cada um mexeu.' })}`;
  let lastDay = '';
  const rows = ev.slice(0, 30).map((e) => {
    const [icon, tone] = eventIcons[e.type] || ['dot', ''];
    const day = e.day || new Date(e.at).toISOString().slice(0, 10);
    const sep = day !== lastDay ? `<div class="ev-day">${fmtDay(day, true)}</div>` : '';
    lastDay = day;
    return `${sep}<div class="row ev"><span class="tile sm ${tone}">${ic(icon, 14)}</span><div class="grow t1">${esc(e.text)}</div>${e.delta ? `<span class="num size ${e.delta > 0 ? 't-warn' : 't-good'}">${fmtSigned(e.delta)}</span>` : ''}</div>`;
  }).join('');
  return `<div class="panel-h"><h3>Acontecimentos</h3><span class="r">${plural(ev.length, 'registro', 'registros')}</span></div><div class="ev-list">${rows}</div>`;
}

let acSig = '', acDataSig = '';
afterRender.history = () => {
  const host = $('#acHost');
  if (!host || !state.history) return;
  const s = historySeries();
  const w = host.clientWidth, h = host.clientHeight || 250;
  const dataSig = `${state.historyDrive}|${state.historyRange}|${s.length}|${s.length ? s[s.length - 1].used : 0}`;
  const sig = `${dataSig}|${state.historyFrom}|${state.historyTo}|${w}x${h}|${themeState.preset}|${themeState.accent}`;
  if (sig === acSig && host.firstChild) return;
  acSig = sig;
  const draw = dataSig !== acDataSig;
  acDataSig = dataSig;
  if (s.length < 2) {
    const one = s[0];
    const x0 = w * 0.48;
    host.innerHTML = `<div class="ac-empty"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><line x1="${x0}" x2="${w - 30}" y1="${h - 40}" y2="${h - 40}" stroke="var(--line)"/><path d="M${x0} ${h - 60} C ${x0 + w * 0.12} ${h - 66}, ${x0 + w * 0.2} ${h - 110}, ${x0 + w * 0.3} ${h - 124} S ${w - 70} ${h - 160}, ${w - 30} ${h - 170}" fill="none" stroke="var(--line-strong)" stroke-width="2" stroke-dasharray="4 6"/>${one ? `<circle cx="${w - 30}" cy="${h - 170}" r="5" fill="var(--accent)"/><circle cx="${w - 30}" cy="${h - 170}" r="11" fill="var(--accent)" opacity=".18"/>` : ''}</svg>
      <div class="ac-empty-text"><div class="tile accent">${ic('calendar', 18)}</div><h3>${one ? `Primeiro registro: ${fmtDay(one.day)}` : 'O histórico começa hoje'}</h3><p>O Faxina anota o uso de cada unidade algumas vezes por dia. Volte amanhã para ver a primeira linha deste gráfico.</p><button class="btn sm" data-act="histSnap">${ic('plus', 14)}Registrar agora</button></div></div>`;
    return;
  }
  acPoints = s.map((p) => ({ day: p.day, v: p.used, p }));
  const g = areaChart(acPoints, { w, h, selected: [state.historyFrom, state.historyTo].filter(Boolean), draw: draw && !reduceMotion.matches });
  acGeom = g;
  host.innerHTML = g.svg + '<div class="ac-tip" id="acTip"></div>';
  const hit = $('#acHit');
  const idxAt = (ev) => { const r = hit.getBoundingClientRect(); const fx = (ev.clientX - r.left) / r.width; return Math.max(0, Math.min(acPoints.length - 1, Math.round(fx * (acPoints.length - 1)))); };
  hit.addEventListener('mousemove', (ev) => {
    const i = idxAt(ev);
    const pt = acPoints[i];
    const x = g.x(i), y = g.y(pt.v);
    const cross = $('#acCross'), hot = $('#acHot'), tip = $('#acTip');
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.style.opacity = 1;
    hot.setAttribute('cx', x); hot.setAttribute('cy', y); hot.style.opacity = 1;
    const prev = acPoints[i - 1];
    const d = prev ? pt.v - prev.v : 0;
    tip.innerHTML = `<div class="tt-day">${fmtDay(pt.day, true)}</div><div class="tt-v num">${fmt(pt.v)} <span>em uso</span></div><div class="tt-s num">${fmt(pt.p.free)} livres${prev ? ` · <b class="${d > 0 ? 't-warn' : 't-good'}">${fmtSigned(d)}</b> no dia` : ''}</div>`;
    tip.classList.add('on');
    const tw = tip.offsetWidth;
    tip.style.left = Math.max(4, Math.min(x + 14, w - tw - 4)) + 'px';
    tip.style.top = Math.max(4, y - 70) + 'px';
  });
  hit.addEventListener('mouseleave', () => { $('#acCross').style.opacity = 0; $('#acHot').style.opacity = 0; $('#acTip').classList.remove('on'); });
  hit.addEventListener('click', (ev) => {
    const i = idxAt(ev);
    const day = acPoints[i].day;
    if (ev.shiftKey) { if (day < state.historyTo) state.historyFrom = day; }
    else { state.historyTo = day; state.historyFrom = (acPoints[i - 1] || acPoints[0]).day; if (state.historyFrom === day && acPoints[1]) { state.historyFrom = day; state.historyTo = acPoints[1].day; } }
    state.historyDiff = null;
    loadHistoryDiff();
  });
};

actions.histRetry = () => loadHistory();
actions.histDrive = (t) => { state.historyDrive = t.dataset.v; state.historyFrom = null; state.historyTo = null; state.historyDiff = null; pickHistoryDefaults(); render(); loadHistoryDiff(); };
actions.histRange = (t) => { state.historyRange = +t.dataset.v; pickHistoryDefaults(); state.historyDiff = null; render(); loadHistoryDiff(); };
actions.histFrom = (t) => { state.historyFrom = t.value; state.historyDiff = null; loadHistoryDiff(); };
actions.histTo = (t) => { state.historyTo = t.value; state.historyDiff = null; loadHistoryDiff(); };
actions.histSnap = async (t) => {
  t.disabled = true;
  try { const h = await call('historySnapshot'); if (h && h.drives) state.history = h; pickHistoryDefaults(); toast('Registro feito.'); } catch (e) { toast(e.message, true); }
  render();
};

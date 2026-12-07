'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => escMap[c]);
const nf = (v, d = 0) => (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const sizeUnits = ['B', 'KB', 'MB', 'GB', 'TB'];
const gb = 1024 ** 3;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

function fmtParts(b) {
  if (!b || b < 0) return ['0', 'B'];
  const i = Math.min(4, Math.floor(Math.log(b) / Math.log(1024)));
  const v = b / 1024 ** i;
  return [nf(v, i === 0 || v >= 100 ? 0 : v >= 10 ? 1 : 2), sizeUnits[i]];
}
const fmt = (b) => fmtParts(b).join(' ');
const fmtBig = (b) => { const [v, u] = fmtParts(b); return `${v}<small>${u}</small>`; };
const fmtSigned = (b) => (b > 0 ? '+' : b < 0 ? '−' : '') + fmt(Math.abs(b));
const fmtRate = (b) => fmt(b) + '/s';
const fmtGb = (b) => nf(b / gb, 1) + ' GB';
const pct = (a, b) => (b ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
const sum = (a, f = (x) => x) => (a || []).reduce((s, x) => s + (f(x) || 0), 0);
const hue = (str) => { let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const plural = (n, one, many) => `${nf(n)} ${n === 1 ? one : many}`;
const monthsShort = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const monthsLong = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const weekdays = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function fmtDate(t) {
  if (!t) return '—';
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${d.getDate()} ${monthsShort[d.getMonth()]}${sameYear ? '' : ' ' + d.getFullYear()}`;
}
function parseDay(day) { const [y, m, d] = String(day).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); }
function fmtDay(day, withWeekday = false) {
  const d = parseDay(day);
  return `${withWeekday ? weekdays[d.getDay()] + ', ' : ''}${d.getDate()} ${monthsShort[d.getMonth()]}`;
}
function ago(t) {
  if (!t) return 'nunca';
  const s = (Date.now() - t) / 1000;
  if (s < 0) return 'agora';
  if (s < 60) return 'agora mesmo';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  if (d === 1) return 'ontem';
  if (d < 14) return `há ${d} dias`;
  if (d < 60) return `há ${Math.round(d / 7)} semanas`;
  if (d < 365) return `há ${Math.round(d / 30)} meses`;
  const y = Math.round(d / 365);
  return y === 1 ? 'há 1 ano' : `há ${y} anos`;
}
function sinceMonth(t) {
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${monthsLong[d.getMonth()]}${sameYear ? '' : ' de ' + d.getFullYear()}`;
}
function dur(sec) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}min` : `${m} min`;
}
const joinPath = (dir, name) => (/[\\/]$/.test(dir) ? dir + name : dir + '\\' + name);
const baseName = (p) => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(p || '');
const driveOf = (p) => (String(p || '').match(/^[a-z]:/i) || [''])[0].toUpperCase();
const shortPath = (p) => (state.info && state.info.home ? String(p).replace(state.info.home, '~') : String(p));
function midPath(p, max = 70) {
  const s = shortPath(p);
  if (s.length <= max) return s;
  const parts = s.split('\\');
  if (parts.length < 4) return s;
  const head = parts.slice(0, 2).join('\\');
  let tail = parts[parts.length - 1];
  for (let i = parts.length - 2; i > 1 && head.length + tail.length + parts[i].length + 4 < max; i--) tail = parts[i] + '\\' + tail;
  return `${head}\\…\\${tail}`;
}
const appSentence = (a) => String(a.sentence || `Você não abre ${a.name} há muito tempo.`).replace(/\s+Ele ocupa .*$/i, '').replace(/\s+Ela ocupa .*$/i, '');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(name, ...args) {
  if (!window.api || typeof api[name] !== 'function') throw new Error('Indisponível nesta versão');
  return api[name](...args);
}
const listen = (name, fn) => { if (window.api && typeof api[name] === 'function') api[name](fn); };

const state = {
  page: 'overview', sub: { clean: 'list' },
  info: null, drives: [],
  clean: null, cleanLoading: false, cleanAt: 0, cleanBanner: null, cleanBusy: null, selClean: new Map(), open: new Set(), permanent: false,
  suggest: null, suggestLoading: false, suggestErr: null,
  problems: null, problemsLoading: false, problemsErr: null, volumeBusy: new Set(), locks: {},
  auto: null, autoLog: null, autoErr: null, autoBusy: false,
  ai: null, aiLoading: false, aiRt: null, selAi: new Map(), portQuery: '',
  mon: null, hist: { cpu: [], mem: [], rx: [], tx: [] }, procSort: 'cpu',
  apps: null, appsLoading: false, appsMeasuring: false, appsQuery: '', appsSort: 'size', appsDrive: 'all', related: {}, leftovers: null, selApps: new Map(),
  scan: null, scanProgress: null, diskNode: null, diskTree: null, diskView: 'sun', diskHover: null, ext: null,
  large: null, largeMin: 100 * 1024 ** 2, largeSort: 'size', largeQuery: '', selLarge: new Map(),
  history: null, historyLoading: false, historyErr: null, historyDrive: null, historyRange: 30, historyFrom: null, historyTo: null, historyDiff: null, historyDiffLoading: false,
  boost: null, boostLoading: false, boostErr: null, boostBusy: new Set(), boostOpen: new Set(), boostFilter: 'all',
  memStatus: null, memHist: null, memLast: null, memBusy: false, loginItem: null,
  intro: true
};

const pageMeta = {
  overview: { title: 'Início', icon: 'home' },
  disk: { title: 'Disco', group: 'Armazenamento', icon: 'sunburst' },
  clean: { title: 'Limpeza', group: 'Armazenamento', icon: 'broom' },
  large: { title: 'Arquivos grandes', group: 'Armazenamento', icon: 'weight' },
  history: { title: 'Histórico', group: 'Armazenamento', icon: 'history' },
  boost: { title: 'PC Boost', group: 'Desempenho', icon: 'bolt' },
  memory: { title: 'Memória', group: 'Desempenho', icon: 'memory' },
  monitor: { title: 'Monitor', group: 'Desempenho', icon: 'activity' },
  apps: { title: 'Aplicativos', group: 'Apps', icon: 'grid' },
  ai: { title: 'IA', group: 'Apps', icon: 'bot' },
  settings: { title: 'Configurações', icon: 'sliders' }
};

const main = $('#main');
const pages = {};
const loaders = {};
const afterRender = {};
const actions = {};
let renderQueued = false;
let lastPage = null;

function render() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(paint);
}

const tpl = document.createElement('template');
function sameNode(x, y) {
  if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) return false;
  if (x.nodeType !== 1) return true;
  return (x.id || '') === (y.id || '') && (x.getAttribute('data-k') || '') === (y.getAttribute('data-k') || '');
}
function syncAttrs(x, y) {
  for (let i = x.attributes.length - 1; i >= 0; i--) { const n = x.attributes[i].name; if (!y.hasAttribute(n)) x.removeAttribute(n); }
  for (const { name, value } of y.attributes) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
}
function morphNode(x, y) {
  if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
  syncAttrs(x, y);
  if (x.nodeName === 'INPUT') {
    if (x.type === 'checkbox' || x.type === 'radio') x.checked = y.hasAttribute('checked');
    else if (x !== document.activeElement && x.value !== (y.getAttribute('value') || '')) x.value = y.getAttribute('value') || '';
    return;
  }
  if (x.hasAttribute('data-host')) return;
  morphChildren(x, y);
  if (x.nodeName === 'SELECT') { const sel = y.querySelector('option[selected]'); if (sel) x.value = sel.value; }
}
function morphChildren(from, to) {
  const a = [...from.childNodes];
  const b = [...to.childNodes];
  for (let i = 0; i < b.length; i++) {
    const x = a[i], y = b[i];
    if (!x) from.appendChild(y);
    else if (!sameNode(x, y)) from.replaceChild(y, x);
    else morphNode(x, y);
  }
  for (let i = a.length - 1; i >= b.length; i--) from.removeChild(a[i]);
}

function paint() {
  renderQueued = false;
  const enter = lastPage !== state.page;
  lastPage = state.page;
  let html;
  try { html = pages[state.page](); } catch (e) { console.error(e); html = pageHead(pageMeta[state.page].title) + emptyState({ icon: 'alert', title: 'Algo deu errado nesta tela', text: String(e.message || e) }); }
  tpl.innerHTML = `<div class="page${enter ? ' enter' : ''}" data-page="${state.page}">${html}</div>`;
  const next = tpl.content.firstChild;
  const cur = main.firstChild;
  if (enter || !cur || cur.dataset.page !== state.page) main.replaceChildren(next);
  else { next.classList.remove('enter'); cur.classList.remove('enter'); morphChildren(cur, next); }
  main.querySelectorAll('input[data-ind]').forEach((i) => { i.indeterminate = true; });
  try { afterRender[state.page] && afterRender[state.page](enter); } catch (e) { console.error(e); }
  loadIcons();
  updateChrome();
  placeIndicators(main);
}

function placeIndicators(root) {
  root.querySelectorAll('.seg, .tabs').forEach((box) => {
    const ind = box.querySelector(':scope > .ind');
    if (!ind) return;
    const on = box.querySelector(':scope > button.on');
    if (!on) { ind.style.opacity = '0'; return; }
    ind.style.opacity = '1';
    ind.style.width = on.offsetWidth + 'px';
    ind.style.transform = `translateX(${on.offsetLeft}px)`;
    if (!ind.dataset.ready) requestAnimationFrame(() => { ind.dataset.ready = '1'; });
  });
}

function go(target) {
  const [page, sub] = String(target || 'overview').split('/');
  if (!pages[page]) return;
  if (sub) state.sub[page] = sub;
  if (state.page !== page) main.scrollTop = 0;
  state.page = page;
  closeMenu();
  hideTip();
  loaders[page] && loaders[page]();
  render();
}

const tasks = new Map();
function setTask(id, label, progress = null) { tasks.set(id, { label, progress }); paintTasks(); }
function endTask(id) { tasks.delete(id); paintTasks(); }
function paintTasks() {
  const bar = $('#topProgress');
  const label = $('#taskLabel');
  const t = [...tasks.values()].pop();
  bar.classList.toggle('on', !!t);
  bar.classList.toggle('indet', !!t && t.progress == null);
  bar.style.setProperty('--p', t && t.progress != null ? Math.max(0.02, Math.min(1, t.progress)) : 0);
  label.innerHTML = t ? `<span class="pulse"></span>${esc(t.label)}${t.progress != null ? ` <b class="num">${nf(t.progress * 100)}%</b>` : ''}` : '';
}

function sysDrive() {
  const s = (state.info && state.info.sysDrive ? state.info.sysDrive : 'C:\\').toUpperCase();
  return state.drives.find((d) => d.mount.toUpperCase() === s) || state.drives[0] || null;
}

function placeNavIndicator() {
  const ind = $('#navInd');
  const on = $('#nav button.on');
  if (!ind) return;
  if (!on) { ind.style.opacity = '0'; return; }
  ind.style.opacity = '1';
  ind.style.height = on.offsetHeight + 'px';
  ind.style.transform = `translateY(${on.offsetTop}px)`;
  if (!ind.dataset.ready) requestAnimationFrame(() => { ind.dataset.ready = '1'; });
}

function updateChrome() {
  $$('#nav [data-page], .side-foot [data-page]').forEach((b) => b.classList.toggle('on', b.dataset.page === state.page));
  placeNavIndicator();
  const meta = pageMeta[state.page];
  const crumb = $('#crumb');
  if (crumb.dataset.page !== state.page) { crumb.dataset.page = state.page; crumb.textContent = meta.title; }
  const sys = sysDrive();
  const pill = $('#freePill');
  const pillHtml = sys ? `<span class="pill-drive">${esc(sys.mount.replace('\\', ''))}</span><span class="pill-bar"><i style="width:${pct(sys.used, sys.size)}%"></i></span><b class="num">${fmt(sys.free)}</b> livres` : '';
  if (pill.dataset.v !== pillHtml) { pill.dataset.v = pillHtml; pill.innerHTML = pillHtml; }
  const badge = (k, v) => { const el = $(`#nav [data-badge="${k}"]`); if (el && el.textContent !== v) el.textContent = v; };
  const safe = sum((state.clean || []).filter((c) => c.group === 'safe'), (c) => c.size);
  badge('clean', safe > 50 * 1024 ** 2 && !state.cleanLoading ? fmt(safe) : '');
  badge('memory', state.mon ? nf(pct(state.mon.mem.used, state.mon.mem.total)) + '%' : '');
  const boostOn = (state.boost || []).filter((b) => b.state === 'on').length;
  badge('boost', boostOn ? `${boostOn} ${boostOn === 1 ? 'ligado' : 'ligados'}` : '');
  badge('disk', state.scanProgress ? 'mapeando' : '');
}

main.addEventListener('scroll', () => { $('.content').classList.toggle('scrolled', main.scrollTop > 64); }, { passive: true });

function pageHead(title, sub = '', acts = '') {
  return `<header class="ph"><div class="ph-text"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${acts ? `<div class="ph-actions">${acts}</div>` : ''}</header>`;
}
function emptyState({ icon = 'info', title, text = '', action = '', tone = '' }) {
  return `<div class="empty ${tone}"><div class="empty-art">${ic(icon, 22)}</div><h3>${title}</h3>${text ? `<p>${text}</p>` : ''}${action ? `<div class="empty-act">${action}</div>` : ''}</div>`;
}
function skRows(n = 5, withIcon = true) {
  let h = '';
  for (let i = 0; i < n; i++) {
    const w = 38 + ((i * 37) % 40);
    h += `<div class="row sk-row" style="--d:${i * 90}ms">${withIcon ? '<span class="sk sk-tile"></span>' : ''}<div class="grow"><span class="sk sk-line" style="width:${w}%"></span><span class="sk sk-line thin" style="width:${w * 0.6 + 10}%"></span></div><span class="sk sk-num"></span></div>`;
  }
  return h;
}
const skLine = (w = '60%', h = 12) => `<span class="sk" style="display:block;width:${w};height:${h}px"></span>`;
function seg(act, items, current, extra = '') {
  return `<div class="seg" ${extra}><i class="ind"></i>${items.map(([v, l, i]) => `<button class="${String(current) === String(v) ? 'on' : ''}" data-act="${act}" data-v="${esc(v)}">${i ? ic(i, 14) : ''}${l ? `<span>${l}</span>` : ''}</button>`).join('')}</div>`;
}
function tabs(act, items, current) {
  return `<nav class="tabs"><i class="ind"></i>${items.map(([v, l, n]) => `<button class="${current === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${l}${n != null && n !== '' ? `<span class="count">${n}</span>` : ''}</button>`).join('')}</nav>`;
}
function chip(text, tone = '', tip = '') { return `<span class="chip ${tone}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${text}</span>`; }
function cb(attrs, checked = false, ind = false) { return `<input type="checkbox" class="cb" ${attrs} ${checked ? 'checked' : ''} ${ind ? 'data-ind="1"' : ''}>`; }
function sw(attrs, on = false, extra = '') { return `<input type="checkbox" class="switch ${extra}" ${attrs} ${on ? 'checked' : ''}>`; }

function toast(msg, err = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.innerHTML = `<span class="toast-ic">${ic(err ? 'alert' : 'check', 15)}</span><div>${esc(msg)}</div>`;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, err ? 6500 : 4200);
}

function modal({ title, body, ok = 'Confirmar', cancel = 'Cancelar', danger = false, icon = '' }) {
  return new Promise((resolve) => {
    const root = $('#modalRoot');
    root.innerHTML = `<div class="modal-bg"><div class="modal" role="dialog">${icon ? `<div class="modal-ic ${danger ? 'bad' : ''}">${ic(icon, 20)}</div>` : ''}<h2>${esc(title)}</h2><div class="modal-body">${body}</div><div class="btns">
      ${cancel ? `<button class="btn" data-r="0">${esc(cancel)}</button>` : ''}<button class="btn ${danger ? 'danger solid' : 'primary'}" data-r="1">${esc(ok)}</button></div></div></div>`;
    const done = (v) => {
      document.removeEventListener('keydown', key, true);
      const bg = root.querySelector('.modal-bg');
      if (bg) bg.classList.add('out');
      setTimeout(() => { root.innerHTML = ''; }, reduceMotion.matches ? 0 : 140);
      resolve(v);
    };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } if (e.key === 'Enter') { e.preventDefault(); done(true); } };
    document.addEventListener('keydown', key, true);
    root.querySelector('.modal-bg').addEventListener('mousedown', (e) => {
      if (e.target.classList.contains('modal-bg')) return done(false);
      const b = e.target.closest('[data-r]');
      if (b) done(b.dataset.r === '1');
    });
    const primary = root.querySelector('[data-r="1"]');
    if (primary) primary.focus();
  });
}

let menuItems = [];
function openMenu(x, y, items, title = '') {
  const el = $('#ctx');
  menuItems = items.filter(Boolean);
  el.innerHTML = `<div class="menu" role="menu">${title ? `<div class="mh">${title}</div>` : ''}${menuItems.map((it, i) => (it.sep ? '<hr>' : `<button data-mi="${i}" class="${it.danger ? 'danger' : ''}" ${it.disabled ? 'disabled' : ''}>${ic(it.icon || 'dot', 15)}<span>${esc(it.label)}</span>${it.hint ? `<kbd>${esc(it.hint)}</kbd>` : ''}</button>`)).join('')}</div>`;
  const m = el.firstChild;
  const w = m.offsetWidth, h = m.offsetHeight;
  const left = Math.max(8, Math.min(x, innerWidth - w - 8));
  const top = Math.max(8, Math.min(y, innerHeight - h - 8));
  m.style.left = left + 'px';
  m.style.top = top + 'px';
  m.style.transformOrigin = `${x - left}px ${y - top}px`;
  el.classList.add('on');
  hideTip();
}
function closeMenu() { const el = $('#ctx'); if (el.classList.contains('on')) { el.classList.remove('on'); el.innerHTML = ''; } }
$('#ctx').addEventListener('mousedown', (e) => {
  const b = e.target.closest('[data-mi]');
  if (!b) return;
  e.preventDefault();
  const it = menuItems[+b.dataset.mi];
  closeMenu();
  if (it && it.run) it.run();
});
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctx')) closeMenu(); }, true);
document.addEventListener('keydown', (e) => {
  const el = $('#ctx');
  if (!el.classList.contains('on')) return;
  const btns = $$('button:not([disabled])', el);
  const cur = btns.indexOf(document.activeElement);
  if (e.key === 'Escape') { closeMenu(); e.preventDefault(); }
  if (e.key === 'ArrowDown') { (btns[cur + 1] || btns[0]).focus(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { (btns[cur - 1] || btns[btns.length - 1]).focus(); e.preventDefault(); }
  if (e.key === 'Enter' && cur >= 0) { btns[cur].dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); e.preventDefault(); }
});
window.addEventListener('blur', closeMenu);
window.addEventListener('resize', () => { closeMenu(); placeIndicators(main); placeNavIndicator(); });
main.addEventListener('scroll', () => { closeMenu(); hideTip(); }, { passive: true });

let tipTimer = 0;
let tipFor = null;
function showTip(el) {
  const tip = $('#tip');
  tip.textContent = el.dataset.tip;
  tip.classList.add('on');
  const r = el.getBoundingClientRect();
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let top = r.top - h - 8;
  if (top < 8) top = r.bottom + 8;
  tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px';
  tip.style.top = top + 'px';
}
function hideTip() { clearTimeout(tipTimer); tipFor = null; $('#tip').classList.remove('on'); }
document.addEventListener('mouseover', (e) => {
  const el = e.target.closest('[data-tip]');
  if (el === tipFor) return;
  hideTip();
  if (!el || !el.dataset.tip) return;
  tipFor = el;
  tipTimer = setTimeout(() => { if (tipFor === el && el.isConnected) showTip(el); }, 280);
});

main.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  if (t.tagName !== 'INPUT') e.preventDefault();
  e.stopPropagation();
  const fn = actions[t.dataset.act];
  if (fn) fn(t, e);
});
main.addEventListener('input', (e) => {
  const t = e.target.closest('[data-input]');
  if (t && actions[t.dataset.input]) actions[t.dataset.input](t, e);
});
main.addEventListener('change', (e) => {
  const t = e.target.closest('[data-change]');
  if (t && actions[t.dataset.change]) actions[t.dataset.change](t, e);
});
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (t && !main.contains(t) && !t.disabled) { e.preventDefault(); const fn = actions[t.dataset.act]; if (fn) fn(t, e); }
});

const iconCache = new Map();
const iconUses = new Map();
let iconTimer = 0;
function loadIcons() {
  main.querySelectorAll('[data-icon]').forEach((el) => {
    const p = el.dataset.icon;
    if (iconCache.has(p)) return;
    iconCache.set(p, null);
    call('icon', p).then((v) => {
      iconCache.set(p, v);
      if (!v) return;
      iconUses.set(v, (iconUses.get(v) || 0) + 1);
      clearTimeout(iconTimer);
      iconTimer = setTimeout(() => { if (main.querySelector(`[data-icon="${CSS.escape(p)}"]`)) render(); }, 250);
    }).catch(() => {});
  });
}
function debounced(fn, ms) { let t = 0; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }
function appIcon(name, iconPath, size = 32) {
  const cached = iconPath && iconCache.get(iconPath);
  if (cached && (iconUses.get(cached) || 0) < 3) return `<span class="app-ic" style="width:${size}px;height:${size}px"><img src="${cached}" alt=""></span>`;
  const h = hue(name);
  return `<span class="app-ic letter" style="width:${size}px;height:${size}px;--h:${h}" ${iconPath ? `data-icon="${esc(iconPath)}"` : ''}>${esc((String(name || '?').trim()[0] || '?').toUpperCase())}</span>`;
}

function countUp(el, to, format, { from = 0, ms = 900 } = {}) {
  if (!el) return;
  if (reduceMotion.matches || !isFinite(to)) { el.innerHTML = format(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    if (!el.isConnected) return;
    el.innerHTML = format(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function bubbleBurst(host, { count = 34, ms = 1900 } = {}) {
  if (!host || reduceMotion.matches) return;
  const r = host.getBoundingClientRect();
  if (r.width < 20 || r.height < 20) return;
  const c = document.createElement('canvas');
  const dpr = devicePixelRatio || 1;
  c.className = 'burst';
  c.width = Math.round(r.width * dpr);
  c.height = Math.round(r.height * dpr);
  Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  document.body.appendChild(c);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const rim = css.getPropertyValue('--bubble-rim').trim() || 'rgba(205,232,255,.9)';
  const fill = css.getPropertyValue('--bubble-fill').trim() || 'rgba(205,232,255,.12)';
  const parts = Array.from({ length: count }, () => ({
    x: r.width * (0.08 + Math.random() * 0.84), rad: 3 + Math.random() * 12, rise: 0.55 + Math.random() * 0.6,
    sway: Math.random() * Math.PI * 2, delay: Math.random() * 520, pop: 0.6 + Math.random() * 0.32
  }));
  const t0 = performance.now();
  const frame = (t) => {
    const el = t - t0;
    g.clearRect(0, 0, r.width, r.height);
    let alive = false;
    for (const p of parts) {
      const life = (el - p.delay) / ms;
      if (life < 0) { alive = true; continue; }
      if (life > 1) continue;
      alive = true;
      const y = r.height + p.rad - life * r.height * p.rise * 1.25;
      const x = p.x + Math.sin(p.sway + life * 7) * 9;
      const popping = life > p.pop;
      const k = popping ? Math.min(1, (life - p.pop) / 0.07) : 0;
      if (popping && k >= 1) continue;
      const rr = p.rad * (1 + k * 0.6);
      g.globalAlpha = (1 - k) * Math.min(1, life * 6);
      g.beginPath();
      g.arc(x, y, rr, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = popping ? 1 : 1.4;
      g.strokeStyle = rim;
      g.stroke();
      if (!popping) {
        g.beginPath();
        g.ellipse(x - rr * 0.35, y - rr * 0.38, rr * 0.32, rr * 0.15, -0.65, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,.92)';
        g.fill();
      }
    }
    if (alive) requestAnimationFrame(frame); else c.remove();
  };
  requestAnimationFrame(frame);
}

actions.go = (t) => go(t.dataset.page);
actions.reveal = (t) => call('reveal', t.dataset.path).catch(() => {});
actions.openPath = (t) => call('open', t.dataset.path).catch(() => {});
actions.toggle = (t) => { const k = t.dataset.key; state.open.has(k) ? state.open.delete(k) : state.open.add(k); render(); };
actions.copyPath = (t) => copyText(t.dataset.path);

async function copyText(text) {
  try { await call('copyText', text); } catch { try { await navigator.clipboard.writeText(text); } catch { return toast('Não foi possível copiar.', true); } }
  toast('Caminho copiado.');
}

async function runTrash(entries, { permanent = false, care = false } = {}) {
  const total = sum(entries, (e) => e.size || 0);
  const n = entries.length;
  const ok = await modal({
    title: permanent ? `Apagar ${fmt(total)} de vez?` : `Mover ${fmt(total)} para a Lixeira?`,
    icon: 'trash', danger: permanent || care,
    body: `<p>${plural(n, 'item', 'itens')} ${permanent ? (n === 1 ? 'será apagado definitivamente. Não dá para desfazer.' : 'serão apagados definitivamente. Não dá para desfazer.') : (n === 1 ? 'vai para a Lixeira. Dá para restaurar enquanto ela não for esvaziada.' : 'vão para a Lixeira. Dá para restaurar enquanto ela não for esvaziada.')}</p>
      ${care ? '<p class="t-bad">A seleção inclui backups ou dados que não podem ser recriados.</p>' : ''}<p class="t-dim">Arquivos em uso ficam onde estão.</p>`,
    ok: permanent ? 'Apagar' : 'Mover para a Lixeira'
  });
  if (!ok) return null;
  state.cleanBusy = { done: 0, total: n };
  setTask('trash', permanent ? 'Apagando' : 'Movendo para a Lixeira', 0);
  render();
  let off = null;
  try { off = api.onCleanProgress((p) => { state.cleanBusy = p; setTask('trash', permanent ? 'Apagando' : 'Movendo para a Lixeira', p.total ? p.done / p.total : null); if (state.page === 'clean') render(); }); } catch { off = null; }
  let r;
  try { r = await call('cleanRun', { items: entries, permanent }); } catch (e) { r = { freed: 0, moved: 0, failed: entries.map((x) => ({ path: x.path, error: e.message })) }; }
  if (off) off();
  state.cleanBusy = null;
  endTask('trash');
  if (r.failed.length) toast(`${r.failed.length === 1 ? '1 item não pôde' : r.failed.length + ' itens não puderam'} ser removidos (em uso ou sem permissão).`, true);
  loadDrives();
  return r;
}

async function loadDrives() {
  try { state.drives = await call('drives'); } catch { state.drives = state.drives || []; }
  updateChrome();
}

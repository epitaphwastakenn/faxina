'use strict';

const cleanIcons = { 'old-recycle': 'archive', 'user-temp': 'clock', 'win-temp': 'window', 'browser-cache': 'globe', 'app-cache': 'box', 'dev-cache': 'code', crash: 'alert', 'update-cache': 'download', delivery: 'truck', recycle: 'trash', large: 'weight', 'old-downloads': 'download', 'dup-downloads': 'copy', installers: 'disc', 'windows-old': 'archive', 'ios-backup': 'phone', 'vm-disks': 'server' };
const cleanGroups = [
  ['safe', 'Seguro para limpar', 'Caches e temporários que os apps recriam sozinhos', 'good'],
  ['review', 'Revise antes', 'São arquivos seus. Dê uma olhada antes de apagar', 'warn'],
  ['care', 'Com cuidado', 'Backups e dados que não voltam depois de apagados', 'bad']
];
const autoCats = [
  ['user-temp', 'Temporários do usuário', false], ['browser-cache', 'Cache dos navegadores', false], ['app-cache', 'Cache de apps', false],
  ['dev-cache', 'Caches de desenvolvimento', false], ['crash', 'Relatórios de erro', false], ['win-temp', 'Temporários do Windows', true], ['update-cache', 'Downloads do Windows Update', true]
];
const usedSource = { steam: 'uso registrado pelo Steam', data: 'uso estimado pelos arquivos do app', userassist: 'uso registrado pelo Windows', prefetch: 'uso registrado pelo Windows' };

async function loadClean() {
  if (state.cleanLoading) return;
  state.cleanLoading = true;
  state.clean = [];
  setTask('clean', 'Procurando o que dá para limpar');
  render();
  try { state.clean = await call('cleanAnalyze'); state.cleanAt = Date.now(); } catch (e) { toast('Falha ao analisar: ' + e.message, true); }
  state.cleanLoading = false;
  endTask('clean');
  const targets = cleanTargets();
  for (const p of [...state.selClean.keys()]) if (!targets.has(p)) state.selClean.delete(p);
  render();
}
listen('onCleanPartial', (r) => { if (state.cleanLoading) { state.clean = (state.clean || []).filter((c) => c.id !== r.id).concat(r); render(); } });

async function loadSuggest(force = false) {
  if (state.suggestLoading || (state.suggest && !force)) return;
  state.suggestLoading = true;
  if (state.page === 'clean') render();
  try { state.suggest = await call('cleanSuggestions'); state.suggestErr = null; } catch (e) { state.suggestErr = e.message; state.suggest = state.suggest || null; }
  state.suggestLoading = false;
  render();
}
async function loadAuto() {
  try { state.auto = await call('autoCleanConfig'); state.autoErr = null; } catch (e) { state.autoErr = e.message; }
  try { state.autoLog = await call('autoCleanLog'); } catch { state.autoLog = state.autoLog || []; }
  render();
}
async function loadProblems() {
  if (state.problemsLoading) return;
  state.problemsLoading = true;
  render();
  try { state.problems = await call('problems'); state.problemsErr = null; } catch (e) { state.problemsErr = e.message; }
  state.problemsLoading = false;
  render();
}
listen('onAutoClean', (r) => {
  state.autoLog = [r, ...(state.autoLog || [])].slice(0, 30);
  if (r && r.freed > 0) toast(`A limpeza automática liberou ${fmt(r.freed)}.`);
  call('autoCleanConfig').then((c) => { state.auto = c; render(); }).catch(() => {});
});

loaders.clean = () => {
  const t = state.sub.clean;
  if (!state.clean && !state.cleanLoading) loadClean();
  if (t === 'suggest' || !state.suggest) loadSuggest();
  if (t === 'auto' && !state.auto) loadAuto();
  if (t === 'problems' && !state.problems) loadProblems();
};

function cleanTargets() {
  const m = new Map();
  for (const c of state.clean || []) for (const it of c.items) for (const ch of it.children || []) m.set(ch.path, { ...ch, group: c.group });
  return m;
}
const catBlocked = (c) => c.action !== 'clean' || (c.admin && !(state.info && state.info.admin));
function selectCategory(c, on) {
  for (const it of c.items) for (const ch of it.children || []) on ? state.selClean.set(ch.path, { size: ch.size, group: c.group }) : state.selClean.delete(ch.path);
}
function selState(children) {
  const n = children.filter((ch) => state.selClean.has(ch.path)).length;
  return n === 0 ? [false, false] : n === children.length ? [true, false] : [false, true];
}

pages.clean = () => {
  const t = state.sub.clean || 'list';
  const list = state.clean || [];
  const sg = state.suggest;
  const nSuggest = sg ? (sg.oldApps || []).length + (sg.oldFolders || []).length : '';
  const pr = state.problems;
  const nProb = pr ? (pr.files || []).filter((f) => !f.benign).length : '';
  const sub = state.cleanLoading ? 'Procurando caches, temporários e sobras…' : state.cleanAt ? `Analisado ${ago(state.cleanAt)}, em ${plural(list.length, 'categoria', 'categorias')}.` : 'O que dá para tirar do disco sem perder nada seu.';
  const head = pageHead('Limpeza', sub, `<button class="btn" data-act="cleanRescan" ${state.cleanLoading ? 'disabled' : ''}>${ic('refresh', 15)}Analisar de novo</button>`);
  const tb = tabs('cleanTab', [['list', 'O que limpar'], ['suggest', 'Sugestões', nSuggest || ''], ['auto', 'Automática'], ['problems', 'Com problema', nProb || '']], t);
  let body = '';
  if (t === 'suggest') body = suggestTab();
  else if (t === 'auto') body = autoCleanPanel() + autoLogPanel();
  else if (t === 'problems') body = problemsTab();
  else body = cleanListTab();
  return head + tb + body;
};
actions.cleanTab = (t) => go('clean/' + t.dataset.v);

function doneCard() {
  const d = state.cleanDone;
  if (!d) return '';
  const what = d.kind === 'recycle' ? 'saíram da Lixeira' : d.kind === 'bins' ? 'saíram das Lixeiras antigas' : d.permanent ? 'liberados no disco' : 'foram para a Lixeira';
  const note = d.kind === 'trash' && !d.permanent ? 'Nada se perde por engano: o espaço volta quando você esvaziar a Lixeira.' : 'O espaço já voltou para o disco.';
  return `<section class="panel done-card" id="doneCard" data-k="done${d.at}"><span class="done-mark">${ic('check', 28)}</span><div class="grow"><div class="display num" id="doneNum">${fmtBig(d.amount)}</div><div class="t1">${what}</div><div class="t2">${note}${d.locked && d.locked.length ? ` Ficaram para trás arquivos em uso por ${esc(d.locked.slice(0, 3).join(', '))}.` : ''}</div></div>
    ${d.kind === 'trash' && !d.permanent ? '<button class="btn" data-act="emptyRecycle">Esvaziar Lixeira</button>' : ''}<button class="btn ghost icon" data-act="closeDone" data-tip="Fechar">${ic('close', 15)}</button></section>`;
}

function cleanListTab() {
  const list = state.clean || [];
  if (state.cleanBusy) {
    const b = state.cleanBusy;
    return `<section class="panel busy"><div class="over">Limpando</div><div class="display num">${nf(b.done)}<small>de ${nf(b.total)}</small></div><div class="bar"><i style="width:${pct(b.done, b.total)}%;background:var(--accent)"></i></div><div class="mono ellip">${esc(midPath(b.path || '', 90))}</div></section>`;
  }
  const selSize = sum([...state.selClean.values()], (v) => v.size);
  const totals = Object.fromEntries(cleanGroups.map(([g]) => [g, sum(list.filter((c) => c.group === g), (c) => c.size)]));
  const maxT = Math.max(1, ...Object.values(totals));
  const summary = `<section class="panel clean-sum"><div class="cs-num"><div class="over">Pode sair sem você perder nada</div><div class="display num">${state.cleanLoading && !totals.safe ? skLine('150px', 46) : fmtBig(totals.safe)}</div><div class="t-dim">${totals.review + totals.care ? `e mais ${fmt(totals.review + totals.care)} para você revisar` : state.cleanLoading ? 'ainda procurando…' : 'nada pendente para revisar'}</div></div>
    <div class="cs-bars">${cleanGroups.map(([g, title, , tone]) => `<div class="cs-bar"><span class="dot ${tone}"></span><span class="cs-label">${title}</span><span class="bar"><i style="width:${pct(totals[g], maxT)}%" class="bg-${tone}"></i></span><b class="num">${fmt(totals[g])}</b></div>`).join('')}</div></section>`;
  const groups = cleanGroups.map(([g, title, desc, tone]) => {
    const cats = list.filter((c) => c.group === g && (c.size > 0 || c.unreadable || c.id === 'recycle')).sort((a, b) => b.size - a.size);
    if (!cats.length && !state.cleanLoading) return '';
    const selectable = cats.filter((c) => !catBlocked(c));
    const all = selectable.flatMap((c) => c.items.flatMap((i) => i.children || []));
    const [on] = selState(all);
    return `<div class="sec-h" data-k="h${g}"><span class="dot ${tone}"></span><h2>${title}</h2><p>${desc}</p><div class="sp"></div>${all.length ? `<button class="link" data-act="selGroup" data-g="${g}">${on ? 'Desmarcar tudo' : 'Selecionar tudo'}</button>` : ''}<b class="num sec-total">${fmt(sum(cats, (c) => c.size))}</b></div>
      <section class="panel" data-k="p${g}">${cats.map(catRow).join('')}${state.cleanLoading ? skRows(cats.length ? 1 : 3) : ''}</section>`;
  }).join('');
  const bar = state.selClean.size ? `<div class="actionbar"><div class="grow"><b class="num">${fmt(selSize)}</b> <span class="t-dim">em ${plural(state.selClean.size, 'item', 'itens')}</span></div>
    <label class="check-label">${cb('data-act="permanent"', state.permanent)}Apagar direto, sem passar pela Lixeira</label>
    <button class="btn ghost" data-act="cleanClear">Limpar seleção</button>
    <button class="btn ${state.permanent ? 'danger solid' : 'primary'}" data-act="cleanRun">${ic('trash', 15)}${state.permanent ? 'Apagar' : 'Mover para a Lixeira'}</button></div>` : '';
  return doneCard() + summary + groups + bar;
}

function catRow(c) {
  const key = 'c:' + c.id;
  const open = state.open.has(key);
  const all = c.items.flatMap((i) => i.children || []);
  const blocked = catBlocked(c);
  const admin = state.info && state.info.admin;
  const chips = c.admin ? chip(admin ? 'Admin' : 'Requer admin', admin ? 'warn' : '', admin ? '' : 'Reinicie o Faxina como administrador para limpar isto') : '';
  let actionBtn = '';
  if (c.action === 'empty-recycle' && c.size) actionBtn = '<button class="btn sm" data-act="emptyRecycle">Esvaziar</button>';
  if (c.action === 'purge-bins') actionBtn = admin ? (c.size ? '<button class="btn sm danger" data-act="purgeBins">Apagar de vez</button>' : '') : '<button class="btn sm" data-act="relaunchAdmin">Medir no modo admin</button>';
  if (c.action === 'cleanmgr') actionBtn = '<button class="btn sm" data-act="cleanmgr">Limpeza de Disco</button>';
  const [on, ind] = selState(all);
  const count = c.action === 'purge-bins' ? plural(c.items.length, 'pasta', 'pastas') : plural(c.files || 0, 'item', 'itens');
  const items = open ? `<div class="sub-rows">${c.items.map((it) => {
    const ch = it.children || [];
    const [ion, iind] = selState(ch);
    return `<div class="row child" data-k="${esc(it.path)}">${!blocked && ch.length ? cb(`data-act="selItem" data-cat="${esc(c.id)}" data-path="${esc(it.path)}"`, ion, iind) : '<span class="cb-gap"></span>'}
      <div class="grow"><div class="t1 ellip">${esc(String(it.label).split(" — ").join(" › "))}${it.note ? ` <span class="t-dim">${esc(it.note)}</span>` : ''}</div><div class="mono t2 ellip" title="${esc(it.path)}">${esc(midPath(it.path, 84))}</div></div>
      ${it.mtime ? `<span class="t-dim when">${fmtDate(it.mtime)}</span>` : ''}
      ${it.unreadable ? '' : `<button class="btn ghost sm" data-act="reveal" data-path="${esc(it.path)}">Mostrar</button>`}<span class="size num">${it.unreadable ? '<span class="t-dim" data-tip="Só dá para medir no modo administrador">?</span>' : fmt(it.size)}</span></div>`;
  }).join('') || '<div class="row child t-dim">Nada encontrado.</div>'}</div>` : '';
  const size = c.unreadable && !c.size ? '<span class="t-dim">?</span>' : fmt(c.size);
  return `<div class="row cat${open ? ' open' : ''}" data-k="${esc(c.id)}">${blocked || !all.length ? '<input type="checkbox" class="cb" disabled>' : cb(`data-act="selCat" data-cat="${esc(c.id)}"`, on, ind)}
    <span class="tile">${ic(cleanIcons[c.id] || 'folder', 17)}</span>
    <div class="grow click" data-act="toggle" data-key="${key}"><div class="t1">${esc(c.name)} ${chips}</div><div class="t2 ellip">${esc(c.desc)}. ${count}.</div></div>
    ${actionBtn}<span class="size num">${size}</span><button class="btn ghost sm icon chev" data-act="toggle" data-key="${key}">${ic('chevronDown', 15)}</button></div>${items}`;
}

actions.selCat = (t) => { const c = state.clean.find((x) => x.id === t.dataset.cat); const all = c.items.flatMap((i) => i.children || []); selectCategory(c, !all.every((ch) => state.selClean.has(ch.path))); render(); };
actions.selItem = (t) => {
  const c = state.clean.find((x) => x.id === t.dataset.cat);
  const it = c.items.find((i) => i.path === t.dataset.path);
  const on = !it.children.every((ch) => state.selClean.has(ch.path));
  for (const ch of it.children) on ? state.selClean.set(ch.path, { size: ch.size, group: c.group }) : state.selClean.delete(ch.path);
  render();
};
actions.selGroup = (t) => {
  const cats = (state.clean || []).filter((c) => c.group === t.dataset.g && !catBlocked(c));
  const all = cats.flatMap((c) => c.items.flatMap((i) => i.children || []));
  const on = !all.every((ch) => state.selClean.has(ch.path));
  for (const c of cats) selectCategory(c, on);
  render();
};
actions.permanent = (t) => { state.permanent = t.checked; render(); };
actions.cleanClear = () => { state.selClean.clear(); render(); };
actions.cleanRescan = () => { state.cleanDone = null; loadClean(); if (state.sub.clean === 'suggest') loadSuggest(true); if (state.sub.clean === 'problems') loadProblems(); };
actions.closeDone = () => { state.cleanDone = null; render(); };
actions.cleanmgr = () => call('cleanmgr').catch(() => {});
function celebrate(kind, amount, extra = {}) {
  state.cleanDone = { kind, amount, at: Date.now(), ...extra };
  if (state.page === 'clean' && (state.sub.clean || 'list') === 'list') {
    render();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const card = $('#doneCard');
      if (!card) return;
      bubbleBurst(card);
      countUp($('#doneNum'), amount, (v) => fmtBig(v), { ms: 1000 });
    }));
  }
}

actions.emptyRecycle = async () => {
  const rc = (state.clean || []).find((c) => c.id === 'recycle');
  const ok = await modal({ title: 'Esvaziar a Lixeira?', icon: 'trash', danger: true, body: `<p>Os itens da sua Lixeira${rc && rc.size ? ` (${fmt(rc.size)})` : ''} serão apagados de vez e o espaço volta para o disco. Não dá para desfazer.</p>`, ok: 'Esvaziar' });
  if (!ok) return;
  try { await call('emptyRecycle'); celebrate('recycle', rc ? rc.size : 0); if (state.page !== 'clean') toast('Lixeira esvaziada.'); } catch (e) { toast(e.message, true); }
  loadClean(); loadDrives();
};
actions.purgeBins = async () => {
  const c = (state.clean || []).find((x) => x.id === 'old-recycle');
  if (!c) return;
  const paths = c.items.map((i) => i.path);
  const ok = await modal({ title: `Apagar ${fmt(c.size)} de Lixeiras antigas?`, icon: 'archive', danger: true, body: `<p>${plural(paths.length, 'pasta', 'pastas')} de Lixeira ${paths.length === 1 ? 'sobrou' : 'sobraram'} de instalações anteriores do Windows ou de usuários que não existem mais neste PC. Esses arquivos já tinham sido apagados e não aparecem na sua Lixeira.</p><p>Eles serão apagados de vez. Não dá para desfazer.</p>`, ok: 'Apagar de vez' });
  if (!ok) return;
  setTask('bins', 'Apagando Lixeiras antigas');
  let r;
  try { r = await call('cleanPurgeBins', paths); } catch (e) { r = { freed: 0, failed: [{ error: e.message }] }; }
  endTask('bins');
  if (r.freed > 0) celebrate('bins', r.freed);
  if (r.failed && r.failed.length) toast(`${r.failed.length === 1 ? 'Uma pasta não pôde' : r.failed.length + ' pastas não puderam'} ser apagadas por completo.`, true);
  loadClean(); loadDrives();
};
actions.cleanRun = async () => {
  const entries = [...state.selClean.entries()].map(([path, v]) => ({ path, size: v.size }));
  const care = [...state.selClean.values()].some((v) => v.group === 'care');
  const permanent = state.permanent;
  const r = await runTrash(entries, { permanent, care });
  if (!r) return render();
  state.selClean.clear();
  const locked = [...new Set(r.failed.flatMap((f) => f.lockedBy || []))];
  celebrate('trash', permanent ? r.freed : r.moved, { permanent, locked });
  loadClean();
};

function suggestTab() {
  if (state.suggestLoading && !state.suggest) return `<div class="sec-h"><h2>Apps que você não usa</h2></div><section class="panel">${skRows(4)}</section>`;
  if (!state.suggest) return `<section class="panel">${emptyState({ icon: 'bubbles', title: 'Sugestões indisponíveis', text: 'Esta versão ainda não consegue sugerir apps e pastas esquecidas.' + (state.suggestErr ? ` <span class="t-dim">(${esc(state.suggestErr)})</span>` : ''), action: '<button class="btn" data-act="suggestRetry">Tentar de novo</button>' })}</section>`;
  const apps = state.suggest.oldApps || [];
  const folders = state.suggest.oldFolders || [];
  const appRows = apps.map((a) => {
    const full = (state.apps || []).find((x) => x.id === a.id);
    const loc = a.location || (full && full.location);
    const meta = [a.publisher ? esc(a.publisher) : '', a.lastUsed ? usedSource[a.lastUsedSource] || '' : 'sem registro de uso'].filter(Boolean).join(', ');
    return `<div class="row" data-k="${esc(a.id)}">${appIcon(a.name, full && full.icon && /\.(exe|ico)$/i.test(full.icon) ? full.icon : '', 32)}<div class="grow"><div class="t1">${esc(appSentence(a))}</div><div class="t2 ellip">${meta}</div></div>
      ${a.drive ? `<span class="drive-tag">${esc(String(a.drive).replace('\\', ''))}</span>` : ''}<span class="size num">${a.size ? fmt(a.size) : '—'}</span>
      ${loc ? `<button class="btn ghost sm" data-act="openPath" data-path="${esc(loc)}">Mostrar</button>` : ''}<button class="btn sm" data-act="uninstall" data-id="${esc(a.id)}" data-name="${esc(a.name)}">Desinstalar</button></div>`;
  }).join('');
  const folderRows = folders.map((f) => `<div class="row"><span class="tile">${ic('folder', 16)}</span><div class="grow"><div class="t1">${esc(f.sentence || `${f.name} não é mexida desde ${sinceMonth(f.mtime)}`)}</div><div class="mono t2 ellip" title="${esc(f.path)}">${esc(midPath(f.path, 84))}</div></div>
    <span class="t-dim when">${fmtDate(f.mtime)}</span><span class="size num">${fmt(f.size)}</span>
    <button class="btn ghost sm" data-act="reveal" data-path="${esc(f.path)}">Mostrar</button><button class="btn sm" data-act="trashOne" data-path="${esc(f.path)}" data-size="${f.size}">${ic('trash', 14)}Lixeira</button></div>`).join('');
  return `<div class="sec-h"><h2>Apps que você não usa</h2><p>Pela última vez que foram abertos. Desinstalar abre o desinstalador do próprio app.</p><div class="sp"></div><b class="num sec-total">${fmt(sum(apps, (a) => a.size))}</b></div>
    <section class="panel">${appRows || emptyState({ icon: 'check', title: 'Nenhum app esquecido', text: 'Todos os apps grandes foram usados recentemente.' })}</section>
    <div class="sec-h"><h2>Pastas esquecidas</h2><p>Pastas grandes que ninguém abre há meses.</p><div class="sp"></div><b class="num sec-total">${fmt(sum(folders, (f) => f.size))}</b></div>
    <section class="panel">${folderRows || emptyState({ icon: 'folder', title: 'Nenhuma pasta esquecida', text: 'Não achei pastas grandes paradas há muito tempo.' })}</section>`;
}
actions.suggestRetry = () => loadSuggest(true);
actions.trashOne = async (t) => {
  const r = await runTrash([{ path: t.dataset.path, size: +t.dataset.size }]);
  if (!r) return render();
  if (!r.failed.length && state.suggest) state.suggest.oldFolders = (state.suggest.oldFolders || []).filter((f) => f.path !== t.dataset.path);
  if (r.moved) toast(`${fmt(r.moved)} movidos para a Lixeira.`);
  render();
};

function autoCleanPanel() {
  if (!state.auto && !state.autoErr) return `<section class="panel">${skRows(4, false)}</section>`;
  if (!state.auto) return `<section class="panel">${emptyState({ icon: 'clock', title: 'Limpeza automática indisponível', text: 'Esta versão ainda não tem a limpeza automática.', action: '<button class="btn" data-act="autoRetry">Tentar de novo</button>' })}</section>`;
  const c = state.auto;
  const admin = state.info && state.info.admin;
  const cats = new Set(c.categories || []);
  const dis = c.enabled ? '' : 'disabled';
  const last = (state.autoLog || [])[0];
  return `<section class="panel form">
    <div class="opt"><div class="grow"><div class="t1">Limpar caches automaticamente</div><div class="t2">O Faxina limpa sozinho, em segundo plano, só o que é seguro. Tudo vai direto, sem passar pela Lixeira.</div></div>${sw('data-act="autoSet" data-k="enabled"', c.enabled)}</div>
    <div class="opt ${dis}"><div class="grow"><div class="t1">Com que frequência</div></div>${seg('autoEvery', [[1, 'Todo dia'], [3, '3 dias'], [7, 'Semana'], [14, '2 semanas'], [30, 'Mês']], c.everyDays, dis)}</div>
    <div class="opt ${dis}"><div class="grow"><div class="t1">Só de apps parados há</div><div class="t2">Deixa em paz o cache dos apps que você usou nesse período.</div></div>${seg('autoUnused', [[0, 'Qualquer'], [7, '7 dias'], [30, '30 dias'], [90, '90 dias']], c.unusedDays || 0, dis)}</div>
    <div class="opt ${dis}"><div class="grow"><div class="t1">Pular apps abertos</div><div class="t2">Não mexe em nada de um app que está rodando.</div></div>${sw(`data-act="autoSet" data-k="skipRunning" ${dis}`, c.skipRunning)}</div>
    <div class="opt col ${dis}"><div class="t1">O que entra na limpeza</div><div class="cat-picks">${autoCats.map(([id, label, needsAdmin]) => `<label class="pick${needsAdmin && !admin ? ' locked' : ''}" ${needsAdmin && !admin ? 'data-tip="Requer o modo administrador"' : ''}>${cb(`data-act="autoCat" data-id="${id}" ${dis} ${needsAdmin && !admin ? 'disabled' : ''}`, cats.has(id))}<span>${label}</span>${needsAdmin ? ic('shield', 13) : ''}</label>`).join('')}</div></div>
    <div class="opt foot"><div class="grow t2">${c.enabled && c.nextRun ? `Próxima limpeza em <b>${fmtDate(c.nextRun)}</b>.` : 'Desligada.'}${last ? ` A última foi ${ago(last.at)} e liberou ${fmt(last.freed)}.` : c.lastRun ? ` A última foi ${ago(c.lastRun)}.` : ''}</div><button class="btn" data-act="autoRun" ${state.autoBusy ? 'disabled' : ''}>${ic('play', 14)}${state.autoBusy ? 'Limpando…' : 'Executar agora'}</button></div>
  </section>`;
}
function autoLogPanel() {
  const log = state.autoLog || [];
  return `<div class="sec-h"><h2>Registro</h2><p>As últimas limpezas automáticas.</p></div><section class="panel">${log.length ? log.slice(0, 12).map((r) => `<div class="row"><span class="tile sm">${ic('broom', 14)}</span><div class="grow"><div class="t1">${r.freed > 0 ? `Liberou <b>${fmt(r.freed)}</b>` : 'Nada para limpar'} <span class="t-dim">em ${fmtDate(r.at)}, às ${new Date(r.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span></div>
    <div class="t2 ellip">${(r.cleaned || []).map((x) => `${esc(x.name)} ${fmt(x.size)}`).join(', ') || '—'}</div></div>${(r.skipped || []).length ? chip(`${r.skipped.length} pulados`, '', r.skipped.map((s) => `${s.name}: ${s.reason}`).join('\n')) : ''}</div>`).join('') : emptyState({ icon: 'clock', title: 'Nenhuma limpeza ainda', text: 'Quando a limpeza automática rodar, o resultado aparece aqui.' })}</section>`;
}
async function saveAuto(patch) {
  try { state.auto = await call('autoCleanConfig', patch); } catch (e) { toast(e.message, true); }
  render();
}
actions.autoRetry = () => { state.autoErr = null; loadAuto(); };
actions.autoSet = (t) => saveAuto({ [t.dataset.k]: t.checked });
actions.autoEvery = (t) => saveAuto({ everyDays: +t.dataset.v });
actions.autoUnused = (t) => saveAuto({ unusedDays: +t.dataset.v });
actions.autoCat = (t) => { const s = new Set(state.auto.categories || []); t.checked ? s.add(t.dataset.id) : s.delete(t.dataset.id); saveAuto({ categories: [...s] }); };
actions.autoRun = async () => {
  const n = (state.auto.categories || []).length;
  const ok = await modal({ title: 'Limpar caches agora?', icon: 'broom', body: `<p>O Faxina vai limpar ${plural(n, 'categoria', 'categorias')} escolhidas na limpeza automática, respeitando as regras acima. Os arquivos são apagados direto.</p>`, ok: 'Limpar agora' });
  if (!ok) return;
  state.autoBusy = true; render();
  try { const r = await call('autoCleanRun'); toast(r && r.freed > 0 ? `Limpeza concluída: ${fmt(r.freed)} liberados.` : 'Limpeza concluída. Não havia nada para tirar.'); } catch (e) { toast(e.message, true); }
  state.autoBusy = false;
  loadAuto(); loadDrives();
};

const problemKinds = { corrupt: ['fileX', 'Corrompido', 'bad'], locked: ['lock', 'Em uso', 'warn'], denied: ['ban', 'Acesso negado', ''], other: ['alert', 'Erro', ''] };
const healthLabel = { Healthy: ['Saudável', 'good'], Warning: ['Atenção', 'warn'], Unhealthy: ['Com problema', 'bad'], Unknown: ['Desconhecido', ''] };

function problemsTab() {
  const admin = state.info && state.info.admin;
  const p = state.problems;
  const adminCard = admin ? '' : `<section class="panel admin-card"><div class="ac-art">${ic('shield', 26)}</div><div class="grow"><h3>Veja o que não dá para limpar, e por quê</h3>
    <p>No modo administrador o Faxina encontra arquivos corrompidos, travados por outro programa ou com acesso negado, mostra quem está segurando cada um e verifica a saúde dos discos.</p>
    <button class="btn primary" data-act="relaunchAdmin">${ic('shield', 15)}Reiniciar como administrador</button></div></section>`;
  if (state.problemsLoading && !p) return adminCard + `<section class="panel">${skRows(4)}</section>`;
  if (!p) return adminCard + (admin ? `<section class="panel">${emptyState({ icon: 'wrench', title: 'Verificação indisponível', text: 'Esta versão ainda não lista arquivos com problema.', action: '<button class="btn" data-act="problemsRetry">Tentar de novo</button>' })}</section>` : '');
  const vols = p.volumes || [];
  const files = p.files || [];
  const real = files.filter((f) => !f.benign);
  const benign = files.filter((f) => f.benign);
  const volRows = vols.map((v) => {
    const [hl, tone] = healthLabel[v.health] || healthLabel.Unknown;
    const busy = state.volumeBusy.has(v.drive);
    return `<div class="row"><span class="tile">${ic('drive', 16)}</span><div class="grow"><div class="t1">${esc(String(v.drive).replace('\\', ''))} ${chip(hl, tone)} ${v.dirty ? chip('marcado para verificação', 'warn') : ''}</div><div class="t2">${v.dirty ? 'O Windows quer verificar esta unidade na próxima reinicialização.' : 'Nenhum erro de sistema de arquivos registrado.'}</div></div>
      <button class="btn sm" data-act="volScan" data-drive="${esc(v.drive)}" ${busy || !admin ? 'disabled' : ''}>${busy ? 'Verificando…' : 'Verificar agora'}</button><button class="btn ghost sm" data-act="volChkdsk" data-drive="${esc(v.drive)}" ${!admin ? 'disabled' : ''}>Agendar chkdsk</button></div>`;
  }).join('');
  const fileRow = (f) => {
    const [icon, label, tone] = problemKinds[f.kind] || problemKinds.other;
    const who = f.lockedBy || state.locks[f.path];
    return `<div class="row"><span class="tile ${tone}">${ic(icon, 16)}</span><div class="grow"><div class="t1 ellip">${esc(baseName(f.path))} ${chip(label, tone)}</div><div class="t2 ellip">${esc(f.message || '')}${who && who.length ? `, em uso por <b>${esc(who.join(', '))}</b>` : ''}</div><div class="mono t2 ellip" title="${esc(f.path)}">${esc(midPath(f.path, 84))}</div></div>
      ${f.size ? `<span class="size num">${fmt(f.size)}</span>` : ''}${f.kind === 'locked' && !who ? `<button class="btn ghost sm" data-act="whoLocks" data-path="${esc(f.path)}">Quem está usando?</button>` : ''}<button class="btn ghost sm" data-act="reveal" data-path="${esc(f.path)}">Mostrar</button></div>`;
  };
  const bOpen = state.open.has('benign');
  return adminCard + (vols.length ? `<div class="sec-h"><h2>Saúde dos discos</h2><p>${p.scannedAt ? 'Verificado ' + ago(p.scannedAt) : 'Pelo Windows'}</p></div><section class="panel">${volRows}</section>` : '') +
    `<div class="sec-h"><h2>Arquivos que não deu para limpar</h2><p>Encontrados no mapa do disco e nas limpezas.</p><div class="sp"></div><button class="link" data-act="problemsRetry">Atualizar</button></div>
    <section class="panel">${real.map(fileRow).join('') || emptyState({ icon: 'check', title: 'Nenhum arquivo com problema', text: 'Tudo o que o Faxina tentou ler ou limpar estava acessível.' })}
    ${benign.length ? `<button class="row benign-toggle" data-act="toggle" data-key="benign"><span class="tile sm">${ic(bOpen ? 'chevronDown' : 'chevronRight', 14)}</span><div class="grow t2">${plural(benign.length, 'item protegido', 'itens protegidos')} do Windows, normais e sem risco</div></button>${bOpen ? benign.map(fileRow).join('') : ''}` : ''}</section>`;
}
actions.problemsRetry = () => { state.problemsErr = null; loadProblems(); };
actions.whoLocks = async (t) => {
  try { state.locks[t.dataset.path] = await call('problemsLocks', t.dataset.path); } catch { state.locks[t.dataset.path] = []; }
  if (!state.locks[t.dataset.path].length) toast('Nenhum programa está segurando esse arquivo agora.');
  render();
};
actions.volScan = async (t) => {
  const d = t.dataset.drive;
  state.volumeBusy.add(d); setTask('vol', `Verificando ${d}`); render();
  try { const r = await call('problemsScanVolume', d); toast(r.message || (r.result === 'NoErrorsFound' ? `${d} está sem erros.` : `Resultado: ${r.result}`), !r.ok); } catch (e) { toast(e.message, true); }
  state.volumeBusy.delete(d); endTask('vol');
  loadProblems();
};
actions.volChkdsk = async (t) => {
  const d = t.dataset.drive;
  const ok = await modal({ title: `Agendar verificação de ${d}?`, icon: 'wrench', body: '<p>O chkdsk vai rodar na próxima vez que o Windows iniciar, antes da área de trabalho aparecer. Em discos grandes pode levar alguns minutos.</p>', ok: 'Agendar' });
  if (!ok) return;
  try { const r = await call('problemsScheduleChkdsk', d); toast(r.message || 'Verificação agendada.', !r.ok); } catch (e) { toast(e.message, true); }
  loadProblems();
};

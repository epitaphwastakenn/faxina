'use strict';

async function loadApps() {
  if (state.appsLoading) return;
  state.appsLoading = true;
  setTask('apps', 'Lendo os programas instalados');
  render();
  try { state.apps = await call('appsList'); } catch (e) { toast('Falha ao ler apps: ' + e.message, true); state.apps = []; }
  state.appsLoading = false;
  state.appsMeasuring = true;
  setTask('apps', 'Medindo o tamanho real dos apps');
  render();
  call('appsMeasure').catch(() => {}).finally(() => { state.appsMeasuring = false; endTask('apps'); render(); });
  call('appsLeftovers').then((l) => { state.leftovers = l || []; render(); }).catch(() => { state.leftovers = []; });
}
const appsRerender = debounced(() => { if (state.page === 'apps' || state.page === 'clean') render(); }, 450);
listen('onAppSize', (ev) => {
  const a = state.apps && state.apps.find((x) => x.id === ev.id);
  if (!a) return;
  Object.assign(a, ev);
  if (ev.size != null) a.sizeEstimated = false;
  appsRerender();
});
loaders.apps = () => { if (!state.apps && !state.appsLoading) loadApps(); };

const appSize = (a) => a.ownSize || a.size || 0;

function sizeCell(a) {
  const s = appSize(a);
  if (!s) return '<span class="size num t-dim">—</span>';
  const nested = a.nestedSize > 0 && a.nestedCount > 0;
  const tip = nested ? `Só ${a.name}: ${fmt(s)}\nCom os jogos e apps instalados por ela: ${fmt(a.totalSize || s + a.nestedSize)} (${plural(a.nestedCount, 'item', 'itens')})${a.nestedNames && a.nestedNames.length ? '\n' + a.nestedNames.slice(0, 5).join(', ') + (a.nestedCount > 5 ? '…' : '') : ''}` : a.sizeEstimated ? 'Tamanho informado pelo instalador' : 'Tamanho real da pasta do app';
  return `<span class="size num app-size" data-tip="${esc(tip)}">${a.sizeEstimated ? '≈ ' : ''}${fmt(s)}${nested ? `<small class="nested">+ ${fmt(a.nestedSize)} em ${plural(a.nestedCount, 'jogo', 'jogos')}</small>` : ''}</span>`;
}

pages.apps = () => {
  const all = state.apps || [];
  const drives = [...new Set(all.map((a) => a.drive).filter(Boolean))].sort();
  const sub = state.apps ? `${plural(all.length, 'app instalado', 'apps instalados')}, somando ${fmt(sum(all, appSize))}.${state.appsMeasuring ? ' Medindo os tamanhos reais…' : ''}` : 'Lendo a lista de programas…';
  const head = pageHead('Aplicativos', sub, `<button class="btn" data-act="appsReload" ${state.appsLoading ? 'disabled' : ''}>${ic('refresh', 15)}Atualizar</button>`);
  const toolbar = `<div class="toolbar"><label class="search">${ic('search', 15)}<input id="appsQ" data-input="appsQ" placeholder="Buscar app ou fabricante" value="${esc(state.appsQuery)}"></label>
    ${drives.length > 1 ? seg('appsDrive', [['all', 'Todas'], ...drives.map((d) => [d, d.replace('\\', '')])], state.appsDrive) : ''}<div class="sp"></div>
    ${seg('appsSort', [['size', 'Tamanho'], ['used', 'Último uso'], ['name', 'Nome'], ['date', 'Instalação']], state.appsSort)}</div>`;
  if (!state.apps) return head + toolbar + `<section class="panel">${skRows(9)}</section>`;
  const q = state.appsQuery.toLowerCase();
  let list = all.filter((a) => (!q || a.name.toLowerCase().includes(q) || (a.publisher || '').toLowerCase().includes(q)) && (state.appsDrive === 'all' || a.drive === state.appsDrive));
  const sorters = { name: (a, b) => a.name.localeCompare(b.name), date: (a, b) => b.date - a.date, used: (a, b) => (a.lastUsed || 0) - (b.lastUsed || 0), size: (a, b) => appSize(b) - appSize(a) };
  list = list.slice().sort(sorters[state.appsSort] || sorters.size);
  const lo = state.leftovers;
  const loOpen = state.open.has('leftovers');
  const leftovers = lo && lo.length ? `<section class="panel leftovers"><button class="row lo-head" data-act="toggle" data-key="leftovers"><span class="tile warn">${ic('archive', 16)}</span><div class="grow"><div class="t1">Restos de apps desinstalados</div><div class="t2">${plural(lo.length, 'pasta', 'pastas')} em AppData e ProgramData sem app correspondente e sem uso há mais de 60 dias. Revise antes de remover.</div></div><span class="size num">${fmt(sum(lo, (l) => l.size))}</span><span class="btn ghost sm icon">${ic(loOpen ? 'chevronDown' : 'chevronRight', 15)}</span></button>
    ${loOpen ? `<div class="sub-rows">${lo.map((l) => folderRow(l.path, l.size, l.mtime)).join('')}</div>` : ''}</section>` : '';
  const limit = state.appsLimit || 60;
  const more = list.length > limit ? `<button class="row more-row" data-act="appsMore"><span class="grow t2">Mostrar mais ${nf(Math.min(60, list.length - limit))} de ${nf(list.length - limit)} restantes</span>${ic('chevronDown', 15)}</button>` : '';
  const rows = list.slice(0, limit).map((a) => {
    const key = 'a:' + a.id;
    const open = state.open.has(key);
    const rel = state.related[a.id];
    return `<div class="row app-row${open ? ' open' : ''}" data-k="${esc(a.id)}"><button class="btn ghost sm icon chev" data-act="appOpen" data-id="${esc(a.id)}" data-tip="Pastas de dados do app">${ic('chevronRight', 15)}</button>
      ${appIcon(a.name, a.icon && /\.(exe|ico)$/i.test(a.icon) ? a.icon : '', 32)}
      <div class="grow"><div class="t1 ellip">${esc(a.name)}</div><div class="t2 ellip">${esc(a.publisher || 'Fabricante desconhecido')}${a.version ? ', versão ' + esc(a.version) : ''}</div></div>
      ${a.drive ? `<span class="drive-tag">${esc(a.drive.replace('\\', ''))}</span>` : '<span class="drive-tag ghost">—</span>'}
      <span class="t-dim when" data-tip="${a.lastUsed ? `Último uso: ${esc(fmtDate(a.lastUsed))}` : 'Sem registro de uso'}">${a.lastUsed ? ago(a.lastUsed) : '—'}</span>
      <span class="t-dim when inst" data-tip="Instalado em">${fmtDate(a.date)}</span>
      ${sizeCell(a)}
      <span class="app-acts">${a.location ? `<button class="btn ghost sm icon" data-act="openPath" data-path="${esc(a.location)}" data-tip="Abrir a pasta">${ic('folderOpen', 15)}</button>` : ''}${a.uninstall ? `<button class="btn sm" data-act="uninstall" data-id="${esc(a.id)}">Desinstalar</button>` : ''}</span></div>
      ${open ? `<div class="sub-rows">${rel ? (rel.length ? `<div class="row child t2">Dados do app fora da pasta de instalação</div>${rel.map((r) => folderRow(r.path, r.size, r.mtime)).join('')}` : '<div class="row child t-dim">Nenhuma pasta de dados encontrada.</div>') : skRows(2, false)}</div>` : ''}`;
  }).join('');
  const selSize = sum([...state.selApps.values()]);
  return head + toolbar + leftovers + `<section class="panel apps-list"><div class="row app-row app-h"><span style="width:26px"></span><span style="width:32px"></span><div class="grow">App</div><span class="drive-tag ghost">Unid.</span><span class="when">Último uso</span><span class="when inst">Instalado</span><span class="size">Tamanho</span><span class="app-acts"></span></div>${rows || emptyState({ icon: 'search', title: 'Nenhum app encontrado' })}${more}</section>
    ${state.selApps.size ? `<div class="actionbar"><div class="grow"><b class="num">${fmt(selSize)}</b> <span class="t-dim">em ${plural(state.selApps.size, 'pasta', 'pastas')}</span></div>
    <button class="btn ghost" data-act="appsClear">Limpar seleção</button><button class="btn primary" data-act="appsTrash">${ic('trash', 15)}Mover para a Lixeira</button></div>` : ''}`;
};

function folderRow(p, size, mtime) {
  return `<div class="row child">${cb(`data-act="selApp" data-path="${esc(p)}" data-size="${size}"`, state.selApps.has(p))}
    <div class="grow mono t2 ellip" title="${esc(p)}">${esc(midPath(p, 90))}</div>${mtime ? `<span class="t-dim when">${fmtDate(mtime)}</span>` : ''}
    <button class="btn ghost sm" data-act="reveal" data-path="${esc(p)}">Mostrar</button><span class="size num">${fmt(size)}</span></div>`;
}

actions.appsQ = (t) => { state.appsQuery = t.value; render(); };
actions.appsMore = () => { state.appsLimit = (state.appsLimit || 60) + 60; render(); };
actions.appsSort = (t) => { state.appsSort = t.dataset.v; render(); };
actions.appsDrive = (t) => { state.appsDrive = t.dataset.v; render(); };
actions.appsReload = () => { state.apps = null; state.related = {}; state.leftovers = null; loadApps(); };
actions.appOpen = (t) => {
  const id = t.dataset.id, key = 'a:' + id;
  if (state.open.has(key)) state.open.delete(key);
  else { state.open.add(key); if (!state.related[id]) call('appsRelated', id).then((r) => { state.related[id] = r || []; render(); }).catch(() => { state.related[id] = []; render(); }); }
  render();
};
actions.selApp = (t) => { const p = t.dataset.path; state.selApps.has(p) ? state.selApps.delete(p) : state.selApps.set(p, +t.dataset.size); render(); };
actions.appsClear = () => { state.selApps.clear(); render(); };
actions.appsTrash = async () => {
  const r = await runTrash([...state.selApps.entries()].map(([path, size]) => ({ path, size })));
  if (!r) return render();
  const gone = new Set([...state.selApps.keys()].filter((p) => !r.failed.some((f) => f.path === p)));
  state.selApps.clear();
  if (state.leftovers) state.leftovers = state.leftovers.filter((l) => !gone.has(l.path));
  for (const k of Object.keys(state.related)) state.related[k] = state.related[k].filter((x) => !gone.has(x.path));
  toast(`${fmt(r.moved)} movidos para a Lixeira.`);
  render();
};
actions.uninstall = async (t) => {
  if (!state.apps) { try { state.apps = await call('appsList'); } catch { state.apps = []; } }
  const a = state.apps.find((x) => x.id === t.dataset.id);
  if (!a) return toast(`Não achei ${t.dataset.name || 'esse app'} na lista de programas instalados.`, true);
  let rel = state.related[a.id];
  if (!rel) { try { rel = await call('appsRelated', a.id); } catch { rel = []; } }
  const ok = await modal({ title: `Desinstalar ${a.name}?`, icon: 'trash', body: `<p>O desinstalador do próprio app vai abrir. É só seguir as etapas dele.</p>${rel.length ? `<p>Depois, o Faxina mostra ${plural(rel.length, 'pasta de dados que costuma', 'pastas de dados que costumam')} sobrar (${fmt(sum(rel, (r) => r.size))}).</p>` : ''}`, ok: 'Abrir desinstalador' });
  if (!ok) return;
  toast(`Abrindo o desinstalador de ${a.name}…`);
  let r;
  try { r = await call('appsUninstall', a.id); } catch (e) { r = { ok: false, error: e.message }; }
  if (!r.ok) { toast(r.error || 'Falha ao desinstalar.', true); return; }
  try { state.apps = await call('appsList'); } catch { state.apps = state.apps || []; }
  const still = state.apps.some((x) => x.id === a.id);
  if (!still && state.suggest) state.suggest.oldApps = (state.suggest.oldApps || []).filter((x) => x.id !== a.id);
  if (!still && rel.length) {
    state.leftovers = [...rel.map((x) => ({ ...x, name: a.name })), ...(state.leftovers || []).filter((l) => !rel.some((x) => x.path === l.path))];
    state.open.add('leftovers');
    for (const x of rel) state.selApps.set(x.path, x.size);
    toast(`${a.name} foi desinstalado. As sobras estão selecionadas em Aplicativos.`);
  } else if (!still) toast(`${a.name} foi desinstalado.`);
  render();
};

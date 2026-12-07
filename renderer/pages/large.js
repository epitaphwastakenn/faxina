'use strict';

const sysPathRe = /^[a-z]:\\(windows|program files|program files \(x86\)|\$recycle\.bin|system volume information)\\/i;

loaders.large = () => {
  if (state.scan && !state.large) call('diskLarge').then((l) => { state.large = l || []; render(); }).catch(() => { state.large = []; render(); });
};

pages.large = () => {
  const head = (sub, acts = '') => pageHead('Arquivos grandes', sub, acts);
  if (!state.scan) {
    return head('Os maiores arquivos da unidade, do maior para o menor') + `<section class="panel">${emptyState({ icon: 'weight', title: 'Primeiro, mapeie o disco', text: 'A lista sai do mapa da aba Disco. Leva um ou dois minutos e não altera nada.', action: `<button class="btn primary" data-act="scanSys">${ic('target', 15)}Mapear ${esc((state.info ? state.info.sysDrive : 'C:\\').replace('\\', ''))}</button>` })}</section>`;
  }
  if (!state.large) return head('Carregando a lista…') + `<section class="panel">${skRows(8)}</section>`;
  const q = state.largeQuery.toLowerCase();
  let list = state.large.filter((f) => f.size >= state.largeMin && (!q || f.path.toLowerCase().includes(q)));
  if (state.largeSort === 'old') list = list.slice().sort((a, b) => (a.atime || a.mtime) - (b.atime || b.mtime));
  const shown = list.slice(0, 400);
  const selSize = sum([...state.selLarge.values()]);
  const mins = [[100, '100 MB'], [500, '500 MB'], [1024, '1 GB'], [5120, '5 GB']];
  const acts = `<label class="search">${ic('search', 15)}<input id="largeQ" data-input="largeQ" placeholder="Filtrar por nome ou pasta" value="${esc(state.largeQuery)}"></label>
    ${seg('largeMin', mins.map(([v, l]) => [v, l + '+']), state.largeMin / 1024 ** 2)}${seg('largeSort', [['size', 'Maiores'], ['old', 'Esquecidos']], state.largeSort)}`;
  const rows = shown.map((f, i) => {
    const sys = sysPathRe.test(f.path);
    const cat = extCat(f.name);
    const color = typeColor(cat);
    const [, , icon] = typeCats[cat] || typeCats.other;
    const last = f.atime && f.atime > f.mtime ? f.atime : f.mtime;
    return `<div class="row" data-lf="${i}" data-k="${esc(f.path)}">${sys ? '<input type="checkbox" class="cb" disabled data-tip="Arquivo do sistema">' : cb(`data-act="selLarge" data-path="${esc(f.path)}" data-size="${f.size}"`, state.selLarge.has(f.path))}
      <span class="tile" style="color:${color};background:color-mix(in oklab, ${color} 13%, transparent)">${ic(icon, 16)}</span>
      <div class="grow"><div class="t1 ellip">${esc(f.name)} ${sys ? chip('Sistema') : ''}</div><div class="mono t2 ellip" title="${esc(f.path)}">${esc(midPath(f.path, 90))}</div></div>
      <span class="t-dim when" data-tip="Modificado em ${esc(fmtDate(f.mtime))}">${state.largeSort === 'old' ? ago(last) : fmtDate(f.mtime)}</span>
      <button class="btn ghost sm" data-act="reveal" data-path="${esc(f.path)}">Mostrar</button><span class="size num">${fmt(f.size)}</span></div>`;
  }).join('');
  largeShown = shown;
  return head(`${plural(list.length, 'arquivo', 'arquivos')}, somando ${fmt(sum(list, (f) => f.size))} em ${esc(state.scan.root)}.`) + `<div class="toolbar">${acts}</div>` +
    `<section class="panel">${rows || emptyState({ icon: 'search', title: 'Nada nesse filtro', text: 'Tente um tamanho menor ou outro termo.' })}</section>
    ${list.length > shown.length ? `<p class="t-dim more-note">Mostrando os ${nf(shown.length)} primeiros. Use o filtro para achar o resto.</p>` : ''}
    ${state.selLarge.size ? `<div class="actionbar"><div class="grow"><b class="num">${fmt(selSize)}</b> <span class="t-dim">em ${plural(state.selLarge.size, 'arquivo', 'arquivos')}</span></div>
    <button class="btn ghost" data-act="largeClear">Limpar seleção</button><button class="btn primary" data-act="largeTrash">${ic('trash', 15)}Mover para a Lixeira</button></div>` : ''}`;
};
let largeShown = [];

actions.largeQ = (t) => { state.largeQuery = t.value; render(); };
actions.largeMin = (t) => { state.largeMin = +t.dataset.v * 1024 ** 2; render(); };
actions.largeSort = (t) => { state.largeSort = t.dataset.v; render(); };
actions.selLarge = (t) => { const p = t.dataset.path; state.selLarge.has(p) ? state.selLarge.delete(p) : state.selLarge.set(p, +t.dataset.size); render(); };
actions.largeClear = () => { state.selLarge.clear(); render(); };
actions.largeTrash = async () => {
  const entries = [...state.selLarge.entries()].map(([path, size]) => ({ path, size }));
  const r = await runTrash(entries);
  if (!r) return render();
  const failed = new Set(r.failed.map((f) => f.path));
  state.large = state.large.filter((f) => !state.selLarge.has(f.path) || failed.has(f.path));
  state.selLarge.clear();
  toast(`${fmt(r.moved)} movidos para a Lixeira.`);
  render();
};

main.addEventListener('contextmenu', (e) => {
  if (state.page !== 'large') return;
  const row = e.target.closest('[data-lf]');
  if (!row) return;
  const f = largeShown[+row.dataset.lf];
  if (!f) return;
  e.preventDefault();
  const sys = sysPathRe.test(f.path);
  openMenu(e.clientX, e.clientY, [
    { icon: 'external', label: 'Abrir', run: () => call('open', f.path).catch(() => {}) },
    { icon: 'folderOpen', label: 'Mostrar no Explorer', run: () => call('reveal', f.path).catch(() => {}) },
    { icon: 'copy', label: 'Copiar caminho', run: () => copyText(f.path) },
    sys ? null : { sep: true },
    sys ? null : { icon: 'trash', label: 'Mover para a Lixeira…', danger: true, run: async () => { const r = await runTrash([{ path: f.path, size: f.size }]); if (r && !r.failed.length) { state.large = state.large.filter((x) => x.path !== f.path); toast(`${fmt(r.moved)} movidos para a Lixeira.`); } render(); } }
  ], `${esc(f.name)} · ${fmt(f.size)}`);
});

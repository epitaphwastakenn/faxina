'use strict';

const typeCats = {
  video: ['Vídeos', 350, 'play'], image: ['Imagens', 70, 'eye'], audio: ['Áudio', 30, 'bell'], doc: ['Documentos', 250, 'fileText'],
  archive: ['Compactados', 310, 'archive'], disk: ['Imagens de disco', 15, 'disc'], app: ['Programas', 200, 'window'], code: ['Código', 140, 'code'],
  model: ['Modelos de IA', 285, 'cube'], cache: ['Temporários e logs', -1, 'clock'], other: ['Outros', -1, 'file']
};
const extMap = { mp4: 'video', mkv: 'video', mov: 'video', avi: 'video', webm: 'video', jpg: 'image', jpeg: 'image', png: 'image', psd: 'image', heic: 'image', mp3: 'audio', wav: 'audio', flac: 'audio', pdf: 'doc', docx: 'doc', xlsx: 'doc', pptx: 'doc', zip: 'archive', rar: 'archive', '7z': 'archive', iso: 'disk', vhdx: 'disk', vhd: 'disk', vmdk: 'disk', img: 'disk', wim: 'disk', esd: 'disk', exe: 'app', msi: 'app', dll: 'app', gguf: 'model', safetensors: 'model', ckpt: 'model', pt: 'model', pth: 'model', onnx: 'model', bin: 'model', log: 'cache', tmp: 'cache', dmp: 'cache', etl: 'cache', sys: 'app' };
const extCat = (name) => extMap[(String(name).split('.').pop() || '').toLowerCase()] || 'other';
const typeColor = (k) => { const h = (typeCats[k] || typeCats.other)[1]; return h < 0 ? 'var(--viz-other)' : catColor(h); };

let sbArcs = [];
let sbRad = [];
let tmItems = [];
let sbHover = -1;
let drawnSig = '';
let zooming = false;
let pendingReveal = true;
let pendingZoomOut = null;

listen('onDiskProgress', (p) => {
  const root = state.scanProgress ? state.scanProgress.root : p.root;
  const drive = state.drives.find((d) => root && d.mount.toUpperCase() === String(root).toUpperCase());
  const frac = drive && drive.used ? Math.min(0.99, p.bytes / drive.used) : null;
  state.scanProgress = { ...p, root, frac };
  setTask('scan', `Mapeando ${root || ''}`, frac);
  if (state.page === 'disk' && $('#scanBytes')) paintScanLive();
  else if (state.page === 'disk' || state.page === 'overview') render();
});

listen('onDiskDone', async (d) => {
  state.scanProgress = null;
  endTask('scan');
  if (d.error) { toast('Erro na análise: ' + d.error, true); render(); return; }
  state.scan = { root: d.root, totals: d.totals, drive: d.drive, cancelled: d.cancelled };
  state.large = null; state.ext = null; state.selLarge.clear();
  pendingReveal = true;
  await openNode(0);
  toast(`${d.cancelled ? 'Análise interrompida' : 'Mapa pronto'}: ${fmt(d.totals.size)} em ${nf(d.totals.files)} arquivos, em ${nf(d.totals.ms / 1000, 1)} s.`);
  loadDrives();
  if (state.page === 'history') loadHistory();
});

function treeFromNode(node) {
  const kid = (c, base) => ({ ...c, path: c.kind === 'dir' || c.kind === 'file' ? joinPath(base, c.name) : '', children: c.children ? c.children.map((cc) => kid(cc, joinPath(base, c.name))) : undefined });
  return { id: node.id, name: node.name, path: node.path, size: node.size, kind: 'dir', children: node.children.map((c) => kid(c, node.path)) };
}

async function fetchNode(id) {
  let node = null, tree = null;
  try { node = await call('diskNode', id); } catch (e) { toast('Não consegui abrir essa pasta: ' + e.message, true); return null; }
  if (!node) return null;
  try { tree = await call('diskTree', id, 4); } catch { tree = null; }
  return { node, tree: tree && tree.children ? tree : treeFromNode(node) };
}

function applyNode(res) {
  state.diskNode = res.node;
  state.diskTree = res.tree;
  if (res.node.crumbs.length === 1) state.diskRootTree = res.tree;
  state.diskHover = null;
  sbHover = -1;
  inspItem = null;
}

async function openNode(id) {
  const res = await fetchNode(id);
  if (!res) return;
  applyNode(res);
  render();
}

async function zoomInto(idx) {
  const a = sbArcs[idx];
  const svg = $('.sb:not(.mini)');
  if (!a) return;
  if (zooming || !svg) { pendingReveal = true; return openNode(a.node.id); }
  zooming = true;
  sbHighlight(-1);
  const [res] = await Promise.all([fetchNode(a.node.id), sbAnimate(svg, sbArcs, sbRad, null, idx)]);
  zooming = false;
  if (!res) { drawnSig = ''; render(); return; }
  applyNode(res);
  pendingReveal = false;
  render();
}

async function zoomOut() {
  const c = state.diskNode && state.diskNode.crumbs;
  if (!c || c.length < 2 || zooming) return;
  const from = state.diskNode.id;
  zooming = true;
  const res = await fetchNode(c[c.length - 2].id);
  zooming = false;
  if (!res) return;
  applyNode(res);
  pendingReveal = false;
  pendingZoomOut = from;
  render();
}

function startScan(root) {
  state.scanProgress = { files: 0, dirs: 0, bytes: 0, current: root, root, frac: 0 };
  state.diskNode = null;
  state.diskTree = null;
  setTask('scan', `Mapeando ${root}`, 0);
  call('diskStart', root).catch((e) => { state.scanProgress = null; endTask('scan'); toast(e.message, true); render(); });
  if (state.page !== 'disk') go('disk'); else render();
}

loaders.disk = () => { pendingReveal = true; drawnSig = ''; if (state.scan && state.diskView === 'types' && !state.ext) loadExt(); };
function loadExt() { call('diskExt').then((x) => { state.ext = x || {}; render(); }).catch(() => { state.ext = {}; render(); }); }

actions.scanSys = () => startScan(state.info ? state.info.sysDrive : 'C:\\');
actions.scanDrive = (t) => startScan(t.dataset.root || t.dataset.v);
actions.scanFolder = async () => { const p = await call('pickFolder').catch(() => null); if (p) startScan(p); };
actions.scanCancel = () => call('diskCancel').catch(() => {});
actions.diskView = (t) => { state.diskView = t.dataset.v; state.diskHover = null; loaders.disk(); render(); };
actions.diskOpen = (t) => { pendingReveal = true; openNode(+t.dataset.id); };
actions.diskUp = () => {
  if (state.diskView === 'sun') return zoomOut();
  const c = state.diskNode && state.diskNode.crumbs;
  if (c && c.length > 1) { pendingReveal = true; openNode(c[c.length - 2].id); }
};
let inspItem = null;
actions.diskMenu = (t) => { const it = itemFromEl(t.closest('[data-li],[data-leg]')) || inspItem || currentItem(); const r = t.getBoundingClientRect(); diskMenu(it, r.left, r.bottom + 4); };

function currentItem() { const n = state.diskNode; return { name: n.name, path: n.path, size: n.size, kind: 'dir', id: null, current: true }; }

function scanRing(frac) {
  const size = 268, cx = 134, r = [44, 72, 98, 122];
  let segs = '';
  const spans = [[0.0, 0.34, 0.52, 0.7, 0.86, 1], [0.0, 0.2, 0.31, 0.47, 0.6, 0.72, 0.8, 0.93, 1], [0.0, 0.12, 0.2, 0.27, 0.4, 0.46, 0.55, 0.62, 0.7, 0.77, 0.86, 0.94, 1]];
  spans.forEach((sp, d) => { for (let i = 0; i < sp.length - 1; i++) segs += `<path d="${arcPath(cx, cx, r[d] + 2, r[d + 1] - 2, sp[i] * tau + 0.025, sp[i + 1] * tau - 0.025)}" style="animation-delay:${((d * 5 + i) % 9) * 0.16}s"/>`; });
  const c = tau * 130;
  return `<div class="scan-ring"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="scan-sk"><g class="scan-segs">${segs}</g>
    <circle cx="${cx}" cy="${cx}" r="130" fill="none" stroke="var(--track)" stroke-width="4"/>
    <circle id="scanArc" cx="${cx}" cy="${cx}" r="130" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" stroke-dasharray="${((frac || 0) * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${cx} ${cx})"/></svg><div class="scan-sweep"></div></div>`;
}

function paintScanLive() {
  const p = state.scanProgress;
  if (!p) return;
  const b = $('#scanBytes'); if (b) b.innerHTML = fmtBig(p.bytes);
  const c = $('#scanCounts'); if (c) c.textContent = `${nf(p.files)} arquivos em ${nf(p.dirs)} pastas`;
  const cur = $('#scanCur'); if (cur) cur.textContent = midPath(p.current || '', 80);
  const arc = $('#scanArc');
  if (arc && p.frac != null) { const len = tau * 130; arc.setAttribute('stroke-dasharray', `${(p.frac * len).toFixed(1)} ${len.toFixed(1)}`); }
  const pc = $('#scanPct'); if (pc) pc.textContent = p.frac != null ? `${nf(p.frac * 100)}% do espaço usado já lido` : 'Contando…';
}

function diskArt() {
  const c = 66;
  const rings = [[22, 36, [[0, 0.42], [0.42, 0.7], [0.7, 0.88], [0.88, 1]]], [38, 50, [[0, 0.24], [0.24, 0.4], [0.42, 0.62], [0.7, 0.8], [0.88, 0.97]]], [52, 62, [[0, 0.12], [0.13, 0.22], [0.25, 0.36], [0.43, 0.55], [0.7, 0.76], [0.89, 0.94]]]];
  const colorOf = [[0, 1, 2, 3], [0, 0, 1, 2, 3], [0, 0, 0, 1, 2, 3]];
  let paths = '', k = 0;
  rings.forEach(([r0, r1, list], d) => list.forEach(([a, b], i) => { paths += `<path d="${arcPath(c, c, r0, r1, a * tau + 0.03, b * tau - 0.03)}" fill="${vizColor(colorOf[d][i], d)}" style="--d:${k++ * 45}ms"/>`; }));
  return `<svg viewBox="0 0 132 132" width="132" height="132">${paths}</svg>`;
}

function diskEmpty() {
  const sysD = state.info ? state.info.sysDrive : 'C:\\';
  const rows = state.drives.map((d) => { const p = pct(d.used, d.size); return `<div class="drive-row" data-k="${esc(d.mount)}"><span class="drive-tag">${esc(d.mount.replace('\\', ''))}</span><div class="grow"><div class="t1">${d.mount.toUpperCase() === sysD.toUpperCase() ? 'Unidade do Windows' : 'Unidade de dados'}</div><div class="bar"><i style="width:${p}%;background:${p > 90 ? 'var(--bad)' : 'var(--accent)'}"></i></div><div class="t2 num">${fmt(d.free)} livres de ${fmt(d.size)}</div></div><button class="btn sm" data-act="scanDrive" data-root="${esc(d.mount)}">Mapear</button></div>`; }).join('');
  return `<section class="panel disk-empty"><div class="de-text"><div class="de-art">${diskArt()}</div><h2>Veja onde foi parar cada gigabyte</h2><p>O Faxina percorre a unidade e monta um mapa em anéis: cada anel é um nível de pasta, e o tamanho de cada fatia é o espaço que ela ocupa. Só leitura, nada é alterado.</p>
    <div class="de-acts"><button class="btn primary" data-act="scanSys">${ic('target', 15)}Mapear ${esc(sysD.replace('\\', ''))}</button><button class="btn" data-act="scanFolder">${ic('folder', 15)}Escolher pasta…</button></div></div>
    <div class="de-drives"><div class="over">Suas unidades</div>${rows || skRows(2)}</div></section>`;
}

function crumbsHtml(n) {
  let list = n.crumbs.map((c, i) => ({ ...c, i }));
  if (list.length > 5) list = [list[0], { gap: true }, ...list.slice(-3)];
  return `<nav class="crumbs">${n.crumbs.length > 1 ? `<button class="btn ghost sm icon" data-act="diskUp" data-tip="Voltar uma pasta (Backspace)">${ic('chevronLeft', 15)}</button>` : ''}${list.map((c, k) => (c.gap ? `<span class="crumb-gap">…</span>${ic('chevronRight', 12)}` : `${c.i === n.crumbs.length - 1 ? `<b>${esc(c.name)}</b>` : `<button data-act="diskOpen" data-id="${c.id}">${esc(c.name)}</button>${k < list.length - 1 ? ic('chevronRight', 12) : ''}`}`)).join('')}</nav>`;
}

function legendSource() {
  if (state.diskView === 'sun' && state.diskTree) return state.diskTree.children || [];
  return state.diskNode.children || [];
}

function kindLabel(k) { return { dir: 'Pasta', file: 'Arquivo', other: 'Itens agrupados', system: 'Reservado pelo sistema' }[k] || 'Item'; }

function itemCard(it, isCurrent) {
  const n = state.diskNode;
  const p = pct(it.size, n.size);
  const rootSize = state.scan ? state.scan.totals.size : n.size;
  const actable = it.kind === 'dir' || it.kind === 'file';
  const meta = isCurrent ? (n.crumbs.length > 1 ? `${nf(pct(it.size, rootSize), 1)}% de ${esc(state.scan.root)}` : plural(n.files || 0, 'arquivo', 'arquivos')) : `${nf(p, 1)}% de ${esc(n.name)}${it.files ? `, ${plural(it.files, 'arquivo', 'arquivos')}` : ''}`;
  return `<div class="over">${isCurrent ? 'Pasta atual' : kindLabel(it.kind)}</div><h3 class="insp-name" title="${esc(it.name)}">${esc(it.name)}</h3>
    <div class="insp-size num">${fmtBig(it.size)}</div>
    <div class="insp-meta">${meta}</div>
    ${!isCurrent ? `<div class="bar insp-bar"><i style="width:${p}%;background:${it.color || 'var(--accent)'}"></i></div>` : ''}
    ${it.kind === 'system' ? '<p class="insp-note">Arquivo de paginação, hibernação, pontos de restauração e pastas que o Windows não deixa ler. No modo administrador o Faxina enxerga mais.</p>' : ''}
    ${it.kind === 'other' ? '<p class="insp-note">Arquivos pequenos demais para aparecer sozinhos no mapa, somados.</p>' : ''}
    ${actable && it.path ? `<div class="mono insp-path" title="${esc(it.path)}">${esc(midPath(it.path, 90))}</div>
    <div class="insp-acts">${it.kind === 'dir' && it.id != null && !isCurrent ? `<button class="btn sm" data-act="diskOpen" data-id="${it.id}">${ic('enter', 14)}Entrar</button>` : ''}<button class="btn sm" data-act="reveal" data-path="${esc(it.path)}">${ic('folderOpen', 14)}Mostrar</button><button class="btn sm icon" data-act="diskMenu" data-tip="Mais opções">${ic('more', 16)}</button></div>` : ''}`;
}

function inspectorHtml() {
  const n = state.diskNode;
  const src = legendSource().slice(0, 9);
  const rows = src.map((c, i) => `<div class="leg-row" data-leg="${i}" ${c.kind === 'dir' && c.id != null ? `data-act="diskOpen" data-id="${c.id}"` : ''}><i style="background:${c.kind === 'system' ? 'var(--viz-system)' : vizColor(i, 0, c.kind === 'dir' ? 'dir' : c.kind)}"></i><span class="grow ellip">${esc(c.name)}</span><span class="num t-dim">${nf(pct(c.size, n.size))}%</span><b>${fmt(c.size)}</b></div>`).join('');
  return `<div id="inspTop" class="insp-top">${itemCard(currentItem(), true)}</div><div class="insp-list"><div class="over">Maiores aqui</div>${rows}</div><div class="insp-hint">${ic('info', 13)}Clique numa pasta para entrar. Botão direito para abrir, mostrar ou mover para a Lixeira.</div>`;
}

function hoverItem(it) {
  const top = $('#inspTop');
  if (!top) return;
  inspItem = it || null;
  top.innerHTML = it ? itemCard(it, false) : itemCard(currentItem(), true);
}

pages.disk = () => {
  const s = state.scan;
  const driveSeg = state.drives.length ? seg('scanDrive', state.drives.map((d) => [d.mount, d.mount.replace('\\', '')]), s && !state.scanProgress ? s.root.toUpperCase() : '__', 'data-tip="Mapear outra unidade"') : '';
  const acts = `${driveSeg}<button class="btn" data-act="scanFolder">${ic('folder', 15)}Pasta…</button>`;
  const sub = s ? `${esc(s.root)} tem ${fmt(s.totals.size)} em ${nf(s.totals.files)} arquivos e ${nf(s.totals.dirs)} pastas.${s.cancelled ? ' <span class="t-warn">A análise foi interrompida antes do fim.</span>' : ''}` : 'Um mapa do que ocupa espaço, pasta por pasta.';
  if (state.scanProgress) {
    const p = state.scanProgress;
    return pageHead('Disco', `Mapeando ${esc(p.root || '')}…`, '') + `<section class="panel scan-live">${scanRing(p.frac)}
      <div class="scan-info"><div class="over">Lendo ${esc(p.root || '')}</div><div class="display num" id="scanBytes">${fmtBig(p.bytes)}</div>
      <div class="t-dim num" id="scanCounts">${nf(p.files)} arquivos em ${nf(p.dirs)} pastas</div><div class="scan-pct" id="scanPct">${p.frac != null ? nf(p.frac * 100) + '% do espaço usado já lido' : 'Contando…'}</div>
      <div class="mono ellip scan-cur" id="scanCur">${esc(midPath(p.current || '', 80))}</div><div><button class="btn" data-act="scanCancel">${ic('stop', 14)}Parar</button></div>
      <p class="t-dim scan-note">Pode continuar usando o PC normalmente. Unidades grandes levam um ou dois minutos.</p></div></section>`;
  }
  if (!s || !state.diskNode) return pageHead('Disco', sub, state.drives.length > 1 ? acts : '') + diskEmpty();
  const n = state.diskNode;
  const views = seg('diskView', [['sun', 'Anéis', 'sunburst'], ['map', 'Blocos', 'treemap'], ['list', 'Lista', 'list'], ['types', 'Tipos', 'shapes']], state.diskView);
  const bar = `<div class="disk-bar">${state.diskView === 'types' ? `<span class="t-dim">Tipos de arquivo em ${esc(s.root)}</span>` : crumbsHtml(n)}<div class="sp"></div>${views}</div>`;
  if (state.diskView === 'types') return pageHead('Disco', sub, acts) + bar + typesView();
  if (state.diskView === 'list') return pageHead('Disco', sub, acts) + bar + `<div class="disk-body"><section class="panel list-view">${listView()}</section><aside class="panel inspector">${inspectorHtml()}</aside></div>`;
  return pageHead('Disco', sub, acts) + bar + `<div class="disk-body"><section class="panel viz" id="vizHost" data-host data-k="${state.diskView}"></section><aside class="panel inspector">${inspectorHtml()}</aside></div>`;
};

function listView() {
  const n = state.diskNode;
  const max = (n.children[0] && n.children[0].size) || 1;
  return n.children.map((c, i) => `<div class="row lv-row ${c.kind === 'dir' && c.id != null ? 'click' : ''}" data-li="${i}" data-k="${esc(n.id + ':' + c.name)}" ${c.kind === 'dir' && c.id != null ? `data-act="diskOpen" data-id="${c.id}"` : ''}>
    <span class="tile sm" style="color:${c.kind === 'system' ? 'var(--text3)' : vizColor(i, 0, c.kind === 'dir' ? 'dir' : 'file')}">${ic(c.kind === 'dir' ? 'folder' : c.kind === 'file' ? 'file' : c.kind === 'system' ? 'lock' : 'layers', 15)}</span>
    <div class="grow"><div class="t1 ellip">${esc(c.name)}</div><div class="bar lv-bar"><i style="width:${pct(c.size, max)}%;background:${c.kind === 'system' ? 'var(--viz-system)' : vizColor(i, 0, c.kind === 'dir' ? 'dir' : 'file')}"></i></div></div>
    <span class="num t-dim lv-pct">${nf(pct(c.size, n.size), 1)}%</span><span class="size num">${fmt(c.size)}</span>
    ${c.kind === 'dir' || c.kind === 'file' ? `<button class="btn ghost sm icon" data-act="diskMenu" data-tip="Mais opções">${ic('more', 16)}</button>` : '<span class="lv-gap"></span>'}</div>`).join('');
}

function typesView() {
  if (!state.ext) return `<section class="panel"><div class="panel-b" style="padding-top:18px">${skLine('100%', 14)}</div>${skRows(6)}</section>`;
  const cats = Object.entries(state.ext).filter(([, v]) => v && v.size > 0).sort((a, b) => b[1].size - a[1].size);
  if (!cats.length) return `<section class="panel">${emptyState({ icon: 'shapes', title: 'Sem dados de tipos', text: 'Mapeie a unidade de novo para ver a divisão por tipo de arquivo.' })}</section>`;
  const total = sum(cats, ([, v]) => v.size) || 1;
  return `<section class="panel types"><div class="types-top"><div class="capsule">${cats.map(([k, v]) => `<i style="flex:${v.size};background:${typeColor(k)}" data-tip="${esc((typeCats[k] || typeCats.other)[0])}: ${fmt(v.size)}"></i>`).join('')}</div></div>
    ${cats.map(([k, v]) => {
      const [label, , icon] = typeCats[k] || typeCats.other;
      const exts = Object.entries(v.exts || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
      return `<div class="row" data-k="${k}"><span class="tile" style="color:${typeColor(k)};background:color-mix(in oklab, ${typeColor(k)} 15%, transparent)">${ic(icon, 16)}</span>
        <div class="grow"><div class="t1">${label} <span class="t-dim">${plural(v.count, 'arquivo', 'arquivos')}</span></div><div class="ext-chips">${exts.map(([e, sz]) => `<span class="ext">.${esc(e)} <b class="num">${fmt(sz)}</b></span>`).join('')}</div></div>
        <span class="num t-dim">${nf(pct(v.size, total), 1)}%</span><span class="size num">${fmt(v.size)}</span></div>`;
    }).join('')}</section>`;
}

afterRender.disk = () => {
  const host = $('#vizHost');
  if (!host || !state.diskNode) { drawnSig = ''; return; }
  const sig = `${state.diskView}|${state.diskTree && state.diskTree.id}|${state.diskTree && state.diskTree.size}|${host.clientWidth}x${host.clientHeight}|${themeState.preset}|${themeState.accent}`;
  if (sig === drawnSig && host.firstChild) return;
  drawnSig = sig;
  if (state.diskView === 'sun') drawSunburst(host);
  else drawTreemap(host);
};

function drawSunburst(host) {
  const w = host.clientWidth - 36, h = host.clientHeight - 36;
  const size = Math.max(240, Math.floor(Math.min(w, h, 740)));
  const { svg, arcs, radii } = sunburstSvg(state.diskTree, size, 4);
  sbArcs = arcs;
  sbRad = radii;
  sbHover = -1;
  host.innerHTML = `<div class="sb-wrap">${svg}</div>`;
  const el = host.querySelector('.sb');
  const prev = pendingZoomOut;
  pendingZoomOut = null;
  if (prev != null && !reduceMotion.matches) {
    const idx = arcs.findIndex((a) => a.node.id === prev);
    if (idx >= 0) {
      zooming = true;
      sbAnimate(el, arcs, radii, idx, null, 440).then(() => { zooming = false; el.querySelectorAll('path.sb-rest').forEach((p) => { p.style.opacity = ''; }); });
    }
  } else if (pendingReveal && !reduceMotion.matches) {
    const g = el.querySelector('.sb-g');
    g.setAttribute('mask', 'url(#sbMask)');
    el.classList.add('reveal');
    setTimeout(() => { if (g.isConnected) { g.removeAttribute('mask'); el.classList.remove('reveal'); } }, 950);
  }
  pendingReveal = false;
  sbCenter(null);
}

function sbCenter(a) {
  const t = state.diskTree;
  const name = $('#sbName'), size = $('#sbSize'), sub = $('#sbSub');
  if (!name) return;
  const it = a ? a.node : t;
  const label = String(it.name || '');
  name.textContent = label.length > 24 ? label.slice(0, 23) + '…' : label;
  size.textContent = fmt(it.size);
  sub.textContent = a ? `${nf(pct(it.size, t.size), 1)}% desta pasta` : state.diskNode.crumbs.length > 1 ? 'clique aqui para voltar' : plural(state.diskNode.files || 0, 'arquivo', 'arquivos');
  $('.sb-hole').classList.toggle('can-up', !a && state.diskNode.crumbs.length > 1);
}

function sbHighlight(idx) {
  if (idx === sbHover || zooming) return;
  sbHover = idx;
  const svg = $('.sb:not(.mini)');
  if (!svg) return;
  svg.querySelectorAll('path.on').forEach((p) => p.classList.remove('on'));
  if (idx < 0) { svg.classList.remove('hov'); sbCenter(null); hoverItem(null); return; }
  svg.classList.add('hov');
  for (let i = idx; i >= 0; i = sbArcs[i].parent) { const p = svg.querySelector(`path[data-a="${i}"]`); if (p) p.classList.add('on'); }
  const a = sbArcs[idx];
  sbCenter(a);
  hoverItem({ ...a.node, path: a.path, color: a.fill.startsWith('url') ? 'var(--viz-system)' : a.fill });
}

function drawTreemap(host) {
  const n = state.diskNode;
  const pad = 12;
  const boxW = host.clientWidth - pad * 2, boxH = host.clientHeight - pad * 2;
  const kids = trimItems(n.children, sum(n.children, (c) => c.size));
  let html = '';
  tmItems = [];
  squarify(kids, 0, 0, boxW, boxH).forEach((r, i) => {
    const c = r.item;
    const kind = c.kind || 'dir';
    const bg = kind === 'system' ? 'repeating-linear-gradient(45deg, var(--surface2) 0 5px, var(--line-strong) 5px 7px)' : vizColor(i, 0, kind === 'dir' ? 'dir' : kind);
    const idx = tmItems.push({ ...c, path: kind === 'dir' || kind === 'file' ? joinPath(n.path, c.name) : '', color: kind === 'system' ? 'var(--viz-system)' : bg }) - 1;
    html += `<div class="tm l1 k-${kind}" data-tm="${idx}" style="left:${(r.x + pad + 1.5).toFixed(1)}px;top:${(r.y + pad + 1.5).toFixed(1)}px;width:${Math.max(0, r.w - 3).toFixed(1)}px;height:${Math.max(0, r.h - 3).toFixed(1)}px;background:${bg};--d:${Math.min(i, 14) * 30}ms">`;
    if (r.w > 56 && r.h > 22) html += `<div class="lbl">${esc(c.name)}<small>${fmt(c.size)}</small></div>`;
    if (kind === 'dir' && c.children && c.children.length && r.w > 80 && r.h > 60) {
      squarify(trimItems(c.children, c.size, 0.01, 30), 4, 38, r.w - 10, r.h - 44).forEach((q) => {
        const cc = q.item;
        const base = joinPath(n.path, c.name);
        const j = tmItems.push({ ...cc, path: cc.kind === 'dir' || cc.kind === 'file' ? joinPath(base, cc.name) : '', color: bg }) - 1;
        html += `<div class="tm l2 k-${cc.kind || 'dir'}" data-tm="${j}" style="left:${(q.x + 1).toFixed(1)}px;top:${(q.y + 1).toFixed(1)}px;width:${Math.max(0, q.w - 2).toFixed(1)}px;height:${Math.max(0, q.h - 2).toFixed(1)}px">${q.w > 60 && q.h > 18 ? `<div class="lbl">${esc(cc.name)}</div>` : ''}</div>`;
      });
    }
    html += '</div>';
  });
  host.innerHTML = `<div class="tm-root${pendingReveal && !reduceMotion.matches ? ' reveal' : ''}">${html}</div>`;
  pendingReveal = false;
}

function itemFromEl(el) {
  if (!el) return null;
  if (el.dataset.a != null) { const a = sbArcs[+el.dataset.a]; return a ? { ...a.node, path: a.path } : null; }
  if (el.dataset.tm != null) return tmItems[+el.dataset.tm] || null;
  const n = state.diskNode;
  if (el.dataset.li != null) { const c = n.children[+el.dataset.li]; return c ? { ...c, path: c.kind === 'dir' || c.kind === 'file' ? joinPath(n.path, c.name) : '' } : null; }
  if (el.dataset.leg != null) { const c = legendSource()[+el.dataset.leg]; return c ? { ...c, path: c.path || (c.kind === 'dir' || c.kind === 'file' ? joinPath(n.path, c.name) : '') } : null; }
  return null;
}

function diskMenu(it, x, y) {
  if (!it || !(it.kind === 'dir' || it.kind === 'file') || !it.path) return;
  const dir = it.kind === 'dir';
  const enter = () => { const idx = sbArcs.findIndex((a) => a.node.id === it.id && a.depth === 0); if (state.diskView === 'sun' && idx >= 0) zoomInto(idx); else { pendingReveal = true; openNode(it.id); } };
  openMenu(x, y, [
    dir && it.id != null && !it.current ? { icon: 'enter', label: 'Entrar', run: enter } : null,
    { icon: 'external', label: dir ? 'Abrir no Explorer' : 'Abrir', run: () => call('open', it.path).catch(() => {}) },
    { icon: 'folderOpen', label: 'Mostrar no Explorer', run: () => call('reveal', it.path).catch(() => {}) },
    dir ? { icon: 'target', label: 'Analisar só esta pasta', run: () => startScan(it.path) } : null,
    { icon: 'copy', label: 'Copiar caminho', run: () => copyText(it.path) },
    it.current ? null : { sep: true },
    it.current ? null : { icon: 'trash', label: 'Mover para a Lixeira…', danger: true, run: () => diskTrash(it) }
  ], `${esc(it.name)}, ${fmt(it.size)}`);
}

async function diskTrash(it) {
  const r = await runTrash([{ path: it.path, size: it.size }]);
  if (!r) return render();
  if (r.failed.some((f) => f.path === it.path)) return render();
  const strip = (list) => (list || []).filter((c) => !(c.path === it.path || (c.name === it.name && c.size === it.size))).map((c) => (c.children ? { ...c, children: strip(c.children) } : c));
  const n = state.diskNode;
  n.children = n.children.filter((c) => joinPath(n.path, c.name) !== it.path);
  n.size = Math.max(0, n.size - (r.moved || it.size));
  state.diskTree = { ...state.diskTree, size: Math.max(0, state.diskTree.size - (r.moved || it.size)), children: strip(state.diskTree.children) };
  toast(`${fmt(r.moved || it.size)} movidos para a Lixeira.`);
  render();
}

main.addEventListener('mouseover', (e) => {
  if (state.page !== 'disk') return;
  const p = e.target.closest('.sb path[data-a]');
  if (p) return sbHighlight(+p.dataset.a);
  if (e.target.closest('.sb')) return sbHighlight(-1);
  const tm = e.target.closest('.tm[data-tm]');
  if (tm) { const it = tmItems[+tm.dataset.tm]; if (it && state.diskHover !== it) { state.diskHover = it; hoverItem(it); } return; }
  const leg = e.target.closest('[data-leg]');
  if (leg && state.diskView === 'sun') {
    const it = legendSource()[+leg.dataset.leg];
    const idx = sbArcs.findIndex((a) => a.depth === 0 && a.node === it);
    if (idx >= 0) sbHighlight(idx);
    return;
  }
  if (leg || e.target.closest('[data-li]')) { const it = itemFromEl(e.target.closest('[data-leg],[data-li]')); if (it) hoverItem({ ...it, color: 'var(--accent)' }); return; }
  if (state.diskHover && !e.target.closest('.inspector')) { state.diskHover = null; hoverItem(null); }
  if (sbHover >= 0 && !e.target.closest('.inspector')) sbHighlight(-1);
});

main.addEventListener('click', (e) => {
  if (state.page !== 'disk') return;
  const el = e.target.closest('.sb path[data-a], .tm[data-tm]');
  if (!el) return;
  const it = itemFromEl(el);
  if (!it || it.kind !== 'dir' || it.id == null) return;
  if (el.dataset.a != null) zoomInto(+el.dataset.a);
  else { pendingReveal = true; openNode(it.id); }
});

main.addEventListener('contextmenu', (e) => {
  if (state.page !== 'disk') return;
  const el = e.target.closest('.sb path[data-a], .tm[data-tm], [data-li], [data-leg]');
  if (!el) return;
  e.preventDefault();
  const it = itemFromEl(el);
  if (it) diskMenu(it, e.clientX, e.clientY);
});

document.addEventListener('keydown', (e) => {
  if (state.page === 'disk' && e.key === 'Backspace' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && !$('#modalRoot').innerHTML) actions.diskUp();
});

let resizeTimer = 0;
new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (state.page === 'disk') afterRender.disk(); }, 80); }).observe(main);

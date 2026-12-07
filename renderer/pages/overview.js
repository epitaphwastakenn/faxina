'use strict';

function cleanTotals() {
  const c = state.clean || [];
  const g = (id) => sum(c.filter((x) => x.group === id && x.id !== 'recycle' && x.id !== 'old-recycle'), (x) => x.size);
  const rc = c.find((x) => x.id === 'recycle');
  const old = c.find((x) => x.id === 'old-recycle');
  return { safe: g('safe'), review: g('review'), care: g('care'), recycle: rc ? rc.size : 0, oldBins: old ? old.size : 0, oldBinsHidden: old ? old.unreadable || 0 : 0 };
}

loaders.overview = () => {
  if (!state.mon) loadMonitor();
  if (!state.history && !state.historyLoading) loadHistory();
  if (!state.suggest && !state.suggestLoading) loadSuggest();
};

function heroParts(sys, ct) {
  const aiTotal = sum(state.ai || [], (t) => t.size);
  const used = sys.used;
  const safe = Math.min(ct.safe + ct.recycle, used);
  const ai = Math.min(aiTotal, used - safe);
  const rev = Math.min(ct.review, used - safe - ai);
  const other = Math.max(0, used - safe - ai - rev);
  return [
    { label: 'Dá para limpar', value: safe, color: 'var(--accent)' },
    { label: 'Modelos e apps de IA', value: ai, color: vizColor(4) },
    { label: 'Para você revisar', value: rev, color: vizColor(3) },
    { label: 'Seus arquivos e programas', value: other, color: vizMuted() },
    { label: 'Livre', value: sys.free, color: 'var(--track)', free: true }
  ];
}

function overviewHero(sys, ct) {
  if (!sys) return `<section class="panel ov-hero"><div class="ov-ring"><span class="sk" style="width:236px;height:236px;border-radius:50%"></span></div><div class="ov-copy">${skLine('70%', 30)}<div style="height:14px"></div>${skLine('50%', 14)}</div></section>`;
  const parts = heroParts(sys, ct);
  const drv = sys.mount.replace('\\', '');
  const freeable = ct.safe + ct.recycle;
  const loading = state.cleanLoading && !ct.safe;
  let title, text, acts;
  if (loading) {
    title = `Procurando o que sobra no ${drv}…`;
    text = 'Caches, temporários e restos de apps. Leva alguns segundos e nada é apagado sem você mandar.';
    acts = `<button class="btn lg" disabled>${ic('broom', 17)}Analisando</button>`;
  } else if (freeable > 200 * 1024 ** 2) {
    title = `Dá para liberar ${fmt(freeable)} agora, sem mexer em nada seu.`;
    text = `São caches e temporários que os apps recriam sozinhos${ct.recycle > 100 * 1024 ** 2 ? `, mais ${fmt(ct.recycle)} parados na Lixeira` : ''}.`;
    acts = `<button class="btn primary lg" data-act="cleanSafe">${ic('broom', 17)}Revisar e limpar</button><button class="btn lg" data-act="go" data-page="disk">${ic('sunburst', 17)}Ver o mapa</button>`;
  } else {
    title = `O ${drv} está em ordem.`;
    text = 'Quase nada para limpar por aqui. O Faxina avisa quando os caches voltarem a crescer.';
    acts = `<button class="btn lg" data-act="go" data-page="disk">${ic('sunburst', 17)}Ver o mapa do disco</button><button class="btn ghost lg" data-act="refreshAll">${ic('refresh', 17)}Analisar de novo</button>`;
  }
  const key = parts.filter((p) => p.value > 0).map((p) => `<div style="--c:${p.free ? 'var(--line-strong)' : p.color}"><i></i><span>${esc(p.label)}</span><b>${fmt(p.value)}</b></div>`).join('');
  const intro = state.intro && !reduceMotion.matches ? ' intro' : '';
  return `<section class="panel ov-hero"><div class="ov-ring${intro}" id="ovRing">${donut(parts.filter((p) => !p.free), sys.size)}
      <div class="ov-ring-c"><b class="num" id="ovFree">${fmtBig(sys.free)}</b><span>livres em ${esc(drv)}, de ${fmt(sys.size)}</span></div></div>
    <div class="ov-copy"><h2>${title}</h2><p>${text}</p><div class="ov-acts">${acts}</div><div class="ov-key">${key}</div></div></section>`;
}

function todoRow({ icon, tone = '', title, text = '', act = '', k = '' }) {
  return `<div class="todo"${k ? ` data-k="${k}"` : ''}><span class="tile ${tone}">${ic(icon, 17)}</span><div class="grow"><div class="t1">${title}</div>${text ? `<div class="t2">${text}</div>` : ''}</div>${act}</div>`;
}

function overviewTodos(sys, ct) {
  const out = [];
  if (state.cleanLoading && !ct.safe) out.push(`<div class="todo sk-row" data-k="sk"><span class="sk sk-tile"></span><div class="grow">${skLine('55%')}<div style="height:7px"></div>${skLine('35%', 10)}</div></div>`);
  if (ct.recycle > 100 * 1024 ** 2) out.push(todoRow({ k: 'recycle', icon: 'trash', title: `A Lixeira está guardando <b>${fmt(ct.recycle)}</b>`, text: 'Esse espaço só volta quando você esvazia a Lixeira.', act: '<button class="btn sm" data-act="emptyRecycle">Esvaziar</button>' }));
  if (ct.oldBins > 100 * 1024 ** 2 || ct.oldBinsHidden) out.push(todoRow({ k: 'oldbins', icon: 'archive', tone: 'warn', title: ct.oldBins ? `Lixeiras antigas ocupam <b>${fmt(ct.oldBins)}</b>` : `Achei ${plural(ct.oldBinsHidden, 'Lixeira antiga', 'Lixeiras antigas')} de outras instalações do Windows`, text: 'Não aparecem na sua Lixeira. Só dá para medir e apagar no modo administrador.', act: '<button class="btn sm" data-act="go" data-page="clean/list">Ver</button>' }));
  for (const d of state.drives) {
    if (d.size && d.free < d.size * 0.1) out.push(todoRow({ k: 'full' + d.mount, icon: 'alert', tone: 'warn', title: `${esc(d.mount.replace('\\', ''))} está quase cheio`, text: `Restam ${fmt(d.free)} de ${fmt(d.size)}. Veja o que está ocupando mais.`, act: `<button class="btn sm" data-act="scanDrive" data-root="${esc(d.mount)}">Mapear</button>` }));
  }
  const apps = (state.suggest && state.suggest.oldApps) || [];
  for (const a of apps.slice(0, 2)) out.push(todoRow({ k: 'app' + a.id, icon: 'clock', title: esc(appSentence(a)), text: [a.size ? `Ocupa ${fmt(a.size)}` : '', a.drive ? `em ${esc(String(a.drive).replace('\\', ''))}` : ''].filter(Boolean).join(' '), act: '<button class="btn sm" data-act="go" data-page="clean/suggest">Ver</button>' }));
  const m = state.mon;
  const memP = m ? pct(m.mem.used, m.mem.total) : 0;
  if (memP > 85) out.push(todoRow({ k: 'mem', icon: 'memory', tone: 'warn', title: `A memória está em ${nf(memP)}%`, text: 'Otimizar devolve ao Windows a RAM que os programas reservaram e não estão usando.', act: `<button class="btn sm" data-act="memOptimize" ${state.memBusy ? 'disabled' : ''}>Otimizar</button>` }));
  const aiTotal = sum(state.ai || [], (t) => t.size);
  if (aiTotal > 10 * gb && !state.aiLoading) out.push(todoRow({ k: 'ai', icon: 'bot', title: `Modelos e ferramentas de IA ocupam <b>${fmt(aiTotal)}</b>`, text: 'Modelos que você não usa mais podem sair; dá para baixar de novo depois.', act: '<button class="btn sm" data-act="go" data-page="ai">Ver</button>' }));
  if (!out.length) return `<div class="todo-ok"><span class="tile">${ic('check', 18)}</span><div><div class="t1">Nada urgente por aqui</div><div class="t2">O Faxina avisa quando algo mudar.</div></div></div>`;
  return out.join('');
}

function overviewNow() {
  const m = state.mon;
  if (!m) return `<div class="now">${skLine('100%', 64)}</div>`;
  const memP = pct(m.mem.used, m.mem.total);
  return `<div class="now">
    <div class="now-cell">${ring(m.cpu, { size: 60, stroke: 6, color: loadColor(m.cpu), label: `<b class="num">${nf(m.cpu)}</b>` })}<div><div class="k">CPU</div><div class="s">${m.cores} núcleos</div></div></div>
    <div class="now-cell">${ring(memP, { size: 60, stroke: 6, color: loadColor(memP), label: `<b class="num">${nf(memP)}</b>` })}<div><div class="k">Memória</div><div class="s num">${fmtGb(m.mem.used)} de ${fmtGb(m.mem.total)}</div></div></div>
  </div>
  <div class="now-net"><span>${ic('arrowDown', 13)}<b class="num">${fmtRate(m.net.rx)}</b></span><span>${ic('arrowUp', 13)}<b class="num">${fmtRate(m.net.tx)}</b></span><span class="t-dim">ligado há ${dur(m.uptime)}</span></div>`;
}

function overviewDrives(sys) {
  if (!state.drives.length) return skRows(2, false);
  return `<div class="drives-mini">${state.drives.map((d) => {
    const p = pct(d.used, d.size);
    const color = p > 90 ? 'var(--bad)' : p > 80 ? 'var(--warn)' : d === sys ? 'var(--accent)' : vizColor(0);
    return `<button class="dm" data-k="${esc(d.mount)}" data-act="go" data-page="history" data-tip="${esc(d.mount.replace('\\', ''))}: ${fmt(d.used)} usados de ${fmt(d.size)}"><span class="drive-tag">${esc(d.mount.replace('\\', ''))}</span><span class="bar"><i style="width:${p}%;background:${color}"></i></span><b>${fmt(d.free)}</b><span class="t2">${nf(p)}% em uso, ${fmt(d.size)} no total</span></button>`;
  }).join('')}</div>`;
}

function overviewHistory(sys) {
  const h = state.history;
  if (state.historyLoading && !h) return skLine('100%', 56);
  const key = sys && h && h.drives ? Object.keys(h.drives).find((k) => k.toUpperCase() === sys.mount.toUpperCase()) : null;
  const pts = key ? h.drives[key].filter((p) => p.size > 0 && p.used > 0).slice(-14) : [];
  if (pts.length < 2) return `<div class="hist-empty"><svg viewBox="0 0 200 48" preserveAspectRatio="none" class="spark"><path d="M0 40 C40 38 60 30 100 30 S160 22 200 18" fill="none" stroke="var(--line-strong)" stroke-dasharray="3 4"/></svg><p>O histórico começa hoje. Amanhã já dá para ver a primeira mudança.</p></div>`;
  const first = pts[0].used, last = pts[pts.length - 1].used;
  const d = last - first;
  const sentence = Math.abs(d) < 256 * 1024 ** 2 ? `O uso quase não mudou em ${pts.length} dias.` : `${d > 0 ? 'Cresceu' : 'Diminuiu'} <b>${fmt(Math.abs(d))}</b> em ${pts.length} dias.`;
  const lo = Math.min(...pts.map((q) => q.used));
  return `${spark(pts.map((p) => p.used - lo + gb * 0.2), { w: 260, h: 56, slots: pts.length, color: d > 0 ? 'var(--warn)' : 'var(--accent)' })}<p class="hist-sentence">${sentence}</p>`;
}

function overviewMap() {
  const sys = state.info ? state.info.sysDrive : 'C:\\';
  if (state.scanProgress) return `<div class="map-teaser"><div class="map-ph"></div><div><div class="t1">Mapeando ${esc(state.scanProgress.root || '')}</div><div class="t2">${nf(state.scanProgress.files)} arquivos e ${fmt(state.scanProgress.bytes)} até agora</div><button class="btn sm" data-act="go" data-page="disk">Acompanhar</button></div></div>`;
  if (!state.scan || !state.diskRootTree) return `<div class="map-teaser"><div class="map-ph"></div><div><div class="t1">Veja onde foi parar cada gigabyte</div><div class="t2">Um mapa em anéis das pastas e arquivos que mais ocupam espaço. Só leitura, nada é alterado.</div><button class="btn sm" data-act="scanSys">${ic('target', 14)}Mapear ${esc(sys.replace('\\', ''))}</button></div></div>`;
  const { svg } = sunburstSvg(state.diskRootTree, 116, 2, true);
  const top = (state.diskRootTree.children || []).filter((c) => c.kind === 'dir').slice(0, 3);
  return `<div class="map-teaser"><button class="map-mini" data-act="go" data-page="disk">${svg}</button><div><div class="t1">${esc(state.scan.root)}, ${fmt(state.scan.totals.size)}</div><div class="t2">As maiores pastas são ${top.map((c) => esc(c.name)).join(', ') || '—'}.</div><button class="btn sm" data-act="go" data-page="disk">Abrir o mapa</button></div></div>`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

pages.overview = () => {
  const sys = sysDrive();
  const ct = cleanTotals();
  const acts = `<button class="btn" data-act="refreshAll" ${state.cleanLoading ? 'disabled' : ''}>${ic('refresh', 15)}Analisar de novo</button>`;
  return pageHead(greeting(), state.cleanAt ? `Última análise ${ago(state.cleanAt)}.` : 'Vamos dar uma geral no PC.', acts) + overviewHero(sys, ct) + `<div class="cols-main">
    <section class="panel"><div class="panel-h"><h3>Para fazer agora</h3></div><div class="todos">${overviewTodos(sys, ct)}</div></section>
    <div class="stack">
      <section class="panel"><div class="panel-h"><h3>Unidades</h3></div>${overviewDrives(sys)}</section>
      <section class="panel link-panel" data-act="go" data-page="monitor"><div class="panel-h"><h3>Agora</h3><span class="r">${ic('chevronRight', 14)}</span></div><div class="panel-b">${overviewNow()}</div></section>
      <section class="panel link-panel" data-act="go" data-page="history"><div class="panel-h"><h3>Últimos dias</h3><span class="r">${ic('chevronRight', 14)}</span></div><div class="panel-b">${overviewHistory(sys)}</div></section>
    </div>
  </div>
  <section class="panel ov-map">${overviewMap()}</section>`;
};

let introDone = false;
afterRender.overview = () => {
  const sys = sysDrive();
  if (!sys || introDone || !state.intro) return;
  const el = $('#ovFree');
  if (!el) return;
  introDone = true;
  countUp(el, sys.free, (v) => fmtBig(v), { ms: 1100 });
  setTimeout(() => { state.intro = false; const r = $('#ovRing'); if (r) r.classList.remove('intro'); }, 1800);
};

actions.refreshAll = () => { loadClean(); loadAi(); loadDrives(); loadSuggest(true); };
actions.cleanSafe = () => {
  for (const c of state.clean || []) if (c.group === 'safe' && c.action === 'clean' && !(c.admin && !state.info.admin)) selectCategory(c, true);
  go('clean/list');
};

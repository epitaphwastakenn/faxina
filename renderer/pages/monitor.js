'use strict';

const criticalProc = /^(system|registry|smss|csrss|wininit|winlogon|services|lsass|svchost|dwm|explorer|fontdrvhost|memory compression|secure system|sihost|ctfmon|faxina|electron)$/i;

async function loadMonitor() {
  try {
    const m = await call('monitor');
    state.mon = m;
    const push = (k, v) => { state.hist[k].push(v); if (state.hist[k].length > 60) state.hist[k].shift(); };
    push('cpu', m.cpu); push('mem', pct(m.mem.used, m.mem.total)); push('rx', m.net.rx); push('tx', m.net.tx);
    if (['monitor', 'overview', 'memory'].includes(state.page)) render(); else updateChrome();
  } catch { return null; }
  return state.mon;
}
loaders.monitor = () => { if (!state.mon) loadMonitor(); };

const isVisible = () => !document.hidden;
setInterval(() => { if (isVisible() && state.page === 'monitor') loadMonitor(); }, 2000);
setInterval(() => { if (isVisible() && state.page === 'overview') loadMonitor(); }, 5000);
setInterval(() => { if (isVisible() && !['monitor', 'overview', 'memory'].includes(state.page)) loadMonitor(); }, 15000);

function liveTile(label, value, sub, data, opts) {
  return `<section class="panel live" data-k="${esc(label)}"><div class="live-k">${label}</div><div class="live-v num">${value}</div><div class="live-s">${sub}</div><div class="live-chart">${spark(data, opts)}</div></section>`;
}

pages.monitor = () => {
  const m = state.mon;
  const head = (sub) => pageHead('Monitor', sub);
  if (!m) return head('CPU, memória, rede e disco ao vivo') + `<div class="live-grid">${Array.from({ length: 4 }, () => `<section class="panel live">${skLine('40%', 10)}<div style="height:10px"></div>${skLine('60%', 26)}<div style="height:30px"></div>${skLine('100%', 40)}</section>`).join('')}</div><section class="panel">${skRows(8)}</section>`;
  const memP = pct(m.mem.used, m.mem.total);
  const diskP = m.disk ? pct(m.disk.used, m.disk.size) : 0;
  const bat = m.battery ? `${nf(m.battery.percent)}% de bateria${m.battery.charging ? ', carregando' : m.battery.ac ? ', na tomada' : m.battery.remaining > 0 ? `, ~${dur(m.battery.remaining * 60)} restantes` : ''}` : 'Na tomada';
  const warn = [];
  if (memP > 85) warn.push(`A memória está em ${nf(memP)}%. Fechar um app pesado da lista abaixo ajuda o PC a respirar.`);
  if (m.disk && m.disk.free < m.disk.size * 0.1) warn.push(`Pouco espaço em ${esc(m.disk.mount)}: ${fmt(m.disk.free)} livres. A aba Limpeza mostra o que dá para tirar.`);
  const list = state.procSort === 'cpu' ? m.topCpu : m.topMem;
  const maxMem = Math.max(...list.map((p) => p.mem), 1);
  const rows = list.map((p) => `<div class="row proc" data-k="${esc(p.name)}">${appIcon(p.name, p.path, 26)}<div class="grow t1 ellip">${esc(p.name)} ${p.count > 1 ? `<span class="t-dim">×${p.count}</span>` : ''}</div>
    <span class="pcol"><span class="minibar"><i style="width:${Math.min(100, p.cpu)}%"></i></span><span class="num">${nf(p.cpu, 1)}%</span></span>
    <span class="pcol"><span class="minibar"><i style="width:${pct(p.mem, maxMem)}%;background:${vizColor(2)}"></i></span><span class="num">${fmt(p.mem)}</span></span>
    <span class="pact">${criticalProc.test(p.name) ? '<span class="t-dim">sistema</span>' : `<button class="btn ghost sm" data-act="killGroup" data-name="${esc(p.name)}" data-pids="${p.pids.join(',')}">Encerrar</button>`}</span></div>`).join('');
  return head(`${plural(m.procCount, 'processo', 'processos')} rodando. Ligado há ${dur(m.uptime)}. ${bat}.`) +
    (warn.length ? `<div class="banner warn">${ic('alert', 18)}<div class="grow">${warn.join('<br>')}</div></div>` : '') +
    `<div class="live-grid">
      ${liveTile('CPU', `${nf(m.cpu)}<small>%</small>`, `${m.cores} núcleos lógicos`, state.hist.cpu, { max: 100, color: loadColor(m.cpu) })}
      ${liveTile('Memória', fmtBig(m.mem.used), `de ${fmt(m.mem.total)}, ${nf(memP)}% em uso`, state.hist.mem, { max: 100, color: vizColor(2) })}
      ${liveTile('Rede', `${fmtParts(m.net.rx)[0]}<small>${fmtParts(m.net.rx)[1]}/s</small>`, `${ic('arrowUp', 12)} ${fmtRate(m.net.tx)} enviando`, state.hist.rx, { color: vizColor(4) })}
      <section class="panel live"><div class="live-k">Disco ${m.disk ? esc(m.disk.mount.replace('\\', '')) : ''}</div><div class="live-v num">${m.disk ? fmtBig(m.disk.free) : '—'}</div><div class="live-s">livres, ${nf(diskP)}% em uso</div><div class="live-disk"><div class="bar"><i style="width:${diskP}%;background:${diskP > 90 ? 'var(--bad)' : 'var(--accent)'}"></i></div></div></section>
    </div>
    <section class="panel"><div class="panel-h"><h3>Quem está consumindo</h3><div class="sp"></div>${seg('procSort', [['cpu', 'CPU'], ['mem', 'Memória']], state.procSort)}</div>
      <div class="row proc proc-h"><span style="width:26px"></span><div class="grow">Processo</div><span class="pcol">CPU</span><span class="pcol">Memória</span><span class="pact"></span></div>${rows}</section>`;
};
actions.procSort = (t) => { state.procSort = t.dataset.v; render(); };

async function killFlow(name, pids, what) {
  const ok = await modal({ title: `Encerrar ${name}?`, icon: 'power', danger: true, body: `<p>${what} O que não foi salvo nesse app pode se perder.</p>`, ok: 'Encerrar' });
  if (!ok) return;
  try {
    const r = await call('kill', pids);
    const bad = r.filter((x) => !x.ok);
    bad.length && bad.length === r.length ? toast(bad[0].error || 'Não foi possível encerrar.', true) : toast(`${name} encerrado.`);
  } catch (e) { toast(e.message, true); }
  loadAiRuntime(); loadMonitor();
}
actions.killGroup = (t) => killFlow(t.dataset.name, t.dataset.pids.split(',').map(Number), `Isso fecha ${plural(t.dataset.pids.split(',').length, 'processo', 'processos')}.`);
actions.killPort = (t) => killFlow(t.dataset.name, [+t.dataset.pid], `Isso fecha o processo que está escutando na porta ${t.dataset.port}.`);

'use strict';

const boostGroupOrder = ['Jogos', 'Entrada', 'Processador e energia', 'Rede', 'Disco e sistema'];
const boostGroupText = {
  Jogos: 'Menos interrupções e mais prioridade para o jogo em primeiro plano',
  Entrada: 'Teclado e mouse respondendo sem atraso nem aceleração',
  'Processador e energia': 'O processador sem economizar energia na hora errada',
  Rede: 'Conexão estável, sem a placa de rede cochilando',
  'Disco e sistema': 'Menos trabalho de fundo para o Windows'
};

async function loadBoost() {
  if (state.boostLoading) return;
  state.boostLoading = true;
  render();
  try { state.boost = await call('boostList'); state.boostErr = null; } catch (e) { state.boostErr = e.message; }
  state.boostLoading = false;
  render();
}
loaders.boost = () => { if (!state.boost && !state.boostLoading) loadBoost(); };

function boostRow(b) {
  const admin = state.info && state.info.admin;
  const busy = state.boostBusy.has(b.id);
  const needAdmin = b.admin && !admin;
  const off = b.available === false || needAdmin;
  const open = state.boostOpen.has(b.id);
  const on = b.state === 'on';
  const stateText = { partial: 'Em parte', unknown: 'Não deu para ler' }[b.state] || '';
  const badges = `${stateText ? chip(stateText, b.state === 'partial' ? 'warn' : '') : ''}${b.admin ? chip(ic('shield', 12) + 'Admin', needAdmin ? '' : 'warn', needAdmin ? 'Reinicie como administrador para mudar isto' : 'Mexe em configurações do sistema') : ''}${b.reboot ? chip(ic('restart', 12) + 'Reiniciar', '', 'Só vale depois de reiniciar o PC') : ''}`;
  return `<article class="b-row${on ? ' is-on' : ''}${off ? ' is-off' : ''}${busy ? ' is-busy' : ''}" data-k="${esc(b.id)}">
    <span class="tile">${ic(b.icon || 'bolt', 19)}</span>
    <div><h3>${esc(b.title)} ${badges}</h3><p class="b-desc">${esc(b.desc)}</p>
      ${b.caveat ? `<button class="link b-link" data-act="boostCaveat" data-id="${esc(b.id)}">${open ? 'Fechar' : 'Quando não vale a pena'}</button>` : ''}
      ${open && b.caveat ? `<p class="b-caveat">${ic('alert', 14)}<span>Não recomendado se: ${esc(b.caveat)}</span></p>` : ''}
      ${b.note ? `<div class="b-note">${esc(b.note)}</div>` : ''}</div>
    <div class="b-ctl">${sw(`data-act="boostToggle" data-id="${esc(b.id)}" ${off || busy || b.state === 'unknown' ? 'disabled' : ''} ${needAdmin ? 'data-tip="Requer o modo administrador"' : ''}`, on, b.state === 'partial' ? 'partial' : '')}</div>
  </article>`;
}

function boostMeter(list) {
  const sorted = boostGroupOrder.flatMap((g) => list.filter((b) => b.group === g)).concat(list.filter((b) => !boostGroupOrder.includes(b.group)));
  return `<div class="meter">${sorted.map((b) => `<i class="${b.state === 'on' ? 'on' : b.state === 'partial' ? 'partial' : ''}" data-tip="${esc(b.title)}${b.state === 'on' ? ': ligado' : b.state === 'partial' ? ': em parte' : ''}"></i>`).join('')}</div>`;
}

pages.boost = () => {
  const list = state.boost || [];
  const nOn = list.filter((b) => b.state === 'on').length;
  const applied = list.filter((b) => b.applied).length;
  const admin = state.info && state.info.admin;
  const head = pageHead('PC Boost', 'Ajustes do Windows para jogar e trabalhar com menos atraso. Tudo o que o Faxina muda pode ser desfeito.');
  if (state.boostLoading && !state.boost) return head + `<section class="panel boost-top"><div>${skLine('40%', 44)}<div style="height:18px"></div>${skLine('100%', 26)}</div></section><section class="panel boost-list">${skRows(7)}</section>`;
  if (!state.boost) return head + `<section class="panel">${emptyState({ icon: 'bolt', title: 'Não deu para ler os ajustes', text: 'O Faxina não conseguiu ler o estado do Windows agora.' + (state.boostErr ? ` <span class="t-dim">${esc(state.boostErr)}</span>` : ''), action: '<button class="btn" data-act="boostRetry">Tentar de novo</button>' })}</section>`;
  const top = `<section class="panel boost-top"><div><div class="over">Ajustes ligados</div><div class="display num">${nOn}<small>de ${list.length}</small></div>${boostMeter(list)}</div>
    <div class="boost-acts">${seg('boostFilter', [['all', 'Todos'], ['on', 'Ligados'], ['off', 'Desligados']], state.boostFilter)}<button class="btn" data-act="boostRevert" ${applied || nOn ? '' : 'disabled'}>${ic('undo', 15)}Desfazer tudo</button></div></section>`;
  const banner = !admin && list.some((b) => b.admin) ? `<div class="banner info">${ic('shield', 18)}<div class="grow">A maioria dos ajustes mexe em configurações do sistema e precisa do modo administrador.</div><button class="btn sm" data-act="relaunchAdmin">Reiniciar como admin</button></div>` : '';
  const shown = list.filter((b) => state.boostFilter === 'all' || (state.boostFilter === 'on' ? b.state === 'on' || b.state === 'partial' : b.state !== 'on'));
  const groups = [...new Set([...boostGroupOrder, ...shown.map((b) => b.group)])].filter((g) => shown.some((b) => b.group === g));
  const body = groups.map((g) => {
    const items = shown.filter((b) => b.group === g);
    const gOn = items.filter((b) => b.state === 'on').length;
    return `<div class="sec-h" data-k="h${esc(g)}"><h2>${esc(g)}</h2><p>${esc(boostGroupText[g] || '')}</p><div class="sp"></div><span class="t-dim num">${gOn} de ${items.length}</span></div><section class="panel boost-list" data-k="g${esc(g)}">${items.map(boostRow).join('')}</section>`;
  }).join('') || `<section class="panel">${emptyState({ icon: 'filter', title: 'Nada nesse filtro' })}</section>`;
  return head + top + banner + body;
};

actions.boostRetry = () => loadBoost();
actions.boostFilter = (t) => { state.boostFilter = t.dataset.v; render(); };
actions.boostCaveat = (t) => { const id = t.dataset.id; state.boostOpen.has(id) ? state.boostOpen.delete(id) : state.boostOpen.add(id); render(); };
actions.boostToggle = async (t) => {
  const b = (state.boost || []).find((x) => x.id === t.dataset.id);
  if (!b) return;
  const want = b.state !== 'on';
  b.state = want ? 'on' : 'off';
  state.boostBusy.add(b.id);
  render();
  try {
    const r = await call('boostSet', b.id, want);
    if (r && r.ok) {
      b.state = r.state || (want ? 'on' : 'off');
      b.applied = want ? true : b.applied;
      if (r.needsReboot) toast(`${b.title}: vale depois de reiniciar o PC.`);
    } else { b.state = want ? 'off' : 'on'; toast((r && r.error) || 'Não foi possível mudar esse ajuste.', true); }
  } catch (e) { b.state = want ? 'off' : 'on'; toast(e.message, true); }
  state.boostBusy.delete(b.id);
  render();
};
actions.boostRevert = async () => {
  const ok = await modal({ title: 'Desfazer todos os ajustes?', icon: 'undo', body: '<p>Tudo o que o Faxina mudou volta a ser como era antes. Alguns ajustes só voltam depois de reiniciar o PC.</p>', ok: 'Desfazer tudo' });
  if (!ok) return;
  try { const r = await call('boostRevertAll'); toast(r && r.reverted ? `${plural(r.reverted.length, 'ajuste desfeito', 'ajustes desfeitos')}.` : 'Ajustes desfeitos.'); } catch (e) { toast(e.message, true); }
  state.boost = null;
  loadBoost();
};

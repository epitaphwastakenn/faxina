'use strict';

const aiTagTone = { MODELO: 'accent', MODELOS: 'accent', DATASET: 'info', SPACE: 'info', CACHE: 'good', 'HISTÓRICO': 'warn', 'EXTENSÕES': 'info' };
const aiTagText = { MODELO: 'Modelo', MODELOS: 'Modelos', DATASET: 'Dataset', SPACE: 'Space', CACHE: 'Cache', LOGS: 'Logs', 'HISTÓRICO': 'Histórico', DADOS: 'Dados', APP: 'App', 'EXTENSÕES': 'Extensões' };
const aiIcon = (t) => (t.kind === 'custom' ? 'folder' : t.kind === 'models' ? 'cube' : /codex|claude|gemini|copilot/i.test(t.id) ? 'terminal' : /cursor|windsurf/i.test(t.id) ? 'code' : 'chat');

async function loadAi() {
  if (state.aiLoading) return;
  state.aiLoading = true;
  state.ai = [];
  render();
  try { state.ai = await call('aiAnalyze'); } catch (e) { toast('Falha ao analisar IA: ' + e.message, true); }
  state.aiLoading = false;
  render();
}
listen('onAiPartial', (r) => {
  if (!state.aiLoading) return;
  state.ai = (state.ai || []).filter((t) => t.id !== r.id).concat(r).sort((a, b) => b.size - a.size);
  if (state.page === 'ai' || state.page === 'overview') render();
});
async function loadAiRuntime() {
  try { state.aiRt = await call('aiRuntime'); if (state.page === 'ai') render(); } catch { state.aiRt = state.aiRt || null; }
}
loaders.ai = () => { if (!state.ai && !state.aiLoading) loadAi(); loadAiRuntime(); };
setInterval(() => { if (isVisible() && state.page === 'ai') loadAiRuntime(); }, 5000);

pages.ai = () => {
  const tools = state.ai || [];
  const total = sum(tools, (t) => t.size);
  const models = sum(tools, (t) => t.modelBytes);
  const rt = state.aiRt;
  const runMem = rt ? sum(rt.running, (r) => r.mem) : 0;
  const head = pageHead('IA neste PC', 'Quanto espaço suas ferramentas de IA ocupam, e o que está rodando agora', `<button class="btn" data-act="aiAdd">${ic('plus', 15)}Adicionar pasta</button><button class="btn" data-act="aiRescan" ${state.aiLoading ? 'disabled' : ''}>${ic('refresh', 15)}Analisar de novo</button>`);
  const stat = (k, v, s) => `<div class="stat"><div class="k">${k}</div><div class="v num">${v}</div><div class="s">${s}</div></div>`;
  const stats = `<section class="panel stat-strip">
    ${stat('No disco', state.ai && !(state.aiLoading && !tools.length) ? fmtBig(total) : skLine('90px', 26), plural(tools.length, 'ferramenta', 'ferramentas'))}
    ${stat('Modelos baixados', state.ai ? fmtBig(models) : '…', 'Ollama, LM Studio, Hugging Face…')}
    ${stat('Rodando agora', rt ? nf(rt.running.length) : '…', rt ? `${fmt(runMem)} de memória` : '')}
    ${stat('Servidores locais', rt ? nf(rt.servers.length) : '…', rt ? `${rt.servers.filter((s) => s.ai || s.known).length} de IA ou dev` : '')}</section>`;
  const maxSize = Math.max(1, ...tools.map((t) => t.size));
  const toolRows = tools.map((t, i) => {
    const key = 'ai:' + t.id;
    const open = state.open.has(key);
    const tags = {};
    for (const it of t.items) tags[it.tag] = (tags[it.tag] || 0) + it.size;
    const chips = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => chip(aiTagText[k] || k, aiTagTone[k] || '')).join(' ');
    return `<div class="row cat${open ? ' open' : ''}" data-k="${esc(t.id)}"><span class="tile" style="color:${vizColor(i)};background:color-mix(in oklab, ${vizColor(i)} 14%, transparent)">${ic(aiIcon(t), 16)}</span>
      <div class="grow click" data-act="toggle" data-key="${key}"><div class="t1">${esc(t.name)} ${chips}</div><div class="bar ai-bar"><i style="width:${pct(t.size, maxSize)}%;background:${vizColor(i)}"></i></div></div>
      ${t.kind === 'custom' ? `<button class="btn ghost sm" data-act="aiRemoveFolder" data-path="${esc(t.roots[0])}">Tirar da lista</button>` : ''}
      <button class="btn ghost sm icon" data-act="openPath" data-path="${esc(t.roots[0])}" data-tip="${esc(t.roots.map((r) => shortPath(r)).join('\n'))}">${ic('folderOpen', 15)}</button><span class="size num">${fmt(t.size)}</span><button class="btn ghost sm icon chev" data-act="toggle" data-key="${key}">${ic('chevronDown', 15)}</button></div>
      ${open ? `<div class="sub-rows">${t.note ? `<div class="hint-row">${ic('info', 14)}<span>${esc(t.note)}</span></div>` : ''}${t.items.map((it) => `<div class="row child">
        ${it.ollama ? '<span class="cb-gap"></span>' : cb(`data-act="selAi" data-path="${esc(it.path)}" data-size="${it.size}"`, state.selAi.has(it.path))}
        ${chip(aiTagText[it.tag] || it.tag, aiTagTone[it.tag] || '')}<div class="grow t1 ellip">${esc(it.label)}</div>
        ${it.ollama ? `<button class="btn sm" data-act="ollamaRm" data-name="${esc(it.ollama)}">Remover modelo</button>` : `<button class="btn ghost sm" data-act="reveal" data-path="${esc(it.path)}">Mostrar</button>`}
        <span class="size num">${fmt(it.size)}</span></div>`).join('')}</div>` : ''}`;
  }).join('');
  const storage = `<section class="panel"><div class="panel-h"><h3>Armazenamento</h3><span class="r num">${state.ai ? fmt(total) : ''}</span></div>${toolRows}${state.aiLoading ? skRows(tools.length ? 1 : 5) : ''}${!state.aiLoading && !tools.length ? emptyState({ icon: 'bot', title: 'Nenhuma ferramenta de IA encontrada', text: 'Use “Adicionar pasta” para incluir a sua, como uma pasta de modelos do ComfyUI.' }) : ''}</section>`;
  const running = `<section class="panel"><div class="panel-h"><h3>Rodando agora</h3><span class="r">a cada 5 s</span></div>${rt ? rt.running.map((r) => `<div class="row">${appIcon(r.name, '', 26)}
      <div class="grow"><div class="t1">${esc(r.name)} ${r.count > 1 ? `<span class="t-dim">×${r.count}</span>` : ''}</div><div class="t2 num">CPU ${nf(r.cpu, 1)}%, memória ${fmt(r.mem)}</div></div>
      <button class="btn ghost sm" data-act="killGroup" data-name="${esc(r.name)}" data-pids="${r.pids.join(',')}">Encerrar</button></div>`).join('') || '<div class="row t-dim">Nenhum app de IA aberto.</div>' : skRows(2)}</section>`;
  const q = state.portQuery.toLowerCase();
  const servers = rt ? rt.servers.filter((s) => !q || String(s.port).includes(q) || s.process.toLowerCase().includes(q) || (s.known || '').toLowerCase().includes(q)) : [];
  const ports = `<section class="panel"><div class="panel-h"><h3>Servidores locais</h3><span class="r">${rt ? plural(rt.servers.length, 'porta', 'portas') : ''}</span></div>
    <div class="panel-b"><label class="search full">${ic('search', 15)}<input id="portQ" data-input="portQ" placeholder="Buscar porta ou processo" value="${esc(state.portQuery)}"></label></div>
    ${servers.slice(0, 40).map((s) => `<div class="row"><span class="mono port">:${s.port}</span>
      <div class="grow"><div class="t1 ellip">${esc(s.process)} ${s.ai ? chip(esc(s.ai), 'accent') : s.known ? chip(esc(s.known), 'info') : ''}</div><div class="t2">PID ${s.pid}, ${s.local ? 'só este PC' : 'visível na rede'}</div></div>
      ${s.local ? '' : chip('Rede', 'warn', 'Outros aparelhos da rede conseguem acessar')}<button class="btn ghost sm" data-act="killPort" data-pid="${s.pid}" data-name="${esc(s.process)}" data-port="${s.port}">Parar</button></div>`).join('') || (rt ? '<div class="row t-dim">Nada encontrado.</div>' : skRows(3))}
    <div class="hint-row">${ic('info', 14)}<span>Porta “presa” quase sempre é um servidor que ficou aberto: Ollama (11434), LM Studio (1234), ComfyUI (8188), Gradio (7860).</span></div></section>`;
  const selSize = sum([...state.selAi.values()]);
  return head + stats + `<div class="cols-main">${storage}<div class="stack">${running}${ports}</div></div>
    ${state.selAi.size ? `<div class="actionbar"><div class="grow"><b class="num">${fmt(selSize)}</b> <span class="t-dim">em ${plural(state.selAi.size, 'item', 'itens')}</span></div>
    <button class="btn ghost" data-act="aiClear">Limpar seleção</button><button class="btn primary" data-act="aiTrash">${ic('trash', 15)}Mover para a Lixeira</button></div>` : ''}`;
};
actions.aiRescan = () => loadAi();
actions.aiAdd = async () => { try { await call('aiAddFolder'); } catch (e) { toast(e.message, true); } loadAi(); };
actions.aiRemoveFolder = async (t) => { try { await call('aiRemoveFolder', t.dataset.path); } catch (e) { toast(e.message, true); } loadAi(); };
actions.portQ = (t) => { state.portQuery = t.value; render(); };
actions.selAi = (t) => { const p = t.dataset.path; state.selAi.has(p) ? state.selAi.delete(p) : state.selAi.set(p, +t.dataset.size); render(); };
actions.aiClear = () => { state.selAi.clear(); render(); };
actions.aiTrash = async () => {
  const r = await runTrash([...state.selAi.entries()].map(([path, size]) => ({ path, size })));
  if (!r) return render();
  state.selAi.clear();
  toast(`${fmt(r.moved)} movidos para a Lixeira. Se algo falhou, feche o app de IA e tente de novo.`);
  loadAi();
};
actions.ollamaRm = async (t) => {
  const ok = await modal({ title: `Remover ${t.dataset.name}?`, icon: 'cube', danger: true, body: '<p>O modelo será apagado com <span class="mono">ollama rm</span>. Dá para baixar de novo com <span class="mono">ollama pull</span>.</p>', ok: 'Remover' });
  if (!ok) return;
  try { const r = await call('aiOllamaRm', t.dataset.name); r.ok ? toast(`${t.dataset.name} removido.`) : toast(r.error, true); } catch (e) { toast(e.message, true); }
  loadAi(); loadDrives();
};

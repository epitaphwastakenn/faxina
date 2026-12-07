'use strict';

const settingsOf = () => (state.info && state.info.settings) || {};

loaders.settings = () => {
  if (state.loginItem == null) call('loginItem').then((v) => { state.loginItem = v; render(); }).catch(() => { state.loginItem = false; });
  if (!state.auto) loadAuto();
};

function presetCard(id, p, current) {
  return `<button class="preset${current ? ' on' : ''}" data-act="themePreset" data-v="${id}" style="--pb:${p.bg};--ps:${p.sunken};--pc:${p.surface};--pl:${p.line};--pt:${p.text2};--pa:${p.accent}">
    <span class="pv"><span class="pv-side"><i></i><i></i><i></i></span><span class="pv-main"><i class="pv-h"></i><i class="pv-card"><b></b><em></em></i><i class="pv-line"></i></span></span>
    <span class="pn">${esc(p.name)}<em>${p.mode === 'light' ? 'claro' : 'escuro'}</em></span>${current ? `<span class="pcheck">${ic('check', 12)}</span>` : ''}</button>`;
}

function setRow(title, desc, control, top = false) {
  return `<div class="set-row${top ? ' top' : ''}"><div class="set-label"><div class="t1">${title}</div>${desc ? `<div class="t2">${desc}</div>` : ''}</div><div class="set-ctl">${control}</div></div>`;
}

pages.settings = () => {
  const st = settingsOf();
  const cur = themeState.preset;
  const accent = themeState.accent || themePresets[cur].accent;
  const custom = !!themeState.accent;
  const admin = state.info && state.info.admin;
  const presets = `<div class="preset-grid">${Object.entries(themePresets).map(([id, p]) => presetCard(id, p, id === cur)).join('')}</div>`;
  const swatches = `<div class="swatches"><button class="sw-btn auto${!custom ? ' on' : ''}" data-act="accentReset" data-tip="Usar a cor do tema"><i style="background:${themePresets[cur].accent}"></i></button>${accentSwatches.filter((c) => c !== themePresets[cur].accent.toLowerCase()).map((c) => `<button class="sw-btn${custom && accent.toLowerCase() === c ? ' on' : ''}" data-act="accentPick" data-v="${c}"><i style="background:${c}"></i></button>`).join('')}
    <label class="sw-custom${custom && !accentSwatches.includes(accent.toLowerCase()) ? ' on' : ''}" data-tip="Escolher outra cor"><input type="color" value="${esc(accent)}" data-input="accentLive" data-change="accentSet"><span style="background:${esc(accent)}"></span>${ic('palette', 14)}</label></div>`;
  const appearance = `<section class="panel set-sec"><div class="set-h"><h2>Aparência</h2><p>O tema vale para a janela principal e para o painel da bandeja.</p></div>
    ${setRow('Tema', 'Cinco escuros e três claros. O Anil é o tema da casa.', presets, true)}${setRow('Cor de destaque', 'Botões, seleções e gráficos seguem essa cor.', swatches)}</section>`;
  const trayOn = st.trayEnabled !== false;
  const tray = `<section class="panel set-sec"><div class="set-h"><h2>Bandeja e inicialização</h2><p>O Faxina pode ficar perto do relógio, com memória, disco e atalhos a um clique.</p></div>
    ${setRow('Ícone na bandeja', 'Clique no ícone para ver memória, disco e ações rápidas.', sw('data-act="setBool" data-k="trayEnabled"', trayOn))}
    ${setRow('Fechar para a bandeja', 'O botão fechar esconde a janela em vez de sair. A limpeza e a otimização automáticas continuam rodando.', sw(`data-act="setBool" data-k="closeToTray" ${trayOn ? '' : 'disabled'}`, st.closeToTray !== false && trayOn))}
    ${setRow('Iniciar com o Windows', trayOn ? 'Abre escondido, direto na bandeja.' : 'Abre a janela quando o Windows iniciar.', state.loginItem == null ? '<span class="sk" style="width:34px;height:20px;border-radius:20px;display:block"></span>' : sw('data-act="loginItem"', state.loginItem))}</section>`;
  const auto = `<section class="set-sec plain"><div class="set-h"><h2>Limpeza automática</h2><p>Caches e temporários limpos em segundo plano, sem você precisar lembrar.</p></div>${autoCleanPanel()}</section>`;
  const perms = `<section class="panel set-sec"><div class="set-h"><h2>Permissões</h2></div>
    ${setRow(admin ? 'Rodando como administrador' : 'Modo administrador', admin ? 'Dá para limpar os temporários do Windows, aplicar ajustes do PC Boost e ver arquivos com problema.' : 'Necessário para os temporários do Windows, a maioria dos ajustes do PC Boost e a verificação de discos.', admin ? `<span class="admin-ok">${ic('shieldCheck', 16)}Ativo</span>` : `<button class="btn" data-act="relaunchAdmin">${ic('shield', 15)}Reiniciar como administrador</button>`)}</section>`;
  const about = `<section class="panel set-sec about">${brandMark(64, true)}<div><div class="t1">Faxina ${esc((state.info && state.info.version) || '')}</div><div class="t2">Dia de faxina no seu PC: mostra para onde foi o espaço, limpa o que sobra e deixa o Windows mais leve.</div></div></section>`;
  return pageHead('Configurações', 'Aparência, bandeja e o que o Faxina faz sozinho.') + appearance + tray + auto + perms + about;
};

function saveTheme(patch) {
  const prev = { preset: themeState.preset, accent: themeState.accent };
  const next = { ...prev, ...patch };
  const t = applyTheme(next);
  if (state.info && state.info.settings) state.info.settings.theme = t;
  call('setting', 'theme', t).catch(() => {});
  render();
}
actions.themePreset = (t) => saveTheme({ preset: t.dataset.v });
actions.accentPick = (t) => saveTheme({ accent: t.dataset.v });
actions.accentReset = () => saveTheme({ accent: null });
actions.accentLive = (t) => { applyTheme({ preset: themeState.preset, accent: t.value }); };
actions.accentSet = (t) => saveTheme({ accent: t.value });
actions.setBool = async (t) => {
  const k = t.dataset.k;
  try { const s = await call('setting', k, t.checked); if (s && state.info) state.info.settings = s; } catch (e) { toast(e.message, true); }
  if (k === 'closeToTray') { try { state.memCfg = await call('memConfig'); } catch { state.memCfg = state.memCfg || null; } }
  render();
};
actions.loginItem = async (t) => { try { state.loginItem = await call('loginItem', t.checked); } catch (e) { toast(e.message, true); } render(); };

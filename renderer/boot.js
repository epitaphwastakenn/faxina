'use strict';

actions.relaunchAdmin = async () => {
  const ok = await modal({ title: 'Reiniciar como administrador?', icon: 'shield', body: '<p>Com permissão de administrador, o Faxina limpa os temporários do Windows e o cache do Windows Update, aplica os ajustes do PC Boost, verifica a saúde dos discos e enxerga mais pastas no mapa.</p><p class="t-dim">O Windows vai pedir sua confirmação.</p>', ok: 'Reiniciar' });
  if (!ok) return;
  try { if (!(await call('relaunchAdmin'))) toast('Permissão negada.', true); } catch (e) { toast(e.message, true); }
};

function paintAdminSlot() {
  const admin = state.info && state.info.admin;
  $('#adminSlot').innerHTML = admin
    ? `<div class="admin-on" data-tip="O Faxina está rodando com permissão de administrador">${ic('shieldCheck', 16)}<span>Administrador</span></div>`
    : `<button class="admin-btn" data-act="relaunchAdmin" data-tip="Reinicia o Faxina com permissão de administrador">${ic('shield', 16)}<span>Modo admin</span><em>Ativar</em></button>`;
}

$('#nav').addEventListener('click', (e) => { const b = e.target.closest('[data-page]'); if (b) go(b.dataset.page); });
$('.side-foot').addEventListener('click', (e) => { const b = e.target.closest('[data-page]'); if (b) go(b.dataset.page); });
hydrateIcons($('.side'));

listen('onSettings', ({ settings }) => {
  if (!settings || !state.info) return;
  state.info.settings = settings;
  if (settings.theme) applyTheme(settings.theme);
  render();
});
listen('onNavigate', ({ page }) => { if (page && page !== 'flyout') go(page); });
listen('onBackendRestarted', () => {
  state.cleanLoading = false; state.aiLoading = false; state.appsLoading = false; state.appsMeasuring = false; state.cleanBusy = null;
  state.suggestLoading = false; state.problemsLoading = false; state.historyLoading = false; state.boostLoading = false;
  state.scanProgress = null;
  for (const k of [...tasks.keys()]) endTask(k);
  toast('A análise parou de repente e foi reiniciada. Tente de novo.', true);
  render();
});

document.addEventListener('visibilitychange', () => { if (!document.hidden) { loadDrives(); if (state.page === 'overview' || state.page === 'monitor') loadMonitor(); } });
setInterval(() => { if (isVisible()) loadDrives(); }, 30000);

(async () => {
  try { state.info = await call('info'); } catch { state.info = { admin: false, settings: {}, sysDrive: 'C:\\', home: '' }; }
  const t = applyTheme((state.info.settings || {}).theme);
  const saved = (state.info.settings || {}).theme;
  if (!saved || saved.v !== 2 || !saved.titleBar || saved.titleBar.color !== t.titleBar.color || saved.preset !== t.preset) call('setting', 'theme', t).catch(() => {});
  paintAdminSlot();
  document.fonts.load('700 20px Gabarito').then(() => { placeIndicators(main); placeNavIndicator(); }).catch(() => {});
  await loadDrives();
  go(state.page);
  loadMonitor();
  loadClean();
  loadAi();
  setTimeout(() => { loadSuggest(); loadHistory(); }, 1500);
})();

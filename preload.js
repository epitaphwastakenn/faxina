'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch) => (fn) => {
  const h = (_e, d) => fn(d);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('api', {
  info: invoke('app:info'),
  setting: invoke('app:setting'),
  onSettings: on('settings:changed'),
  relaunchAdmin: invoke('app:relaunchAdmin'),
  reveal: invoke('fs:reveal'),
  open: invoke('fs:open'),
  pickFolder: invoke('fs:pickFolder'),
  icon: invoke('fs:icon'),
  copyText: invoke('app:copyText'),
  openMain: invoke('app:openMain'),
  hideFlyout: invoke('app:hideFlyout'),
  quitApp: invoke('app:quit'),
  onNavigate: on('app:navigate'),

  diskStart: invoke('disk:start'),
  diskCancel: invoke('disk:cancel'),
  diskNode: invoke('disk:node'),
  diskTree: invoke('disk:tree'),
  diskLarge: invoke('disk:large'),
  diskExt: invoke('disk:ext'),
  diskStatus: invoke('disk:status'),
  onDiskProgress: on('disk:progress'),
  onDiskDone: on('disk:done'),

  cleanAnalyze: invoke('clean:analyze'),
  cleanCached: invoke('clean:cached'),
  cleanRun: invoke('clean:run'),
  emptyRecycle: invoke('clean:emptyRecycle'),
  cleanPurgeBins: invoke('clean:purgeBins'),
  cleanmgr: invoke('clean:cleanmgr'),
  cleanSuggestions: invoke('clean:suggestions'),
  onCleanPartial: on('clean:partial'),
  onCleanProgress: on('clean:progress'),

  autoCleanConfig: invoke('autoclean:config'),
  autoCleanRun: invoke('autoclean:run'),
  autoCleanLog: invoke('autoclean:log'),
  onAutoClean: on('autoclean:done'),

  problems: invoke('problems:get'),
  problemsScanVolume: invoke('problems:scanVolume'),
  problemsScheduleChkdsk: invoke('problems:chkdsk'),
  problemsLocks: invoke('problems:locks'),

  historyGet: invoke('history:get'),
  historyDiff: invoke('history:diff'),
  historySnapshot: invoke('history:snapshot'),
  onHistory: on('history:updated'),

  boostList: invoke('boost:list'),
  boostSet: invoke('boost:set'),
  boostRevertAll: invoke('boost:revertAll'),

  appsList: invoke('apps:list'),
  appsMeasure: invoke('apps:measure'),
  appsRelated: invoke('apps:related'),
  appsLeftovers: invoke('apps:leftovers'),
  appsUninstall: invoke('apps:uninstall'),
  onAppSize: on('apps:size'),

  aiAnalyze: invoke('ai:analyze'),
  onAiPartial: on('ai:partial'),
  aiRuntime: invoke('ai:runtime'),
  aiOllamaRm: invoke('ai:ollamaRm'),
  aiAddFolder: invoke('ai:addFolder'),
  aiRemoveFolder: invoke('ai:removeFolder'),

  monitor: invoke('sys:monitor'),
  drives: invoke('sys:drives'),
  kill: invoke('proc:kill'),
  onBackendRestarted: on('backend:restarted'),

  memStatus: invoke('mem:status'),
  memOptimize: invoke('mem:optimize'),
  memTrimPid: invoke('mem:trimPid'),
  memHistory: invoke('mem:history'),
  memConfig: invoke('mem:config'),
  onMemOptimized: on('mem:optimized'),
  loginItem: invoke('app:loginItem')
});

'use strict';
const { run, runPS, isAdmin, limiter } = require('./util');
const native = require('./native');
const store = require('./store');

const hkcu = 'HKCU';
const hklm = 'HKLM';
const mmcss = `${hklm}\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile`;
const regLimit = limiter(6);

const reg = {
  async get(key, name) {
    const r = await regLimit(() => run('reg.exe', ['query', key, '/v', name]));
    if (r.code !== 0) return { exists: false };
    for (const line of r.stdout.split(/\r?\n/)) {
      const m = line.match(/^\s{2,}(.+?)\s{2,}(REG_\w+)\s{2,}(.*)$/) || line.match(/^\s{2,}(.+?)\s{2,}(REG_\w+)\s*$/);
      if (!m || m[1].toLowerCase() !== name.toLowerCase()) continue;
      const type = m[2];
      const raw = (m[3] || '').trim();
      const value = type === 'REG_DWORD' || type === 'REG_QWORD' ? Number(raw) : raw;
      return { exists: true, type, value };
    }
    return { exists: false };
  },
  async keyExists(key) {
    const r = await regLimit(() => run('reg.exe', ['query', key]));
    return r.code === 0;
  },
  async subkeys(key) {
    const r = await regLimit(() => run('reg.exe', ['query', key]));
    if (r.code !== 0) return [];
    const prefix = key.toLowerCase().replace(/^hklm/, 'hkey_local_machine').replace(/^hkcu/, 'hkey_current_user') + '\\';
    return r.stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.toLowerCase().startsWith(prefix));
  },
  async set(key, name, type, value) {
    const r = await run('reg.exe', ['add', key, '/v', name, '/t', type, '/d', String(value), '/f']);
    if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `Falha ao gravar ${name}`);
  },
  async del(key, name) { await run('reg.exe', ['delete', key, '/v', name, '/f']); }
};

const same = (a, b) => (typeof b === 'number' ? Number(a) === b : String(a).toLowerCase() === String(b).toLowerCase());

function regTweak(def) {
  const values = async () => (typeof def.values === 'function' ? def.values() : def.values);
  return {
    ...def,
    async read() {
      const all = await values();
      if (!all.length) return 'unknown';
      const changing = all.filter((v) => v.def === null || v.def === undefined || !same(v.def, v.on));
      const list = changing.length ? changing : all;
      const cur = await Promise.all(list.map((v) => reg.get(v.key, v.name)));
      const hits = cur.filter((c, i) => c.exists && same(c.value, list[i].on)).length;
      return hits === list.length ? 'on' : hits === 0 ? 'off' : 'partial';
    },
    async apply() {
      const list = await values();
      const snapshot = [];
      for (const v of list) {
        const c = await reg.get(v.key, v.name);
        snapshot.push({ key: v.key, name: v.name, type: v.type, exists: c.exists, value: c.value });
        await reg.set(v.key, v.name, v.type, v.on);
      }
      if (def.after) await def.after(true);
      return { snapshot };
    },
    async revert(saved) {
      const snap = saved && saved.snapshot ? saved.snapshot : [];
      const sameKey = (a, b) => a.key.toLowerCase() === b.key.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase();
      const fresh = (await values()).filter((v) => !snap.some((s) => sameKey(s, v))).map((v) => ({ ...v, exists: v.def !== undefined && v.def !== null, value: v.def }));
      const list = [...snap, ...fresh];
      for (const s of list) {
        if (s.exists) await reg.set(s.key, s.name, s.type, s.value);
        else await reg.del(s.key, s.name);
      }
      if (def.after) await def.after(false);
    }
  };
}

const dword = (key, name, on, def) => ({ key, name, type: 'REG_DWORD', on, def });
const sz = (key, name, on, def) => ({ key, name, type: 'REG_SZ', on, def });

async function powercfgIndex(sub, setting) {
  const r = await run('powercfg.exe', ['/qh', 'SCHEME_CURRENT', sub, setting]);
  const hex = [...r.stdout.matchAll(/0x([0-9a-f]+)/gi)].map((m) => parseInt(m[1], 16));
  if (hex.length < 2) return null;
  return { ac: hex[hex.length - 2], dc: hex[hex.length - 1] };
}

async function activeScheme() {
  const r = await run('powercfg.exe', ['/getactivescheme']);
  const m = r.stdout.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  return m ? m[0].toLowerCase() : null;
}

const ultimateGuid = 'e9a42b02-d5df-448d-aa00-03f14749eb61';
const highGuid = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';

function serviceTweak(def) {
  const key = `${hklm}\\SYSTEM\\CurrentControlSet\\Services\\${def.service}`;
  const startName = (start, delayed) => (start === 2 ? (delayed ? 'delayed-auto' : 'auto') : start === 3 ? 'demand' : start === 4 ? 'disabled' : 'auto');
  return {
    ...def,
    async read() {
      const s = await reg.get(key, 'Start');
      if (!s.exists) return 'unknown';
      return s.value === 4 ? 'on' : 'off';
    },
    async apply() {
      const s = await reg.get(key, 'Start');
      const d = await reg.get(key, 'DelayedAutostart');
      const r = await run('sc.exe', ['config', def.service, 'start=', 'disabled']);
      if (r.code !== 0) throw new Error(r.stdout.trim() || r.stderr.trim());
      await run('sc.exe', ['stop', def.service]);
      return { start: s.exists ? s.value : 2, delayed: d.exists && d.value === 1 };
    },
    async revert(saved) {
      const start = saved ? saved.start : def.defaultStart;
      const delayed = saved ? saved.delayed : !!def.defaultDelayed;
      const r = await run('sc.exe', ['config', def.service, 'start=', startName(start, delayed)]);
      if (r.code !== 0) throw new Error(r.stdout.trim() || r.stderr.trim());
      if (start === 2) await run('sc.exe', ['start', def.service]);
    }
  };
}

async function activeInterfaces() {
  const base = `${hklm}\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces`;
  const keys = await reg.subkeys(base);
  const out = [];
  for (const k of keys) {
    const short = k.replace(/^HKEY_LOCAL_MACHINE/i, hklm);
    const dhcp = await reg.get(short, 'DhcpIPAddress');
    const ip = await reg.get(short, 'IPAddress');
    const addr = (dhcp.exists ? dhcp.value : '') || (ip.exists ? ip.value : '');
    if (addr && !/^0\.0\.0\.0/.test(addr) && !/^169\.254/.test(addr)) out.push(short);
  }
  return out;
}

const netScript = "Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object Status -ne 'Disabled' | Get-NetAdapterPowerManagement -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ name=$_.Name; allow=\"$($_.AllowComputerToTurnOffDevice)\"; selective=\"$($_.SelectiveSuspend)\"; sleep=\"$($_.DeviceSleepOnDisconnect)\" } } | ConvertTo-Json -Compress";
const netProps = { allow: 'AllowComputerToTurnOffDevice', selective: 'SelectiveSuspend', sleep: 'DeviceSleepOnDisconnect' };
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";

async function netAdapters() {
  try {
    const out = (await runPS(netScript, { timeout: 30000 })).trim();
    if (!out) return [];
    const v = JSON.parse(out);
    return Array.isArray(v) ? v : [v];
  } catch { return []; }
}

async function setNet(adapters) {
  const cmds = [];
  for (const a of adapters) {
    for (const [k, prop] of Object.entries(netProps)) {
      if (!a[k] || a[k] === 'Unsupported') continue;
      cmds.push(`try { Set-NetAdapterPowerManagement -Name ${q(a.name)} -${prop} ${a[k]} -NoRestart -ErrorAction Stop } catch { }`);
    }
  }
  if (cmds.length) await runPS(cmds.join(';'), { timeout: 60000 });
}

const tweaks = [
  regTweak({
    id: 'keyboard', group: 'Entrada', icon: 'keyboard', admin: true, reboot: true,
    title: 'Reduzir o tempo de entrada do teclado e do mouse',
    desc: 'Encurta a fila de eventos dos drivers de teclado e mouse (de 100 para 32), zera os atrasos das Teclas de Filtro e desliga os atalhos de acessibilidade que interrompem jogos. É o mesmo pacote do redutor de input lag do ExitLag.',
    caveat: 'Você usa Teclas de Filtro ou Teclas de Aderência por acessibilidade.',
    values: [
      sz(`${hkcu}\\Control Panel\\Keyboard`, 'KeyboardDelay', '0', '1'),
      sz(`${hkcu}\\Control Panel\\Keyboard`, 'KeyboardSpeed', '31', '31'),
      sz(`${hkcu}\\Control Panel\\Accessibility\\Keyboard Response`, 'AutoRepeatDelay', '0', '1000'),
      sz(`${hkcu}\\Control Panel\\Accessibility\\Keyboard Response`, 'AutoRepeatRate', '0', '500'),
      sz(`${hkcu}\\Control Panel\\Accessibility\\Keyboard Response`, 'DelayBeforeAcceptance', '0', '1000'),
      sz(`${hkcu}\\Control Panel\\Accessibility\\Keyboard Response`, 'BounceTime', '0', '0'),
      sz(`${hkcu}\\Control Panel\\Accessibility\\Keyboard Response`, 'Flags', '122', '126'),
      sz(`${hkcu}\\Control Panel\\Accessibility\\StickyKeys`, 'Flags', '506', '510'),
      sz(`${hkcu}\\Control Panel\\Accessibility\\ToggleKeys`, 'Flags', '58', '62'),
      dword(`${hklm}\\SYSTEM\\CurrentControlSet\\Services\\kbdclass\\Parameters`, 'KeyboardDataQueueSize', 32, 100),
      dword(`${hklm}\\SYSTEM\\CurrentControlSet\\Services\\mouclass\\Parameters`, 'MouseDataQueueSize', 32, 100)
    ],
    after: async () => {
      const d = await reg.get(`${hkcu}\\Control Panel\\Keyboard`, 'KeyboardDelay');
      const s = await reg.get(`${hkcu}\\Control Panel\\Keyboard`, 'KeyboardSpeed');
      await native.spi('kbd', Number(d.value) || 0, Number(s.value) || 31).catch(() => {});
    }
  }),
  regTweak({
    id: 'mouse', group: 'Entrada', icon: 'mouse', admin: false, reboot: false,
    title: 'Desligar a aceleração do mouse',
    desc: 'Desativa "Aumentar precisão do ponteiro": o cursor anda sempre na mesma proporção do mouse.',
    caveat: 'Você está acostumado com a aceleração ou usa um touchpad.',
    values: [sz(`${hkcu}\\Control Panel\\Mouse`, 'MouseSpeed', '0', '1'), sz(`${hkcu}\\Control Panel\\Mouse`, 'MouseThreshold1', '0', '6'), sz(`${hkcu}\\Control Panel\\Mouse`, 'MouseThreshold2', '0', '10')],
    after: async () => {
      const k = `${hkcu}\\Control Panel\\Mouse`;
      const [a, b, c] = await Promise.all([reg.get(k, 'MouseThreshold1'), reg.get(k, 'MouseThreshold2'), reg.get(k, 'MouseSpeed')]);
      await native.spi('mouse', Number(a.value) || 0, Number(b.value) || 0, Number(c.value) || 0).catch(() => {});
    }
  }),
  regTweak({
    id: 'gameDvr', group: 'Jogos', icon: 'record', admin: false, reboot: false,
    title: 'Desligar a gravação em segundo plano da Xbox Game Bar',
    desc: 'Para a captura automática de clipes, que fica gravando enquanto você joga.',
    caveat: 'Você usa Win+Alt+R ou os clipes da Game Bar para gravar jogadas.',
    values: [
      dword(`${hkcu}\\System\\GameConfigStore`, 'GameDVR_Enabled', 0, 1),
      dword(`${hkcu}\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR`, 'AppCaptureEnabled', 0, 1),
      dword(`${hkcu}\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR`, 'HistoricalCaptureEnabled', 0, 0)
    ]
  }),
  regTweak({
    id: 'gameMode', group: 'Jogos', icon: 'gamepad', admin: false, reboot: false,
    title: 'Modo de Jogo do Windows',
    desc: 'Liga o Modo de Jogo: o Windows segura atualizações e tarefas de fundo enquanto um jogo está aberto.',
    caveat: 'Você grava ou transmite com programas que dependem de rodar no fundo durante o jogo.',
    values: [dword(`${hkcu}\\Software\\Microsoft\\GameBar`, 'AutoGameModeEnabled', 1, null), dword(`${hkcu}\\Software\\Microsoft\\GameBar`, 'AllowAutoGameMode', 1, null)]
  }),
  regTweak({
    id: 'fullscreen', group: 'Jogos', icon: 'monitor', admin: false, reboot: false,
    title: 'Desligar as otimizações de tela cheia',
    desc: 'Faz jogos em tela cheia usarem o modo exclusivo clássico em vez do modo híbrido do Windows.',
    caveat: 'Você usa Windows 11 com jogos modernos: pode piorar ou causar tearing.',
    values: [
      dword(`${hkcu}\\System\\GameConfigStore`, 'GameDVR_FSEBehaviorMode', 2, null),
      dword(`${hkcu}\\System\\GameConfigStore`, 'GameDVR_HonorUserFSEBehaviorMode', 1, null),
      dword(`${hkcu}\\System\\GameConfigStore`, 'GameDVR_DXGIHonorFSEWindowsCompatible', 1, null),
      dword(`${hkcu}\\System\\GameConfigStore`, 'GameDVR_FSEBehavior', 2, null)
    ]
  }),
  regTweak({
    id: 'gamesPriority', group: 'Jogos', icon: 'gamepad', admin: true, reboot: false,
    title: 'Desempenho máximo para jogos',
    desc: 'Dá prioridade alta de CPU, GPU e disco aos jogos no agendador multimídia do Windows.',
    caveat: 'Você grava ou transmite enquanto joga e o áudio começa a falhar.',
    values: [
      dword(`${mmcss}\\Tasks\\Games`, 'GPU Priority', 8, 8),
      dword(`${mmcss}\\Tasks\\Games`, 'Priority', 6, 2),
      sz(`${mmcss}\\Tasks\\Games`, 'Scheduling Category', 'High', 'Medium'),
      sz(`${mmcss}\\Tasks\\Games`, 'SFIO Priority', 'High', 'Normal')
    ]
  }),
  regTweak({
    id: 'foreground', group: 'Jogos', icon: 'layers', admin: true, reboot: true,
    title: 'Prioridade mínima para processos em segundo plano',
    desc: 'O Windows passa a favorecer o programa em primeiro plano na divisão da CPU.',
    caveat: 'Você deixa downloads, renderizações ou o OBS rodando enquanto usa outro app.',
    values: [dword(`${hklm}\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl`, 'Win32PrioritySeparation', 38, 2)]
  }),
  regTweak({
    id: 'hags', group: 'Jogos', icon: 'gpu', admin: true, reboot: true,
    title: 'Agendamento de GPU acelerado por hardware',
    desc: 'Deixa a placa de vídeo gerenciar a própria memória, o que pode reduzir a latência.',
    caveat: 'Sua placa ou driver são antigos, ou você notou travadinhas depois de ligar.',
    values: [dword(`${hklm}\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers`, 'HwSchMode', 2, 1)]
  }),
  {
    id: 'coreParking', group: 'Processador e energia', icon: 'cpu', admin: true, reboot: false,
    title: 'Manter todos os núcleos ativos',
    desc: 'Impede o Windows de "estacionar" núcleos da CPU para economizar energia.',
    caveat: 'É um notebook na bateria: o consumo e o calor aumentam.',
    async read() {
      const v = await powercfgIndex('SUB_PROCESSOR', 'CPMINCORES');
      if (!v) return 'unknown';
      return v.ac === 100 && v.dc === 100 ? 'on' : v.ac === 100 || v.dc === 100 ? 'partial' : 'off';
    },
    async apply() {
      const v = await powercfgIndex('SUB_PROCESSOR', 'CPMINCORES');
      await run('powercfg.exe', ['/setacvalueindex', 'SCHEME_CURRENT', 'SUB_PROCESSOR', 'CPMINCORES', '100']);
      await run('powercfg.exe', ['/setdcvalueindex', 'SCHEME_CURRENT', 'SUB_PROCESSOR', 'CPMINCORES', '100']);
      await run('powercfg.exe', ['/setactive', 'SCHEME_CURRENT']);
      return v || { ac: 5, dc: 5 };
    },
    async revert(saved) {
      const v = saved || { ac: 5, dc: 5 };
      await run('powercfg.exe', ['/setacvalueindex', 'SCHEME_CURRENT', 'SUB_PROCESSOR', 'CPMINCORES', String(v.ac)]);
      await run('powercfg.exe', ['/setdcvalueindex', 'SCHEME_CURRENT', 'SUB_PROCESSOR', 'CPMINCORES', String(v.dc)]);
      await run('powercfg.exe', ['/setactive', 'SCHEME_CURRENT']);
    }
  },
  {
    id: 'ultimatePlan', group: 'Processador e energia', icon: 'power', admin: true, reboot: false,
    title: 'Plano de energia Desempenho Máximo',
    desc: 'Ativa o plano "Desempenho Máximo" do Windows, que elimina as microeconomias de energia.',
    caveat: 'É um notebook: a bateria dura bem menos e ele esquenta mais.',
    async read(saved) {
      const a = await activeScheme();
      if (!a) return 'unknown';
      return a === ultimateGuid || (saved && saved.created === a) ? 'on' : 'off';
    },
    async apply() {
      const previous = await activeScheme();
      const r = await run('powercfg.exe', ['-duplicatescheme', ultimateGuid]);
      const m = r.stdout.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi);
      const created = m ? m[m.length - 1].toLowerCase() : null;
      const target = created || highGuid;
      const s = await run('powercfg.exe', ['/setactive', target]);
      if (s.code !== 0) throw new Error('Este PC não permite o plano Desempenho Máximo.');
      return { previous, created };
    },
    async revert(saved) {
      await run('powercfg.exe', ['/setactive', (saved && saved.previous) || '381b4222-f694-41f0-9685-ff5bb260df2e']);
      if (saved && saved.created) await run('powercfg.exe', ['/delete', saved.created]);
    }
  },
  regTweak({
    id: 'powerThrottling', group: 'Processador e energia', icon: 'gauge', admin: true, reboot: true,
    title: 'Desligar a limitação de energia',
    desc: 'Impede o Windows de reduzir a CPU de programas que ele acha que estão em segundo plano.',
    caveat: 'É um notebook na bateria.',
    values: [dword(`${hklm}\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling`, 'PowerThrottlingOff', 1, null)]
  }),
  regTweak({
    id: 'responsiveness', group: 'Processador e energia', icon: 'timer', admin: true, reboot: true,
    title: 'Menos CPU reservada para tarefas de mídia',
    desc: 'Reduz a fatia de CPU que o Windows guarda para tarefas de multimídia em segundo plano.',
    caveat: 'Você ouve música ou transmite enquanto joga e o som começa a picotar.',
    values: [dword(mmcss, 'SystemResponsiveness', 10, 20), dword(mmcss, 'NetworkThrottlingIndex', 4294967295, 10)]
  }),
  {
    id: 'netPower', group: 'Rede', icon: 'wifi', admin: true, reboot: false,
    title: 'Desligar a economia de energia da rede',
    desc: 'Impede o Windows de desligar ou adormecer a placa de rede, o que causa quedas e picos de ping.',
    caveat: 'É um notebook na bateria, ou você usa Wake-on-LAN.',
    async read() {
      const list = await netAdapters();
      const vals = list.flatMap((a) => Object.keys(netProps).map((k) => a[k]).filter((v) => v && v !== 'Unsupported'));
      if (!vals.length) return 'unknown';
      const off = vals.filter((v) => v === 'Disabled').length;
      return off === vals.length ? 'on' : off === 0 ? 'off' : 'partial';
    },
    async apply() {
      const list = await netAdapters();
      await setNet(list.map((a) => ({ name: a.name, allow: a.allow === 'Unsupported' ? '' : 'Disabled', selective: a.selective === 'Unsupported' ? '' : 'Disabled', sleep: a.sleep === 'Unsupported' ? '' : 'Disabled' })));
      return { adapters: list };
    },
    async revert(saved) {
      const list = saved && saved.adapters ? saved.adapters : (await netAdapters()).map((a) => ({ name: a.name, allow: 'Enabled', selective: 'Enabled', sleep: 'Enabled' }));
      await setNet(list);
    }
  },
  regTweak({
    id: 'nagle', group: 'Rede', icon: 'network', admin: true, reboot: true,
    title: 'Desligar o algoritmo de Nagle',
    desc: 'Envia pacotes TCP na hora em vez de juntá-los. Ajuda em jogos que usam TCP.',
    caveat: 'Sua conexão é lenta ou instável: pode aumentar o tráfego.',
    values: async () => (await activeInterfaces()).flatMap((k) => [dword(k, 'TcpAckFrequency', 1, null), dword(k, 'TCPNoDelay', 1, null)])
  }),
  {
    id: 'lastAccess', group: 'Disco e sistema', icon: 'disk', admin: true, reboot: true,
    title: 'Desligar o registro de último acesso do NTFS',
    desc: 'O Windows para de gravar no disco a data de cada arquivo que é só lido.',
    caveat: 'Você usa programas de backup ou limpeza que dependem da data de último acesso.',
    async read() {
      const v = await reg.get(`${hklm}\\SYSTEM\\CurrentControlSet\\Control\\FileSystem`, 'NtfsDisableLastAccessUpdate');
      if (!v.exists) return 'off';
      return (Number(v.value) & 1) === 1 ? 'on' : 'off';
    },
    async apply() {
      const v = await reg.get(`${hklm}\\SYSTEM\\CurrentControlSet\\Control\\FileSystem`, 'NtfsDisableLastAccessUpdate');
      const n = v.exists ? Number(v.value) : 0x80000002;
      const mode = n >= 0x80000000 || n < 0 ? 2 + (n & 1) : n & 1;
      const r = await run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '1']);
      if (r.code !== 0) throw new Error(r.stdout.trim() || r.stderr.trim());
      return { mode };
    },
    async revert(saved) {
      await run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', String(saved ? saved.mode : 2)]);
    }
  },
  serviceTweak({
    id: 'sysMain', service: 'SysMain', defaultStart: 2, group: 'Disco e sistema', icon: 'memory', admin: true, reboot: false,
    title: 'Desligar o SuperFetch (SysMain)',
    desc: 'Para o serviço que pré-carrega apps na memória e mexe no disco logo depois de ligar o PC.',
    caveat: 'Seu Windows está num HD (não SSD): os apps vão abrir mais devagar.'
  }),
  serviceTweak({
    id: 'searchIndex', service: 'WSearch', defaultStart: 2, defaultDelayed: true, group: 'Disco e sistema', icon: 'search', admin: true, reboot: false,
    title: 'Desligar a indexação da Pesquisa do Windows',
    desc: 'Para o serviço que fica lendo seus arquivos para montar o índice de busca.',
    caveat: 'Você pesquisa arquivos pelo menu Iniciar ou pelo Explorador com frequência.'
  }),
  regTweak({
    id: 'perfCounters', group: 'Disco e sistema', icon: 'eye', admin: true, reboot: true,
    title: 'Desligar os contadores de desempenho do Windows',
    desc: 'Desativa a coleta de estatísticas do sistema, de processos, de disco e de rede.',
    caveat: 'Você usa o Monitor de Desempenho, overlays de FPS ou programas de monitoramento: eles param de mostrar dados.',
    values: async () => {
      const out = [];
      for (const s of ['PerfOS', 'PerfProc', 'PerfDisk', 'PerfNet']) {
        const k = `${hklm}\\SYSTEM\\CurrentControlSet\\Services\\${s}\\Performance`;
        if (await reg.keyExists(k)) out.push(dword(k, 'Disable Performance Counters', 1, null));
      }
      return out;
    }
  }),
  regTweak({
    id: 'visualEffects', group: 'Disco e sistema', icon: 'contrast', admin: false, reboot: true,
    title: 'Efeitos visuais no modo desempenho',
    desc: 'Desliga transparências e animações do Windows. Vale a pena em PCs com vídeo integrado.',
    caveat: 'Você gosta da aparência padrão do Windows; em PCs bons a diferença é pequena.',
    values: [
      dword(`${hkcu}\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VisualEffects`, 'VisualFXSetting', 2, 0),
      dword(`${hkcu}\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize`, 'EnableTransparency', 0, 1)
    ]
  })
];

const stateFile = 'boost.json';

async function list() {
  const admin = await isAdmin();
  const saved = store.read(stateFile, {});
  return Promise.all(tweaks.map(async (t) => {
    let state = 'unknown';
    try { state = await t.read(saved[t.id]); } catch { }
    return {
      id: t.id, group: t.group, title: t.title, desc: t.desc, caveat: t.caveat, icon: t.icon,
      admin: t.admin, reboot: t.reboot, state, available: !t.admin || admin, applied: !!saved[t.id]
    };
  }));
}

async function set(id, on) {
  const t = tweaks.find((x) => x.id === id);
  if (!t) return { ok: false, error: 'Otimização desconhecida' };
  if (t.admin && !(await isAdmin())) return { ok: false, error: 'Requer o modo administrador' };
  const saved = store.read(stateFile, {});
  try {
    if (on) {
      const snap = await t.apply();
      if (!saved[t.id]) saved[t.id] = snap;
      else if (t.id === 'ultimatePlan' && snap.created) saved[t.id] = { ...saved[t.id], created: snap.created };
    } else {
      await t.revert(saved[t.id]);
      delete saved[t.id];
    }
    store.write(stateFile, saved);
    let state = 'unknown';
    try { state = await t.read(saved[t.id]); } catch { }
    return { ok: true, state, needsReboot: t.reboot };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}

async function revertAll() {
  const saved = store.read(stateFile, {});
  const reverted = [];
  for (const id of Object.keys(saved)) {
    const r = await set(id, false);
    if (r.ok) reverted.push(id);
  }
  return { ok: true, reverted };
}

module.exports = { list, set, revertAll, reg };

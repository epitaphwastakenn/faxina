'use strict';

const themePresets = {
  anil: { name: 'Anil', mode: 'dark', accent: '#ffc83d', bg: '#111936', sunken: '#0c1330', surface: '#18224a', surface2: '#202c5a', line: '#28356a', lineStrong: '#36447f', text: '#f4f1e8', text2: '#b0b9da', text3: '#7782b0' },
  esponja: { name: 'Esponja', mode: 'dark', accent: '#ffd23f', bg: '#0f1c17', sunken: '#0b1612', surface: '#152720', surface2: '#1c3129', line: '#233c32', lineStrong: '#2f4c40', text: '#eef3ec', text2: '#a8bbb0', text3: '#71877b' },
  carvao: { name: 'Carvão', mode: 'dark', accent: '#6ba4ff', bg: '#131315', sunken: '#0e0e10', surface: '#1a1a1d', surface2: '#222226', line: '#29292e', lineStrong: '#36363c', text: '#f1f1f3', text2: '#a5a5ad', text3: '#707079' },
  cafe: { name: 'Café', mode: 'dark', accent: '#ff9447', bg: '#17120f', sunken: '#120e0b', surface: '#201914', surface2: '#2a211b', line: '#342920', lineStrong: '#45372b', text: '#f6efe7', text2: '#c1b0a1', text3: '#8a796b' },
  pinho: { name: 'Pinho', mode: 'dark', accent: '#43e0b6', bg: '#0d1a1c', sunken: '#091517', surface: '#122427', surface2: '#192e32', line: '#20393d', lineStrong: '#2b494e', text: '#eaf5f3', text2: '#a2bfba', text3: '#688681' },
  azulejo: { name: 'Azulejo', mode: 'light', accent: '#2549d8', bg: '#f2f4fa', sunken: '#e7ebf5', surface: '#ffffff', surface2: '#f1f4fa', line: '#dfe4f0', lineStrong: '#c9d1e5', text: '#131b3b', text2: '#4a5578', text3: '#7d87a7' },
  lavanda: { name: 'Lavanda', mode: 'light', accent: '#7a4fe0', bg: '#f6f3fc', sunken: '#ece6f7', surface: '#ffffff', surface2: '#f4f0fb', line: '#e4ddf1', lineStrong: '#d0c6e4', text: '#1f1734', text2: '#5a4e74', text3: '#8b81a2' },
  limao: { name: 'Limão', mode: 'light', accent: '#2a9a4b', bg: '#f3f7ef', sunken: '#e8efe1', surface: '#ffffff', surface2: '#f1f5ec', line: '#dde5d3', lineStrong: '#c8d4bb', text: '#162014', text2: '#4b5944', text3: '#7e8b76' }
};
const legacyPresets = { raposa: 'anil', menta: 'pinho', oceano: 'anil', ameixa: 'lavanda', musgo: 'esponja', papel: 'limao', neblina: 'azulejo' };

const accentSwatches = ['#ffc83d', '#ff9447', '#ff6f91', '#b88bff', '#6ba4ff', '#2549d8', '#3ccfe0', '#43e0b6', '#3dd68c'];
const vizDark = ['#7f98ff', '#ffc83d', '#3dd68c', '#ff905c', '#b98cff', '#3ccfe0', '#ff7298', '#dcc99c', '#9bd45c', '#f2a9d9'];
const vizLight = ['#3557e0', '#e09f00', '#1fa363', '#e3652c', '#8a53de', '#16a3b4', '#de4470', '#a3874f', '#5c9d27', '#c15d9e'];

const themeState = { preset: 'anil', accent: null, mode: 'dark', hue: 50, light: false, surface: '#18224a' };

function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [255, 200, 61];
}
const rgbToHex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
function mixHex(a, b, t) {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * t));
}

function toOklch(hex) {
  const lin = hexToRgb(hex).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const [r, g, b] = lin;
  const l1 = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m1 = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s1 = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const ll = 0.2104542553 * l1 + 0.793617785 * m1 - 0.0040720468 * s1;
  const aa = 1.9779984951 * l1 - 2.428592205 * m1 + 0.4505937099 * s1;
  const bb = 0.0259040371 * l1 + 0.7827717662 * m1 - 0.808675766 * s1;
  return { l: ll, c: Math.hypot(aa, bb), h: ((Math.atan2(bb, aa) * 180) / Math.PI + 360) % 360 };
}

function vizColor(i, depth = 0, kind = 'dir') {
  const light = themeState.light;
  const base = (light ? vizLight : vizDark)[((i % 10) + 10) % 10];
  const toward = light ? '#ffffff' : themeState.surface;
  if (kind === 'other') return mixHex(light ? '#9aa3b8' : '#8089a8', toward, light ? 0.55 : 0.62);
  const t = Math.min(0.62, depth * 0.15 + (kind === 'file' ? 0.24 : 0));
  return t ? mixHex(base, toward, t) : base;
}

function vizMuted() {
  return themeState.light ? mixHex(vizLight[0], '#ffffff', 0.58) : mixHex(vizDark[0], themeState.surface, 0.56);
}

function catColor(hueDeg) {
  return themeState.light ? `oklch(0.6 0.14 ${hueDeg})` : `oklch(0.76 0.13 ${hueDeg})`;
}

function resolveTheme(theme) {
  const t = theme || {};
  const id = themePresets[t.preset] ? t.preset : legacyPresets[t.preset] || 'anil';
  const base = themePresets[id];
  const accent = /^#[0-9a-f]{3,8}$/i.test(t.accent || '') ? t.accent : base.accent;
  return { preset: id, base, accent };
}

function applyTheme(theme) {
  const { preset, base, accent } = resolveTheme(theme);
  const ok = toOklch(accent);
  const light = base.mode === 'light';
  Object.assign(themeState, { preset, accent: theme && theme.accent ? accent : null, mode: base.mode, hue: ok.h, light, surface: base.surface });
  const ink = ok.l > 0.68 ? mixHex(base.mode === 'light' ? base.text : base.bg, '#000000', 0.25) : '#ffffff';
  const root = document.documentElement;
  const vars = {
    '--bg': base.bg, '--sunken': base.sunken, '--surface': base.surface, '--surface2': base.surface2,
    '--line': base.line, '--line-strong': base.lineStrong, '--text': base.text, '--text2': base.text2, '--text3': base.text3,
    '--accent': accent, '--accent-ink': ink,
    '--accent-text': light ? (ok.l > 0.68 ? mixHex(accent, '#000000', 0.45) : accent) : (ok.l < 0.6 ? mixHex(accent, '#ffffff', 0.35) : accent),
    '--accent-soft': `color-mix(in oklab, ${accent} ${light ? 11 : 15}%, transparent)`,
    '--accent-line': `color-mix(in oklab, ${accent} 46%, transparent)`,
    '--accent-glow': `color-mix(in oklab, ${accent} ${light ? 28 : 40}%, transparent)`,
    '--good': light ? '#16935a' : '#46dc94', '--warn': light ? '#b46a00' : '#ffb54d', '--bad': light ? '#d23d4f' : '#ff6f7f', '--info': light ? '#2f62e0' : '#86a8ff',
    '--good-soft': light ? 'rgba(22,147,90,.11)' : 'rgba(70,220,148,.13)', '--warn-soft': light ? 'rgba(180,106,0,.11)' : 'rgba(255,181,77,.13)', '--bad-soft': light ? 'rgba(210,61,79,.09)' : 'rgba(255,111,127,.13)',
    '--hover': light ? 'rgba(19,27,59,.04)' : 'rgba(255,255,255,.04)', '--press': light ? 'rgba(19,27,59,.075)' : 'rgba(255,255,255,.07)',
    '--track': light ? 'rgba(19,27,59,.08)' : 'rgba(255,255,255,.075)',
    '--shadow': light ? '0 1px 2px rgba(19,27,59,.06), 0 12px 32px -8px rgba(19,27,59,.18)' : '0 2px 4px rgba(0,0,0,.25), 0 18px 40px -10px rgba(0,0,0,.55)',
    '--panel-shadow': light ? '0 1px 2px rgba(19,27,59,.04), 0 6px 18px -12px rgba(19,27,59,.16)' : 'inset 0 1px 0 rgba(255,255,255,.035)',
    '--bubble-rim': light ? 'rgba(58,110,200,.7)' : 'rgba(205,232,255,.92)', '--bubble-fill': light ? 'rgba(58,110,200,.08)' : 'rgba(205,232,255,.12)',
    '--viz-other': vizColor(0, 0, 'other'), '--viz-system': mixHex(base.lineStrong, base.surface, 0.2)
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.mode = base.mode;
  root.style.colorScheme = base.mode;
  return { preset, accent: themeState.accent, mode: base.mode, v: 2, titleBar: { color: base.mode === 'light' ? base.bg : base.bg, symbolColor: base.text2 } };
}

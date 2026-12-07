'use strict';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n) => Number(n.toFixed(2));
const pt = (p) => `${f(p[0])},${f(p[1])}`;

function toward(p, q, r) {
  const dx = q[0] - p[0], dy = q[1] - p[1];
  const len = Math.hypot(dx, dy) || 1;
  const k = Math.min(r, len / 2) / len;
  return [p[0] + dx * k, p[1] + dy * k];
}

function roundPoly(pts, r) {
  const n = pts.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n], cur = pts[i], next = pts[(i + 1) % n];
    const a = toward(cur, prev, r), b = toward(cur, next, r);
    d += `${i ? 'L' : 'M'}${pt(a)}Q${pt(cur)} ${pt(b)}`;
  }
  return d + 'Z';
}

const g = { x0: 24, x1: 204, y0: 124, y1: 222, split: 186, dx: 26, dy: -36, r: 24 };

function scatter(rand, count, inside, sizes, minGap) {
  const out = [];
  for (let tries = 0; out.length < count && tries < 4000; tries++) {
    const p = inside(rand(), rand());
    const r = sizes[Math.floor(rand() * sizes.length)] * (0.85 + rand() * 0.3);
    if (out.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > q.r + r + minGap)) out.push({ ...p, r });
  }
  return out;
}

function hole(h, sx, sy, rot = 0) {
  const rx = h.r * sx, ry = h.r * sy;
  const tf = rot ? ` transform="rotate(${rot} ${f(h.x)} ${f(h.y)})"` : '';
  return `<g${tf}><ellipse cx="${f(h.x)}" cy="${f(h.y + ry * 0.28)}" rx="${f(rx * 1.04)}" ry="${f(ry * 1.04)}" fill="#fff4b8" opacity=".75"/>
    <ellipse cx="${f(h.x)}" cy="${f(h.y)}" rx="${f(rx)}" ry="${f(ry)}" fill="#e09a00"/>
    <ellipse cx="${f(h.x)}" cy="${f(h.y - ry * 0.26)}" rx="${f(rx * 0.86)}" ry="${f(ry * 0.66)}" fill="#a35f00" opacity=".55"/></g>`;
}

function fibers(rand, n, inside) {
  let out = '';
  for (let i = 0; i < n; i++) {
    const p = inside(rand(), rand());
    const len = 2.5 + rand() * 5;
    const a = rand() * Math.PI;
    const light = rand() > 0.5;
    out += `<line x1="${f(p.x)}" y1="${f(p.y)}" x2="${f(p.x + Math.cos(a) * len)}" y2="${f(p.y + Math.sin(a) * len)}" stroke="${light ? '#7ff0ad' : '#0b5426'}" stroke-width=".95" stroke-linecap="round" opacity="${light ? 0.45 : 0.5}"/>`;
  }
  return out;
}

function bubble(cx, cy, r, i) {
  return `<g>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#bubFill)"/>
    <circle cx="${cx}" cy="${cy}" r="${f(r - r * 0.06)}" fill="none" stroke="url(#rim${i})" stroke-width="${f(Math.max(1.4, r * 0.12))}"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#6ea8e8" stroke-opacity=".55" stroke-width="${f(Math.max(0.9, r * 0.035))}"/>
    <ellipse cx="${f(cx - r * 0.36)}" cy="${f(cy - r * 0.4)}" rx="${f(r * 0.34)}" ry="${f(r * 0.16)}" fill="#fff" transform="rotate(-38 ${f(cx - r * 0.36)} ${f(cy - r * 0.4)})"/>
    <circle cx="${f(cx + r * 0.46)}" cy="${f(cy + r * 0.38)}" r="${f(Math.max(1.1, r * 0.08))}" fill="#fff" opacity=".85"/>
  </g>`;
}

function rimGradient(i, cx, cy, r) {
  return `<linearGradient id="rim${i}" gradientUnits="userSpaceOnUse" x1="${f(cx - r)}" y1="${f(cy - r)}" x2="${f(cx + r)}" y2="${f(cy + r)}"><stop offset="0" stop-color="#ffffff"/><stop offset=".3" stop-color="#c2e8ff"/><stop offset=".55" stop-color="#ffc9ec"/><stop offset=".8" stop-color="#c4f5df"/><stop offset="1" stop-color="#97c7ff"/></linearGradient>`;
}

function foam(blobs) {
  const shade = blobs.map(([x, y, r]) => `<circle cx="${x}" cy="${y + 1.8}" r="${r + 1.2}" fill="#8aa6d1" opacity=".4"/>`).join('');
  const body = blobs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#foamFill)"/>`).join('');
  const shine = blobs.filter((b) => b[2] > 9).map(([x, y, r]) => `<ellipse cx="${f(x - r * 0.35)}" cy="${f(y - r * 0.38)}" rx="${f(r * 0.3)}" ry="${f(r * 0.17)}" fill="#fff" transform="rotate(-30 ${f(x - r * 0.35)} ${f(y - r * 0.38)})"/>`).join('');
  return `<g>${shade}${body}${shine}</g>`;
}

function sponge({ detail }) {
  const rand = rng(detail ? 11 : 5);
  const { x0, x1, y0, y1, split, dx, dy, r } = g;
  const top = [[x0 + 8, y0 + 3], [x1 - 4, y0 + 3], [x1 + dx, y0 + dy], [x0 + dx + 8, y0 + dy]];
  const side = [[x1 - 10, y0 + 4], [x1 + dx, y0 + dy], [x1 + dx, y1 + dy - 4], [x1 - 10, y1 - 6]];
  const sideCut = [[x1 - 12, split], [x1 + dx + 2, split + dy]];
  const inFront = (u, v) => ({ x: x0 + 14 + u * (x1 - x0 - 28), y: y0 + 12 + v * (split - y0 - 22) });
  const inTop = (u, v) => ({ x: x0 + 28 + u * (x1 - x0 - 30) + v * dx * 0.8, y: y0 - 6 + v * (dy + 12) });
  const inSide = (u, v) => ({ x: x1 + 4 + u * (dx - 10), y: y0 + dy * u + 10 + v * (split - y0 - 20) });
  const inGreen = (u, v) => ({ x: x0 + 4 + u * (x1 - x0 - 8), y: split + 4 + v * (y1 - split - 8) });
  const inGreenSide = (u, v) => ({ x: x1 + u * dx, y: split + dy * u + 4 + v * (y1 - split - 12) });
  let topHoles = '', frontHoles = '', sideHoles = '';
  if (detail) {
    topHoles = scatter(rand, 15, inTop, [4.5, 6.5, 8], 3).map((h) => hole(h, 1.15, 0.42)).join('');
    frontHoles = scatter(rand, 26, inFront, [2.6, 4, 5.6, 7.6], 2.6).map((h) => hole(h, 1, 0.82)).join('');
    sideHoles = scatter(rand, 5, inSide, [3.4, 4.8], 3).map((h) => hole(h, 0.42, 0.9)).join('');
  } else {
    frontHoles = [{ x: 64, y: 150, r: 9 }, { x: 118, y: 166, r: 10 }, { x: 170, y: 146, r: 8 }, { x: 92, y: 140, r: 5 }, { x: 150, y: 172, r: 5.5 }, { x: 44, y: 172, r: 5 }].map((h) => hole(h, 1, 0.8)).join('');
    topHoles = [{ x: 120, y: 108, r: 9 }, { x: 176, y: 100, r: 7 }].map((h) => hole(h, 1.2, 0.42)).join('');
  }
  const greenFront = detail ? fibers(rand, 260, inGreen) : '';
  const greenSide = detail ? fibers(rand, 40, inGreenSide) : '';
  const bubbles = detail ? [[186, 50, 30], [229, 18, 12], [146, 28, 8.5]] : [[190, 50, 38]];
  const suds = detail ? foam([[62, 112, 12], [82, 101, 17], [106, 106, 13], [126, 112, 8], [92, 116, 9], [50, 120, 7]]) : '';
  const defs = `<defs>
    <linearGradient id="fy" x1="0" y1="${y0}" x2="0" y2="${split}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffdc4a"/><stop offset="1" stop-color="#ffbb12"/></linearGradient>
    <linearGradient id="fs" x1="${x0}" y1="0" x2="${x1}" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".24"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#b86f00" stop-opacity=".14"/></linearGradient>
    <linearGradient id="ty" x1="0" y1="${y0 + dy}" x2="0" y2="${y0}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff2b0"/><stop offset="1" stop-color="#ffd640"/></linearGradient>
    <linearGradient id="sy" x1="0" y1="${y0 + dy}" x2="0" y2="${split}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#f6b31c"/><stop offset="1" stop-color="#d58a00"/></linearGradient>
    <linearGradient id="fg" x1="0" y1="${split}" x2="0" y2="${y1}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3acb72"/><stop offset="1" stop-color="#178241"/></linearGradient>
    <linearGradient id="sg" x1="0" y1="${split + dy}" x2="0" y2="${y1}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#20a055"/><stop offset="1" stop-color="#0f6331"/></linearGradient>
    <radialGradient id="bubFill" cx=".42" cy=".38" r=".62"><stop offset="0" stop-color="#ffffff" stop-opacity=".1"/><stop offset=".68" stop-color="#d4ecff" stop-opacity=".22"/><stop offset=".94" stop-color="#ffffff" stop-opacity=".6"/><stop offset="1" stop-color="#a8d2ff" stop-opacity=".8"/></radialGradient>
    <radialGradient id="foamFill" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".62" stop-color="#f3f7ff"/><stop offset="1" stop-color="#c9d8f2"/></radialGradient>
    <filter id="soft" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="6"/></filter>
    ${bubbles.map(([cx, cy, br], i) => rimGradient(i, cx, cy, br)).join('')}
    <clipPath id="cf"><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="${r}"/></clipPath>
    <clipPath id="cs"><path d="${roundPoly(side, 12)}"/></clipPath>
    <clipPath id="ct"><path d="${roundPoly(top, 15)}"/></clipPath>
  </defs>`;
  const shadow = `<ellipse cx="${(x0 + x1) / 2 + 12}" cy="${y1 + 4}" rx="${(x1 - x0) / 2 + 10}" ry="9" fill="#07102a" opacity=".36" filter="url(#soft)"/>`;
  const sideG = `<g clip-path="url(#cs)"><path d="M${[side[0], side[1], sideCut[1], sideCut[0]].map(pt).join('L')}Z" fill="url(#sy)"/><path d="M${[sideCut[0], sideCut[1], side[2], side[3]].map(pt).join('L')}Z" fill="url(#sg)"/>
    ${sideHoles}${greenSide}<path d="M${pt(sideCut[0])}L${pt(sideCut[1])}" stroke="#6b4300" stroke-opacity=".35" stroke-width="2.4"/></g>`;
  const topG = `<g clip-path="url(#ct)"><path d="${roundPoly(top, 15)}" fill="url(#ty)"/>${topHoles}
    <path d="M${pt([top[3][0] + 4, top[3][1] + 2])}L${pt([top[2][0] - 10, top[2][1] + 2])}" stroke="#fff" stroke-opacity=".75" stroke-width="3" stroke-linecap="round"/></g>`;
  const frontG = `<g clip-path="url(#cf)"><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${split - y0}" fill="url(#fy)"/>
    <rect x="${x0}" y="${split}" width="${x1 - x0}" height="${y1 - split}" fill="url(#fg)"/>${frontHoles}${greenFront}
    <rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="url(#fs)"/>
    <rect x="${x0}" y="${split - 1.5}" width="${x1 - x0}" height="3.4" fill="#6b4300" opacity=".3"/>
    <rect x="${x0}" y="${split + 2.2}" width="${x1 - x0}" height="1.8" fill="#a4f5c3" opacity=".5"/>
    <rect x="${x0 + 1.2}" y="${y0 + 1.2}" width="${x1 - x0 - 2.4}" height="${y1 - y0 - 2.4}" rx="${r - 1}" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="2.4"/></g>`;
  const block = `<g transform="rotate(-5 128 140)">${shadow}${sideG}${topG}${frontG}${suds}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${defs}${block}${bubbles.map(([cx, cy, br], i) => bubble(cx, cy, br, i)).join('')}</svg>`;
}

function tray() {
  const top = roundPoly([[2.6, 12.9], [24.8, 12.9], [29.2, 8], [7, 8]], 1.6);
  const side = roundPoly([[24.4, 13], [29.2, 8], [29.2, 23.6], [24.4, 28.6]], 1.4);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <defs><linearGradient id="ty" x1="0" y1="12" x2="0" y2="23" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffe066"/><stop offset="1" stop-color="#ffbc12"/></linearGradient>
    <linearGradient id="tg" x1="0" y1="23" x2="0" y2="29" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3acb72"/><stop offset="1" stop-color="#178241"/></linearGradient>
    <linearGradient id="tt" x1="0" y1="8" x2="0" y2="13" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff2b0"/><stop offset="1" stop-color="#ffd640"/></linearGradient>
    <clipPath id="tsc"><path d="${side}"/></clipPath></defs>
    <g transform="rotate(-5 15 18)">
    <path d="${top}" fill="url(#tt)"/>
    <g clip-path="url(#tsc)"><rect x="24" y="6" width="6" height="24" fill="#d58a00"/><path d="M24 23.4L29.6 17.6V30H24z" fill="#13723a"/></g>
    <rect x="1.4" y="12.6" width="24.2" height="16.2" rx="3.6" fill="url(#ty)"/>
    <path d="M1.4 23.2h24.2v2a3.6 3.6 0 0 1-3.6 3.6H5a3.6 3.6 0 0 1-3.6-3.6z" fill="url(#tg)"/>
    <rect x="1.4" y="22.6" width="24.2" height="1.1" fill="#6b4300" opacity=".38"/>
    <ellipse cx="7" cy="17.4" rx="2.2" ry="1.8" fill="#d18c00"/><ellipse cx="14" cy="19.4" rx="2.4" ry="1.9" fill="#d18c00"/><ellipse cx="20.4" cy="16.4" rx="1.7" ry="1.4" fill="#d18c00"/><ellipse cx="15.6" cy="10.6" rx="2" ry=".8" fill="#d18c00"/>
    </g>
    <circle cx="26.4" cy="5.2" r="4.3" fill="#e8f4ff" fill-opacity=".3" stroke="#c4e6ff" stroke-width="1.3"/><circle cx="26.4" cy="5.2" r="4.9" fill="none" stroke="#5b8fd6" stroke-opacity=".5" stroke-width=".6"/><ellipse cx="24.9" cy="3.8" rx="1.6" ry=".85" fill="#fff" transform="rotate(-38 24.9 3.8)"/>
  </svg>`;
}

module.exports = { sponge, tray };

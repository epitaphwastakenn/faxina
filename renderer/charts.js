'use strict';

const tau = Math.PI * 2;

function squarify(items, x, y, w, h) {
  const out = [];
  const total = sum(items, (i) => i.size);
  if (!total || w <= 0 || h <= 0) return out;
  const scale = (w * h) / total;
  let rest = items.map((i) => ({ i, a: i.size * scale }));
  const worst = (row, s) => {
    const sm = sum(row, (r) => r.a);
    let mx = 0, mn = Infinity;
    for (const r of row) { mx = Math.max(mx, r.a); mn = Math.min(mn, r.a); }
    return Math.max((s * s * mx) / (sm * sm), (sm * sm) / (s * s * mn));
  };
  while (rest.length) {
    const s = Math.min(w, h);
    let row = [], best = Infinity, k = 0;
    while (k < rest.length) {
      const cand = row.concat(rest[k]);
      const r = worst(cand, s);
      if (row.length && r > best) break;
      row = cand; best = r; k++;
    }
    const sa = sum(row, (r) => r.a);
    if (w >= h) {
      const cw = sa / h;
      let cy = y;
      for (const r of row) { const ch = r.a / cw; out.push({ item: r.i, x, y: cy, w: cw, h: ch }); cy += ch; }
      x += cw; w -= cw;
    } else {
      const rh = sa / w;
      let cx = x;
      for (const r of row) { const rw = r.a / rh; out.push({ item: r.i, x: cx, y, w: rw, h: rh }); cx += rw; }
      y += rh; h -= rh;
    }
    rest = rest.slice(k);
  }
  return out;
}

function trimItems(list, total, min = 0.002, max = 80) {
  const keep = (list || []).filter((c) => c.size >= total * min).slice(0, max);
  const restSize = total - sum(keep, (c) => c.size);
  if (restSize > total * min) keep.push({ name: 'Outros itens', size: restSize, kind: 'other' });
  return keep;
}

function ring(p, { size = 120, stroke = 10, color = 'var(--accent)', label = '', sub = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, p || 0));
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${((v / 100) * c).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})" class="ring-val"/></svg>
    <div class="ring-c">${label}${sub ? `<span>${sub}</span>` : ''}</div></div>`;
}

function donut(segments, total, { size = 236, stroke = 22, gap = 0.022, min = 0.06 } = {}) {
  const r = (size - stroke) / 2 - 2;
  const c = tau * r;
  const m = size / 2;
  let a = 0, arcs = '', i = 0;
  for (const s of segments) {
    if (!(s.value > 0)) continue;
    const span = Math.max(min, (s.value / total) * tau);
    const drawn = Math.max(0.004, span - gap);
    const len = (drawn / tau) * c;
    const rot = ((a + gap / 2) / tau) * 360 - 90;
    arcs += `<circle class="seg-arc" cx="${m}" cy="${m}" r="${r.toFixed(2)}" stroke="${s.color}" stroke-width="${stroke}" stroke-dasharray="${len.toFixed(2)} ${c.toFixed(2)}" transform="rotate(${rot.toFixed(2)} ${m} ${m})" style="--d:${i * 140}ms" data-tip="${esc(s.label)}: ${fmt(s.value)}"/>`;
    a += span;
    i++;
  }
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><circle cx="${m}" cy="${m}" r="${r.toFixed(2)}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>${arcs}</svg>`;
}

function loadColor(p) { return p > 90 ? 'var(--bad)' : p > 75 ? 'var(--warn)' : 'var(--accent)'; }

let sparkSeq = 0;
function spark(data, { max = 0, w = 200, h = 44, color = 'var(--accent)', slots = 60 } = {}) {
  if (!data || data.length < 2) return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><line x1="0" y1="${h - 1}" x2="${w}" y2="${h - 1}" stroke="var(--line)" stroke-dasharray="3 4"/></svg>`;
  const m = max || Math.max(...data, 1) * 1.15;
  const x = (i) => ((slots - data.length + i) / (slots - 1)) * w;
  const y = (v) => h - 1 - (Math.min(v, m) / m) * (h - 4);
  const pts = data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const id = 'sp' + (sparkSeq++ % 64);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".32"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <polygon points="${x(0).toFixed(1)},${h} ${pts} ${w},${h}" fill="url(#${id})"/>
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

function arcPath(cx, cy, r0, r1, a0, a1) {
  const p = (r, a) => `${(cx + r * Math.sin(a)).toFixed(2)},${(cy - r * Math.cos(a)).toFixed(2)}`;
  if (r1 - r0 < 0.05 || a1 - a0 < 1e-5) return 'M0,0';
  if (a1 - a0 >= tau - 1e-4) {
    const m = a0 + Math.PI;
    return `M${p(r1, a0)}A${r1},${r1} 0 1 1 ${p(r1, m)}A${r1},${r1} 0 1 1 ${p(r1, a0)}M${p(r0, a0)}A${r0},${r0} 0 1 0 ${p(r0, m)}A${r0},${r0} 0 1 0 ${p(r0, a0)}Z`;
  }
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r1, a0)}A${r1},${r1} 0 ${large} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${large} 0 ${p(r0, a0)}Z`;
}

function sbRadii(size, levels) {
  const outer = size / 2 - 2;
  const hole = size * 0.2;
  const weights = [1.22, 1.06, 0.93, 0.8, 0.7].slice(0, levels);
  const wsum = sum(weights);
  const radii = [hole];
  for (const w of weights) radii.push(radii[radii.length - 1] + ((outer - hole) * w) / wsum);
  return radii;
}

function sbLayout(tree, levels) {
  const arcs = [];
  const rests = [];
  const minAngle = 0.0045;
  const walk = (node, depth, a0, a1, colorIdx, parent) => {
    const kids = (node.children || []).filter((k) => k.size > 0);
    const total = Math.max(node.size || 0, sum(kids, (k) => k.size));
    if (!total || depth >= levels) return;
    let a = a0, small = 0;
    kids.forEach((k, i) => {
      const span = ((a1 - a0) * k.size) / total;
      if (span < minAngle) { small += span; a += span; return; }
      const ci = depth === 0 ? i : (colorIdx + i) % 10;
      const kind = k.kind || 'dir';
      const path = k.path || (node.path && k.name ? joinPath(node.path, k.name) : '');
      if (!k.path && node.path) k.path = path;
      const idx = arcs.push({ node: k, parent, depth, a0: a, a1: a + span, ci, path, kind, fill: kind === 'system' ? 'url(#sbHatch)' : vizColor(ci, depth, kind === 'dir' ? 'dir' : kind) }) - 1;
      if (k.children && k.children.length) walk(k, depth + 1, a, a + span, ci, idx);
      a += span;
    });
    if (small > 0.01) rests.push({ depth, a0: a1 - small, a1, parent });
  };
  walk(tree, 0, 0, tau, 0, -1);
  return { arcs, rests };
}

function sbGeom(arcs, i, focus, radii) {
  const arc = arcs[i];
  const rad = (d) => radii[Math.max(0, Math.min(radii.length - 1, d))];
  if (focus == null) return { a0: arc.a0, a1: arc.a1, r0: rad(arc.depth), r1: rad(arc.depth + 1), o: 1 };
  const f = arcs[focus];
  const span = f.a1 - f.a0 || 1;
  const map = (a) => Math.max(0, Math.min(tau, ((a - f.a0) / span) * tau));
  let inside = false;
  for (let k = i; k >= 0; k = arcs[k].parent) if (k === focus) { inside = true; break; }
  const d = arc.depth - f.depth - 1;
  if (inside && d >= 0) return { a0: map(arc.a0), a1: map(arc.a1), r0: rad(d), r1: rad(d + 1), o: 1 };
  if (inside || (arc.a0 <= f.a0 && arc.a1 >= f.a1)) return { a0: 0, a1: tau, r0: radii[0] - 1, r1: radii[0] - 1, o: 0 };
  return { a0: map(arc.a0), a1: map(arc.a1), r0: rad(Math.max(0, d)), r1: rad(Math.max(0, d) + 1), o: 0 };
}

function sunburstSvg(tree, size, levels = 4, mini = false) {
  const cx = size / 2, cy = size / 2;
  const radii = sbRadii(size, levels);
  const { arcs, rests } = sbLayout(tree, levels);
  let paths = '';
  arcs.forEach((a, i) => { paths += `<path d="${arcPath(cx, cy, radii[a.depth], radii[a.depth + 1], a.a0, a.a1)}" fill="${a.fill}" data-a="${i}"/>`; });
  for (const r of rests) paths += `<path d="${arcPath(cx, cy, radii[r.depth], radii[r.depth + 1], r.a0, r.a1)}" fill="${vizColor(0, r.depth, 'other')}" class="sb-rest" data-rp="${r.parent}"/>`;
  if (mini) return { svg: `<svg class="sb mini" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><defs><pattern id="sbHatchMini" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--surface2)"/><rect width="2" height="5" fill="var(--line-strong)"/></pattern></defs><g>${paths.replace(/url\(#sbHatch\)/g, 'url(#sbHatchMini)')}</g></svg>`, arcs, radii };
  const outer = radii[radii.length - 1] + 4;
  const circ = tau * (outer / 2);
  const svg = `<svg class="sb" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
    <defs><pattern id="sbHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--surface2)"/><rect width="2.2" height="6" fill="var(--line-strong)"/></pattern>
    <mask id="sbMask"><circle class="sb-mask-arc" cx="${cx}" cy="${cy}" r="${(outer / 2).toFixed(2)}" stroke-width="${outer.toFixed(2)}" style="--c:${circ.toFixed(1)}" transform="rotate(-90 ${cx} ${cy})"/></mask></defs>
    <g class="sb-g">${paths}</g>
    <circle cx="${cx}" cy="${cy}" r="${radii[0] - 3}" class="sb-hole" data-act="diskUp"/>
    <text x="${cx}" y="${cy - 16}" class="sb-name" id="sbName"></text>
    <text x="${cx}" y="${cy + 14}" class="sb-size" id="sbSize"></text>
    <text x="${cx}" y="${cy + 36}" class="sb-sub" id="sbSub"></text></svg>`;
  return { svg, arcs, rests, radii };
}

function sbAnimate(svg, arcs, radii, fromFocus, toFocus, ms = 460) {
  return new Promise((resolve) => {
    const size = +svg.getAttribute('width');
    const c = size / 2;
    const els = arcs.map((_, i) => svg.querySelector(`path[data-a="${i}"]`));
    const from = arcs.map((_, i) => sbGeom(arcs, i, fromFocus, radii));
    const to = arcs.map((_, i) => sbGeom(arcs, i, toFocus, radii));
    svg.querySelectorAll('path.sb-rest').forEach((p) => { p.style.opacity = '0'; });
    if (reduceMotion.matches) { resolve(); return; }
    const t0 = performance.now();
    const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    const frame = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = ease(k);
      for (let i = 0; i < els.length; i++) {
        const el = els[i];
        if (!el) continue;
        const a = from[i], b = to[i];
        const g = { a0: a.a0 + (b.a0 - a.a0) * e, a1: a.a1 + (b.a1 - a.a1) * e, r0: a.r0 + (b.r0 - a.r0) * e, r1: a.r1 + (b.r1 - a.r1) * e };
        el.setAttribute('d', arcPath(c, c, g.r0, g.r1, g.a0, g.a1));
        el.style.opacity = String(a.o + (b.o - a.o) * e);
      }
      if (k < 1 && svg.isConnected) requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
}

function niceStep(range, target = 4) {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}

function smoothPath(pts) {
  if (pts.length < 3) return 'M' + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('L');
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

function areaChart(points, { w, h, pad = { l: 60, r: 18, t: 18, b: 30 }, selected = [], draw = false }) {
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const vals = points.map((p) => p.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const span = Math.max(hi - lo, gb * 2);
  lo = Math.max(0, lo - span * 0.35);
  hi = hi + span * 0.25;
  const step = niceStep((hi - lo) / gb, 4) * gb;
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const n = points.length;
  const x = (i) => pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v) => pad.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  let grid = '';
  const ylab = (v) => (step < gb ? `${nf(v / gb, 1)} GB` : fmt(v));
  for (let v = lo; v <= hi + 1; v += step) grid += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="ac-grid"/><text x="${pad.l - 12}" y="${(y(v) + 4).toFixed(1)}" class="ac-ylab">${ylab(v)}</text>`;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 78))));
  let xl = '';
  points.forEach((p, i) => { if (i % every === 0 || i === n - 1) xl += `<text x="${x(i).toFixed(1)}" y="${h - 8}" class="ac-xlab">${esc(fmtDay(p.day))}</text>`; });
  const pts = points.map((p, i) => [x(i), y(p.v)]);
  const line = smoothPath(pts);
  const area = `${line}L${x(n - 1).toFixed(1)},${pad.t + ih}L${x(0).toFixed(1)},${pad.t + ih}Z`;
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const dots = points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${selected.includes(p.day) ? 5 : n > 40 ? 0 : 2.6}" class="ac-dot${selected.includes(p.day) ? ' sel' : ''}"/>`).join('');
  const marks = selected.map((d) => { const i = points.findIndex((p) => p.day === d); return i < 0 ? '' : `<line x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${pad.t}" y2="${pad.t + ih}" class="ac-mark"/>`; }).join('');
  const svg = `<svg class="ac${draw ? ' draw' : ''}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="--len:${Math.ceil(len * 1.08)}"><defs><linearGradient id="acFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--info)" stop-opacity=".3"/><stop offset="1" stop-color="var(--info)" stop-opacity="0"/></linearGradient></defs>${grid}${xl}${marks}
    <path d="${area}" class="ac-area"/><path d="${line}" class="ac-line"/>${dots}
    <line id="acCross" class="ac-cross" x1="0" x2="0" y1="${pad.t}" y2="${pad.t + ih}" style="opacity:0"/><circle id="acHot" r="5.5" class="ac-hot" style="opacity:0"/>
    <rect x="${pad.l}" y="${pad.t}" width="${iw}" height="${ih}" fill="transparent" id="acHit"/></svg>`;
  return { svg, x, y, pad, iw, ih };
}

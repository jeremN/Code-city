// Code city — visionneuse autonome. Aucune dépendance : un mini moteur de gabarits
// ({{trou}}, <sc-for>, <sc-if>) rend le gabarit de index.html à partir de city.json.
'use strict';

const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
const resolve = (expr, scope) => {
  expr = expr.trim();
  if (expr === 'true') return true;
  if (expr === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(expr)) return Number(expr);
  return expr.split('.').reduce((o, k) => (o == null ? undefined : o[k]), scope);
};
const whole = str => { const m = str && str.match(/^\{\{\s*([^}]+?)\s*\}\}$/); return m ? m[1] : null; };
const interp = (str, scope) => str.replace(HOLE, (_, e) => { const v = resolve(e, scope); return v == null ? '' : String(v); });

function renderNodes(nodes, scope, parent, refs) {
  for (const n of nodes) {
    if (n.nodeType === 3) { parent.appendChild(document.createTextNode(interp(n.data, scope))); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.localName;
    if (tag === 'sc-for') {
      const list = resolve(whole(n.getAttribute('list')) || '', scope) || [];
      const as = n.getAttribute('as');
      list.forEach((item, i) => { const s = Object.create(scope); s[as] = item; s.$index = i; renderNodes(n.childNodes, s, parent, refs); });
      continue;
    }
    if (tag === 'sc-if') { if (resolve(whole(n.getAttribute('value')) || '', scope)) renderNodes(n.childNodes, scope, parent, refs); continue; }
    const el = n.namespaceURI === 'http://www.w3.org/1999/xhtml' ? document.createElement(tag) : document.createElementNS(n.namespaceURI, tag);
    for (const a of n.attributes) {
      if (a.name.startsWith('hint-')) continue;
      const w = whole(a.value);
      if (w) {
        const v = resolve(w, scope);
        if (typeof v === 'function') {
          if (a.name === 'ref') refs.push([v, el]);
          else if (a.name.startsWith('on')) el.addEventListener(a.name.slice(2).toLowerCase(), v);
          continue;
        }
        if (v == null) continue;
        el.setAttribute(a.name, String(v));
      } else el.setAttribute(a.name, interp(a.value, scope));
    }
    renderNodes(n.childNodes, scope, el, refs);
    parent.appendChild(el);
  }
}

class Component {
  constructor(city, render) { this.props = {}; this._city = city; this._render = render; }
  setState(patch) { Object.assign(this.state, patch); this._render(); }
  state = { layer: 'risque', sel: null, selOpen: false, now: Date.now() };
  closeSel = () => this.setState({ selOpen: false });
  componentDidMount() { this._iv = setInterval(() => { this.state.now = Date.now(); const el = document.querySelector('[data-clock]'); if (el) el.textContent = this.renderVals().clock; }, 1000); }
  componentWillUnmount() { clearInterval(this._iv); (this._off || []).forEach(f => f()); }
  _vb = { x: 0, y: 0, w: 900, h: 640 };
  vbStr() { const v = this._vb; return v.x.toFixed(1) + ' ' + v.y.toFixed(1) + ' ' + v.w.toFixed(1) + ' ' + v.h.toFixed(1); }
  applyVb() {
    const v = this._vb;
    v.w = Math.min(900, Math.max(150, v.w)); v.h = v.w * 640 / 900;
    v.x = Math.min(1050 - v.w, Math.max(-150, v.x)); v.y = Math.min(740 - v.h, Math.max(-100, v.y));
    if (this._svg) this._svg.setAttribute('viewBox', this.vbStr());
    if (this._zl) this._zl.textContent = '×' + (900 / v.w).toFixed(1);
  }
  zoomAt(cx, cy, f) {
    const el = this._svg; if (!el) return;
    const r = el.getBoundingClientRect(), v = this._vb;
    const px = v.x + (cx - r.left) / r.width * v.w, py = v.y + (cy - r.top) / r.height * v.h;
    const nw = Math.min(900, Math.max(150, v.w * f)), k = nw / v.w;
    v.x = px - (px - v.x) * k; v.y = py - (py - v.y) * k; v.w = nw;
    this.applyVb();
  }
  zoomCenter(f) { const el = this._svg; if (!el) return; const r = el.getBoundingClientRect(); this.zoomAt(r.left + r.width / 2, r.top + r.height / 2, f); }
  zoomIn = () => this.zoomCenter(0.7);
  zoomOut = () => this.zoomCenter(1 / 0.7);
  zoomReset = () => { this._vb = { x: 0, y: 0, w: 900, h: 640 }; this.applyVb(); };
  setZl = el => { if (el) { this._zl = el; this.applyVb(); } };
  setSvg = el => {
    if (!el || el === this._svg) return;
    (this._off || []).forEach(f => f());
    this._svg = el; this.applyVb();
    const pts = new Map(); let last = null, moved = 0, start = null, multi = false;
    const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); return () => t.removeEventListener(ev, fn, o); };
    const scale = () => this._vb.w / el.getBoundingClientRect().width;
    const snap = () => { const a = [...pts.values()]; if (a.length >= 2) { const [p, q] = a; return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, d: Math.hypot(p.x - q.x, p.y - q.y) }; } return a.length ? { x: a[0].x, y: a[0].y, d: 0 } : null; };
    const down = e => { if (e.button > 0) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) { moved = 0; multi = false; start = { x: e.clientX, y: e.clientY }; } else multi = true; last = snap(); el.style.cursor = 'grabbing'; };
    const move = e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const cur = snap(); if (!cur || !last) { last = cur; return; }
      const k = scale(), dx = cur.x - last.x, dy = cur.y - last.y;
      moved = multi ? 99 : Math.max(moved, Math.hypot(e.clientX - start.x, e.clientY - start.y));
      this._vb.x -= dx * k; this._vb.y -= dy * k; this.applyVb();
      if (pts.size >= 2 && last.d > 0 && cur.d > 0) this.zoomAt(cur.x, cur.y, last.d / cur.d);
      last = cur;
    };
    const up = e => { if (!pts.delete(e.pointerId)) return; last = snap(); if (pts.size) return; el.style.cursor = 'grab'; if (!multi && moved < 8) { const t = document.elementFromPoint(e.clientX, e.clientY), g = t && t.closest ? t.closest('[data-mod]') : null, id = g && g.getAttribute('data-mod'); if (id) this.setState({ sel: id, selOpen: true }); } };
    const click = e => { if (moved >= 8) { e.stopPropagation(); e.preventDefault(); } };
    const wheel = e => { e.preventDefault(); this.zoomAt(e.clientX, e.clientY, Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004)); };
    const dbl = e => { e.preventDefault(); this.zoomAt(e.clientX, e.clientY, 0.5); };
    this._off = [on(el, 'pointerdown', down), on(window, 'pointermove', move), on(window, 'pointerup', up), on(window, 'pointercancel', up),
      on(el, 'click', click, true), on(el, 'wheel', wheel, { passive: false }), on(el, 'dblclick', dbl)];
  };
  data() {
    if (this._d) return this._d;
    const C = this.cityData();
    const JP = { components: '部品', state: '状態', routes: '経路', api: '通信', server: '基盤', lib: '道具', data: '資料', scripts: '脚本', app: '中枢', src: '源' };
    const lastSeg = id => id.split('/').pop();
    const cnt = {}; C.districts.forEach(d => { const n = lastSeg(d.id); cnt[n] = (cnt[n] || 0) + 1; });
    const D = C.districts.map(d => { const n = lastSeg(d.id); return { id: d.id, name: (cnt[n] > 1 ? d.id : d.id === '.' ? 'racine' : n).toUpperCase(), jp: JP[n] || '区画', n: d.modules, sloc: d.sloc }; });
    const gapOf = m => m.coverage !== null && m.coverage !== undefined ? 1 - m.coverage : ({ direct: .25, indirect: .6, none: 1 })[m.testLink];
    const B = C.modules.map(m => ({ ...m, did: m.district, dist: D.find(d => d.id === m.district).name, gap: gapOf(m), risk: m.complexity * (0.5 * m.churn + 0.5 * gapOf(m)) }));
    const placed = [];
    D.forEach(d => {
      d.q = Math.ceil(Math.sqrt(d.n)); d.size = 2 * d.q;
      let best = null;
      for (let x = -24; x <= 24; x += 0.5) for (let y = -24; y <= 24; y += 0.5) {
        if (placed.some(o => x < o.x + o.size + 1.2 && o.x < x + d.size + 1.2 && y < o.y + o.size + 1.2 && o.y < y + d.size + 1.2)) continue;
        const dd = Math.hypot(x + d.size / 2, y + d.size / 2);
        if (!best || dd < best.dd) best = { x, y, dd };
      }
      d.x = best.x; d.y = best.y; placed.push(d);
    });
    const minX = Math.min(...D.map(d => d.x)), maxX = Math.max(...D.map(d => d.x + d.size)), minY = Math.min(...D.map(d => d.y)), maxY = Math.max(...D.map(d => d.y + d.size));
    const ox = (minX + maxX) / 2, oy = (minY + maxY) / 2;
    D.forEach(d => { d.x -= ox; d.y -= oy; });
    D.forEach(d => {
      const plots = [];
      for (let a = 0; a < d.q; a++) for (let c = 0; c < d.q; c++) plots.push([d.x + a * 2, d.y + c * 2]);
      plots.sort((p, q) => Math.hypot(p[0] + 1, p[1] + 1) - Math.hypot(q[0] + 1, q[1] + 1));
      B.filter(b => b.did === d.id).sort((a, b) => b.sloc - a.sloc).forEach((b, k) => { b.i = plots[k][0] + .15; b.j = plots[k][1] + .15; });
    });
    const R = Math.max(...D.flatMap(d => [[d.x, d.y], [d.x + d.size, d.y], [d.x, d.y + d.size], [d.x + d.size, d.y + d.size]].map(([x, y]) => Math.hypot(x, y))));
    const RR = R + 1.2, used = new Set(), per = [];
    const free = (x, y) => !D.some(d => x + 1 > d.x - .4 && x < d.x + d.size + .4 && y + 1 > d.y - .4 && y < d.y + d.size + .4) && Math.hypot(x + .5, y + .5) < RR - .7;
    C.periphery.slice().sort((a, b) => b.bytes - a.bytes).forEach((f, k) => {
      const home = D.find(d => d.id === f.district), ang = k * 2.39996;
      const tx = home ? home.x + home.size / 2 : Math.cos(ang) * R * .9, ty = home ? home.y + home.size / 2 : Math.sin(ang) * R * .9;
      let best = null;
      for (let x = Math.floor(-RR); x <= RR; x++) for (let y = Math.floor(-RR); y <= RR; y++) {
        if (used.has(x + ',' + y) || !free(x, y)) continue;
        const dd = Math.hypot(x + .5 - tx, y + .5 - ty);
        if (!best || dd < best.dd) best = { x, y, dd };
      }
      if (!best) return;
      used.add(best.x + ',' + best.y);
      per.push({ i: best.x + .15, j: best.y + .15, w: .7, h: Math.max(3, Math.min(18, Math.round(3 + 4 * Math.log10(Math.max(1, f.bytes) / 100)))), path: f.path });
    });
    const byPath = new Map(B.map(b => [b.path, b]));
    B.forEach(b => { b.nb = new Set(); });
    B.forEach(b => b.imports.forEach(t => { const o = byPath.get(t); if (o) { b.nb.add(o); o.nb.add(b); } }));
    let chain = [];
    B.forEach(s => {
      if (s.risk < .25) return;
      const c = [s];
      while (c.length < 4) { const nx = [...c[c.length - 1].nb].filter(x => !c.includes(x) && x.risk > .12).sort((a, b) => b.risk - a.risk)[0]; if (!nx) break; c.push(nx); }
      const sc = c.reduce((a, b) => a + b.risk, 0);
      if (c.length > 1 && (!chain.length || sc > chain.sc)) { chain = c; chain.sc = sc; }
    });
    const lastTs = Math.max(...B.map(b => Date.parse(b.lastChange)));
    return (this._d = { C, D, B, per, chain, RR, lastTs, bounds: { minX: minX - ox, maxX: maxX - ox, minY: minY - oy, maxY: maxY - oy } });
  }
  lvl(b, L) {
    if (L === 'risque') return b.risk > .45 ? 2 : (b.risk > .25 || (b.age > .8 && b.gap > .8)) ? 1 : 0;
    if (L === 'tests') return b.coverage !== null && b.coverage !== undefined ? (b.coverage < .25 ? 2 : b.coverage < .6 ? 1 : 0) : ({ direct: 0, indirect: 1, none: 2 })[b.testLink];
    if (L === 'doc') return b.doc < .15 ? 2 : b.doc < .4 ? 1 : 0;
    return b.churn > .7 ? 2 : b.churn > .4 ? 1 : 0;
  }
  renderVals() {
    const key = this.state.layer + '|' + this.state.sel;
    if (this._ck !== key) { this._cv = this.compute(); this._ck = key; }
    const sec = Math.max(0, Math.floor((this.state.now - this.data().lastTs) / 1000));
    const p2 = n => String(n).padStart(2, '0');
    const clock = Math.floor(sec / 86400) + 'J ' + p2(Math.floor(sec / 3600) % 24) + ':' + p2(Math.floor(sec / 60) % 60) + ':' + p2(sec % 60);
    return { ...this._cv, clock, vb: this.vbStr(), setSvg: this.setSvg, setZl: this.setZl, zoomIn: this.zoomIn, zoomOut: this.zoomOut, zoomReset: this.zoomReset, selOpen: !!this.state.selOpen, closeSel: this.closeSel };
  }
  compute() {
    const { C, D, B, per, chain, RR, bounds } = this.data();
    const L = this.state.layer;
    const K = 367 / RR, HS = 1.35 * Math.min(1.2, Math.max(.7, K / 22)), E = 0.5, TH = 25 * Math.PI / 180, cs = Math.cos(TH), sn = Math.sin(TH), CX = 450, CY = 372;
    const P = (i, j, z) => [CX + (i * cs - j * sn) * K, CY + (i * sn + j * cs) * K * E - (z || 0)];
    const f1 = n => n.toFixed(1);
    const pt = a => a.map(p => f1(p[0]) + ',' + f1(p[1])).join(' ');
    const hOf = s => Math.round(Math.max(10, 14 + 28 * Math.log2(Math.max(s, 12) / 100)) * HS);
    const PAL = [
      { s: '#D9731F', l: 'rgba(30,15,5,0.9)', r: 'rgba(22,11,4,0.9)', t: 'rgba(52,27,9,0.92)' },
      { s: '#FFB054', l: 'rgba(74,38,10,0.92)', r: 'rgba(56,29,8,0.92)', t: 'rgba(116,60,16,0.94)' },
      { s: '#FF3B26', l: 'rgba(100,22,12,0.93)', r: 'rgba(76,16,10,0.93)', t: 'rgba(146,34,20,0.95)' }
    ];
    const PER = { l: 'rgba(24,12,4,0.88)', r: 'rgba(18,9,3,0.88)', t: 'rgba(38,19,6,0.88)' };
    const known = B.some(b => b.coverage !== null && b.coverage !== undefined);
    const LM = {
      risque: { n: 'RISQUE', jp: '危険', leg: ['Stable', 'Sous surveillance · friche', 'Hotspot · complexité × (churn + trous de tests)'] },
      tests: { n: 'TESTS', jp: '基礎', leg: known ? ['Couverture ≥ 60 %', 'Couverture partielle', 'Couverture < 25 %'] : ['Testé directement (annexe)', 'Atteint par un module testé', 'Aucun test ne l’atteint'] },
      doc: { n: 'DOC', jp: '文書', leg: ['Commentaires ≥ 10 % des lignes', 'Pénombre', 'Bâtiment aveugle'] },
      activite: { n: 'ACTIVITÉ', jp: '工事', leg: ['Calme', 'Travaux réguliers', 'Grue · chantier intense'] }
    };
    const selPath = this.state.sel || B.slice().sort((a, b) => b.risk - a.risk)[0].path;
    const seg = (a, b) => ({ x1: f1(a[0]), y1: f1(a[1]), x2: f1(b[0]), y2: f1(b[1]) });
    const grid = [], innerGrid = [], G = Math.ceil(RR * 2.2);
    for (let k = -G; k <= G; k += 1) { grid.push(seg(P(k, -G), P(k, G)), seg(P(-G, k), P(G, k))); }
    for (let k = Math.floor(bounds.minX); k <= Math.ceil(bounds.maxX); k++) innerGrid.push(seg(P(k, bounds.minY - .2), P(k, bounds.maxY + .2)));
    for (let k = Math.floor(bounds.minY); k <= Math.ceil(bounds.maxY); k++) innerGrid.push(seg(P(bounds.minX - .2, k), P(bounds.maxX + .2, k)));
    const contours = [];
    for (let k = 1; k <= 16; k++) {
      const rx = 70 + k * 36; let d = '';
      for (let n = 0; n <= 56; n++) {
        const a = n / 56 * Math.PI * 2, m = 1 + 0.1 * Math.sin(3 * a + k * 0.8) + 0.05 * Math.sin(5 * a - k * 0.6);
        d += (n ? 'L' : 'M') + f1(CX + 30 + Math.cos(a) * rx * m) + ' ' + f1(CY - 20 + Math.sin(a) * rx * 0.46 * m);
      }
      contours.push(d + 'Z');
    }
    const ticks = [], tickLabels = [];
    for (let deg = 0; deg < 360; deg += 5) {
      const a = deg * Math.PI / 180, c = Math.cos(a), s2 = Math.sin(a), len = deg % 30 === 0 ? 14 : 6;
      ticks.push({ x1: f1(CX + 367 * c), y1: f1(CY + 184 * s2), x2: f1(CX + (367 - len) * c), y2: f1(CY + (184 - len / 2) * s2) });
      if (deg % 30 === 0) tickLabels.push({ x: f1(CX + 388 * c), y: f1(CY + 196 * s2 + 4), v: String((deg + 90) % 360).padStart(3, '0') });
    }
    const box = (i, j, w, d, h, c, st, sw, pick, det) => {
      let fl = '';
      const mv = (a, b) => 'M' + f1(a[0]) + ' ' + f1(a[1]) + 'L' + f1(b[0]) + ' ' + f1(b[1]);
      if (det && h > 16) {
        for (let z = 8; z < h - 3; z += 8) { const a = P(i, j + d, z), m = P(i + w, j + d, z), q = P(i + w, j, z); fl += mv(a, m) + 'L' + f1(q[0]) + ' ' + f1(q[1]); }
        [[i + w / 3, j + d], [i + 2 * w / 3, j + d], [i + w, j + d / 3], [i + w, j + 2 * d / 3]].forEach(([x, y]) => { fl += mv(P(x, y, 0), P(x, y, h)); });
      }
      return { dep: (i + w / 2) * sn + (j + d / 2) * cs, left: pt([P(i, j + d), P(i + w, j + d), P(i + w, j + d, h), P(i, j + d, h)]), right: pt([P(i + w, j + d), P(i + w, j), P(i + w, j, h), P(i + w, j + d, h)]),
        top: pt([P(i, j, h), P(i + w, j, h), P(i + w, j + d, h), P(i, j + d, h)]), floors: fl || 'M0 0', lf: c.l, rf: c.r, tf: c.t, st, sw, mod: pick || '' };
    };
    const shapes = [], beams = [], tops = {};
    const SELC = { l: '#5A4632', r: '#46362A', t: '#7A6450' };
    let selMark = { gx: 0, gy: 0, rx: 0, ry: 0, ty: 0, tri: '' };
    const annexC = L === 'tests' ? { l: 'rgba(120,72,24,0.93)', r: 'rgba(96,58,20,0.93)', t: 'rgba(176,108,42,0.95)' } : PAL[0];
    const fnH = (b, k, h) => { const s = (b.fnSizes || [])[k]; return s ? Math.max(5, Math.round(h * Math.min(.9, Math.max(.15, s / Math.max(1, b.sloc))))) : 4; };
    B.forEach(b => {
      const v = this.lvl(b, L), on = b.path === selPath, pick = b.path, h = hOf(b.sloc);
      const st = on ? '#FFF1DC' : PAL[v].s, sw = on ? 1.5 : 0.7, i = b.i, j = b.j, pc = on ? SELC : PAL[v];
      shapes.push(box(i, j, .95, .95, h, pc, st, sw, pick, true));
      shapes.push(box(i + 1.05, j, .65, .95, fnH(b, 0, h), pc, st, sw, pick, true));
      shapes.push(box(i, j + 1.05, .95, .65, fnH(b, 1, h), pc, st, sw, pick, true));
      shapes.push(box(i + 1.05, j + 1.05, .65, .65, b.testSloc ? Math.max(6, Math.round(hOf(b.testSloc) * .6)) : 2, b.testSloc ? annexC : PER, L === 'tests' && b.testSloc ? '#FFC37A' : '#7A4012', 0.6, pick, false));
      const tc = P(i + .475, j + .475, h);
      if (on) { const g = P(i + .85, j + .85, 0); selMark = { gx: f1(g[0]), gy: f1(g[1]), rx: f1(tc[0]), ry: f1(tc[1] - 8), ty: f1(tc[1] - 30), tri: f1(tc[0] - 6) + ',' + f1(tc[1] - 34) + ' ' + f1(tc[0] + 6) + ',' + f1(tc[1] - 34) + ' ' + f1(tc[0]) + ',' + f1(tc[1] - 24) }; }
      if (!tops[b.did] || h > tops[b.did].h) tops[b.did] = { h, x: tc[0], y: tc[1] };
      if (v === 2) beams.push({ sv: L === 'risque' ? b.risk : L === 'tests' ? b.gap + b.complexity * .1 : L === 'doc' ? 1 - b.doc : b.churn, x: f1(tc[0]), y1: f1(tc[1] - 4), y2: f1(tc[1] - 40), dia: f1(tc[0]) + ',' + f1(tc[1] - 46) + ' ' + f1(tc[0] + 5) + ',' + f1(tc[1] - 40) + ' ' + f1(tc[0]) + ',' + f1(tc[1] - 34) + ' ' + f1(tc[0] - 5) + ',' + f1(tc[1] - 40), lx: f1(tc[0] + 9), ly: f1(tc[1] - 43), code: b.name.replace(/\.[^.]+$/, '').toUpperCase() });
    });
    per.forEach(p => shapes.push(box(p.i, p.j, p.w, p.w, p.h, PER, '#7A4012', 0.5, null, false)));
    beams.sort((a, b) => b.sv - a.sv); beams.length = Math.min(beams.length, 6);
    shapes.sort((a, b) => a.dep - b.dep);
    const roofOf = b => { const h = hOf(b.sloc); return { r: P(b.i + .475, b.j + .475, h), g: P(b.i + .475, b.j + .475, 0) }; };
    const CN = chain.map(roofOf);
    const bez = (p, c, q, t) => [(1 - t) * (1 - t) * p[0] + 2 * (1 - t) * t * c[0] + t * t * q[0], (1 - t) * (1 - t) * p[1] + 2 * (1 - t) * t * c[1] + t * t * q[1]];
    const ctrl = (p, q) => [(p[0] + q[0]) / 2, Math.min(p[1], q[1]) - 50 - Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.35];
    const chainArcs = [], chainShadow = [];
    for (let k = 0; k < CN.length - 1; k++) {
      const p = CN[k].r, q = CN[k + 1].r, c = ctrl(p, q), c2 = [c[0], c[1] + 10];
      const chev = [0.3, 0.5, 0.7].map(t => { const a = bez(p, c, q, t), b2 = bez(p, c, q, t + 0.01); return 'translate(' + f1(a[0]) + ' ' + f1(a[1]) + ') rotate(' + f1(Math.atan2(b2[1] - a[1], b2[0] - a[0]) * 180 / Math.PI) + ')'; });
      chainArcs.push({ d: 'M' + f1(p[0]) + ' ' + f1(p[1]) + ' Q' + f1(c[0]) + ' ' + f1(c[1]) + ' ' + f1(q[0]) + ' ' + f1(q[1]),
        d2: 'M' + f1(p[0]) + ' ' + f1(p[1]) + ' Q' + f1(c2[0]) + ' ' + f1(c2[1]) + ' ' + f1(q[0]) + ' ' + f1(q[1]), chev, dur: (2.2 + k * 0.4) + 's' });
    }
    const chainNodes = CN.map((n, k) => ({ gx: f1(n.g[0]), gy: f1(n.g[1]), rx: f1(n.r[0]), ry: f1(n.r[1]), bx: f1(n.r[0] - 3.5), by: f1(n.r[1] - 3.5),
      rot: 'rotate(45 ' + f1(n.r[0]) + ' ' + f1(n.r[1]) + ')', tx: f1(n.r[0] + 8), ty: f1(n.r[1] + 3), idx: 'T' + String(k + 1).padStart(2, '0') }));
    const top0 = CN.length > 1 ? bez(CN[0].r, ctrl(CN[0].r, CN[1].r), CN[1].r, 0.5) : [0, 0];
    const chainLabel = { x: f1(top0[0]), y: f1(top0[1] - 10) };
    const health = id => { const xs = B.filter(b => b.did === id); return Math.round(xs.filter(b => this.lvl(b, L) === 0).length / xs.length * 100); };
    const pad = n => String(n).padStart(3, '0');
    const taken = [];
    const callouts = D.slice(0, 4).map((d, k) => {
      const t = tops[d.id]; let gi = d.x + d.size / 2, gj = d.y + d.size / 2, n = Math.hypot(gi, gj);
      if (n < 1) { gi = -1; gj = -1; n = Math.SQRT2; }
      const g = P(gi / n * RR * .86, gj / n * RR * .86, 0), front = g[1] > CY + 100, left = g[0] < CX;
      let ly = front ? g[1] + 26 : g[1] - 64;
      const t1 = d.name + ' ' + d.jp, t2 = d.name.charAt(0) + '-' + String(k + 1).padStart(2, '0') + '  SANTÉ ' + pad(health(d.id)) + '%';
      const w = Math.max(t1.length * 8.6, t2.length * 6) + 14;
      let bx = left ? g[0] - w : g[0];
      bx = Math.min(Math.max(bx, 6), 894 - w);
      for (let tries = 0; tries < 12 && taken.some(o => bx < o.x + o.w + 6 && o.x < bx + w + 6 && ly - 12 < o.y + 40 && o.y < ly + 28); tries++) ly += front ? 40 : -40;
      ly = Math.min(Math.max(ly, 20), 575);
      taken.push({ x: bx, y: ly - 12, w });
      const ex = left ? bx + w : bx;
      return { line: f1(t.x) + ',' + f1(t.y) + ' ' + f1(ex) + ',' + f1(ly + 5), dx: f1(t.x - 2.5), dy: f1(t.y - 2.5), bx: f1(bx), by: f1(ly - 12), bw: f1(w), tx: f1(bx + 7), ty1: f1(ly + 2), ty2: f1(ly + 16), t1, t2 };
    });
    const ruler = [], rulerLabels = [];
    for (let x = 290; x <= 610; x += 10) ruler.push({ x, y2: (x - 290) % 40 === 0 ? 589 : 592 });
    for (let k = 0; k <= 8; k++) rulerLabels.push({ x: 290 + k * 40, v: String(135 + k * 15) });
    const districts = D.map(d => { const h = health(d.id), n = Math.round(h / 5); return { name: d.name, jp: d.jp, pct: pad(h) + '%', segs: Array.from({ length: 20 }, (_, k) => 'flex:1 1 0;min-width:2px;height:10px;background:' + (k < n ? (h < 50 ? '#FF3B26' : '#FF9A2E') : '#3A2008')) }; });
    const HB = B.slice().sort((a, b) => a.did === b.did ? b.sloc - a.sloc : D.findIndex(d => d.id === a.did) - D.findIndex(d => d.id === b.did));
    const maxS = Math.max(...B.map(b => b.sloc));
    const histTop = HB.map(b => 'flex:1 1 0;min-width:2px;height:' + Math.max(2, Math.round(b.sloc / maxS * 44)) + 'px;background:' + (this.lvl(b, L) === 2 ? '#FF3B26' : '#FF9A2E'));
    const histBot = HB.map(b => 'flex:1 1 0;min-width:2px;height:' + (known ? Math.max(1, Math.round(b.sloc * (b.coverage || 0) / maxS * 44)) : Math.round((b.testSloc || 0) / maxS * 44)) + 'px;background:#B86A1E');
    const maxIn = Math.max(1, ...B.map(b => b.importedBy));
    const deps = B.slice().sort((a, b) => b.importedBy - a.importedBy).slice(0, 6).map(b => ({ name: b.name, n: b.importedBy, w: 'display:block;height:100%;width:' + Math.round(b.importedBy / maxIn * 100) + '%;background:' + (b.testLink === 'none' ? '#FF3B26' : '#FF9A2E') }));
    const btn = 'display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;min-height:50px;padding:8px 10px;font-family:inherit;font-size:11px;cursor:pointer;';
    const layers = Object.keys(LM).map(id => { const on = id === L; return { label: LM[id].n, jp: LM[id].jp, count: B.filter(b => this.lvl(b, id) === 2).length, pick: () => this.setState({ layer: id }),
      style: btn + (on ? 'background:#FF9A2E;border:1px solid #FF9A2E;color:#120A03' : 'background:transparent;border:1px solid #5A3410;color:#F5D9B5') }; });
    const legend = LM[L].leg.map((t, k) => ({ t, sw: 'width:14px;height:14px;flex:none;border:1px solid ' + PAL[k].s + ';background:' + PAL[k].t }));
    const LINK = { direct: 'DIRECT', indirect: 'INDIRECT', none: 'AUCUN' };
    const metric = b => L === 'risque' ? 'RISQUE ' + b.risk.toFixed(2) : L === 'tests' ? (known ? 'COUV. ' + Math.round((b.coverage || 0) * 100) + '%' : 'LIEN TEST ' + LINK[b.testLink]) : L === 'doc' ? 'DOC ' + Math.round(b.doc * 25) + '%' : b.commitsWindow + ' COMMITS/' + C.repo.windowDays + 'J';
    const sev = b => L === 'risque' ? b.risk : L === 'tests' ? b.gap + b.complexity * .1 : L === 'doc' ? 1 - b.doc : b.churn;
    const flagged = B.filter(b => this.lvl(b, L) > 0).sort((a, b) => sev(b) - sev(a));
    const alerts = flagged.slice(0, 6).map(b => { const v = this.lvl(b, L), col = v === 2 ? '#FF5A40' : '#FFB054', on = b.path === selPath;
      return { name: b.name, dist: b.dist, metric: metric(b), level: v === 2 ? 'CRITIQUE' : 'ATTENTION', pick: () => this.setState({ sel: b.path }),
        tag: 'flex:none;font-size:10px;letter-spacing:1px;padding:2px 6px;border:1px solid ' + col + ';color:' + col,
        style: btn + 'border:1px solid ' + (on ? '#FF9A2E' : '#3A1A10') + ';background:' + (on ? 'rgba(255,154,46,0.12)' : 'transparent') + ';color:#F7E6CC' }; });
    const sb = B.find(b => b.path === selPath) || B[0];
    const good = (x, inv) => { const g = inv ? 1 - x : x; return g >= .6 ? '#FF9A2E' : g >= .3 ? '#FFC37A' : '#FF3B26'; };
    const days = Math.round((Date.now() - Date.parse(sb.lastChange)) / 86400000);
    const bars = [
      known ? ['COUVERTURE', sb.coverage || 0, false, Math.round((sb.coverage || 0) * 100) + '%'] : ['LIEN TESTS', 1 - sb.gap, false, LINK[sb.testLink]],
      ['COMPLEXITÉ', sb.complexity, true, sb.decisions + ' DÉC.'],
      ['CHURN ' + C.repo.windowDays + 'J', sb.churn, true, sb.commitsWindow + ' CO.'],
      ['DOCUMENTATION', sb.doc, false, Math.round(sb.doc * 25) + '%'],
      ['ÂGE', sb.age, true, days + ' J']
    ].map(([k, x, inv, val]) => ({ k, val, w: 'display:block;height:100%;width:' + Math.max(2, Math.round(x * 100)) + '%;background:' + good(x, inv) }));
    let quest, xp;
    const big = (sb.fnSizes || [])[0];
    if (sb.risk > .45) { quest = 'Éteindre l’incendie : poser des tests de caractérisation sur ' + sb.name + (big ? ', puis découper sa plus grosse fonction (' + big + ' lignes).' : '.'); xp = 120; }
    else if (sb.testLink === 'none' && sb.complexity > .3) { quest = 'Couler les fondations : aucun test n’atteint ce module (' + sb.decisions + ' points de décision). Ajouter un premier test Vitest.'; xp = 80; }
    else if (sb.age > .8 && sb.gap > .8) { quest = 'Réhabiliter la friche : lui trouver un owner, ajouter un test de fumée, ou supprimer le module.'; xp = 60; }
    else if (sb.doc < .3 && sb.sloc > 40) { quest = 'Allumer les fenêtres : documenter l’API publique du module.'; xp = 40; }
    else { quest = 'Bâtiment sain. Aucune intervention requise.'; xp = 0; }
    const tot = B.reduce((a, b) => a + b.sloc, 0);
    const nDirect = B.filter(b => b.testLink === 'direct').length;
    const cov = known ? Math.round(B.reduce((a, b) => a + (b.coverage || 0) * b.sloc, 0) / tot * 100) + '%' : nDirect + '/' + B.length + ' TESTÉS';
    const hot = B.filter(b => this.lvl(b, 'risque') === 2).length;
    const qn = B.filter(b => b.risk > .45 || (b.testLink === 'none' && b.complexity > .3)).length;
    const ticker = 'ANALYSE ' + C.repo.name.toUpperCase() + '@' + C.repo.commit + ' // ' + flagged.map(b => b.path.toUpperCase() + ' ' + metric(b)).join(' // ') + ' // QUÊTES DISPONIBLES ' + qn + ' // ' + C.tests.length + ' FICHIERS DE TEST';
    return { layerName: LM[L].n, alertLevel: hot > 2 ? 3 : 2, questCount: qn,
      repoName: C.repo.name.toUpperCase(), commit: C.repo.commit, branch: C.repo.branch.toUpperCase(), nMod: B.length, nDist: D.length, nDistPad: String(D.length).padStart(2, '0'),
      grid, innerGrid, contours, ticks, tickLabels, shapes, callouts, beams, chainArcs, chainShadow, chainNodes, chainLabel, selMark, bars3: bars.slice(0, 3), selLevel: ['STABLE', 'ATTENTION', 'CRITIQUE'][this.lvl(sb, L)], showChain: L === 'risque' && chainArcs.length > 0, ruler, rulerLabels, sloc: (tot / 1000).toFixed(1) + 'K', cov, hot,
      districts, healthy: pad(B.filter(b => this.lvl(b, L) === 0).length), histTop, histBot, deps, covLabel: known ? 'COUV. PONDÉRÉE ' + cov : 'SLOC DES TESTS',
      layers, legend, alerts, alertCount: flagged.length, sel: { name: sb.name, dist: sb.dist, sloc: sb.sloc, owners: sb.owners }, bars, quest, xp, ticker };
  }
  cityData() { return this._city; }

}

// ---------- démarrage ----------
function start(city) {
  const root = document.getElementById('app');
  const tpl = document.getElementById('tpl').content;
  let queued = false;
  const render = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const frag = document.createDocumentFragment(), refs = [];
      renderNodes(tpl.childNodes, comp.renderVals(), frag, refs);
      root.replaceChildren(frag);
      refs.forEach(([fn, el]) => fn(el));
    });
  };
  const comp = new Component(city, render);
  document.title = 'Code city — ' + city.repo.name;
  render();
  comp.componentDidMount();
}

function picker(message) {
  const root = document.getElementById('app');
  root.innerHTML = '<div class="picker"><div>CODE CITY · 符号都市</div><div></div><label>CHOISIR UN CITY.JSON<input type="file" accept=".json,application/json" hidden></label><div style="color:#B9844F">ou le déposer ici</div></div>';
  const box = root.firstChild;
  box.children[1].textContent = message;
  const load = file => file.text().then(t => start(JSON.parse(t))).catch(e => { box.children[1].textContent = 'Fichier illisible : ' + e.message; });
  box.querySelector('input').addEventListener('change', e => e.target.files[0] && load(e.target.files[0]));
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('drag'); });
  box.addEventListener('dragleave', () => box.classList.remove('drag'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('drag'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
}

(async () => {
  const src = new URLSearchParams(location.search).get('src') || './city.json';
  try {
    const r = await fetch(src);
    if (!r.ok) throw new Error(r.status + ' ' + r.statusText);
    start(await r.json());
  } catch (e) {
    picker('Impossible de charger ' + src + ' (' + e.message + ').');
  }
})();

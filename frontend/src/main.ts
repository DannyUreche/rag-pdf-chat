// @ts-nocheck -- moved over from the old inline script; each part gets real types as it moves into its own module
import "./styles.css";

const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const IC = (d) => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON_SPARK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="#fff"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg>';
let token = null, history = [], pollTimer = null, busy = false, authMode = "login";
let docsCache = [], seenDocs = new Set(), lastStatus = new Map(), selected = new Set();
let currentConv = null, convs = [];
try { token = localStorage.getItem("token"); } catch (_) {}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ================= Vector-space background ================= */
(function space() {
  const c = $("space"), ctx = c.getContext("2d");
  let W, H, pts = [], mouse = { x: -999, y: -999 }, pulses = [], dpr = Math.min(devicePixelRatio || 1, 2);
  function resize() {
    W = innerWidth; H = innerHeight; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(110, (W * H) / 15000));
    pts = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25, r: Math.random() * 1.6 + .6, h: Math.random() }));
  }
  addEventListener("resize", resize); resize();
  addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
  const col = (h, a) => { const r = Math.round(139 + (34 - 139) * h), g = Math.round(92 + (211 - 92) * h), b = Math.round(246 + (238 - 246) * h); return `rgba(${r},${g},${b},${a})`; };
  function query() {
    // simulates a "nearest neighbours" lookup: one point lights up its 4 closest neighbours
    const p = pts[(Math.random() * pts.length) | 0];
    const near = pts.filter((q) => q !== p).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, 4);
    pulses.push({ p, near, t: 0 });
  }
  if (!reduceMotion) setInterval(query, 1400);
  function frame() {
    ctx.clearRect(0, 0, W, H);
    for (const p of pts) {
      if (!reduceMotion) { p.x += p.vx; p.y += p.vy; }
      if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1;
      const dm = Math.hypot(p.x - mouse.x, p.y - mouse.y);
      if (dm < 160) { p.x += (mouse.x - p.x) * .004; p.y += (mouse.y - p.y) * .004; }
    }
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i], b = pts[j], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 130) { ctx.strokeStyle = col((a.h + b.h) / 2, (1 - d / 130) * .16); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    for (const p of pts) {
      const near = Math.hypot(p.x - mouse.x, p.y - mouse.y) < 160;
      ctx.fillStyle = col(p.h, near ? .95 : .55); ctx.beginPath(); ctx.arc(p.x, p.y, p.r + (near ? .8 : 0), 0, 7); ctx.fill();
    }
    pulses = pulses.filter((q) => q.t < 1);
    for (const q of pulses) {
      q.t += .012; const a = Math.sin(q.t * Math.PI);
      ctx.strokeStyle = `rgba(34,211,238,${a * .7})`; ctx.lineWidth = 1.2;
      for (const n of q.near) { ctx.beginPath(); ctx.moveTo(q.p.x, q.p.y); ctx.lineTo(n.x, n.y); ctx.stroke();
        ctx.fillStyle = `rgba(165,243,252,${a})`; ctx.beginPath(); ctx.arc(n.x, n.y, 2.6, 0, 7); ctx.fill(); }
      ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.arc(q.p.x, q.p.y, 3.4, 0, 7); ctx.fill();
      ctx.strokeStyle = `rgba(139,92,246,${a * .6})`; ctx.beginPath(); ctx.arc(q.p.x, q.p.y, 6 + q.t * 26, 0, 7); ctx.stroke();
    }
    requestAnimationFrame(frame);
  }
  frame();
})();

/* ================= Welcome: 3D holograms that rise from a projector on each side ================= */
(function holo() {
  const c = $("morph"), ctx = c.getContext("2d"), box = c.parentElement;
  const TAU = Math.PI * 2, FOC = 1000, SCALE = 1.28, SLOW = .5, GAP = 30, REV = 3.4, DRAIN = 2.2;
  const CYCLE = 200; // seconds for one full round of the six scenes
  const rng = (seed) => { let s = Math.abs(seed * 9301 + 49297) % 2147483647 || 1; const f = () => (s = (s * 16807) % 2147483647, (s - 1) / 2147483646); f(); f(); f(); return f; };
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (x) => x * x * (3 - 2 * x);
  let rand = Math.random, K = 1, LW = 1, dpr = 1, mini = false; // K scales the whole stage to the free space; LW thins the lines of small holograms
  const C = { white: [255, 255, 255], main: [56, 189, 248], deep: [37, 99, 235], cyan: [34, 211, 238], violet: [139, 92, 246], pink: [232, 121, 249], ice: [165, 243, 252], gold: [251, 191, 36], mint: [52, 211, 153] };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const TINT = new Map(), tint = (c) => { const k = c.join(); if (!TINT.has(k)) TINT.set(k, c.map((v) => Math.round(v + (255 - v) * .62))); return TINT.get(k); };
  const X3 = [1, 0, 0], Y3 = [0, 1, 0], Z3 = [0, 0, 1], DN = [0, -1, 0];
  const ax3 = (c, u, v, a, b) => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b, c[2] + u[2] * a + v[2] * b];
  const rotY = (p, a, c = [0, 0, 0]) => { const x = p[0] - c[0], z = p[2] - c[2], cs = Math.cos(a), sn = Math.sin(a); return [c[0] + x * cs + z * sn, p[1], c[2] - x * sn + z * cs]; };

  /* ---------- a 3D line model: polylines, glowing dots and flat text, with y up and +z towards the viewer ---------- */
  class M {
    constructor(o) { Object.assign(this, { S: 120, pitch: .2, R: 1.3, oy: 0, spin: 0, ws: .3, c: [C.main, C.cyan, C.violet, C.ice], ca: [], polys: [], dots: [], texts: [], rots: [] }, o); this.col = 0; }
    line(pts, o = {}) {
      const n = pts.length, b = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { b[i * 3] = pts[i][0]; b[i * 3 + 1] = pts[i][1]; b[i * 3 + 2] = pts[i][2]; }
      const q = { b, p: b, n, c: o.c ?? this.col, w: o.w || 1, pulse: o.pulse || null, fill: o.fill || 0 };
      if (o.dyn || o.rot) q.p = new Float32Array(b);
      if (o.rot) { q.rot = o.rot; this.rots.push(q); }
      this.polys.push(q); return q;
    }
    fn(f, n, o) { const pts = []; for (let i = 0; i <= n; i++) pts.push(f(i / n)); return this.line(pts, o); }
    seg(a, b, o) { return this.line([a, b], o); }
    loop(pts, o) { return this.line([...pts, pts[0]], o); }
    ring(c, r, u = X3, v = Z3, n = 72, o) { return this.fn((t) => ax3(c, u, v, r * Math.cos(t * TAU), r * Math.sin(t * TAU)), n, o); }
    arc(c, r, u, v, a0, a1, n, o) { return this.fn((t) => { const a = a0 + (a1 - a0) * t; return ax3(c, u, v, r * Math.cos(a), r * Math.sin(a)); }, n, o); }
    rect(c, u, v, w, h, o) { const a = w / 2, b = h / 2; return this.loop([ax3(c, u, v, -a, -b), ax3(c, u, v, a, -b), ax3(c, u, v, a, b), ax3(c, u, v, -a, b)], o); }
    rrect(c, u, v, w, h, r, o) {
      const pts = [], a = w / 2 - r, b = h / 2 - r;
      for (const [x, y, s] of [[a, b, 0], [-a, b, .25], [-a, -b, .5], [a, -b, .75]]) for (let i = 0; i <= 6; i++) { const t = (s + i / 24) * TAU; pts.push(ax3(c, u, v, x + r * Math.cos(t), y + r * Math.sin(t))); }
      return this.loop(pts, o);
    }
    box(a, b, o) {
      const [x0, y0, z0] = a, [x1, y1, z1] = b;
      this.loop([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], o); this.loop([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], o);
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) this.seg([x, y0, z], [x, y1, z], o);
    }
    revolve(prof, nm, o = {}, om) {
      for (const [r, y] of prof) if (r > .01) this.ring([0, y, 0], r, X3, Z3, Math.max(24, Math.round(r * 96)), o);
      for (let k = 0; k < nm; k++) { const a = k / nm * TAU, c = Math.cos(a), s = Math.sin(a); this.line(prof.map(([r, y]) => [r * s, y, r * c]), om || o); }
    }
    dot(p, o = {}) {
      const d = { b: new Float32Array(p), r: o.r || 4, c: o.c ?? this.col, fl: o.fl || null };
      d.p = o.dyn || o.rot ? new Float32Array(p) : d.b; d.n = 1;
      if (o.rot) { d.rot = o.rot; this.rots.push(d); }
      this.dots.push(d); return d;
    }
    text(t, o, ux, uy, h, opt = {}) { this.texts.push({ t, o, ux, uy, h, c: opt.c ?? this.col, w: opt.w || 800, f: opt.f || "Manrope" }); }
  }
  function applyRots(m, sec) {
    for (const q of m.rots) {
      const { ax, c = [0, 0, 0], sp, ph = 0 } = q.rot, a = sec * sp + ph, cs = Math.cos(a), sn = Math.sin(a), B = q.b, P = q.p;
      for (let i = 0; i < B.length; i += 3) {
        let x = B[i] - c[0], y = B[i + 1] - c[1], z = B[i + 2] - c[2];
        if (ax === 0) { const y1 = y * cs - z * sn; z = y * sn + z * cs; y = y1; }
        else if (ax === 1) { const x1 = x * cs + z * sn; z = -x * sn + z * cs; x = x1; }
        else { const x1 = x * cs - y * sn; y = x * sn + y * cs; x = x1; }
        P[i] = x + c[0]; P[i + 1] = y + c[1]; P[i + 2] = z + c[2];
      }
    }
  }

  /* ---------- light ---------- */
  const SPR = new Map();
  function sprite(c) {
    const k = c.join(); if (SPR.has(k)) return SPR.get(k);
    const s = document.createElement("canvas"); s.width = s.height = 64;
    const g = s.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.12, rgba(c, .95)); gr.addColorStop(.34, rgba(c, .3)); gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); SPR.set(k, s); return s;
  }
  function glow(x, y, r, a = 1, c = C.main) { if (a <= .01 || r <= .5) return; ctx.globalAlpha = Math.min(1, a); ctx.drawImage(sprite(c), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; }
  function halo(x, y, r, a, c) { if (a <= .005 || r <= 1) return; const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(c, a)); g.addColorStop(1, rgba(c, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
  function glow3(P, a, c, w = 1, wide = true) {
    if (a <= .01) return;
    ctx.lineCap = ctx.lineJoin = "round";
    if (wide) { ctx.strokeStyle = rgba(c, .085 * a); ctx.lineWidth = 8 * w * LW; ctx.stroke(P); }
    ctx.strokeStyle = rgba(c, .5 * a); ctx.lineWidth = 2.4 * w * LW; ctx.stroke(P);
    ctx.strokeStyle = rgba(tint(c), Math.min(1, .92 * a)); ctx.lineWidth = .95 * w * LW; ctx.stroke(P);
  }
  function boltPts(x1, y1, x2, y2, disp, levels = 5) {
    let pts = [[x1, y1], [x2, y2]], d = disp;
    for (let l = 0; l < levels; l++) {
      const out = [pts[0]];
      for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay) || 1, o = (rand() - .5) * d; out.push([(ax + bx) / 2 - (by - ay) / L * o, (ay + by) / 2 + (bx - ax) / L * o], pts[i]); }
      pts = out; d /= 2;
    }
    return pts;
  }
  function drawBolt(pts, a = 1, c = C.ice, w = 1, branches = 2) {
    const P = new Path2D(); P.moveTo(pts[0][0], pts[0][1]); for (const p of pts) P.lineTo(p[0], p[1]);
    for (let b = 0; b < branches && pts.length > 12; b++) {
      if (rand() < .4) continue;
      const i = 3 + Math.floor(rand() * (pts.length - 9)), [x, y] = pts[i], [nx, ny] = pts[i + 5], ang = Math.atan2(ny - y, nx - x) + (rand() - .5) * 1.8, L = Math.hypot(nx - x, ny - y) * (1.2 + rand() * 2);
      const bp = boltPts(x, y, x + Math.cos(ang) * L, y + Math.sin(ang) * L, L * .45, 3); P.moveTo(x, y); for (const p of bp) P.lineTo(p[0], p[1]);
    }
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = rgba(c, .1 * a); ctx.lineWidth = 12 * w * LW; ctx.stroke(P);
    glow3(P, a, c, w);
  }
  function arcBolt(x1, y1, x2, y2, lift, jit, a = 1, c = C.ice, w = 1) {
    const cx = (x1 + x2) / 2, cy = Math.min(y1, y2) - lift, N = 30, pts = [];
    for (let i = 0; i <= N; i++) { const t = i / N, u = 1 - t, e = Math.sin(Math.PI * t); pts.push([u * u * x1 + 2 * u * t * cx + t * t * x2 + (rand() - .5) * jit * e, u * u * y1 + 2 * u * t * cy + t * t * y2 + (rand() - .5) * jit * e]); }
    drawBolt(pts, a, c, w);
  }

  /* ---------- drawing a model: rotate, project, bend around the pointer, then batch by colour and depth ---------- */
  const BINA = [1, .7, .38];
  function drawModel(m, X, Y, yaw, pitchAdd, alpha, sec, fx) {
    if (m.up) m.up(m, sec);
    applyRots(m, sec);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), pt = m.pitch + pitchAdd, cp = Math.cos(pt), sp = Math.sin(pt), S = m.S * SCALE * K, R = m.R, oy = m.oy, ptr = fx.ptr, WR = 155 * K, WP = 40 * K, clip = fx.clip;
    const bb = [1e9, 1e9, -1e9, -1e9], out = [0, 0, 0];
    const proj = (x, y, z) => {
      y -= oy; const xa = x * cy + z * sy, za = -x * sy + z * cy, yb = y * cp - za * sp, zb = y * sp + za * cp, k = FOC / (FOC - zb * S);
      let px = X + xa * S * k, py = Y - yb * S * k;
      if (ptr) { const dx = px - ptr[0], dy = py - ptr[1], d2 = dx * dx + dy * dy; if (d2 < WR * WR) { const d = Math.sqrt(d2) || 1, f = (1 - d / WR) ** 2 * WP; px += dx / d * f; py += dy / d * f; } }
      out[0] = px; out[1] = py; out[2] = zb / R; return out;
    };
    const paths = new Map(), verts = fx.verts;
    for (const q of m.polys) {
      const p = q.p, n = q.n;
      if (!q.sx) { q.sx = new Float32Array(n); q.sy = new Float32Array(n); q.sz = new Float32Array(n); }
      for (let i = 0; i < n; i++) {
        proj(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); q.sx[i] = out[0]; q.sy[i] = out[1]; q.sz[i] = out[2];
        if (out[0] < bb[0]) bb[0] = out[0]; if (out[0] > bb[2]) bb[2] = out[0]; if (out[1] < bb[1]) bb[1] = out[1]; if (out[1] > bb[3]) bb[3] = out[1];
        if (verts.length < 1400 && (i & 3) === 0 && out[1] > clip) verts.push([out[0], out[1]]);
      }
      if (q.fill) { const F = new Path2D(); F.moveTo(q.sx[0], q.sy[0]); for (let i = 1; i < n; i++) F.lineTo(q.sx[i], q.sy[i]); ctx.fillStyle = rgba(m.c[q.c], q.fill * alpha * (m.ca[q.c] ?? 1)); ctx.fill(F); }
      let last = -1, P = null;
      for (let i = 0; i < n - 1; i++) {
        const zm = (q.sz[i] + q.sz[i + 1]) / 2, bin = zm > .2 ? 0 : zm > -.25 ? 1 : 2, key = ((q.c * 3 + bin) << 1) + (q.w > 1.2 ? 1 : 0);
        if (bin !== last) { P = paths.get(key); if (!P) paths.set(key, P = new Path2D()); P.moveTo(q.sx[i], q.sy[i]); last = bin; }
        P.lineTo(q.sx[i + 1], q.sy[i + 1]);
      }
    }
    for (const [key, P] of paths) { const w = key & 1, k = key >> 1, bin = k % 3, ci = (k - bin) / 3; const ca = m.ca[ci] ?? 1; glow3(P, alpha * BINA[bin] * ca, m.c[ci], w ? 1.7 : 1, bin < 2 && ca >= .6); }
    for (const q of m.polys) {
      const pl = q.pulse; if (!pl) continue;
      for (let j = 0; j < (pl.n || 1); j++) {
        const tc = (((sec / pl.cyc + (pl.off || 0) + j / (pl.n || 1)) % 1) + 1) % 1, loc = (tc - (pl.t0 || 0)) / (pl.d || 1);
        if (loc < 0 || loc > 1) continue;
        const f = loc * (q.n - 1), i = Math.min(q.n - 2, Math.floor(f)), t = f - i, x = lerp(q.sx[i], q.sx[i + 1], t), y = lerp(q.sy[i], q.sy[i + 1], t), z = lerp(q.sz[i], q.sz[i + 1], t), a = alpha * (z > .2 ? 1 : z > -.25 ? .75 : .45);
        glow(x, y, 14 * K, .75 * a, m.c[q.c]); glow(x, y, 4.5 * K, a, C.white);
      }
    }
    for (const d of m.dots) {
      proj(d.p[0], d.p[1], d.p[2]); const z = out[2], k = FOC / (FOC - z * R * S) * K, a = alpha * (z > .2 ? 1 : z > -.25 ? .7 : .35);
      let boost = 0; if (d.fl) { const tc = ((sec / d.fl.cyc + (d.fl.off || 0)) % 1 + 1) % 1, e = tc - d.fl.at; boost = Math.exp(-((e / .04) ** 2)) + Math.exp(-(((e + 1) / .04) ** 2)); }
      glow(out[0], out[1], d.r * k * (1.6 + boost * 1.6), a * (.55 + .45 * boost), m.c[d.c]); glow(out[0], out[1], d.r * .5 * k, a, C.white);
      if (verts.length < 1400 && out[1] > clip) verts.push([out[0], out[1]]);
    }
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const t of m.texts) {
      const o = proj(t.o[0], t.o[1], t.o[2]), x0 = o[0], y0 = o[1], z = o[2];
      proj(t.o[0] + t.ux[0] * t.h, t.o[1] + t.ux[1] * t.h, t.o[2] + t.ux[2] * t.h); const ax = (out[0] - x0) / 100, ay = (out[1] - y0) / 100;
      proj(t.o[0] + t.uy[0] * t.h, t.o[1] + t.uy[1] * t.h, t.o[2] + t.uy[2] * t.h); const bx = (out[0] - x0) / 100, by = (out[1] - y0) / 100;
      const a = alpha * (z > .2 ? 1 : z > -.25 ? .75 : .4);
      ctx.save(); ctx.transform(ax, ay, bx, by, x0, y0); ctx.font = `${t.w} 100px ${t.f}, sans-serif`;
      ctx.shadowColor = rgba(m.c[t.c], a); ctx.shadowBlur = 14; ctx.fillStyle = rgba(m.c[t.c], .6 * a); ctx.fillText(t.t, 0, 0);
      ctx.shadowBlur = 0; ctx.fillStyle = rgba(tint(m.c[t.c]), .95 * a); ctx.fillText(t.t, 0, 0); ctx.restore();
    }
    return bb;
  }
  // How far a model can reach above, below and beside its centre (px at K = 1), whichever way it turns
  function extent(m) {
    const S = m.S * SCALE, cp = Math.cos(m.pitch), sp = Math.sin(m.pitch), e = { t: 0, b: 0, w: 0 };
    const add = (x, y, z) => {
      y -= m.oy; const r = Math.hypot(x, z);
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * TAU, xa = r * Math.cos(a), za = r * Math.sin(a), yb = y * cp - za * sp, zb = y * sp + za * cp, k = FOC / (FOC - zb * S);
        e.t = Math.max(e.t, yb * S * k); e.b = Math.max(e.b, -yb * S * k); e.w = Math.max(e.w, Math.abs(xa) * S * k);
      }
    };
    for (const sec of [0, 1.745, 3.49, 5.236]) { // a few moments, so parts that move (breathing layers, confetti) are counted too
      if (m.up) m.up(m, sec); applyRots(m, sec);
      for (const q of [...m.polys, ...m.dots]) for (let i = 0; i < q.p.length; i += 3) add(q.p[i], q.p[i + 1], q.p[i + 2]);
    }
    for (const t of m.texts) add(...t.o);
    return e;
  }

  /* ---------- the models ---------- */
  function mBulb() { // the idea: a lightbulb with an infinity filament
    const m = new M({ S: 128, pitch: .16, R: 1.1, oy: -.02, c: [C.ice, C.main, C.gold, C.gold], ca: [.8, 1, 1, .45] });
    const prof = [[.3, -.56], [.31, -.52], [.36, -.42], [.44, -.3]];
    for (let a = -50; a <= 90; a += 10) { const t = a * Math.PI / 180; prof.push([.72 * Math.cos(t), .35 + .72 * Math.sin(t)]); }
    m.revolve(prof, 18, { c: 0 });
    m.fn((t) => [.31 * Math.sin(t * 4 * TAU), -.58 - t * .38, .31 * Math.cos(t * 4 * TAU)], 200, { c: 1 });
    m.ring([0, -.58, 0], .31, X3, Z3, 40, { c: 1 }); m.ring([0, -.96, 0], .31, X3, Z3, 40, { c: 1 }); m.ring([0, -1.03, 0], .2, X3, Z3, 30, { c: 1 }); m.ring([0, -1.09, 0], .08, X3, Z3, 20, { c: 1 });
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; m.seg([.31 * Math.sin(a), -.96, .31 * Math.cos(a)], [.2 * Math.sin(a), -1.03, .2 * Math.cos(a)], { c: 1 }); }
    for (const s of [-1, 1]) m.line([[s * .1, -.52, 0], [s * .12, -.1, 0], [s * .24, .33, 0]], { c: 1 });
    m.fn((t) => { const a = t * TAU, d = 1 + Math.sin(a) ** 2; return [.26 * Math.cos(a) / d + .015 * Math.cos(t * 260), .35 + .26 * Math.sin(a) * Math.cos(a) / d, .015 * Math.sin(t * 260)]; }, 520, { c: 2, w: 1.7, pulse: { cyc: 1.6, n: 2 } });
    m.dot([0, .35, 0], { r: 30, c: 2, fl: { cyc: 2.4, at: .5 } });
    for (let k = 0; k < 14; k++) { const a = k / 14 * TAU, L = k % 2 ? .1 : .18; m.seg([.84 * Math.cos(a), .35 + .84 * Math.sin(a), 0], [(.84 + L) * Math.cos(a), .35 + (.84 + L) * Math.sin(a), 0], { c: 3, w: 1.5 }); }
    return m;
  }
  function gear3(m, cx, cy, r, n, th, c, sp, ph) {
    const rot = { ax: 2, c: [cx, cy, 0], sp, ph }, N = n * 4, prof = (z) => { const pts = []; for (let k = 0; k <= N; k++) { const a = (k - .5) / N * TAU, rr = (k % 4 === 1 || k % 4 === 2) ? r : r * .82; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, z]); } return pts; };
    m.line(prof(th / 2), { c, rot, w: 1.5 }); m.line(prof(-th / 2), { c, rot });
    for (let k = 0; k < n; k++) { const a = (4 * k + 1) / N * TAU; m.seg([cx + Math.cos(a) * r, cy + Math.sin(a) * r, th / 2], [cx + Math.cos(a) * r, cy + Math.sin(a) * r, -th / 2], { c, rot }); }
    for (const z of [th / 2, -th / 2]) { m.ring([cx, cy, z], r * .26, X3, Y3, 30, { c, rot }); m.ring([cx, cy, z], r * .64, X3, Y3, 60, { c, rot }); }
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; m.seg([cx + Math.cos(a) * r * .26, cy + Math.sin(a) * r * .26, th / 2], [cx + Math.cos(a) * r * .64, cy + Math.sin(a) * r * .64, th / 2], { c, rot }); const b = a + Math.PI / 5; m.ring([cx + Math.cos(b) * r * .45, cy + Math.sin(b) * r * .45, th / 2], r * .1, X3, Y3, 18, { c, rot }); }
    m.seg([cx, cy, .3], [cx, cy, -.3], { c: 3 });
  }
  function mGears() { // three meshing gears that turn the idea into work
    const m = new M({ S: 128, pitch: .12, R: 1.2, c: [C.main, C.cyan, C.violet, C.ice, C.gold], ca: [1, 1, 1, 1, 1] }), dx = -.14;
    gear3(m, dx, .75, .62, 14, .18, 0, .5, 0); gear3(m, dx + .455, -.107, .42, 10, .18, 1, -.7, .2); gear3(m, dx + .027, -.848, .5, 12, .18, 2, .583, .1);
    for (const [x, y] of [[dx + .26, .27], [dx + .25, -.52]]) m.dot([x, y, .1], { r: 7, c: 4, fl: { cyc: .7, at: .3 } });
    return m;
  }
  function mDocs() { // a fanned stack of PDF pages under a magnifier
    const m = new M({ S: 126, pitch: .18, R: 1.1, oy: -.05, c: [C.main, C.ice, C.pink, C.gold, C.cyan], ca: [1, .55, 1, 1, 1] }), r = rng(11);
    const W = .95, H = 1.3, f = .2;
    for (let i = 0; i < 4; i++) {
      const a = (i - 1.5) * -.16, u = [Math.cos(a), 0, -Math.sin(a)], o = [(i - 1.5) * .14, (i - 1.5) * -.05, (i - 1.5) * .2], P = (x, y) => ax3(o, u, Y3, x, y), front = i === 3;
      m.loop([P(-W / 2, -H / 2), P(W / 2, -H / 2), P(W / 2, H / 2 - f), P(W / 2 - f, H / 2), P(-W / 2, H / 2)], { c: 0, fill: front ? .08 : .04, w: front ? 1.5 : 1 });
      m.line([P(W / 2 - f, H / 2), P(W / 2 - f, H / 2 - f), P(W / 2, H / 2 - f)], { c: 0 });
      if (!front) continue;
      m.seg(P(-W / 2 + .1, H / 2 - .14), P(.12, H / 2 - .14), { c: 0, w: 1.8 });
      for (let k = 0; k < 6; k++) { const y = H / 2 - .32 - k * .1, L = (W - .2) * (.55 + r() * .4); m.seg(P(-W / 2 + .1, y), P(-W / 2 + .1 + L, y), { c: k === 3 ? 2 : 1, w: k === 3 ? 1.6 : 1 }); }
      m.rect(P(-.05, .03), u, Y3, .8, .085, { c: 2, fill: .12 }); m.rect(P(-W / 2 + .26, -H / 2 + .16), u, Y3, .3, .16, { c: 2, fill: .12 }); m.text("PDF", P(-W / 2 + .26, -H / 2 + .16), u, DN, .1, { c: 2 });
      for (let k = 0; k < 4; k++) { const x = .08 + k * .09, h = .08 + [.1, .2, .14, .26][k]; m.rect(P(x, -H / 2 + .1 + h / 2), u, Y3, .055, h, { c: 4, fill: .15 }); }
    }
    const L = [.32, -.12, .6]; m.ring(L, .36, X3, Y3, 64, { c: 3, w: 1.6 }); m.ring(L, .31, X3, Y3, 64, { c: 3 }); m.ring(L, .3, X3, Y3, 60, { c: 3, fill: .05 });
    const hd = [Math.cos(-.8), Math.sin(-.8), 0], nd = [-hd[1], hd[0], 0], h0 = ax3(L, hd, nd, .36, 0);
    for (const s of [-1, 1]) m.seg(ax3(h0, hd, nd, 0, s * .05), ax3(h0, hd, nd, .62, s * .06), { c: 3, w: 1.6 });
    m.seg(ax3(h0, hd, nd, .62, -.06), ax3(h0, hd, nd, .62, .06), { c: 3, w: 1.6 });
    for (let k = 0; k < 3; k++) m.seg([L[0] - .2, L[1] + .1 - k * .1, L[2] + .01], [L[0] + .2 - k * .06, L[1] + .1 - k * .1, L[2] + .01], { c: 2, w: 1.7 });
    m.arc(L, .26, X3, Y3, 2, 2.8, 10, { c: 1 });
    const scan = m.seg([L[0] - .28, L[1], L[2] + .02], [L[0] + .28, L[1], L[2] + .02], { c: 4, dyn: true });
    m.up = (m, sec) => { const y = Math.sin(sec * 2.2) * .24, x = Math.sqrt(Math.max(0, .29 ** 2 - y * y)); scan.p.set([L[0] - x, L[1] + y, L[2] + .02, L[0] + x, L[1] + y, L[2] + .02]); };
    return m;
  }
  function mVec() { // the vector space where the answer is found: clusters, the question and its top 5 neighbours
    const m = new M({ S: 84, pitch: .38, R: 1.6, c: [C.main, C.cyan, C.violet, C.pink, C.gold, C.ice], ca: [.4, 1, 1, 1, 1, 1] }), r = rng(21), g = () => (r() + r() + r() - 1.5) * .16;
    for (let i = 0; i <= 6; i++) { const t = -1 + i / 3; m.seg([t, -1, -1], [t, -1, 1], { c: 0 }); m.seg([-1, -1, t], [1, -1, t], { c: 0 }); m.seg([t, -1, -1], [t, 1, -1], { c: 0 }); m.seg([-1, t, -1], [1, t, -1], { c: 0 }); m.seg([-1, t, -1], [-1, t, 1], { c: 0 }); m.seg([-1, -1, t], [-1, 1, t], { c: 0 }); }
    for (const [e, a, b] of [[[1.25, -1, -1], [1.13, -.94, -1], [1.13, -1.06, -1]], [[-1, 1.25, -1], [-.94, 1.13, -1], [-1.06, 1.13, -1]], [[-1, -1, 1.25], [-1, -.94, 1.13], [-1, -1.06, 1.13]]]) { m.seg([-1, -1, -1], e, { c: 5, w: 1.6 }); m.line([a, e, b], { c: 5, w: 1.6 }); }
    const KL = [[[-.35, .45, -.25], 2, "capitolul 1"], [[.45, -.2, .35], 1, "capitolul 2"], [[-.45, -.45, .5], 3, "anexa"]], pts = [];
    for (const [c, ci, label] of KL) { for (let i = 0; i < 24; i++) { const p = [c[0] + g(), c[1] + g(), c[2] + g()]; m.dot(p, { r: 3.6, c: ci }); if (ci === 1) pts.push(p); } m.text(label, [c[0], c[1] + .36, c[2]], X3, DN, .1, { c: ci, f: "JetBrains Mono", w: 700 }); }
    const q = [.62, .18, .55]; m.seg([-1, -1, -1], q, { c: 4, w: 1.6, pulse: { cyc: 2.4 } }); m.dot(q, { r: 9, c: 4, fl: { cyc: 1.6, at: .1 } });
    m.ring(q, .1, X3, Y3, 24, { c: 4, rot: { ax: 1, c: q, sp: 1.4 } }); m.ring(q, .15, X3, Z3, 28, { c: 4, rot: { ax: 0, c: q, sp: 1 } });
    pts.sort((a, b) => Math.hypot(a[0] - q[0], a[1] - q[1], a[2] - q[2]) - Math.hypot(b[0] - q[0], b[1] - q[1], b[2] - q[2]));
    pts.slice(0, 5).forEach((p, i) => m.seg(p, q, { c: 4, pulse: { cyc: 1.4, off: i * .2 } }));
    m.text("întrebarea ta", [q[0], q[1] + .28, q[2]], X3, DN, .11, { c: 4, w: 700 }); m.text("top 5", [q[0] - .1, q[1] - .24, q[2]], X3, DN, .09, { c: 4, f: "JetBrains Mono", w: 700 });
    return m;
  }
  function mChip() { // an AI processor on its board, data running along the traces
    const m = new M({ S: 100, pitch: .62, R: 1.5, oy: -.05, c: [C.main, C.cyan, C.ice, C.gold, C.violet], ca: [.6, 1, 1, 1, 1] }), r = rng(13);
    m.rrect([0, -.12, 0], X3, Z3, 2.2, 2.2, .12, { c: 0, fill: .04 });
    for (let s = 0; s < 4; s++) {
      const R = (p) => rotY(p, s * Math.PI / 2);
      for (let i = 0; i < 7; i++) {
        const o = (i - 3) * .11, sh = (i - 3) * .07, z1 = .68 + Math.abs(i - 3) * .03, pts = [[o, -.12, .54], [o, -.12, z1], [o + sh, -.12, z1 + Math.abs(sh)], [o + sh, -.12, 1.0]];
        m.line(pts.map(R), { c: 1, pulse: { cyc: 1.6 + (i % 3) * .5, off: r() } }); m.ring(R([o + sh, -.12, 1.04]), .035, X3, Z3, 14, { c: 3 });
      }
      for (let k = 0; k < 9; k++) { const p = (k - 4) * .1; m.line([[p, -.02, .5], [p, -.02, .56], [p, -.12, .6]].map(R), { c: 2 }); }
    }
    m.box([-.5, -.12, -.5], [.5, -.02, .5], { c: 0 });
    m.rrect([0, -.015, 0], X3, Z3, .64, .64, .05, { c: 2, w: 1.6, fill: .08 });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (!((i === 1 || i === 2) && (j === 1 || j === 2))) m.rect([-.21 + i * .14, -.012, -.21 + j * .14], X3, Z3, .1, .1, { c: 4, fill: .12 });
    m.text("AI", [0, -.01, 0], X3, Z3, .2, { c: 2 });
    m.dot([0, .02, 0], { r: 16, c: 1, fl: { cyc: 2, at: .5 } });
    return m;
  }
  function mStack() { // the same chip pulled apart layer by layer, gently breathing, with its fan on top
    const m = new M({ S: 100, pitch: .4, R: 1.7, oy: .1, c: [C.main, C.cyan, C.ice, C.gold, C.violet, C.pink], ca: [1, 1, 1, 1, .7, 1] }), Ly = [-1.5, -.85, -.2, .42, 1.02, 1.72];
    const tag = (L, fn, fan) => { const a = m.polys.length, d = m.dots.length; fn(); for (const q of m.polys.slice(a)) { q.tag = L; q.fan = fan; q.p = new Float32Array(q.b); } for (const q of m.dots.slice(d)) { q.tag = L; q.p = new Float32Array(q.b); } };
    tag(0, () => { m.rrect([0, Ly[0], 0], X3, Z3, 1.5, 1.5, .08, { c: 0, fill: .05 }); for (let i = 0; i < 6; i++) { const z = -.5 + i * .2; m.line([[-.7, Ly[0], z], [-.3, Ly[0], z], [-.2, Ly[0], z + .1], [.2, Ly[0], z + .1]], { c: 1, pulse: { cyc: 1.8, off: i * .17 } }); } });
    tag(1, () => { m.rect([0, Ly[1], 0], X3, Z3, 1.1, 1.1, { c: 1 }); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) m.dot([-.4 + i * .16, Ly[1], -.4 + j * .16], { r: 2.2, c: 2 }); });
    tag(2, () => { m.rect([0, Ly[2], 0], X3, Z3, .8, .8, { c: 2, w: 1.6, fill: .07 }); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) m.rect([-.27 + i * .18, Ly[2], -.27 + j * .18], X3, Z3, .13, .13, { c: 4, fill: .14 }); m.text("AI", [0, Ly[2] + .01, 0], X3, Z3, .16, { c: 2 }); });
    tag(3, () => { m.rrect([0, Ly[3], 0], X3, Z3, 1.05, 1.05, .12, { c: 3, w: 1.6, fill: .05 }); m.text("LUMEN", [0, Ly[3] + .01, 0], X3, Z3, .14, { c: 3 }); });
    tag(4, () => { m.rect([0, Ly[4], 0], X3, Z3, 1.1, 1.1, { c: 0 }); for (let i = 0; i < 9; i++) m.rect([0, Ly[4] + .19, -.48 + i * .12], X3, Y3, 1.0, .38, { c: 0 }); });
    tag(5, () => { m.ring([0, Ly[5], 0], .56, X3, Z3, 72, { c: 5, w: 1.6 }); m.ring([0, Ly[5], 0], .15, X3, Z3, 30, { c: 5 }); for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; m.fn((t) => { const rr = .15 + t * .38, b = a + t * .9; return [rr * Math.sin(b), Ly[5], rr * Math.cos(b)]; }, 14, { c: 5 }); } }, true);
    for (let L = 0; L < 5; L++) tag(L + .5, () => { for (const [x, z] of [[-.6, -.6], [.6, -.6], [.6, .6], [-.6, .6]]) for (let k = 0; k < 4; k++) { const y0 = Ly[L] + .08, y1 = Ly[L + 1] - .08, a = y0 + (y1 - y0) * k / 4; m.seg([x, a, z], [x, a + (y1 - y0) / 8, z], { c: 4 }); } });
    m.up = (m, sec) => {
      const br = Math.sin(sec * .9) * .1, fa = sec * 3, cs = Math.cos(fa), sn = Math.sin(fa);
      for (const q of [...m.polys, ...m.dots]) {
        if (q.tag == null) continue; const off = (q.tag - 2.5) * br, B = q.b, P = q.p;
        for (let i = 0; i < B.length; i += 3) { let x = B[i], z = B[i + 2]; if (q.fan) { const x1 = x * cs + z * sn; z = -x * sn + z * cs; x = x1; } P[i] = x; P[i + 1] = B[i + 1] + off; P[i + 2] = z; }
      }
    };
    return m;
  }
  function mDNA() { // a slowly turning DNA helix
    const m = new M({ S: 98, pitch: .12, R: .9, spin: 1, ws: .55, c: [C.cyan, C.violet, C.pink, C.ice, C.mint, C.gold], ca: [1, 1, 1, 1, 1, 1] });
    const H = 1.85, r = .55, KH = 2.1 * TAU / (2 * H), off = Math.PI * .78, A = (y, o, rr = r) => [rr * Math.cos(y * KH + o), y, rr * Math.sin(y * KH + o)];
    for (const [o, c] of [[0, 0], [off, 1]]) { m.fn((t) => A(-H + t * 2 * H, o), 170, { c, w: 1.6, pulse: { cyc: 2.6, off: o, n: 2 } }); m.fn((t) => A(-H + t * 2 * H, o, r * .84), 170, { c }); }
    let n = 0;
    for (let y = -H + .08; y < H; y += .16, n++) { const a = A(y, 0), b = A(y, off), mid = [(a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2], pr = n % 4; m.seg(a, mid, { c: [2, 4, 5, 3][pr], w: 1.5 }); m.seg(mid, b, { c: [4, 2, 3, 5][pr], w: 1.5 }); m.dot(a, { r: 3.6, c: 3 }); m.dot(b, { r: 3.6, c: 3 }); }
    return m;
  }
  function mAtom() { // an atom: nucleus and three electrons with short trails
    const m = new M({ S: 108, pitch: .2, R: 1.3, c: [C.cyan, C.violet, C.pink, C.ice, C.gold, C.main], ca: [1, 1, 1, 1, 1, .4] }), r = rng(8);
    for (let i = 0; i < 13; i++) { const p = [(r() - .5) * .46, (r() - .5) * .46, (r() - .5) * .46], c = i % 2 ? 2 : 1; m.ring(p, .13, X3, Y3, 22, { c }); m.ring(p, .13, X3, Z3, 22, { c }); }
    m.dot([0, 0, 0], { r: 18, c: 4, fl: { cyc: 1.8, at: .5 } });
    const orb = [0, 1, 2].map((i) => { const a = i * Math.PI / 3, u = [Math.cos(a), Math.sin(a), 0], v = [-Math.sin(a) * .3, Math.cos(a) * .3, .954]; m.ring([0, 0, 0], 1.0, u, v, 120, { c: 0, w: 1.4 }); m.ring([0, 0, 0], .95, u, v, 120, { c: 5 }); return { u, v, e: m.dot([0, 0, 0], { r: 8, c: 3, dyn: true }), t: m.line(Array.from({ length: 16 }, () => [0, 0, 0]), { c: 3, dyn: true, w: 1.7 }), sp: 1.3 + i * .35, ph: i * 2.1 }; });
    m.up = (m, sec) => { for (const o of orb) { const t = sec * o.sp + o.ph; o.e.p.set(ax3([0, 0, 0], o.u, o.v, Math.cos(t), Math.sin(t))); for (let k = 0; k < 16; k++) { const a = t - (15 - k) * .05; o.t.p.set(ax3([0, 0, 0], o.u, o.v, Math.cos(a), Math.sin(a)), k * 3); } } };
    return m;
  }
  function mRobot() { // the assistant: a robot bust that talks
    const m = new M({ S: 118, pitch: .14, R: 1.3, oy: .33, c: [C.main, C.cyan, C.ice, C.violet], ca: [.85, 1, 1, 1] });
    const sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e), E = .46, A = .76, B = .62, D = .7, hy = .62;
    const S3 = (u, v) => [A * sp(Math.cos(u), E) * sp(Math.sin(v), E), hy + B * sp(Math.sin(u), E), D * sp(Math.cos(u), E) * sp(Math.cos(v), E)];
    for (let i = 1; i < 10; i++) { const u = -Math.PI / 2 + i / 10 * Math.PI; m.fn((t) => S3(u, t * TAU), 96, { c: 0 }); }
    for (let k = 0; k < 16; k++) { const v = k / 16 * TAU; m.fn((t) => S3(-Math.PI / 2 + t * Math.PI, v), 40, { c: 0 }); }
    const vis = (u, v) => { const p = S3(u, v); return [p[0] * 1.05, p[1], p[2] * 1.05]; };
    for (const u of [-.28, .28]) m.fn((t) => vis(u, -1 + t * 2), 40, { c: 1, w: 1.6 });
    for (const v of [-1, 1]) m.fn((t) => vis(-.28 + t * .56, v), 10, { c: 1, w: 1.6 });
    for (const s of [-1, 1]) { const e = vis(0, s * .42); m.dot(e, { r: 9, c: 2, fl: { cyc: 4, at: .5 } }); m.ring(e, .09, X3, Y3, 24, { c: 2 }); }
    const bars = []; for (let i = 0; i < 9; i++) { const x = -.32 + i * .08; bars.push(m.seg([x, .06, .7], [x, .14, .7], { c: 1, dyn: true, w: 1.6 })); }
    for (const s of [-1, 1]) { for (const rr of [.24, .16, .08]) m.ring([s * .82, hy, 0], rr, Y3, Z3, 32, { c: 1 }); m.ring([s * .93, hy, 0], .2, Y3, Z3, 32, { c: 0 }); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; m.seg([s * .82, hy + .2 * Math.cos(a), .2 * Math.sin(a)], [s * .93, hy + .2 * Math.cos(a), .2 * Math.sin(a)], { c: 0 }); } }
    m.seg([0, hy + B, 0], [0, hy + B + .34, 0], { c: 1 }); m.ring([0, hy + B + .4, 0], .06, X3, Y3, 20, { c: 2 }); m.ring([0, hy + B + .4, 0], .06, Z3, Y3, 20, { c: 2 }); m.dot([0, hy + B + .4, 0], { r: 7, c: 2, fl: { cyc: 1.2, at: .2 } });
    for (const y of [-.04, -.14, -.24]) m.ring([0, y, 0], .26, X3, Z3, 40, { c: 0 });
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; m.seg([.26 * Math.sin(a), 0, .26 * Math.cos(a)], [.26 * Math.sin(a), -.28, .26 * Math.cos(a)], { c: 0 }); }
    const rows = [[-.3, .42, .34], [-.38, .82, .48], [-.55, 1.0, .55], [-.78, 1.02, .56], [-1.0, .92, .52]];
    for (const [y, rx, rz] of rows) m.fn((t) => [rx * Math.sin(t * TAU), y, rz * Math.cos(t * TAU)], 90, { c: 3 });
    for (let k = 0; k < 14; k++) { const a = k / 14 * TAU; m.line(rows.map(([y, rx, rz]) => [rx * Math.sin(a), y, rz * Math.cos(a)]), { c: 3 }); }
    m.ring([0, -.7, .58], .19, X3, Y3, 40, { c: 1, w: 1.6 }); m.text("AI", [0, -.7, .59], X3, DN, .18, { c: 2 });
    m.up = (m, sec) => { const k = .5 + .5 * Math.sin(sec * 1.7); bars.forEach((q, i) => { const h = .025 + .075 * Math.abs(Math.sin(sec * 7 + i * 1.3)) * k; q.p[1] = .1 - h; q.p[4] = .1 + h; }); };
    return m;
  }
  function mBrain() { // a brain in sagittal slices, with neurons that flash
    const m = new M({ S: 122, pitch: .25, R: 1.15, oy: .02, c: [C.violet, C.pink, C.cyan, C.ice], ca: [1, 1, .42, 1] }), r = rng(3);
    const outline = (t, k, h) => {
      const s = Math.sin(t), c = Math.cos(t); let x = 1.02 * c, y = s * (s > 0 ? .78 : .5);
      y -= .15 * Math.exp(-(((t - 5.15) / .42) ** 2)); y += .12 * Math.exp(-(((t - 3.95) / .28) ** 2));
      const f = 1 + .038 * Math.sin(13 * t + k * 1.7 + h * 2) + .022 * Math.sin(27 * t + k * 2.3); return [x * f, .06 + y * f];
    };
    for (const h of [-1, 1]) for (let k = 0; k < 9; k++) {
      const z = h * (.05 + k * .072), zz = Math.abs(z) / .7, sc = Math.pow(1 - zz * zz, .55);
      m.fn((u) => { const [x, y] = outline(u * TAU, k, h); return [x * sc, y * sc + (1 - sc) * .1, z]; }, 150, { c: k % 3 === 2 ? 1 : 0, pulse: k % 2 ? { cyc: 2.4 + r(), off: r(), n: 2 } : null });
    }
    for (let x = -.75; x <= .76; x += .25) { const H = .78 * Math.sqrt(Math.max(0, 1 - (x / 1.02) ** 2)); m.fn((u) => { const z = (u - .5) * 1.36, e = Math.sqrt(Math.max(0, 1 - (z / .7) ** 2)); return [x, .06 + H * Math.pow(e, .7) * (1 - .14 * Math.exp(-((z / .05) ** 2))), z]; }, 60, { c: 2 }); }
    for (let j = 0; j <= 8; j++) { const t = j / 8, y = -.5 + (t - .5) * .36, e = Math.sqrt(Math.max(.05, 1 - ((t - .5) * 2) ** 2)); m.fn((u) => { const a = u * TAU; return [-.6 + .34 * e * Math.cos(a), y + .012 * Math.sin(a * 22), .5 * e * Math.sin(a)]; }, 80, { c: 1 }); }
    for (const [dx, dz] of [[-.07, 0], [.07, 0], [0, -.07], [0, .07]]) m.fn((u) => [-.3 + dx - .1 * u, -.38 - .62 * u, dz], 12, { c: 0 });
    for (let i = 0; i < 4; i++) m.ring([-.3 - .1 * i / 3, -.45 - .17 * i, 0], .08, X3, Z3, 20, { c: 0 });
    for (let i = 0; i < 28;) { const p = [(r() - .5) * 1.7, .1 + (r() - .5) * 1.1, (r() - .5) * 1.2]; if ((p[0] / .85) ** 2 + ((p[1] - .1) / .55) ** 2 + (p[2] / .58) ** 2 > 1) continue; m.dot(p, { r: 3, c: 3, fl: { cyc: 1.6 + r() * 2.4, at: r() } }); i++; }
    m.face = Math.PI; // it stands on the right, so it looks towards the welcome text
    return m;
  }
  const LAND = [[-100, 48, 26, 14, -15], [-112, 62, 24, 9, 0], [-150, 63, 13, 6, 0], [-82, 34, 9, 10, 25], [-90, 70, 22, 6, 0], [-75, 58, 8, 8, 0], [-98, 22, 10, 6, -35], [-85, 12, 6, 4, -40], [-42, 72, 11, 9, 0], [-60, -10, 15, 16, 15], [-66, -32, 8, 14, 10], [-50, -3, 12, 7, 0], [-70, 5, 8, 6, 0], [12, 50, 14, 7, 0], [22, 62, 7, 8, 25], [-4, 40, 5, 4, 0], [-2, 53, 2.5, 4, 0], [30, 50, 12, 7, 0], [15, 8, 22, 13, 0], [22, -14, 13, 15, 10], [-5, 14, 12, 7, 0], [42, 8, 6, 5, 0], [47, -19, 2, 6, 10], [90, 52, 42, 13, 0], [105, 66, 38, 8, 0], [78, 22, 9, 10, -10], [108, 30, 14, 12, 0], [104, 14, 5, 7, 0], [46, 26, 11, 8, 20], [138, 37, 3, 7, 35], [62, 42, 14, 7, 0], [118, -1, 13, 4, -10], [140, -5, 6, 3, 0], [160, 62, 12, 6, 0], [134, -25, 16, 10, 0], [172, -42, 2, 5, 30]];
  const sph = (lon, lat, r = 1) => { const a = lon * Math.PI / 180, b = lat * Math.PI / 180; return [r * Math.cos(b) * Math.sin(a), r * Math.sin(b), r * Math.cos(b) * Math.cos(a)]; };
  function mGlobe() { // a dotted globe with links from Bucharest and a satellite on its orbit
    const m = new M({ S: 104, pitch: .32, R: 1.1, spin: 1, ws: .2, c: [C.deep, C.main, C.gold, C.ice, C.cyan], ca: [.6, 1, 1, 1, .5] });
    for (let lat = -60; lat <= 60; lat += 30) m.fn((t) => sph(t * 360, lat), 90, { c: 0 });
    for (let lon = 0; lon < 360; lon += 30) m.fn((t) => sph(lon, -90 + t * 180), 60, { c: 0 });
    const land = (lon, lat) => LAND.some(([cl, ca, rl, ra, rot]) => { const dl = ((lon - cl + 540) % 360) - 180, da = lat - ca, r = rot * Math.PI / 180, x = dl * Math.cos(r) + da * Math.sin(r), y = -dl * Math.sin(r) + da * Math.cos(r); return (x / rl) ** 2 + (y / ra) ** 2 < 1; });
    for (let lat = -54; lat <= 76; lat += 4.5) { const st = 4.5 / Math.max(.3, Math.cos(lat * Math.PI / 180)); for (let lon = -180; lon < 180; lon += st) if (land(lon, lat)) m.dot(sph(lon, lat, 1.01), { r: 2.1, c: 1 }); }
    const home = [26.1, 44.4], cities = [[-74, 40.7], [-122.4, 37.8], [-46.6, -23.5], [-.1, 51.5], [139.7, 35.7], [151.2, -33.9], [18.4, -33.9], [72.9, 19], [103.8, 1.4]], A = sph(...home);
    m.dot(sph(...home, 1.02), { r: 7, c: 2, fl: { cyc: 1.5, at: .1 } });
    cities.forEach((cy, i) => {
      const B = sph(...cy), om = Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1)), h = .08 + .3 * om / Math.PI;
      m.fn((t) => { const s = Math.sin(om) || 1, a = Math.sin((1 - t) * om) / s, b = Math.sin(t * om) / s, k = 1 + h * Math.sin(Math.PI * t); return [(A[0] * a + B[0] * b) * k, (A[1] * a + B[1] * b) * k, (A[2] * a + B[2] * b) * k]; }, 48, { c: 2, pulse: { cyc: 2.2, off: i * .13 } });
      m.dot(sph(...cy, 1.02), { r: 4.5, c: 3, fl: { cyc: 2.2, at: (1 - i * .13 % 1 + 1) % 1 } });
    });
    const u = X3, v = [0, Math.sin(.45), Math.cos(.45)]; m.ring([0, 0, 0], 1.34, u, v, 120, { c: 4 });
    const sat = m.dot([1.34, 0, 0], { r: 6, c: 3, dyn: true });
    m.up = (m, sec) => { const a = sec * .7; sat.p.set(ax3([0, 0, 0], u, v, 1.34 * Math.cos(a), 1.34 * Math.sin(a))); };
    return m;
  }
  function mTrophy() { // a trophy for 100 points, with turning stars and falling confetti
    const m = new M({ S: 112, pitch: .14, R: 1.2, oy: .1, c: [C.gold, C.main, C.ice, C.pink, C.cyan, C.violet], ca: [1, 1, 1, 1, 1, 1] });
    const prof = [[.5, -1.1], [.5, -1.0], [.42, -.95], [.36, -.88], [.16, -.8], [.12, -.7], [.11, -.5], [.18, -.42], [.11, -.34], [.14, -.24], [.28, -.15], [.45, 0], [.56, .2], [.62, .45], [.64, .7], [.66, .9]];
    m.revolve(prof.slice(0, 5), 16, { c: 1 }); m.revolve(prof.slice(4), 16, { c: 0 });
    for (const s of [-1, 1]) for (const o of [0, .06]) m.fn((t) => { const u = 1 - t, P0 = [.62, .74], P1 = [1.08 + o, .8 + o * .5], P2 = [1.04 + o, .2], P3 = [.42, .06]; return [s * (u ** 3 * P0[0] + 3 * u * u * t * P1[0] + 3 * u * t * t * P2[0] + t ** 3 * P3[0]), u ** 3 * P0[1] + 3 * u * u * t * P1[1] + 3 * u * t * t * P2[1] + t ** 3 * P3[1], 0]; }, 30, { c: 0, w: o ? 1 : 1.6 });
    m.text("100", [0, .48, .66], X3, DN, .34, { c: 2 }); m.text("PUNCTE", [0, .22, .6], X3, DN, .09, { c: 2, f: "JetBrains Mono", w: 700 });
    const star = (c, R0, ci, sp) => { const pts = []; for (let k = 0; k <= 10; k++) { const a = k / 10 * TAU - Math.PI / 2, rr = k % 2 ? R0 * .45 : R0; pts.push([c[0] + rr * Math.cos(a), c[1] - rr * Math.sin(a), c[2]]); } m.line(pts, { c: ci, w: 1.5, rot: { ax: 1, c, sp } }); };
    star([0, 1.32, 0], .2, 0, 1.2); star([-.55, 1.12, .1], .1, 3, -1.6); star([.58, 1.1, -.1], .11, 4, 1.8);
    const r = rng(41), conf = Array.from({ length: 22 }, (_, i) => ({ d: m.dot([0, 0, 0], { r: 3.2, c: [3, 4, 5, 2][i % 4], dyn: true }), x: (r() - .5) * 2, z: (r() - .5) * 1.4, o: r(), s: .25 + r() * .25 }));
    m.up = (m, sec) => conf.forEach((c) => { const f = (sec * c.s + c.o) % 1; c.d.p.set([c.x + .08 * Math.sin(sec * 3 + c.o * 9), 1.7 - f * 2.9, c.z]); });
    return m;
  }

  /* ---------- the scenes, in order: the idea comes first and stays the longest; w is each one's share of the cycle in % ---------- */
  const SCENES = [
    { L: mBulb, R: mGears, w: 30 },
    { L: mDocs, R: mVec, w: 15 },
    { L: mChip, R: mStack, w: 15 },
    { L: mDNA, R: mAtom, w: 20 },
    { L: mRobot, R: mBrain, w: 10 },
    { L: mGlobe, R: mTrophy, w: 10 },
  ];
  const DUR = SCENES.map((s) => s.w / 100 * CYCLE), START = DUR.map((_, i) => DUR.slice(0, i).reduce((a, b) => a + b, 0));

  /* ---------- the stage: a projector on each side, the holograms above them and a data stream through the orb ---------- */
  let MODELS = null, HMAX = 520, WMAX = 190, W = 0, H = 0, top0 = 0, bot0 = 0, cl = 0, cr = 0, by = 0, SX = [0, 0], ORB = [0, 0, 40], veils = [];
  let clock = 0, last = performance.now(), measuredAt = -1e9, drawnAt = 0, away = true, PTR = null, SCAN = null;
  const look = [0, 0], lookP = [0, 0], BB = [null, null], vis = [0, 0];
  // turning on the projector: each hologram spins all the way round; a drag turns it by hand and a flick keeps it spinning that way
  const BASE = .45, ang = [.36, -.36], dir = [1, -1], vel = [BASE, -BASE];
  let drag = null, lastTap = { s: -1, t: 0 }, now0 = { si: 0, u: 0, dur: 1 };
  const sparks = [0, 1].map((s) => { const r = rng(50 + s); return Array.from({ length: 80 }, () => ({ a: r() * TAU, rr: .7 + r() * .6, w: (r() - .5) * .5, h: r() * 1.5 - .75, x: 0, y: 0, vx: 0, vy: 0, set: false })); });

  function build() {
    MODELS = SCENES.map((s) => [s.L(), s.R()]);
    for (const pair of MODELS) for (const m of pair) m.ex = extent(m);
    HMAX = Math.max(...MODELS.flat().map((m) => m.ex.t + m.ex.b)); WMAX = Math.max(...MODELS.flat().map((m) => m.ex.w));
  }
  function measure() { // canvas size, the free gutters beside the welcome text, the scale and where the projectors stand
    const r = box.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height), d = Math.min(devicePixelRatio || 1, w < 900 ? 2 : 1.5);
    if (w !== W || h !== H || d !== dpr) { W = w; H = h; dpr = d; c.width = W * dpr; c.height = H * dpr; }
    const rel = (q) => [q.left - r.left, q.top - r.top, q.width, q.height];
    const items = [...$("messages").querySelectorAll(".welcome h2, .welcome p, .welcome .btn, .welcome .sugg, .welcome .study-banner, .welcome .orb")].map((e) => {
      if (!e.matches("h2, p")) return [e, rel(e.getBoundingClientRect())];
      const rg = document.createRange(); rg.selectNodeContents(e); return [e, rel(rg.getBoundingClientRect())]; // headings and paragraphs: only where the text is
    }).filter(([, v]) => v[2] > 0 && v[3] > 0);
    cl = W / 2 - 320; cr = W / 2 + 320;
    for (const [, [x, , vw]] of items) { cl = Math.min(cl, x); cr = Math.max(cr, x + vw); }
    const head = $("chatHead").getBoundingClientRect(), comp = box.querySelector(".composer");
    top0 = head.height ? head.bottom - r.top : 0; bot0 = comp ? comp.getBoundingClientRect().top - r.top : H;
    const gw = Math.min(cl, W - cr) - 28, avail = bot0 - top0, need = HMAX + GAP + 50;
    K = Math.min(gw / (2 * WMAX * .94), (avail - 20) / need, 1.1);
    const o = $("messages").querySelector(".welcome .orb");
    mini = K < .5 && !!o; // no room beside the text (phones): a smaller orb with two small holograms next to it
    box.classList.toggle("holo-mini", mini);
    veils = items.filter(([e]) => !(mini && e === o)).map(([, v]) => v);
    if (mini) { placeMini(); return; }
    by = top0 + (avail - need * K) / 2 + (HMAX + GAP + 12) * K;
    SX = [Math.max((cl - 28) / 2, cl - 28 - (WMAX + 40) * K), Math.min(cr + 28 + (W - cr - 28) / 2, cr + 28 + (WMAX + 40) * K)];
    if (o) { const q = rel(o.getBoundingClientRect()); ORB = [q[0] + q[2] / 2, q[1] + q[3] / 2, q[2] / 2]; } else ORB = [W / 2, top0 + 80, 40];
  }
  function placeMini() { // the orb's layout position (its floating motion left out), and a hologram on each side of it
    const o = $("messages").querySelector(".welcome .orb"), p = o && o.offsetParent; if (!p) { K = 0; return; }
    const r = box.getBoundingClientRect(), pr = p.getBoundingClientRect(), dm = o.offsetWidth, ro = dm / 2;
    const ox = pr.left - r.left + p.clientLeft + o.offsetLeft - p.scrollLeft + ro, oy = pr.top - r.top + p.clientTop + o.offsetTop - p.scrollTop + o.offsetHeight / 2;
    const need = HMAX + GAP + 50, side = Math.min(ox, W - ox) - ro - 18;
    ORB = [ox, oy, ro];
    K = Math.min(side / (2 * WMAX * .94), clamp(dm * 2.4, 110, 170) / need);
    by = oy - need * K / 2 + (HMAX + GAP + 12) * K;
    const off = ro + 12 + WMAX * K * .9; SX = [ox - off, ox + off];
  }

  function pad(s, X, colTop, hw, sec, col, a, flare) { // the projector: rings on the floor and a column of light up to the hologram
    const rx = 100 * K, ry = rx * .2;
    if (colTop < by - 12 && a > .01) {
      const gr = ctx.createLinearGradient(0, by, 0, colTop); gr.addColorStop(0, rgba(col, (.12 + .1 * flare) * Math.max(a, flare))); gr.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(X - rx, by); ctx.lineTo(X - hw, colTop); ctx.lineTo(X + hw, colTop); ctx.lineTo(X + rx, by); ctx.closePath(); ctx.fill();
      for (let j = 0; j < 2; j++) { const f = (sec / 7 + j * .5 + s * .25) % 1, P = new Path2D(), rr = lerp(rx, Math.max(rx, hw), f); P.ellipse(X, lerp(by, colTop + 16 * K, f), rr, rr * .18, 0, 0, TAU); glow3(P, .28 * Math.sin(Math.PI * f) * a, col, .5, false); }
    }
    for (let i = 0; i < 3; i++) { const P = new Path2D(), k = 1 - i * .25; P.ellipse(X, by, rx * k, ry * k, 0, 0, TAU); glow3(P, (.5 - i * .1) * (1 + .5 * flare), C.main, .6, i === 0); }
    for (let j = 0; j < 2; j++) { const t = sec * .22 * (j ? -1 : 1) + j * Math.PI + s, x = X + Math.cos(t) * rx, y = by + Math.sin(t) * ry; glow(x, y, 7 * K + 2, .75, C.ice); }
    glow(X, by, rx * .9, .28 + .35 * flare, C.main);
  }
  function beam(X, y, bb, col, a) { // the line of light that builds (or takes apart) the hologram
    const x0 = bb[0] - 14 * K, x1 = bb[2] + 14 * K, cx = (x0 + x1) / 2, hw = (x1 - x0) / 2, hh = 26 * K;
    ctx.save(); ctx.translate(cx, y); ctx.scale(hw / hh, 1); halo(0, 0, hh, .22 * a, col); ctx.restore();
    const F = new Path2D(); F.moveTo(X - 100 * K, by); F.lineTo(x0, y); F.moveTo(X + 100 * K, by); F.lineTo(x1, y);
    glow3(F, .22 * a, col, .6, false);
    const L = new Path2D(); L.moveTo(x0, y); L.lineTo(x1, y); glow3(L, .9 * a, C.ice, 1.3);
    glow(x0, y, 16 * LW, .8 * a, C.ice); glow(x1, y, 16 * LW, .8 * a, C.ice);
    for (let i = 0; i < 6; i++) glow(lerp(x0, x1, rand()), y + (rand() - .5) * 6 * LW, 7 * LW, .55 * a, C.ice);
  }
  function stream(sec) { // data flows from the left hologram into the orb and out to the right one
    if (!BB[0] || !BB[1]) return;
    const L = BB[0], R = BB[1], ro = ORB[2];
    for (const [p, q, a] of [[[(L[0] + L[2]) / 2, L[1] - 8], [ORB[0] - ro * 1.15, ORB[1] + 4], vis[0]], [[ORB[0] + ro * 1.15, ORB[1] + 4], [(R[0] + R[2]) / 2, R[1] - 8], vis[1]]]) {
      if (a < .02) continue;
      const cc = [(p[0] + q[0]) / 2, Math.max(16, Math.min(p[1], q[1]) - 70 * K)], at = (t) => { const u = 1 - t; return [u * u * p[0] + 2 * u * t * cc[0] + t * t * q[0], u * u * p[1] + 2 * u * t * cc[1] + t * t * q[1]]; };
      const P = new Path2D(); for (let i = 0; i <= 40; i++) { const [x, y] = at(i / 40); i ? P.lineTo(x, y) : P.moveTo(x, y); }
      ctx.setLineDash([2, 7]); glow3(P, .3 * a, C.main, .7, false); ctx.setLineDash([]);
      for (let k = 0; k < 6; k++) { const t = (sec * .1 + k / 6) % 1, [x, y] = at(t); glow(x, y, 8, .8 * Math.sin(Math.PI * t) * a, C.ice); }
    }
  }
  function swarm(s, sec, dt, P, col, a) { // sparks drift slowly around each hologram and scatter from the pointer
    const b = BB[s], cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, rx = (b[2] - b[0]) / 2 + 22 * K, ry = (b[3] - b[1]) / 2, k = clamp(dt * 60, .2, 3), damp = Math.pow(.86, k), spr = sprite(col), tr = new Path2D(), PR = 140 * Math.max(K, .7);
    const sz = 8 * LW, list = mini ? sparks[s].slice(0, 36) : sparks[s];
    for (const p of list) {
      const th = p.a + sec * (.07 + p.w * .3), hx = cx + Math.cos(th) * rx * p.rr, hy = cy + p.h * ry + Math.sin(th) * 10 * K, back = Math.sin(th) < 0;
      if (!p.set) { p.x = hx; p.y = hy; p.vx = p.vy = 0; p.set = true; }
      p.vx += (hx - p.x) * .05 * k; p.vy += (hy - p.y) * .05 * k;
      if (P) { const dx = p.x - P[0], dy = p.y - P[1], d = Math.hypot(dx, dy) || 1; if (d < PR) { const f = (1 - d / PR) ** 2 * 9 * k; p.vx += dx / d * f; p.vy += dy / d * f; } }
      p.vx *= damp; p.vy *= damp; const v = Math.hypot(p.vx, p.vy); if (v > 18) { p.vx *= 18 / v; p.vy *= 18 / v; }
      const ox = p.x, oy = p.y; p.x += p.vx * k; p.y += p.vy * k;
      if (v > 3) { tr.moveTo(ox - p.vx * 1.5, oy - p.vy * 1.5); tr.lineTo(p.x, p.y); }
      if (a > .02) { ctx.globalAlpha = (back ? .2 : .6) * a; ctx.drawImage(spr, p.x - sz / 2, p.y - sz / 2, sz, sz); }
    }
    ctx.globalAlpha = 1; glow3(tr, .5 * a, C.cyan, .5, false);
  }
  function pointerFx(P, verts) { // bolts jump from the cursor to the nearest lines, and the orb reaches out to it
    if (!P) return;
    const near = [], R = 200 * Math.max(K, .7);
    for (const v of verts) { const d = Math.hypot(v[0] - P[0], v[1] - P[1]); if (d < R && d > 14) near.push([d, v]); }
    near.sort((a, b) => a[0] - b[0]);
    const pick = []; for (const n of near) { if (pick.every((q) => Math.hypot(q[1][0] - n[1][0], q[1][1] - n[1][1]) > 34)) pick.push(n); if (pick.length >= 4) break; }
    for (const [d, v] of pick) { drawBolt(boltPts(P[0], P[1], v[0], v[1], d * .3, 4), .8, C.ice, .7, 1); glow(v[0], v[1], 14, .8, C.ice); }
    arcBolt(ORB[0], ORB[1] + ORB[2] * .85, P[0], P[1], 60, 30, .6, C.ice, 1);
    glow(P[0], P[1], 36, .9, C.ice);
  }
  function veil() { // text and buttons stay easy to read: the light is wiped away under them
    ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = "rgba(0,0,0,.32)";
    for (const [x, y, w, h] of veils) for (let i = 0; i < 6; i++) { const e = (5 - i) * 5 + 3; ctx.beginPath(); ctx.roundRect(x - e, y - e, w + 2 * e, h + 2 * e, 12 + e); ctx.fill(); }
  }
  function scanlines(sec) {
    if (!SCAN) { const s = document.createElement("canvas"); s.width = s.height = 4; const g = s.getContext("2d"); g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(0, 3, 4, 1); SCAN = ctx.createPattern(s, "repeat"); }
    ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = SCAN; ctx.save(); ctx.translate(0, (sec * 5) % 4); ctx.fillRect(0, -4, W, H + 8); ctx.restore();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const welcome = $("messages").querySelector(".welcome"), inApp = !$("app").classList.contains("hidden");
    if (!welcome || !inApp) away = true;
    if (!welcome || !inApp || document.hidden) { c.classList.remove("on"); box.classList.remove("holo-on"); return; }
    if (!MODELS) build();
    if (away) { // a fresh welcome screen always starts again with the idea
      away = false; clock = reduceMotion ? 8 : 0; BB[0] = BB[1] = null; vis[0] = vis[1] = 0; measuredAt = -1e9;
      for (const list of sparks) for (const p of list) p.set = false;
    }
    if (now - measuredAt > 400) { measure(); measuredAt = now; } else if (mini) placeMini(); // the orb moves when the page scrolls
    if (!reduceMotion) clock += dt;
    const show = mini ? K >= .15 : K >= .5; c.classList.toggle("on", show); box.classList.toggle("holo-on", show);
    if (!show || (!drag && ((reduceMotion && now - drawnAt < 500) || (mini && now - drawnAt < 28)))) return; // small screens: about 30 frames a second
    const step = Math.min(.05, (now - drawnAt) / 1000); drawnAt = now;
    LW = clamp(K * 1.15, .5, 1);
    const sec = reduceMotion ? 0 : now / 1000, mt = sec * SLOW;
    rand = rng(Math.floor(now / 110)); // bolts keep their shape for a moment instead of flickering every frame

    const tc = clock % CYCLE; let si = 0;
    while (si < SCENES.length - 1 && tc >= START[si] + DUR[si]) si++;
    const u = tc - START[si], dur = DUR[si]; now0 = { si, u, dur };
    const real = PTR && now - PTR.t < 4000 && (PTR.x < cl - 12 || PTR.x > cr + 12) && PTR.y > top0 && PTR.y < bot0 ? [PTR.x, PTR.y] : null;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    const fx = { ptr: real, verts: [], clip: 0 };
    for (let s = 0; s < 2; s++) {
      const m = MODELS[si][s], X = SX[s], Y = by - GAP * K - m.ex.b * K, top = Y - (m.ex.t + 8) * K, bot = Y + (m.ex.b + 4) * K, col = m.c[0];
      // each side rises 0.3 s (left) or 0.7 s (right) into its scene and sinks back into the projector at the end of it
      const a0 = .3 + .4 * s, b0 = dur - .4 + .4 * s - DRAIN;
      let line = -1e5, colTop = top, f = 1, ba = 0, cut = false; // fully formed: nothing is cut off
      if (u < a0 || u >= b0 + DRAIN) { line = bot + 2; colTop = by; f = 0; }
      else if (u < a0 + REV) { const e = sm((u - a0) / REV); line = colTop = lerp(bot, top, e); f = e; cut = true; ba = Math.min(1, e * 6, (1 - e) * 6); }
      else if (u >= b0) { const e = sm((u - b0) / DRAIN); line = colTop = lerp(top, bot, e); f = 1 - e; cut = true; ba = Math.min(1, e * 6, (1 - e) * 6); }
      vis[s] += (f - vis[s]) * Math.min(1, step * 4);
      const mine = real && !drag && (s ? real[0] >= W / 2 : real[0] < W / 2), kk = Math.min(1, step * 2);
      look[s] += ((mine ? clamp((real[0] - X) / 260, -1, 1) * .8 : 0) - look[s]) * kk;
      lookP[s] += ((mine ? clamp((real[1] - Y) / 380, -1, 1) * .25 : 0) - lookP[s]) * kk;
      if (!(drag && drag.s === s)) { // after a flick the speed settles back to the calm spin, in the direction of the last drag
        const base = reduceMotion ? 0 : dir[s] * BASE; vel[s] += (base - vel[s]) * (1 - Math.exp(-step / 1.6)); ang[s] += vel[s] * step;
      }
      const yaw = ang[s] + look[s] + (m.face || 0);
      halo(X, (top + by) / 2, (by - top) * .7, .05, C.deep);
      pad(s, X, colTop, Math.max(100 * K * .8, m.ex.w * K * .75), sec, col, vis[s], ba);
      if (f > 0) {
        fx.clip = line;
        ctx.save(); if (cut) { ctx.beginPath(); ctx.rect(s ? W / 2 : 0, line, W / 2, H - line + 10); ctx.clip(); }
        const bb = drawModel(m, X, Y, yaw, lookP[s], 1, mt, fx);
        ctx.restore();
        if (!BB[s]) BB[s] = bb.slice(); else for (let i = 0; i < 4; i++) BB[s][i] += (bb[i] - BB[s][i]) * Math.min(1, step * 2.5);
        if (ba > .01) beam(X, line, bb, col, ba);
      }
      if (BB[s]) swarm(s, sec, step, real, col, vis[s]);
    }
    stream(sec);
    pointerFx(real, fx.verts);
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    veil(); scanlines(sec);
    ctx.globalCompositeOperation = "source-over";
  }
  const at = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function hitSide(p) { // which hologram is under the pointer (text and buttons keep their own clicks)
    if (!c.classList.contains("on")) return -1;
    for (const [x, y, w, h] of veils) if (p[0] > x - 4 && p[0] < x + w + 4 && p[1] > y - 4 && p[1] < y + h + 4) return -1;
    const m = Math.max(14, 30 * K);
    for (let s = 0; s < 2; s++) { const b = BB[s]; if (b && vis[s] > .3 && p[0] > b[0] - m && p[0] < b[2] + m && p[1] > b[1] - m && p[1] < by + 20 * K + 10) return s; }
    return -1;
  }
  box.addEventListener("pointerdown", (e) => {
    if (e.button > 0 || drag) return;
    const p = at(e), s = hitSide(p); if (s < 0) return;
    const t = performance.now();
    if (lastTap.s === s && t - lastTap.t < 400) { nextScene(); lastTap = { s: -1, t: 0 }; } else lastTap = { s, t };
    drag = { s, id: e.pointerId, x: p[0], t: performance.now(), v: 0, sign: dir[s] };
    try { box.setPointerCapture(e.pointerId); } catch {}
    box.classList.add("holo-drag"); e.preventDefault();
  });
  box.addEventListener("pointermove", (e) => {
    const p = at(e), now = performance.now(); PTR = { x: p[0], y: p[1], t: now };
    if (drag && e.pointerId === drag.id) { // the hologram follows the hand, whichever way it goes
      const dx = p[0] - drag.x, da = dx / (120 * Math.max(K, .35)), dts = Math.max(.008, (now - drag.t) / 1000);
      ang[drag.s] += da; vel[drag.s] = da / dts; drag.v = drag.v * .5 + vel[drag.s] * .5;
      if (dx) drag.sign = Math.sign(dx);
      drag.x = p[0]; drag.t = now;
    } else if (e.pointerType === "mouse") box.style.cursor = hitSide(p) >= 0 ? "grab" : "";
  });
  function nextScene() { // double click or double tap: the scene sinks into the projectors now and the next one rises
    const { u, dur } = now0, drainAt = dur - .4 - DRAIN;
    if (reduceMotion) { clock = (clock - u + dur + 8) % CYCLE; return; }
    if (u > .7 + REV && u < drainAt) clock += drainAt - u;
  }
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const s = drag.s, v = performance.now() - drag.t < 150 && Math.abs(drag.v) > .6 ? drag.v : 0; // a flick keeps its speed, a slow release just sets the direction
    dir[s] = drag.sign; vel[s] = v ? dir[s] * clamp(Math.abs(v) * 1.2, 2.2, 8) : dir[s] * BASE; // a flick always spins visibly faster for a few seconds
    drag = null; box.classList.remove("holo-drag");
  };
  box.addEventListener("pointerup", release);
  box.addEventListener("pointercancel", release);
  box.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !drag) PTR = null; });
  window.__holo = { seek: (t) => { clock = t; }, ptr: (x, y) => { PTR = x == null ? null : { x, y, t: performance.now() }; }, next: nextScene, scene: () => now0.si, spin: () => ({ ang: ang.slice(), vel: vel.slice(), dir: dir.slice(), bb: BB.map((b) => b && b.map(Math.round)), drag: !!drag }) };
  (document.fonts?.ready || Promise.resolve()).then(() => requestAnimationFrame(frame));
})();

/* ================= Landing demo ================= */
const DEMOS = [
  { file: "Contract_inchiriere.pdf", q: "Care este termenul de preaviz?", hits: ["pag. 3 · 0.91", "pag. 4 · 0.84"],
    a: "Preavizul este de **30 de zile** și trebuie comunicat în scris [1]. Dacă pleci mai devreme, garanția se reține proporțional [2]." },
  { file: "Curs_Retele_Neuronale.pdf", q: "Explică-mi backpropagation pe scurt.", hits: ["pag. 12 · 0.88", "pag. 14 · 0.81", "pag. 15 · 0.77"],
    a: "Rețeaua calculează eroarea la ieșire și o propagă **înapoi, strat cu strat**, folosind regula lanțului [1]. Fiecare pondere e ajustată proporțional cu gradientul ei [3]." },
  { file: "Raport_anual_2025.pdf", q: "Cum au evoluat veniturile față de anul trecut?", hits: ["pag. 6 · 0.93", "pag. 21 · 0.79"],
    a: "Veniturile au crescut cu **18%** față de 2024 [1], în principal datorită segmentului online, care a urcat la 42% din total [2]." },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let demoRunning = false;
async function runDemo() {
  if (demoRunning) return; demoRunning = true;
  let i = 0;
  while (demoRunning) {
    const d = DEMOS[i++ % DEMOS.length];
    const q = $("demoQ"), a = $("demoA"), hits = $("demoHits");
    $("demoFileName").textContent = d.file;
    q.innerHTML = ""; a.innerHTML = ""; hits.innerHTML = "";
    if (reduceMotion) { q.textContent = d.q; a.innerHTML = renderMd(d.a); demoRunning = false; return; }
    let typed = "";
    for (const ch of d.q) { typed += ch; q.innerHTML = esc(typed) + '<span class="caret"></span>'; await sleep(28 + Math.random() * 40); }
    q.textContent = d.q; await sleep(350);
    hits.innerHTML = '<span>↳ caut în vectori</span>' + d.hits.map((h) => `<span class="hit">${esc(h)}</span>`).join("");
    for (const h of hits.querySelectorAll(".hit")) { await sleep(220); h.classList.add("on"); }
    await sleep(300);
    const words = d.a.split(/(\s+)/); let acc = "";
    for (const w of words) { acc += w; a.innerHTML = renderMd(acc).replace(/<\/p>$/, '<span class="caret"></span></p>'); await sleep(35 + Math.random() * 45); }
    a.innerHTML = renderMd(d.a);
    await sleep(3400);
    if ($("landing").classList.contains("hidden")) { demoRunning = false; return; }
  }
}

const MARQUEE = ["FastAPI", "pgvector · HNSW", "Celery workers", "Server-Sent Events", "Embeddings multilingve", "PyMuPDF", "Citări pe pagină", "Claude / Ollama", "JWT auth", "PostgreSQL 16"];
$("marquee").innerHTML = [...MARQUEE, ...MARQUEE].map((t) => `<span>${esc(t)}</span>`).join("");

fetch("/health").then((r) => r.json()).then((h) => { if (h.status !== "ok") { $("healthText").textContent = "Bază de date indisponibilă"; document.querySelector(".dot-live").style.background = "var(--warn)"; } }).catch(() => {});

// spotlight that follows the cursor on the auth card
$("authForm").addEventListener("pointermove", (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", e.clientX - r.left + "px"); e.currentTarget.style.setProperty("--my", e.clientY - r.top + "px");
});

/* ================= Markdown-lite (safe: everything is escaped first) ================= */
function inline(s) {
  return s
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/[\[【［]\s*(\d{1,2})\s*[\]】］]/g, '<span class="cite" data-n="$1">$1</span>')
    .replace(/[【［〔]\s*(<span class="cite" data-n="\d+">\d+<\/span>)\s*[】］〕]/g, "$1"); // the model sometimes wraps [1] in 【 】
}
function renderMd(src) {
  const parts = esc(src).split(/```/);
  let html = "";
  parts.forEach((part, idx) => {
    if (idx % 2 === 1) { html += `<pre><code>${part.replace(/^\w*\n/, "")}</code></pre>`; return; }
    const lines = part.split("\n"); let list = null, para = [];
    const flushP = () => { if (para.length) { html += `<p>${inline(para.join("<br>"))}</p>`; para = []; } };
    const flushL = () => { if (list) { html += `<${list.t}>${list.items.map((x) => `<li>${inline(x)}</li>`).join("")}</${list.t}>`; list = null; } };
    for (const raw of lines) {
      const line = raw.trimEnd();
      let m;
      if (!line.trim()) { flushP(); flushL(); continue; }
      if ((m = line.match(/^\s*#{1,6}\s+(.*)$/))) { flushP(); flushL(); html += `<h4>${inline(m[1])}</h4>`; continue; }
      if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { flushP(); if (!list || list.t !== "ul") { flushL(); list = { t: "ul", items: [] }; } list.items.push(m[1]); continue; }
      if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flushP(); if (!list || list.t !== "ol") { flushL(); list = { t: "ol", items: [] }; } list.items.push(m[1]); continue; }
      flushL(); para.push(line);
    }
    flushP(); flushL();
  });
  return html;
}

/* ================= API ================= */
function niceError(detail) {
  if (Array.isArray(detail)) return detail.map((d) => d.msg || JSON.stringify(d)).join("; ");
  const map = { "Email already registered": "Există deja un cont cu acest email.", "Not authenticated": "Trebuie să fii autentificat." };
  return map[detail] || detail;
}
async function api(path, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(path, Object.assign({}, opts, { headers }));
  if (res.status === 401 && token) { logout(); throw new Error("Sesiunea a expirat. Intră din nou în cont."); }
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = niceError((await res.json()).detail); } catch (_) {}
    throw new Error(detail || "Eroare " + res.status);
  }
  return res.status === 204 ? null : res;
}

function toast(msg, kind = "ok") {
  const t = document.createElement("div"); t.className = `toast glass ${kind}`;
  t.innerHTML = `<span class="ti">${kind === "ok" ? "✓" : "!"}</span><span>${esc(msg)}</span>`;
  $("toasts").appendChild(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 320); }, 3800);
}

/* ================= Auth ================= */
function setMode(mode) {
  authMode = mode;
  $("tabs").dataset.mode = mode;
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mode === mode)));
  const reg = mode === "register";
  $("authTitle").innerHTML = reg ? "Creează-ți <em>contul</em>" : "Bine ai <em>revenit</em>";
  $("authSub").textContent = reg ? "Durează 10 secunde. Apoi încarci primul PDF." : "Intră în cont ca să continui conversațiile cu documentele tale.";
  $("authBtnText").textContent = reg ? "Creează contul" : "Intră în cont";
  $("password").autocomplete = reg ? "new-password" : "current-password";
  $("strength").classList.toggle("hidden", !reg);
  $("authError").textContent = "";
}
$("tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setMode(b.dataset.mode); });
$("peek").onclick = () => { const p = $("password"); p.type = p.type === "password" ? "text" : "password"; };
$("password").addEventListener("input", (e) => {
  const v = e.target.value; let s = 0;
  if (v.length >= 8) s++; if (v.length >= 12) s++; if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++; if (/\d/.test(v) && /[^\w]/.test(v)) s++;
  const bar = $("strength").firstElementChild;
  bar.style.width = (v ? Math.max(12, s * 25) : 0) + "%";
  bar.style.background = ["var(--err)", "var(--err)", "var(--warn)", "#a3e635", "var(--ok)"][s];
});

async function login(email, password) {
  const res = await api("/auth/token", { method: "POST", body: new URLSearchParams({ username: email, password }) });
  token = (await res.json()).access_token;
  try { localStorage.setItem("token", token); } catch (_) {}
  await showApp();
}
$("authForm").onsubmit = async (e) => {
  e.preventDefault(); $("authError").textContent = "";
  const email = $("email").value.trim(), password = $("password").value;
  const fail = (msg) => { $("authError").textContent = msg; const f = $("authForm"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); };
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail("Introdu o adresă de email validă.");
  if (password.length < 8) return fail("Parola trebuie să aibă cel puțin 8 caractere.");
  const btn = $("authBtn"); btn.disabled = true; const old = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span>';
  try {
    if (authMode === "register") await api("/users/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    await login(email, password);
    if (authMode === "register") toast("Cont creat. Bun venit! 🎉");
  } catch (err) { fail(err.message); }
  finally { btn.disabled = false; btn.innerHTML = old; }
};

function logout() {
  token = null; history = []; selected.clear(); seenDocs.clear(); lastStatus.clear(); currentConv = null; convs = []; closeViewer();
  try { localStorage.removeItem("token"); } catch (_) {}
  clearTimeout(pollTimer);
  document.body.classList.remove("in-app");
  closeStudy(true); Object.assign(T, { tests: [], cur: null, run: null, result: null, view: "setup" });
  $("app").classList.add("hidden"); $("landing").classList.remove("hidden");
  runDemo();
}
$("logout").onclick = logout;

async function showApp() {
  const me = await (await api("/users/me")).json();
  $("who").textContent = me.email;
  $("avatar").textContent = (me.email[0] || "?").toUpperCase();
  demoRunning = false;
  $("landing").classList.add("hidden"); $("app").classList.remove("hidden");
  document.body.classList.add("in-app");
  setSideTab("docs"); // the app always opens on Documente
  await Promise.all([loadDocs(true), loadConvs(), loadProjects()]);
  if (activeProject) { projectDocs().forEach((d) => selected.add(d)); renderDocs(); } // reopening inside a project
  resetChat();
  if (location.hash === "#studiu") openStudy(); else $("question").focus();
}

/* ================= Documents ================= */
const STATUS = { pending: "în așteptare", processing: "se indexează", completed: "gata", failed: "eșuat" };
const fmt = (n) => (n || 0).toLocaleString("ro-RO");
function animateNum(el, to) {
  const from = +el.dataset.v || 0; el.dataset.v = to;
  if (reduceMotion || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

async function loadDocs(first = false) {
  clearTimeout(pollTimer);
  let docs;
  try { docs = await (await api("/documents")).json(); } catch (e) { if (token) toast(e.message, "err"); return; }
  docsCache = docs;
  for (const d of docs) {
    const prev = lastStatus.get(d.id);
    if (!first && prev && prev !== d.status) {
      if (d.status === "completed") toast(`„${d.filename}” e gata. Poți pune întrebări! ✨`);
      if (d.status === "failed") toast(`„${d.filename}” nu a putut fi procesat.`, "err");
    }
    lastStatus.set(d.id, d.status);
  }
  for (const id of [...selected]) if (!docs.some((d) => d.id === id && d.status === "completed")) selected.delete(id);
  renderDocs();
  if (docs.some((d) => d.status === "pending" || d.status === "processing")) pollTimer = setTimeout(() => loadDocs(), 2000);
}

function renderDocs() {
  if ($("welcomeIntro")) $("welcomeIntro").innerHTML = welcomeIntro();
  const box = $("docs"), docs = docsCache;
  const done = docs.filter((d) => d.status === "completed");
  animateNum($("stDocs"), docs.length);
  animateNum($("stPages"), done.reduce((s, d) => s + (d.num_pages || 0), 0));
  animateNum($("stChunks"), done.reduce((s, d) => s + (d.num_chunks || 0), 0));
  $("selCount").textContent = selected.size ? `${selected.size} selectat${selected.size > 1 ? "e" : ""}` : "";
  if (!docs.length) {
    box.innerHTML = '<div class="empty-docs"><div class="stack"><i></i><i></i><i></i></div>Biblioteca e goală.<br>Încarcă primul PDF ca să începi.</div>';
  } else {
    box.innerHTML = docs.map((d) => {
      const ready = d.status === "completed", isNew = !seenDocs.has(d.id);
      const meta = ready ? `${fmt(d.num_pages)} pag. · ${fmt(d.num_chunks)} fragmente` : "";
      return `<div class="doc ${ready ? "ready" : ""} ${selected.has(d.id) ? "selected" : ""} ${d.status === "pending" || d.status === "processing" ? "busy" : ""} ${isNew ? "enter" : ""}" data-id="${esc(d.id)}" ${ready ? 'tabindex="0" role="checkbox" aria-checked="' + selected.has(d.id) + '"' : ""}>
        <span class="check"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>
        <div class="fi"><b>PDF</b></div>
        <div class="info">
          <div class="name" title="${esc(d.filename)}">${esc(d.filename)}</div>
          <div class="meta"><span class="status ${esc(d.status)}">${esc(STATUS[d.status] || d.status)}</span>${meta ? `<span>${meta}</span>` : ""}</div>
          ${d.status === "failed" && d.error_message ? `<div class="err" title="${esc(d.error_message)}">${esc(d.error_message)}</div>` : ""}
        </div>
        <div class="actions">
          ${d.status === "failed" || ready ? `<button class="icon-btn" data-act="reprocess" title="Procesează din nou" aria-label="Procesează din nou"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a9 9 0 11-3-6.7L21 8M21 3v5h-5"/></svg></button>` : ""}
          <button class="icon-btn danger" data-act="delete" title="Șterge" aria-label="Șterge"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg></button>
        </div>
      </div>`;
    }).join("");
  }
  docs.forEach((d) => seenDocs.add(d.id));
  $("docBadge").textContent = docs.length || "";
  renderScope(); renderChatHead(); if (convs.length) renderConvs();
}

$("docs").addEventListener("click", async (e) => {
  const card = e.target.closest(".doc"); if (!card) return;
  const id = card.dataset.id, d = docsCache.find((x) => x.id === id);
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "delete") {
    if (!confirm(`Ștergi „${d.filename}”? Fragmentele indexate vor fi șterse și ele.`)) return;
    try { await api("/documents/" + id, { method: "DELETE" }); selected.delete(id); toast("Document șters."); loadDocs(); } catch (err) { toast(err.message, "err"); }
    return;
  }
  if (act === "reprocess") {
    try { await api(`/documents/${id}/reprocess`, { method: "POST" }); toast("Reprocesare pornită."); loadDocs(); } catch (err) { toast(err.message, "err"); }
    return;
  }
  if (d && d.status === "completed") { selected.has(id) ? selected.delete(id) : selected.add(id); renderDocs(); syncConvDocs(); }
});
$("docs").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("doc")) { e.preventDefault(); e.target.click(); } });

function renderScope() {
  const n = selected.size, ready = docsCache.filter((d) => d.status === "completed").length;
  if (!ready) $("scope").innerHTML = '<span>Încarcă un PDF ca să poți pune întrebări.</span>';
  else if (!n) $("scope").innerHTML = `<span>Caut în <b>${ready === 1 ? "documentul tău" : `toate cele ${ready} documente`}</b></span>`;
  else {
    const names = docsCache.filter((d) => selected.has(d.id)).map((d) => d.filename);
    $("scope").innerHTML = `<span>Caut în <b>${n === 1 ? esc(names[0]) : n + " documente"}</b></span><button type="button" id="clearSel">toate</button>`;
    $("clearSel").onclick = () => { selected.clear(); renderDocs(); };
  }
}

/* uploads with progress (XHR gives upload progress events, fetch doesn't) */
function uploadFile(file) {
  const row = document.createElement("div"); row.className = "upl";
  row.innerHTML = `<div class="row"><b>${esc(file.name)}</b><span class="pct">0%</span></div><div class="bar"><i></i></div>`;
  $("uploads").appendChild(row);
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/documents/upload");
    xhr.setRequestHeader("Authorization", "Bearer " + token);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) { const p = Math.round((e.loaded / e.total) * 100); row.querySelector("i").style.width = p + "%"; row.querySelector(".pct").textContent = p + "%"; } };
    const finish = (ok, msg) => {
      row.querySelector(".pct").textContent = ok ? "✓" : "✕";
      if (!ok) { toast(`${file.name}: ${msg}`, "err"); row.querySelector("i").style.background = "var(--err)"; }
      setTimeout(() => row.remove(), ok ? 600 : 2500); resolve(ok);
    };
    xhr.onload = () => {
      if (xhr.status === 401) { logout(); return resolve(false); }
      if (xhr.status >= 200 && xhr.status < 300) return finish(true);
      let msg = "Eroare " + xhr.status; try { msg = niceError(JSON.parse(xhr.responseText).detail); } catch (_) {}
      finish(false, msg);
    };
    xhr.onerror = () => finish(false, "Conexiune eșuată");
    const fd = new FormData(); fd.append("file", file); xhr.send(fd);
  });
}
async function handleFiles(files) {
  const list = [...files];
  const pdfs = list.filter((f) => /\.pdf$/i.test(f.name));
  if (pdfs.length < list.length) toast("Am ignorat fișierele care nu sunt PDF.", "err");
  if (!pdfs.length) return;
  setSideTab("docs");
  const results = await Promise.all(pdfs.map(uploadFile));
  if (results.some(Boolean)) { toast(`${results.filter(Boolean).length} fișier(e) încărcat(e). Le indexăm acum…`); loadDocs(); }
}
const drop = $("drop");
drop.onclick = () => $("file").click();
drop.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } };
$("file").onchange = (e) => { handleFiles(e.target.files); e.target.value = ""; };
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => handleFiles(e.dataTransfer.files));
// dropping anywhere in the app also works
document.addEventListener("dragover", (e) => { if (!$("app").classList.contains("hidden")) e.preventDefault(); });
document.addEventListener("drop", (e) => { if (!$("app").classList.contains("hidden") && !drop.contains(e.target)) { e.preventDefault(); handleFiles(e.dataTransfer.files); } });

/* ================= Chat ================= */
const SUGGESTIONS = [
  ["Rezumă documentul", "Ideile principale în 5 puncte", "Fă-mi un rezumat în 5 puncte al documentului."],
  ["Explică simplu", "Ca pentru cineva nou în domeniu", "Explică-mi pe înțelesul tuturor despre ce este vorba în document."],
  ["Date și termene", "Toate datele importante", "Ce date, termene sau cifre importante apar în document?"],
  ["Întrebări de examen", "Testează-ți înțelegerea", "Generează 5 întrebări de verificare pe baza documentului, cu răspunsuri."],
];
function welcomeIntro() {
  return `<p>${docsCache.some((d) => d.status === "completed") ? "Alege PDF-ul despre care vrei să vorbim, apoi pune o întrebare sau pornește de la o sugestie. Îți arăt mereu de unde am luat răspunsul." : "Încarcă un PDF din panoul „Documente” din stânga. După ce apare „gata”, îl alegi aici și îl poți întreba orice."}</p>
    <button class="btn btn-primary welcome-upload" data-pick-pdf><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 14l2 2 4-4"/></svg>${selected.size ? `PDF: ${esc(docSummary([...selected]).text)} · schimbă` : "Alege PDF-ul"}</button>`;
}
function resetChat() {
  history = []; renderChatHead(); renderConvs();
  $("messages").innerHTML = `<div class="welcome">
    <div class="orb"></div>
    <h2>Ce vrei să afli azi?</h2>
    <div id="welcomeIntro">${welcomeIntro()}</div>
    <div class="suggestions">${SUGGESTIONS.map(([t, s, q]) => `<button class="sugg" data-q="${esc(q)}"><b>${esc(t)}</b><span>${esc(s)}</span></button>`).join("")}</div>
    <button class="study-banner" data-study><span class="ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg></span><span style="flex:1"><b>Mod studiu: teste cu punctaj din 100</b><span>Alegi PDF-ul, nivelul (ușor, mediu, greu) și 5–20 de întrebări. Testele se salvează și le poți reface.</span></span><span aria-hidden="true">→</span></button>
  </div>`;
}
$("messages").addEventListener("click", (e) => {
  if (e.target.closest("[data-study]")) { openStudy(); return; }
  if (e.target.closest("[data-pick-pdf]")) { openPicker("new"); return; }
  const s = e.target.closest(".sugg"); if (s) { ask(s.dataset.q); return; }
  const c = e.target.closest(".cite");
  const more = e.target.closest("[data-more]"); if (more) { revealSources(more.closest(".sources")); return; }
  if (c) { const card = c.closest(".msg")?.querySelector(`.src[data-n="${c.dataset.n}"]`); if (card) { if (card.classList.contains("extra")) revealSources(card.closest(".sources")); card.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" }); card.classList.add("hl", "open"); setTimeout(() => card.classList.remove("hl"), 1400); showSource(card); } return; }
  const src = e.target.closest(".src"); if (src) { src.classList.add("open"); showSource(src); return; }
  const cp = e.target.closest("[data-copy]");
  if (cp) { navigator.clipboard?.writeText(cp.closest(".msg").dataset.raw || "").then(() => toast("Copiat în clipboard.")); }
});

// hover a citation → tooltip with the excerpt
const tip = $("tip");
$("messages").addEventListener("mouseover", (e) => {
  const c = e.target.closest(".cite"); if (!c) return;
  const msg = c.closest(".msg"), src = msg?._sources?.[+c.dataset.n - 1]; if (!src) return;
  tip.innerHTML = `<b>${esc(src.filename)}${src.page_number ? " · pag. " + src.page_number : ""}</b>${esc(src.text.slice(0, 260))}${src.text.length > 260 ? "…" : ""}`;
  const r = c.getBoundingClientRect(); tip.classList.add("on");
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  tip.style.left = Math.max(10, Math.min(innerWidth - tw - 10, r.left + r.width / 2 - tw / 2)) + "px";
  tip.style.top = (r.top - th - 10 < 10 ? r.bottom + 10 : r.top - th - 10) + "px";
  msg.querySelector(`.src[data-n="${c.dataset.n}"]`)?.classList.add("hl");
});
$("messages").addEventListener("mouseout", (e) => {
  const c = e.target.closest(".cite"); if (!c) return;
  tip.classList.remove("on");
  c.closest(".msg")?.querySelector(`.src[data-n="${c.dataset.n}"]`)?.classList.remove("hl");
});

const scrollDown = () => { const m = $("messages"); m.scrollTop = m.scrollHeight; };

function addUser(text) {
  $("messages").querySelector(".welcome")?.remove();
  const el = document.createElement("div"); el.className = "msg user";
  el.innerHTML = `<div class="bubble">${esc(text)}</div>`;
  $("messages").appendChild(el); scrollDown();
}
function addAssistant() {
  const el = document.createElement("div"); el.className = "msg assistant";
  el.innerHTML = `<div class="av">${ICON_SPARK}</div><div class="content"><div class="stage"><span class="typing"><i></i><i></i><i></i></span><span class="lbl">Caut în documentele tale…</span></div><div class="hits"></div><div class="md"></div></div>`;
  $("messages").appendChild(el); scrollDown();
  return el;
}
// Cereri explicite de surse: atunci le afișăm pe toate, altfel doar pe cea mai bună.
const WANTS_SOURCES = /\b(surse(le)?|sursa|referin[tț]e(le)?|cit[aă]ri(le)?|sources?|references?|citations?)\b/i;
function bestSource(answer, sources) {
  // Cea mai relevantă dintre sursele citate în răspuns; dacă nu citează nimic, cea cu scorul cel mai mare.
  const cited = [...new Set([...String(answer).matchAll(/[\[【](\d{1,2})[\]】]/g)].map((m) => +m[1]))].filter((n) => n >= 1 && n <= sources.length);
  const pool = cited.length ? cited : sources.map((_, i) => i + 1);
  return pool.reduce((a, b) => ((sources[b - 1].score || 0) > (sources[a - 1].score || 0) ? b : a));
}
function renderSources(el, sources, question = "") {
  if (!sources.length) return;
  const all = WANTS_SOURCES.test(question), best = bestSource(el.dataset.raw || "", sources), hidden = all ? 0 : sources.length - 1;
  const box = document.createElement("div"); box.className = "sources" + (all ? " all" : "");
  box.innerHTML = `<div class="sources-head">${all ? `Surse · ${sources.length}` : "Sursa principală"}${hidden ? `<button type="button" class="more-src" data-more>+ încă ${hidden} ${hidden === 1 ? "sursă" : "surse"}</button>` : ""}</div><div class="src-list">${sources.map((s, i) => `
    <button class="src ${i + 1 === best ? "best" : "extra"}" data-n="${i + 1}" type="button">
      <div class="top"><span class="n">${i + 1}</span><span class="f" title="${esc(s.filename)}">${esc(s.filename)}</span></div>
      <div class="pg"><span>${s.page_number ? "pag. " + s.page_number : "—"}</span><span class="score" title="relevanță ${s.score}"><i style="width:${Math.max(4, Math.min(100, s.score * 100))}%"></i></span><span>${Math.round(s.score * 100)}%</span></div>
      <div class="snip">${esc(s.text)}</div>
      <div class="open-pdf">Vezi în PDF <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7M9 7h8v8"/></svg></div>
    </button>`).join("")}</div>`;
  el.querySelector(".content").appendChild(box);
}
function revealSources(box) {
  box.classList.add("all");
  const head = box.querySelector(".sources-head");
  head.firstChild.textContent = `Surse · ${box.querySelectorAll(".src").length}`;
  box.querySelector("[data-more]")?.remove();
}

async function ask(question) {
  question = question.trim(); if (!question || busy) return;
  busy = true; updateSend();
  addUser(question);
  const el = addAssistant(), md = el.querySelector(".md"), stage = el.querySelector(".stage");
  let answer = "", sources = [], raf = 0;
  const paint = (final) => { md.innerHTML = renderMd(answer); if (!final) { const last = md.lastElementChild || md; last.insertAdjacentHTML("beforeend", '<span class="caret"></span>'); } scrollDown(); };
  try {
    const res = await api("/chat/stream", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(currentConv ? { question, conversation_id: currentConv.id } : { question, document_ids: selected.size ? [...selected] : null, project_id: activeProject }),
    });
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = "";
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n\n")) !== -1) {
        const raw = buf.slice(0, idx); buf = buf.slice(idx + 2);
        const ev = (raw.match(/^event: (.*)$/m) || [])[1];
        const data = JSON.parse((raw.match(/^data: (.*)$/m) || [, "null"])[1]);
        if (ev === "conversation") {
          const fresh = !currentConv; currentConv = data; renderChatHead();
          if (fresh) { const now = new Date().toISOString(); convs = [{ ...data, created_at: now, updated_at: now }, ...convs.filter((c) => c.id !== data.id)]; renderConvs(); }
        }
        else if (ev === "sources") {
          sources = data; el._sources = sources;
          stage.querySelector(".lbl").textContent = sources.length ? `Am găsit ${sources.length} fragmente relevante. Scriu răspunsul…` : "Scriu răspunsul…";
          if (sources.length) el.querySelector(".hits").innerHTML = '<span>↳ căutare în vectori</span>' + sources.map((s, i) =>
            `<span class="hit" style="animation-delay:${i * 90}ms">${s.page_number ? "pag. " + s.page_number : esc(s.filename)} · ${Math.round(s.score * 100)}%</span>`).join("");
        }
        else if (ev === "token") {
          if (!answer) stage.remove();
          answer += data;
          if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(false); });
        }
      }
    }
    cancelAnimationFrame(raf); stage.remove();
    if (!answer) answer = "_Nu am primit niciun răspuns._";
    paint(true);
    finishAnswer(el, answer, sources, question);
    loadConvs();
  } catch (e) {
    stage.remove(); md.innerHTML = `<div class="err-box">${esc(e.message)}</div>`;
  } finally { busy = false; updateSend(); scrollDown(); }
}

const q = $("question");
function updateSend() { $("send").disabled = busy || !q.value.trim(); }
q.addEventListener("input", () => { q.style.height = "auto"; q.style.height = Math.min(200, q.scrollHeight) + "px"; updateSend(); });
q.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("chatForm").requestSubmit(); } });

/* ================= Dictare vocală ================= */
// Înregistrăm în browser și trimitem la /speech/transcribe (Whisper detectează singur limba).
const mic = $("mic");
let rec = null, recStream = null, recChunks = [], recTimer = null;
if (!(navigator.mediaDevices && window.MediaRecorder)) mic.classList.add("hidden");
mic.onclick = () => (rec ? stopRec() : startRec());

async function startRec() {
  try { recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (_) { toast("Permite accesul la microfon din bara de adrese a browserului.", "err"); return; }
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
  rec = new MediaRecorder(recStream, type ? { mimeType: type } : undefined);
  recChunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
  rec.onstop = onRecStop;
  rec.start();
  const t0 = Date.now();
  mic.classList.add("rec"); mic.setAttribute("aria-label", "Oprește înregistrarea"); mic.title = "Apasă ca să oprești";
  $("micTime").textContent = "0:00";
  recTimer = setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    $("micTime").textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    if (s >= 90) stopRec();
  }, 250);
}
function stopRec() { if (rec && rec.state !== "inactive") rec.stop(); }

async function onRecStop() {
  clearInterval(recTimer);
  recStream.getTracks().forEach((t) => t.stop());
  const type = rec.mimeType || "audio/webm"; rec = null;
  mic.classList.remove("rec"); mic.classList.add("busy"); mic.disabled = true;
  try {
    const blob = new Blob(recChunks, { type });
    if (blob.size < 1500) throw new Error("Nu am auzit nimic. Apasă pe microfon, vorbește, apoi apasă din nou.");
    const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
    const fd = new FormData(); fd.append("audio", blob, "dictare." + ext);
    const out = await (await api("/speech/transcribe", { method: "POST", body: fd })).json();
    if (!out.text) throw new Error("Nu am înțeles. Încearcă din nou, mai aproape de microfon.");
    q.value = (q.value.trim() ? q.value.trimEnd() + " " : "") + out.text;
    q.dispatchEvent(new Event("input")); q.focus();
  } catch (e) { toast(e.message, "err"); }
  finally { mic.classList.remove("busy"); mic.disabled = false; mic.setAttribute("aria-label", "Dictează întrebarea"); mic.title = "Dictează întrebarea (română, engleză sau orice altă limbă)"; }
}
$("chatForm").onsubmit = (e) => { e.preventDefault(); const v = q.value; if (!v.trim() || busy) return; q.value = ""; q.style.height = "auto"; ask(v); };
$("newChat").onclick = () => openPicker("new");
$("newChatSide").onclick = () => openPicker("new");

function finishAnswer(el, answer, sources, question = "") {
  el._sources = sources;
  el.dataset.raw = answer;
  renderSources(el, sources, question);
  el.querySelector(".content").insertAdjacentHTML("beforeend", `<div class="msg-tools"><button class="icon-btn" data-copy title="Copiază" aria-label="Copiază răspunsul"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/></svg></button></div>`);
}

/* ================= Conversații salvate ================= */
function setSideTab(tab) {
  $("sideTabs").dataset.tab = tab;
  document.querySelectorAll("#sideTabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  $("panelChats").classList.toggle("hidden", tab !== "chats");
  $("panelDocs").classList.toggle("hidden", tab !== "docs");
}
$("sideTabs").addEventListener("click", (e) => { const b = e.target.closest("button[data-tab]"); if (b) setSideTab(b.dataset.tab); });

const docName = (id) => docsCache.find((d) => d.id === id)?.filename;
function docSummary(ids) {
  if (!ids || !ids.length) return { pdf: false, text: "Toate documentele" };
  const names = ids.map(docName).filter(Boolean);
  if (!names.length) return { pdf: true, text: "document șters" };
  return { pdf: true, text: names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}` };
}
function timeAgo(iso) {
  const d = new Date(iso), s = (Date.now() - d) / 1000;
  if (s < 60) return "acum";
  if (s < 3600) return `acum ${Math.floor(s / 60)} min`;
  if (s < 86400) return `acum ${Math.floor(s / 3600)} h`;
  return d.toLocaleDateString("ro-RO", { day: "numeric", month: "short" });
}
function dayGroup(iso) {
  const d = new Date(iso), t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((t - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  return diff <= 0 ? "Azi" : diff === 1 ? "Ieri" : diff < 7 ? "Săptămâna aceasta" : "Mai vechi";
}
async function loadConvs() {
  try { convs = await (await api("/conversations")).json(); } catch (_) { return; }
  renderConvs();
}
let showArchived = false;
let projects = [], activeProject = null;
try { activeProject = localStorage.getItem("project"); } catch (_) {}
const projectOf = (id) => projects.find((p) => p.id === id);
async function loadProjects() {
  try { projects = await (await api("/projects")).json(); } catch (_) { projects = []; }
  if (activeProject && !projectOf(activeProject)) setProject(null); else { renderProjBar(); renderConvs(); }
}
function setProject(id) { // which project the sidebar shows; null = every conversation
  activeProject = id || null;
  try { id ? localStorage.setItem("project", id) : localStorage.removeItem("project"); } catch (_) {}
  if (activeProject && currentConv?.project_id !== activeProject && !busy) { // entering a project starts a fresh chat on its PDFs
    currentConv = null; selected.clear(); projectDocs().forEach((d) => selected.add(d));
    renderDocs(); resetChat();
  }
  renderProjBar(); renderConvs(); renderChatHead();
}
function projectDocs(id = activeProject) { // the project's PDFs that are processed and still exist
  const p = projectOf(id); if (!p) return [];
  return p.document_ids.filter((d) => docsCache.some((x) => x.id === d && x.status === "completed"));
}
function renderProjBar() {
  const b = $("projSwitch"); if (!b) return;
  const p = projectOf(activeProject), n = p ? p.document_ids.length : 0;
  b.classList.toggle("on", !!p);
  b.innerHTML = `<span class="pj-ic">${IC(p ? '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>' : '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>')}</span>
    <span class="pj-tx"><small>${p ? "Proiect" : "Proiecte"}</small><b>${esc(p ? p.name : "Toate conversațiile")}</b></span>
    ${p ? `<span class="pj-n">${n ? n + " PDF" : "fără PDF"}</span>` : projects.length ? `<span class="pj-n">${projects.length}</span>` : ""}<i class="pj-arrow">⌄</i>`;
  b.title = p ? `Proiectul „${p.name}”${p.description ? " · " + p.description : ""}. Click ca să schimbi proiectul.` : "Alege un proiect sau creează unul nou";
  $("projGear").hidden = !p;
}
let pmId = null, pmPicked = new Set();
function openProjSettings(id) {
  const p = projectOf(id); if (!p) return;
  closeProjMenu(); pmId = id; pmPicked = new Set(p.document_ids);
  $("pmName").value = p.name; $("pmDesc").value = p.description || ""; $("pmInstr").value = p.instructions || "";
  renderPmDocs(); $("projModal").classList.remove("hidden");
  setTimeout(() => $("pmName").focus(), 50);
}
function renderPmDocs() {
  const ready = docsCache.filter((d) => d.status === "completed");
  const tick = '<span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>';
  $("pmCount").textContent = pmPicked.size ? `${pmPicked.size} din ${ready.length}` : "niciunul încă";
  $("pmDocs").innerHTML = ready.length ? ready.map((d) => `<button type="button" class="pick ${pmPicked.has(d.id) ? "on" : ""}" data-pm="${esc(d.id)}"><span class="pf"><b>PDF</b></span><span class="pi"><b title="${esc(d.filename)}">${esc(d.filename)}</b><small>${d.num_pages === 1 ? "1 pagină" : fmt(d.num_pages) + " pagini"}</small></span>${tick}</button>`).join("")
    : '<div class="pm-empty">Nu ai încă PDF-uri gata. Încarcă unul și apoi îl adaugi aici.</div>';
}
$("pmDocs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pm]"); if (!b) return;
  const id = b.dataset.pm; pmPicked.has(id) ? pmPicked.delete(id) : pmPicked.add(id);
  renderPmDocs(); $("pmDocs").querySelector(`[data-pm="${CSS.escape(id)}"]`)?.focus();
});
const closeProjSettings = () => { $("projModal").classList.add("hidden"); pmId = null; };
$("pmCancel").onclick = closeProjSettings;
$("projModal").addEventListener("click", (e) => { if (e.target.id === "projModal") closeProjSettings(); });
$("projModal").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeProjSettings(); $("projGear").focus(); } });
$("pmForm").onsubmit = async (e) => {
  e.preventDefault(); if (!pmId) return;
  const name = $("pmName").value.trim();
  if (!name) { toast("Proiectul are nevoie de un nume.", "err"); $("pmName").focus(); return; }
  $("pmSave").disabled = true;
  try {
    const body = { name, description: $("pmDesc").value.trim(), instructions: $("pmInstr").value.trim(), document_ids: [...pmPicked] };
    const p = await (await api("/projects/" + pmId, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    projects = projects.map((x) => (x.id === p.id ? p : x)).sort((a, b) => a.name.localeCompare(b.name, "ro"));
    if (p.id === activeProject && !currentConv && !busy) { selected.clear(); projectDocs().forEach((d) => selected.add(d)); renderDocs(); resetChat(); }
    renderProjBar(); renderConvs(); closeProjSettings(); toast(`Proiectul „${p.name}” a fost salvat.`);
  } catch (err) { toast(err.message, "err"); }
  finally { $("pmSave").disabled = false; }
};
$("pmDelete").onclick = async () => {
  const p = projectOf(pmId); if (!p) return;
  if (!confirm(`Ștergi proiectul „${p.name}”? Conversațiile lui rămân, doar ies din proiect.`)) return;
  try {
    await api("/projects/" + p.id, { method: "DELETE" });
    projects = projects.filter((x) => x.id !== p.id);
    convs = convs.map((c) => (c.project_id === p.id ? { ...c, project_id: null } : c));
    if (currentConv?.project_id === p.id) currentConv = { ...currentConv, project_id: null };
    closeProjSettings();
    if (activeProject === p.id) setProject(null); else { renderProjBar(); renderConvs(); }
    toast(`Proiectul „${p.name}” a fost șters.`);
  } catch (err) { toast(err.message, "err"); }
};
$("projGear").onclick = () => openProjSettings(activeProject);
async function createProject(name) {
  name = name.trim().slice(0, 80); if (!name) return null;
  try {
    const p = await (await api("/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) })).json();
    projects = [...projects, p].sort((a, b) => a.name.localeCompare(b.name, "ro"));
    toast(`Proiectul „${p.name}” a fost creat.`);
    return p;
  } catch (err) { toast(err.message, "err"); return null; }
}
const projMenu = { el: null };
function closeProjMenu(refocus) {
  if (!projMenu.el) return;
  projMenu.el.remove(); projMenu.el = null; $("projSwitch").classList.remove("open");
  if (refocus) $("projSwitch").focus();
}
function openProjMenu() {
  if (projMenu.el) return closeProjMenu();
  closeConvMenu();
  const btn = $("projSwitch"), m = document.createElement("div");
  m.className = "conv-menu proj-menu"; m.setAttribute("role", "menu");
  const count = (id) => convs.filter((c) => !c.archived && (!id || c.project_id === id)).length;
  const tick = IC('<path d="M20 6L9 17l-5-5"/>');
  m.innerHTML = `<button type="button" role="menuitem" class="cm-item" data-proj="">${activeProject ? IC('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>') : tick}<span>Toate conversațiile</span><kbd>${count(null)}</kbd></button>`
    + (projects.length ? '<div class="cm-sep" role="separator"></div><div class="cm-head">Proiectele tale</div>' : "")
    + projects.map((p) => `<button type="button" role="menuitem" class="cm-item" data-proj="${esc(p.id)}">${p.id === activeProject ? tick : IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}<span>${esc(p.name)}</span><kbd>${count(p.id)}</kbd></button>`).join("")
    + `<div class="cm-sep" role="separator"></div><div class="cm-input"><input maxlength="80" placeholder="Proiect nou…" aria-label="Numele proiectului nou"><kbd>↵</kbd></div>`;
  document.body.appendChild(m); projMenu.el = m; btn.classList.add("open");
  m.style.minWidth = btn.getBoundingClientRect().width + "px"; placeProjMenu();
  m.onclick = (e) => { const b = e.target.closest("[data-proj]"); if (b) { closeProjMenu(); setProject(b.dataset.proj); } };
  m.onkeydown = async (e) => {
    const items = [...m.querySelectorAll(".cm-item, .cm-input input")], at = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); closeProjMenu(true); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
    else if (e.key === "Enter" && e.target.matches(".cm-input input")) {
      e.preventDefault(); const p = await createProject(e.target.value);
      if (p) { closeProjMenu(); setProject(p.id); openProjSettings(p.id); } // straight to choosing its PDFs
    }
    e.stopPropagation();
  };
  (m.querySelector(`[data-proj="${CSS.escape(activeProject || "")}"]`) || m.querySelector(".cm-item")).focus();
}
function placeProjMenu() { // under the switch, kept inside the screen
  const m = projMenu.el; if (!m) return;
  const r = $("projSwitch").getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + "px";
  m.style.top = Math.max(8, Math.min(innerHeight - m.offsetHeight - 8, r.bottom + 6)) + "px";
}
document.addEventListener("scroll", placeProjMenu, { capture: true, passive: true });
$("projSwitch").onclick = openProjMenu;
document.addEventListener("pointerdown", (e) => { if (projMenu.el && !projMenu.el.contains(e.target) && !e.target.closest("#projSwitch")) closeProjMenu(); }, true);
addEventListener("resize", placeProjMenu);
const convMenu = { el: null, id: null, btn: null };
function convRow(c, i) {
  const sm = docSummary(c.document_ids);
  return `<div class="conv ${currentConv?.id === c.id ? "active" : ""}${c.unread ? " unread" : ""}${c.archived ? " archived" : ""}" data-conv="${esc(c.id)}" role="button" tabindex="0" style="animation-delay:${Math.min(i, 12) * 25}ms">
      <div class="ct" title="${esc(c.title)}">${c.pinned ? '<svg class="pin" width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-label="Fixată"><path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z"/></svg>' : ""}${esc(c.title)}</div>
      <div class="cm">${sm.pdf ? '<span class="pd">PDF</span>' : "✦"}<span class="nm">${esc(sm.text)}</span><span>· ${timeAgo(c.updated_at)}</span></div>
      <button class="icon-btn" data-conv-menu title="Opțiuni" aria-label="Opțiuni pentru conversație" aria-haspopup="menu"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
    </div>`;
}
function renderConvs() {
  const box = $("convs"); if (!box) return;
  if (document.activeElement?.matches("#convs .title-edit")) return; // don't wipe a title being typed; it redraws when done
  const scope = convs.filter((c) => !activeProject || c.project_id === activeProject); // only the open project's conversations
  const live = scope.filter((c) => !c.archived);
  $("convBadge").textContent = live.length || "";
  const term = $("convSearch").value.trim().toLowerCase();
  const match = (c) => !term || c.title.toLowerCase().includes(term);
  const rank = (c) => (c.pinned ? 0 : c.section ? 1 : 2); // pinned first, then sections A-Z, then the rest newest first
  const list = live.filter(match).sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? a.section.localeCompare(b.section, "ro") : 0));
  const arch = scope.filter((c) => c.archived && match(c));
  if (!scope.length && activeProject) {
    box.innerHTML = `<div class="empty-convs"><div class="bub">${IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}</div>Nicio conversație în „${esc(projectOf(activeProject)?.name || "")}” încă.<br>Pune o întrebare și o salvez aici.</div>`;
    return;
  }
  if (!convs.length) {
    box.innerHTML = `<div class="empty-convs"><div class="bub"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg></div>Nicio conversație încă.<br>Pune o întrebare și o salvez automat aici.</div>`;
    return;
  }
  let html = "", last = "";
  if (!list.length) html = `<div class="empty-convs">${term ? "Nicio conversație nu se potrivește." : "Toate conversațiile sunt arhivate."}</div>`;
  list.forEach((c, i) => {
    const g = c.pinned ? "Fixate" : c.section ? "§" + c.section : dayGroup(c.updated_at);
    if (g !== last) { html += g[0] === "§" ? `<div class="conv-group sec">${IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}${esc(c.section)}</div>` : `<div class="conv-group">${g}</div>`; last = g; }
    html += convRow(c, i);
  });
  if (arch.length) {
    const open = showArchived || !!term;
    html += `<button type="button" class="arch-toggle${open ? " open" : ""}" data-arch-toggle aria-expanded="${open}">${IC('<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>')}<span>Arhivate</span><b>${arch.length}</b><i>›</i></button>`;
    if (open) html += arch.map(convRow).join("");
  }
  box.innerHTML = html;
  if (convMenu.el) { // a menu stays open across redraws, pinned to the new copy of its button
    const b = box.querySelector(`[data-conv="${CSS.escape(convMenu.id)}"] [data-conv-menu]`);
    if (b) { convMenu.btn = b; b.closest(".conv").classList.add("menu-open"); } else closeConvMenu();
  }
}
$("convSearch").addEventListener("input", renderConvs);
$("convs").addEventListener("click", async (e) => {
  if (e.target.closest("[data-arch-toggle]")) { showArchived = !showArchived; renderConvs(); return; }
  const item = e.target.closest("[data-conv]"); if (!item) return;
  const id = item.dataset.conv;
  const mb = e.target.closest("[data-conv-menu]");
  if (mb) { e.stopPropagation(); convMenu.id === id && convMenu.el ? closeConvMenu() : openConvMenu(id, mb); return; }
  openConv(id);
});
async function deleteConv(id) {
  if (!confirm("Ștergi conversația? Mesajele ei se pierd definitiv.")) return;
  try {
    await api("/conversations/" + id, { method: "DELETE" });
    convs = convs.filter((c) => c.id !== id);
    if (currentConv?.id === id) { currentConv = null; selected.clear(); renderDocs(); resetChat(); } else renderConvs();
    toast("Conversație ștearsă.");
  } catch (err) { toast(err.message, "err"); }
}
function convActions(c) { // the entries of a conversation's ⋯ menu, top to bottom
  return [
    { k: "unread", key: "U", label: c.unread ? "Marchează ca citită" : "Marchează ca necitită", icon: IC(c.unread ? '<path d="M20 6L9 17l-5-5"/>' : '<circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="9"/>'),
      run: () => patchConv(c.id, { unread: !c.unread }) },
    { k: "pin", key: "P", label: c.pinned ? "Anulează fixarea" : "Fixează", icon: IC('<path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5M8 12l-4-4 2-2 5 1 4-4"/>'),
      run: () => patchConv(c.id, { pinned: !c.pinned }, c.pinned ? "Conversația nu mai e fixată." : "Conversație fixată sus în listă.") },
    { k: "rename", key: "R", label: "Redenumește", icon: IC('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>'),
      run: () => { const el = document.querySelector(`[data-conv="${CSS.escape(c.id)}"] .ct`); if (el) editTitle(el, c.id); } },
    { k: "project", label: c.project_id ? "Mută în alt proiect" : "Adaugă în proiect", sub: () => projectActions(c), icon: IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M12 10v6M9 13h6"/>') },
    { k: "section", label: "Mută în secțiune", sub: () => sectionActions(c), icon: IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>') },
    { k: "archive", key: "A", label: c.archived ? "Scoate din arhivă" : "Arhivează", icon: IC('<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>'),
      run: () => patchConv(c.id, { archived: !c.archived }, c.archived ? "Conversația s-a întors în listă." : "Conversație arhivată. O găsești jos, la Arhivate.") },
    { sep: true },
    { k: "delete", key: "D", label: "Șterge", danger: true, icon: IC('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'), run: () => deleteConv(c.id) },
  ];
}
function projectActions(c) { // the "Adaugă în proiect" submenu: your projects, a new one, or none
  const move = (p) => patchConv(c.id, { project_id: p ? p.id : "" }, p ? `Conversația e acum în proiectul „${p.name}”.` : "Conversația nu mai e într-un proiect.");
  return [
    { k: "back", label: "Înapoi", icon: IC('<path d="M15 18l-6-6 6-6"/>'), sub: () => convActions(c) },
    { sep: true },
    ...projects.map((p) => ({ k: "p:" + p.id, label: p.name, icon: IC(c.project_id === p.id ? '<path d="M20 6L9 17l-5-5"/>' : '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'), run: () => c.project_id !== p.id && move(p) })),
    { input: true, placeholder: projects.length ? "Sau un proiect nou…" : "Numele proiectului nou…", run: async (v) => { const p = await createProject(v); if (p) { renderProjBar(); move(p); } } },
    ...(c.project_id ? [{ sep: true }, { k: "noproj", label: "Scoate din proiect", icon: IC('<path d="M18 6L6 18M6 6l12 12"/>'), run: () => move(null) }] : []),
  ];
}
function sectionActions(c) { // the "Mută în secțiune" submenu: existing sections, a new one, or none
  const names = [...new Set(convs.map((x) => x.section).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ro"));
  const move = (name) => patchConv(c.id, { section: name }, name ? `Conversația e acum în „${name}”.` : "Conversația nu mai e într-o secțiune.");
  return [
    { k: "back", label: "Înapoi", icon: IC('<path d="M15 18l-6-6 6-6"/>'), sub: () => convActions(c) },
    { sep: true },
    ...names.map((n) => ({ k: "s:" + n, label: n, icon: IC(c.section === n ? '<path d="M20 6L9 17l-5-5"/>' : '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'), run: () => c.section !== n && move(n) })),
    { input: true, placeholder: names.length ? "Sau o secțiune nouă…" : "Numele secțiunii noi…", run: (v) => { v = v.trim().slice(0, 60); if (v && v !== c.section) move(v); } },
    ...(c.section ? [{ sep: true }, { k: "nosec", label: "Scoate din secțiune", icon: IC('<path d="M18 6L6 18M6 6l12 12"/>'), run: () => move("") }] : []),
  ];
}
function closeConvMenu(refocus) {
  if (!convMenu.el) return;
  convMenu.el.remove(); convMenu.btn?.closest(".conv")?.classList.remove("menu-open");
  if (refocus) convMenu.btn?.focus();
  convMenu.el = convMenu.id = convMenu.btn = null;
}
function openConvMenu(id, btn) {
  closeConvMenu(); const c = convs.find((x) => x.id === id); if (!c) return;
  let acts = []; const m = document.createElement("div");
  m.className = "conv-menu"; m.setAttribute("role", "menu");
  document.body.appendChild(m);
  Object.assign(convMenu, { el: m, id, btn }); btn.closest(".conv").classList.add("menu-open");
  const fill = (list) => { // draws a list of entries; submenus replace the list in place
    acts = list;
    m.innerHTML = list.map((a, i) => a.sep ? '<div class="cm-sep" role="separator"></div>'
      : a.input ? `<div class="cm-input"><input data-i="${i}" maxlength="60" placeholder="${esc(a.placeholder)}" aria-label="${esc(a.placeholder)}"><kbd>↵</kbd></div>`
      : `<button type="button" role="menuitem" class="cm-item${a.danger ? " danger" : ""}" data-i="${i}">${a.icon}<span>${esc(a.label)}</span>${a.sub && a.k !== "back" ? '<i class="cm-arrow">›</i>' : a.key ? `<kbd>${a.key}</kbd>` : ""}</button>`).join("");
    placeConvMenu(); m.querySelector(".cm-item")?.focus();
  };
  const run = (a, v) => { if (!a || a.sep) return; if (a.sub) return fill(a.sub()); if (a.input && v === undefined) return; closeConvMenu(); a.run(v); };
  m.onclick = (e) => { const b = e.target.closest("button[data-i]"); if (b) run(acts[+b.dataset.i]); };
  m.onkeydown = (e) => {
    const items = [...m.querySelectorAll(".cm-item, .cm-input input")], at = items.indexOf(document.activeElement);
    if (e.target.matches(".cm-input input") && e.key !== "Escape" && e.key !== "ArrowDown" && e.key !== "ArrowUp") {
      if (e.key === "Enter") { e.preventDefault(); run(acts[+e.target.dataset.i], e.target.value); }
      e.stopPropagation(); return;
    }
    if (e.key === "Escape") { e.preventDefault(); closeConvMenu(true); }
    else if (e.key === "ArrowRight" && acts[+document.activeElement.dataset?.i]?.sub) { e.preventDefault(); run(acts[+document.activeElement.dataset.i]); }
    else if (e.key === "ArrowLeft" && acts[0]?.k === "back") { e.preventDefault(); run(acts[0]); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { const a = acts.find((x) => x.key === e.key.toUpperCase()); if (a) { e.preventDefault(); run(a); } }
    e.stopPropagation();
  };
  fill(convActions(c));
}
document.addEventListener("pointerdown", (e) => { if (convMenu.el && !convMenu.el.contains(e.target) && !e.target.closest("[data-conv-menu]")) closeConvMenu(); }, true);
function placeConvMenu() { // under the ⋯ button, kept inside the screen
  const m = convMenu.el; if (!m) return;
  const r = convMenu.btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.right - 6)) + "px";
  m.style.top = Math.max(8, Math.min(innerHeight - mh - 8, r.bottom + 4)) + "px";
}
addEventListener("resize", placeConvMenu); document.addEventListener("scroll", placeConvMenu, { capture: true, passive: true });
$("convs").addEventListener("keydown", (e) => {
  if (!e.target.matches("[data-conv]")) return;
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openConv(e.target.dataset.conv); }
  else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); openConvMenu(e.target.dataset.conv, e.target.querySelector("[data-conv-menu]")); }
});
$("convs").addEventListener("contextmenu", (e) => { // right click on a conversation opens its menu
  const item = e.target.closest("[data-conv]"); if (!item || e.target.closest(".title-edit")) return;
  e.preventDefault(); openConvMenu(item.dataset.conv, item.querySelector("[data-conv-menu]"));
});

async function openConv(id) {
  if (busy) return;
  try {
    const c = await (await api("/conversations/" + id)).json();
    currentConv = c;
    if (c.unread) { c.unread = false; patchConv(id, { unread: false }); } // opening it means you've read it
    selected.clear(); (c.document_ids || []).forEach((d) => { if (docName(d)) selected.add(d); });
    renderDocs();
    $("messages").innerHTML = "";
    let lastQuestion = "";
    for (const m of c.messages) {
      if (m.role === "user") { addUser(m.content); lastQuestion = m.content; continue; }
      const el = document.createElement("div"); el.className = "msg assistant";
      el.innerHTML = `<div class="av">${ICON_SPARK}</div><div class="content"><div class="md"></div></div>`;
      $("messages").appendChild(el);
      el.querySelector(".md").innerHTML = renderMd(m.content);
      finishAnswer(el, m.content, m.sources || [], lastQuestion);
    }
    if (!c.messages.length) resetChat();
    renderChatHead(); renderConvs(); scrollDown(); q.focus();
  } catch (err) { toast(err.message, "err"); }
}

function renderChatHead() {
  const head = $("chatHead"); if (!head) return;
  if (!docsCache.some((d) => d.status === "completed")) { head.innerHTML = ""; return; }
  const ids = currentConv ? currentConv.document_ids : (selected.size ? [...selected] : null);
  const chips = ids && ids.length
    ? ids.map((id) => `<span class="chip"><span class="pd">PDF</span><span title="${esc(docName(id) || "document șters")}">${esc(docName(id) || "document șters")}</span></span>`).join("")
    : '<span class="chip all"><span>✦ Toate documentele</span></span>';
  const proj = projectOf(currentConv ? currentConv.project_id : activeProject); // the project this chat belongs to
  const projChip = proj ? `<button class="ch-proj" id="chProj" type="button" title="Deschide proiectul „${esc(proj.name)}”">${IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}<span>${esc(proj.name)}</span></button><span class="ch-sep">/</span>` : "";
  head.innerHTML = `<div class="ch-title"><span class="ch-dot"></span>${projChip}<b class="${currentConv ? "ch-name" : ""}" ${currentConv ? 'id="convTitle" tabindex="0" role="button" title="Click ca să redenumești conversația"' : ""}>${esc(currentConv ? currentConv.title : "Conversație nouă")}</b>${currentConv ? '<span class="saved">✓ salvată</span><button class="ch-export" id="exportConv" type="button" title="Descarcă conversația ca fișier Markdown"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>Exportă</button>' : ""}</div>
    <div class="ch-docs"><span class="lbl">Vorbești cu</span>${chips}<button class="ch-change" id="changeDocs" type="button">schimbă</button></div>`;
  $("changeDocs").onclick = () => openPicker("change");
  if ($("exportConv")) $("exportConv").onclick = exportConv;
  if ($("chProj")) $("chProj").onclick = () => { setSideTab("chats"); if (activeProject !== proj.id) setProject(proj.id); };
  const t = $("convTitle");
  if (t) { t.onclick = () => editTitle(t, currentConv.id); t.onkeydown = (e) => { if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); editTitle(t, currentConv.id); } }; }
}
async function patchConv(id, body, done) { // saves a change to a conversation and shows it everywhere at once
  try {
    const c = await (await api("/conversations/" + id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    convs = convs.map((x) => (x.id === id ? { ...x, ...c } : x));
    if (currentConv?.id === id) currentConv = { ...currentConv, ...c };
    renderChatHead(); renderConvs(); if (done) toast(done);
    return c;
  } catch (err) { toast(err.message, "err"); }
}
function renameConv(id, title) {
  title = title.trim().slice(0, 200); const old = convs.find((c) => c.id === id);
  if (!title || title === old?.title) return;
  return patchConv(id, { title }, "Conversația a fost redenumită.");
}
function editTitle(el, id) { // the title turns into a text box: Enter saves, Esc cancels
  if (el.querySelector("input")) return;
  const old = el.textContent, html = el.innerHTML, inp = document.createElement("input");
  inp.className = "title-edit"; inp.value = old; inp.maxLength = 200; inp.setAttribute("aria-label", "Titlul conversației");
  el.textContent = ""; el.appendChild(inp); inp.focus(); inp.select();
  let done = false;
  const finish = (save) => { if (done) return; done = true; const v = inp.value; el.innerHTML = html; if (save) renameConv(id, v); renderConvs(); };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); finish(false); } };
  inp.onclick = (e) => e.stopPropagation();
  inp.onblur = () => finish(true);
}
async function exportConv() { // the whole conversation as a Markdown file, with the pages each answer came from
  if (!currentConv) return;
  try {
    const c = await (await api("/conversations/" + currentConv.id)).json();
    const docs = (c.document_ids || []).map((id) => docName(id) || "document șters");
    const lines = [`# ${c.title}`, "", `_Exportat din Lumen pe ${new Date().toLocaleString("ro-RO")}_`, "", `**Documente:** ${docs.length ? docs.join(", ") : "toate documentele"}`, ""];
    for (const m of c.messages) {
      lines.push("---", "", m.role === "user" ? "### Tu" : "### Lumen", "", m.content.trim(), "");
      const src = [...new Map((m.sources || []).map((x) => [`${x.filename}|${x.page_number}`, x])).values()];
      if (m.role !== "user" && src.length) lines.push("**Surse:** " + src.map((x) => `${x.filename}${x.page_number ? `, p. ${x.page_number}` : ""}`).join(" · "), "");
    }
    const name = (c.title || "conversatie").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "conversatie";
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.join(String.fromCharCode(10))], { type: "text/markdown;charset=utf-8" })); a.download = name + ".md";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("Conversația a fost descărcată.");
  } catch (err) { toast(err.message, "err"); }
}
async function syncConvDocs() {
  if (!currentConv) return;
  try {
    const body = selected.size ? { document_ids: [...selected] } : { all_documents: true };
    currentConv = await (await api("/conversations/" + currentConv.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    convs = convs.map((c) => (c.id === currentConv.id ? currentConv : c));
    renderChatHead(); renderConvs();
  } catch (err) { toast(err.message, "err"); }
}

/* ---- alegerea PDF-urilor pentru o conversație ---- */
let pickMode = "new", picked = new Set();
function openPicker(mode) {
  if (busy) return;
  const ready = docsCache.filter((d) => d.status === "completed");
  if (!ready.length) { toast("Încarcă mai întâi un PDF și așteaptă să apară „gata”.", "err"); setSideTab("docs"); return; }
  pickMode = mode;
  picked = new Set(mode === "change" ? [...selected] : projectDocs().length ? projectDocs() : ready.length === 1 ? [ready[0].id] : []);
  $("pickTitle").innerHTML = mode === "new" ? "Despre ce <em>vorbim</em>?" : "Schimbă <em>documentele</em>";
  $("pickSub").textContent = mode === "new" ? "Alege PDF-ul (sau mai multe) pentru conversația nouă. Răspunsurile vor veni doar din ele." : "Alege în ce documente caut de acum înainte în această conversație.";
  $("pickGo").textContent = mode === "new" ? "Începe conversația" : "Salvează";
  renderPicker();
  $("picker").classList.remove("hidden");
  setTimeout(() => $("pickList").querySelector(".pick")?.focus(), 50);
}
function renderPicker() {
  const ready = docsCache.filter((d) => d.status === "completed");
  const tick = '<span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>';
  $("pickList").innerHTML = (ready.length > 1 ? `<button type="button" class="pick ${picked.size ? "" : "on"}" data-pick="*"><span class="pa"><svg width="17" height="17" viewBox="0 0 24 24" fill="#fff"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg></span><span class="pi"><b>Toate documentele</b><small>Caut în toate cele ${ready.length} PDF-uri</small></span>${tick}</button>` : "")
    + ready.map((d, i) => `<button type="button" class="pick ${picked.has(d.id) ? "on" : ""}" data-pick="${esc(d.id)}" style="animation-delay:${(i + 1) * 40}ms"><span class="pf"><b>PDF</b></span><span class="pi"><b title="${esc(d.filename)}">${esc(d.filename)}</b><small>${fmt(d.num_pages)} pagini · ${fmt(d.num_chunks)} fragmente</small></span>${tick}</button>`).join("");
}
$("pickList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pick]"); if (!b) return;
  const id = b.dataset.pick;
  if (id === "*") picked.clear(); else picked.has(id) ? picked.delete(id) : picked.add(id);
  renderPicker();
  $("pickList").querySelector(`[data-pick="${CSS.escape(id)}"]`)?.focus();
});
const closePicker = () => $("picker").classList.add("hidden");
$("pickCancel").onclick = closePicker;
$("picker").addEventListener("click", (e) => { if (e.target.id === "picker") closePicker(); });
$("pickGo").onclick = () => {
  selected.clear(); picked.forEach((id) => selected.add(id));
  closePicker();
  if (pickMode === "new") { currentConv = null; renderDocs(); resetChat(); setSideTab("chats"); q.focus(); }
  else { renderDocs(); syncConvDocs(); }
};

/* ================= PDF în dreapta, cu fragmentul evidențiat ================= */
const viewer = { doc: null, name: "", page: 1, count: 1, chunk: null, srcPage: 1, quote: "", url: null, seq: 0 };
function showSource(card) {
  const src = card.closest(".msg")?._sources?.[+card.dataset.n - 1]; if (!src) return;
  document.querySelectorAll(".src.viewing").forEach((x) => x.classList.remove("viewing"));
  card.classList.add("viewing");
  openViewer(src);
}
async function openViewer(src) {
  if (!src?.document_id) return;
  Object.assign(viewer, { doc: src.document_id, name: src.filename, chunk: src.chunk_id, srcPage: src.page_number || 1, quote: src.text || "" });
  $("vName").textContent = src.filename;
  $("vName").title = src.filename;
  $("viewer").classList.remove("hidden"); $("workspace").classList.add("viewing");
  await showPage(viewer.srcPage);
}
async function showPage(n) {
  const my = ++viewer.seq, onSource = n === viewer.srcPage && viewer.chunk;
  $("vBody").classList.add("loading");
  try {
    const [hl, blob] = await Promise.all([
      api(`/documents/${viewer.doc}/pages/${n}/highlights` + (onSource ? `?chunk_id=${encodeURIComponent(viewer.chunk)}` : "")).then((r) => r.json()),
      api(`/documents/${viewer.doc}/pages/${n}/image`).then((r) => r.blob()),
    ]);
    if (my !== viewer.seq) return;
    if (viewer.url) URL.revokeObjectURL(viewer.url);
    viewer.url = URL.createObjectURL(blob); viewer.page = n; viewer.count = hl.page_count;
    $("vImg").src = viewer.url;
    $("vWrap").style.aspectRatio = `${hl.width} / ${hl.height}`;
    $("vHl").innerHTML = hl.rects.map((r, i) => `<i style="left:${r[0] * 100}%;top:${r[1] * 100}%;width:${(r[2] - r[0]) * 100}%;height:${(r[3] - r[1]) * 100}%;animation-delay:${150 + i * 70}ms"></i>`).join("");
    $("vPage").textContent = `${n} / ${hl.page_count}`;
    $("vPrev").disabled = n <= 1; $("vNext").disabled = n >= hl.page_count;
    $("vFoot").innerHTML = onSource ? `<b>Fragmentul citat${hl.rects.length ? "" : " · nu l-am putut localiza exact pe pagină"}</b>${esc(viewer.quote.slice(0, 320))}${viewer.quote.length > 320 ? "…" : ""}` : "";
    requestAnimationFrame(() => {
      const first = $("vHl").firstElementChild, body = $("vBody");
      body.scrollTo({ top: first ? Math.max(0, $("vWrap").offsetTop + first.offsetTop - 90) : 0, behavior: "smooth" });
    });
  } catch (err) { if (my === viewer.seq) toast(err.message, "err"); }
  finally { if (my === viewer.seq) $("vBody").classList.remove("loading"); }
}
function closeViewer() {
  $("viewer").classList.add("hidden"); $("workspace").classList.remove("viewing");
  document.querySelectorAll(".src.viewing").forEach((x) => x.classList.remove("viewing"));
  if (viewer.url) { URL.revokeObjectURL(viewer.url); viewer.url = null; }
  viewer.seq++;
}
$("vPrev").onclick = () => viewer.page > 1 && showPage(viewer.page - 1);
$("vNext").onclick = () => viewer.page < viewer.count && showPage(viewer.page + 1);
$("vClose").onclick = closeViewer;
$("vOpen").onclick = async () => {
  try {
    const blob = await (await api(`/documents/${viewer.doc}/file`)).blob();
    window.open(URL.createObjectURL(blob) + `#page=${viewer.page}`, "_blank", "noopener");
  } catch (err) { toast(err.message, "err"); }
};
document.addEventListener("keydown", (e) => { // shortcuts: Ctrl+K searches the conversations, / jumps to the question box
  if ($("app").classList.contains("hidden") || !$("study").classList.contains("hidden")) return;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setSideTab("chats"); $("convSearch").focus(); $("convSearch").select(); return; }
  if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest("input, textarea, [contenteditable]")) { e.preventDefault(); q.focus(); }
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("picker").classList.contains("hidden")) closePicker();
  else if (!$("viewer").classList.contains("hidden")) closeViewer();
});



/* ================= Mod studiu: teste salvate ================= */
const LEVELS = {
  usor: { name: "Ușor", em: "🌱", bars: 1, desc: "Fapte spuse direct în text, variante ușor de deosebit." },
  mediu: { name: "Mediu", em: "⚡", bars: 2, desc: "Înțelegere: cauze, scopuri, consecințe. Variante plauzibile." },
  greu: { name: "Greu", em: "🔥", bars: 3, desc: "Detalii exacte și deducții. Variante foarte apropiate." },
};
const COUNTS = [5, 10, 15, 20];
const T = { tests: [], cur: null, view: "setup", docs: new Set(), lvl: "mediu", cnt: 10, run: null, result: null, genSeq: 0, timer: null };
const srcLabel = (s) => s ? `${esc(s.filename)}${s.page_number ? " · pag. " + s.page_number : ""}` : "";
const scoreClass = (v) => v == null ? "new" : v >= 80 ? "good" : v >= 50 ? "mid" : "bad";
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
const qWord = (n) => n === 1 ? "întrebare" : "întrebări";
const TICK = '<span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>';
const ICON_TRASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>';

function openStudy() {
  if (busy) return;
  closeViewer();
  $("workspace").classList.add("hidden");
  $("study").classList.remove("hidden");
  $("openStudy").classList.add("hidden");
  if (location.hash !== "#studiu") window.history.pushState(null, "", "#studiu");
  if (T.view === "setup") resetSetup();
  renderStage();
  loadTests();
}
function closeStudy(silent = false) {
  stopTimer();
  $("study").classList.add("hidden");
  $("workspace").classList.remove("hidden");
  $("openStudy").classList.remove("hidden");
  if (location.hash === "#studiu") window.history.replaceState(null, "", location.pathname);
  if (!silent) $("question").focus();
}
window.addEventListener("popstate", () => {
  if ($("app").classList.contains("hidden")) return;
  if (location.hash === "#studiu") openStudy(); else closeStudy(true);
});
$("openStudy").onclick = () => openStudy();
$("studyBack").onclick = () => { if (leaveRunOk()) closeStudy(); };
$("newTestSide").onclick = () => { if (leaveRunOk()) newTest(); };

/* ---- lista de teste din stânga ---- */
async function loadTests() {
  try { T.tests = await (await api("/study/tests")).json(); } catch (_) { return; }
  if (T.view === "setup" && $("tKick")) updateSetup();
  renderTests();
}
function renderTests() {
  $("testCount").textContent = T.tests.length || "";
  if (!T.tests.length) {
    $("tests").innerHTML = `<div class="empty-convs"><div class="bub" style="border-radius:16px">📝</div>Niciun test încă.<br>Alege un PDF și generează primul test.</div>`;
    return;
  }
  let html = "", last = "";
  T.tests.forEach((t, i) => {
    const g = dayGroup(t.created_at);
    if (g !== last) { html += `<div class="conv-group">${g}</div>`; last = g; }
    const sm = docSummary(t.document_ids), sc = t.last_score;
    html += `<div class="conv test-item ${T.cur?.id === t.id ? "active" : ""}" data-test="${esc(t.id)}" role="button" tabindex="0" style="animation-delay:${Math.min(i, 12) * 25}ms">
      <div class="ct"><span>${esc(t.title)}</span><span class="lvl-tag lvl-${esc(t.difficulty)}">${LEVELS[t.difficulty]?.name || esc(t.difficulty)}</span></div>
      <div class="cm">${sm.pdf ? '<span class="pd">PDF</span>' : "✦"}<span class="nm">${esc(sm.text)}</span><span>· ${t.num_questions} ${qWord(t.num_questions)}</span></div>
      <span class="sc ${scoreClass(sc)}" title="${sc == null ? "Nerezolvat" : `Ultimul punctaj ${sc}/100 · cel mai bun ${t.best_score}/100 · ${t.attempts} încercări`}">${sc == null ? "NOU" : sc}</span>
      <button class="icon-btn danger" data-del-test title="Șterge testul" aria-label="Șterge testul">${ICON_TRASH}</button>
    </div>`;
  });
  $("tests").innerHTML = html;
}
$("tests").addEventListener("click", async (e) => {
  const item = e.target.closest("[data-test]"); if (!item) return;
  const id = item.dataset.test;
  if (e.target.closest("[data-del-test]")) {
    const t = T.tests.find((x) => x.id === id);
    if (!confirm(`Ștergi „${t?.title || "testul"}”? Întrebările și punctajele lui se pierd.`)) return;
    try {
      await api(`/study/tests/${id}`, { method: "DELETE" });
      T.tests = T.tests.filter((x) => x.id !== id);
      if (T.cur?.id === id) { T.cur = null; stopTimer(); T.view = "setup"; resetSetup(); renderStage(); }
      renderTests(); toast("Testul a fost șters.");
    } catch (err) { toast(err.message, "err"); }
    return;
  }
  if (T.cur?.id === id && T.view !== "setup" && T.view !== "gen") return;
  if (leaveRunOk()) openTest(id);
});
$("tests").addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-test]")) { e.preventDefault(); e.target.click(); }
});

function leaveRunOk() {
  const r = T.run;
  if (T.view !== "run" || !r || r.practice || !r.answers.some((a) => a !== null)) return true;
  return confirm("Ai un test în desfășurare. Renunți la el? Răspunsurile de până acum nu se salvează.");
}
async function openTest(id) {
  stopTimer();
  try {
    T.cur = await (await api(`/study/tests/${id}`)).json();
  } catch (err) { toast(err.message, "err"); return; }
  renderTests();
  const last = T.cur.history[T.cur.history.length - 1];
  if (last) showResult(last, null, false); else startRun();
}

/* ---- meniul de test nou ---- */
function readyDocs() { return docsCache.filter((d) => d.status === "completed"); }
function resetSetup() {
  const ready = readyDocs(), ids = new Set(ready.map((d) => d.id));
  T.docs = new Set([...selected].filter((id) => ids.has(id)));
  if (!T.docs.size && ready.length === 1) T.docs.add(ready[0].id);
}
function newTest() {
  stopTimer(); T.cur = null; T.run = null; T.view = "setup";
  resetSetup(); renderTests(); renderStage();
}
function nextTestNumber() { return Math.max(0, ...T.tests.map((t) => t.number)) + 1; }

function renderStage() {
  const body = $("stageBody");
  body.style.animation = "none"; void body.offsetWidth; body.style.animation = "";
  if (T.view === "setup") renderSetup();
  else if (T.view === "gen") renderGen();
  else if (T.view === "run") renderRun(true);
  else if (T.view === "result") renderResult();
  else if (T.view === "review") renderReview();
  $("studyStage").scrollTop = 0;
}

function renderSetup() {
  const ready = readyDocs();
  if (!ready.length) {
    $("stageBody").innerHTML = `<div class="study-empty glass"><div class="orb" style="width:74px;height:74px"></div>
      <h3 style="margin:0;font-size:20px">Încă nu ai documente procesate</h3>
      <p>Încarcă un PDF și așteaptă să apară „gata”. Apoi îți generez teste din el, cu punctaj din 100.</p>
      <button class="btn btn-primary" data-upload>Încarcă un PDF</button></div>`;
    return;
  }
  $("stageBody").innerHTML = `<div class="setup">
    <div class="setup-hero"><span class="kick" id="tKick">Test nou · Test ${nextTestNumber()}</span>
      <h2 class="stage-h2">Verifică-te din <em>documentele tale</em></h2>
      <p class="stage-p">Alege PDF-urile, nivelul și câte întrebări vrei. Corectez fiecare răspuns pe loc, iar la final primești un punctaj din 100.</p></div>
    <section class="setup-step glass"><div class="step-h"><span class="n">1</span><div><b>Din ce PDF-uri?</b><small id="tDocsSub"></small></div></div><div class="pick-grid" id="tDocs"></div></section>
    <section class="setup-step glass"><div class="step-h"><span class="n">2</span><div><b>Dificultate</b><small>Cât de grele să fie întrebările și variantele greșite</small></div></div>
      <div class="lvls" role="radiogroup" aria-label="Dificultate">${Object.entries(LEVELS).map(([k, l]) => `
        <button type="button" class="lvl-card" data-lvl="${k}" role="radio"><span class="em">${l.em}</span><b>${l.name}</b><small>${l.desc}</small>
          <span class="bars">${[1, 2, 3].map((n) => `<i class="${n <= l.bars ? "f" : ""}"></i>`).join("")}</span></button>`).join("")}</div></section>
    <section class="setup-step glass"><div class="step-h"><span class="n">3</span><div><b>Câte întrebări?</b><small>Cu cât sunt mai multe, cu atât acoperă mai mult din document</small></div></div>
      <div class="counts" role="radiogroup" aria-label="Număr de întrebări">${COUNTS.map((n) => `<button type="button" class="cnt" data-cnt="${n}" role="radio">${n}<small>~${Math.max(2, Math.round(n * 0.6))} min</small></button>`).join("")}</div></section>
    <div class="setup-go"><div class="sum" id="tSum"></div>
      <button class="btn btn-primary go-btn" id="genTest" type="button"><span class="sp">✦</span>Generează test</button></div>
  </div>`;
  updateSetup();
}
function updateSetup() {
  const ready = readyDocs();
  $("tDocs").innerHTML = (ready.length > 1 ? `<button type="button" class="pick ${T.docs.size ? "" : "on"}" data-tpick="*"><span class="pa"><svg width="17" height="17" viewBox="0 0 24 24" fill="#fff"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg></span><span class="pi"><b>Toate documentele</b><small>Întrebări din toate cele ${ready.length} PDF-uri</small></span>${TICK}</button>` : "")
    + ready.map((d) => `<button type="button" class="pick ${T.docs.has(d.id) ? "on" : ""}" data-tpick="${esc(d.id)}"><span class="pf"><b>PDF</b></span><span class="pi"><b title="${esc(d.filename)}">${esc(d.filename)}</b><small>${fmt(d.num_pages)} pagini</small></span>${TICK}</button>`).join("");
  $("tDocsSub").textContent = !T.docs.size ? (ready.length === 1 ? "Un singur document" : "Toate documentele") : `${T.docs.size} ${T.docs.size === 1 ? "document ales" : "documente alese"}`;
  document.querySelectorAll("[data-lvl]").forEach((b) => { b.classList.toggle("on", b.dataset.lvl === T.lvl); b.setAttribute("aria-checked", String(b.dataset.lvl === T.lvl)); });
  document.querySelectorAll("[data-cnt]").forEach((b) => { b.classList.toggle("on", +b.dataset.cnt === T.cnt); b.setAttribute("aria-checked", String(+b.dataset.cnt === T.cnt)); });
  const names = ready.filter((d) => T.docs.has(d.id)).map((d) => d.filename);
  const from = !T.docs.size ? (ready.length === 1 ? ready[0].filename : "toate documentele") : names.length === 1 ? names[0] : `${names.length} documente`;
  $("tKick").textContent = `Test nou · Test ${nextTestNumber()}`;
  $("tSum").innerHTML = `<b>Test ${nextTestNumber()}</b> · ${LEVELS[T.lvl].em} ${LEVELS[T.lvl].name} · <b>${T.cnt}</b> întrebări · din <b>${esc(from)}</b>`;
}

async function generateTest() {
  const seq = ++T.genSeq, body = { document_ids: T.docs.size ? [...T.docs] : null, difficulty: T.lvl, num_questions: T.cnt };
  T.view = "gen"; T.cur = null; renderTests(); renderStage();
  const steps = [...document.querySelectorAll(".gen-steps div")];
  let k = 0;
  const tick = setInterval(() => {
    if (k < steps.length - 1) { steps[k].className = "ok"; steps[++k].className = "on"; }
  }, 2600);
  try {
    const test = await (await api("/study/tests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    if (seq !== T.genSeq || T.view !== "gen") return;
    T.cur = test;
    if (test.num_questions < body.num_questions) toast(`Am găsit material doar pentru ${test.num_questions} ${qWord(test.num_questions)}.`);
    await loadTests();
    startRun();
  } catch (err) {
    if (seq !== T.genSeq) return;
    T.view = "setup"; renderStage(); toast(err.message, "err");
  } finally { clearInterval(tick); }
}
function renderGen() {
  $("stageBody").innerHTML = `<div class="gen glass"><div class="orb" style="width:84px;height:84px"></div>
    <span class="kick">Test ${nextTestNumber()} · ${LEVELS[T.lvl].name} · ${T.cnt} întrebări</span>
    <h3 style="margin-top:8px">Îți pregătesc testul…</h3>
    <div class="gen-steps"><div class="on"><i></i>Aleg fragmente din tot documentul</div><div><i></i>Scriu întrebările și variantele</div><div><i></i>Verific răspunsurile corecte</div><div><i></i>Amestec variantele</div></div></div>`;
}

/* ---- rezolvarea testului ---- */
function startRun(only = null) {
  const n = T.cur.questions.length;
  T.run = { order: only ? [...only] : [...Array(n).keys()], pos: 0, answers: Array(n).fill(null), picked: null, flipped: false, start: Date.now(), practice: !!only };
  T.view = "run"; renderTests(); renderStage();
  stopTimer();
  T.timer = setInterval(() => { const el = $("tTimer"); if (el) el.textContent = "⏱ " + mmss((Date.now() - T.run.start) / 1000); else stopTimer(); }, 1000);
}
function stopTimer() { clearInterval(T.timer); T.timer = null; }

function renderRun(enter = false) {
  const r = T.run, t = T.cur, qi = r.order[r.pos], q = t.questions[qi], answered = r.picked !== null;
  const ok = answered && r.picked === q.answer;
  const good = r.order.filter((i) => r.answers[i] !== null && r.answers[i] === t.questions[i].answer).length;
  $("stageBody").innerHTML = `
    <div class="run-top">
      <div><span class="kick">${esc(t.title)} · ${LEVELS[t.difficulty]?.name || ""}${r.practice ? " · exersezi greșelile" : ""}</span>
        <h2>Întrebarea ${r.pos + 1} <span>/ ${r.order.length}</span></h2></div>
      <span class="grow"></span>
      <div class="run-meta"><span class="chip ok">✓ ${good} corecte</span><span class="chip" id="tTimer">⏱ ${mmss((Date.now() - r.start) / 1000)}</span>
        <button class="btn btn-ghost sm" data-quit type="button">Renunță</button></div>
    </div>
    <div class="segs">${r.order.map((i, p) => `<i class="${r.answers[i] === null ? (p === r.pos ? "cur" : "") : r.answers[i] === t.questions[i].answer ? "r" : "w"}"></i>`).join("")}</div>
    <div class="card3d has-choices test-card ${r.flipped ? "flipped" : ""} ${answered ? (ok ? "ok" : "ko") : ""} ${enter ? "enter" : ""}" id="tCard">
      <div class="flip">
        <div class="face front"><div class="tag">Întrebarea ${r.pos + 1}</div><div class="q">${esc(q.question)}</div>
          <div class="choices">${q.options.map((o, i) => {
            const cls = !answered ? "" : i === q.answer ? "right" : i === r.picked ? "wrong" : "";
            return `<button type="button" class="opt choice ${cls}" data-tans="${i}" ${answered ? "disabled" : ""}><span class="l">${"ABCD"[i]}</span><span>${esc(o)}</span></button>`;
          }).join("")}</div>
          <div class="hint2">${answered ? '<button class="btn btn-ghost sm" data-tflip type="button">Vezi explicația ↻</button>' : "Alege varianta corectă"}</div></div>
        <div class="face back">${answered ? `<div class="tag">Întrebarea ${r.pos + 1}</div>
          <div class="verdict">${ok ? "Corect ✓" : "Greșit ✗"}</div>
          ${ok ? "" : `<div class="picked">Răspunsul corect: ${"ABCD"[q.answer]}. ${esc(q.options[q.answer])}</div>`}
          ${q.explanation ? `<div class="why">💡 ${esc(q.explanation)}</div>` : ""}
          ${q.source ? `<div class="src-pill">↳ ${srcLabel(q.source)}</div>` : ""}
          <div class="back-row"><button class="btn btn-white" data-tnext type="button">${r.pos + 1 < r.order.length ? "Următoarea întrebare →" : "Vezi punctajul →"}</button>
            <button class="btn btn-clear sm" data-tflip type="button">↻ Variantele</button></div>` : ""}</div>
      </div>
    </div>
    <div class="kbd-hint"><kbd>A</kbd>–<kbd>D</kbd> alege · <kbd>Enter</kbd> următoarea · <kbd>Spațiu</kbd> întoarce cardul</div>`;
}
function pickAnswer(i) {
  const r = T.run; if (!r || r.picked !== null) return;
  const qi = r.order[r.pos], ok = i === T.cur.questions[qi].answer;
  r.picked = i; r.answers[qi] = i; r.flipped = false;
  renderRun(false); if (ok) burst();
  // Cardul se întoarce singur și arată verdictul, răspunsul corect și explicația.
  const pos = r.pos;
  setTimeout(() => { if (T.run === r && r.pos === pos && T.view === "run") { r.flipped = true; $("tCard")?.classList.add("flipped"); } }, ok ? 850 : 1100);
}
function nextQuestion() {
  const r = T.run; if (!r || r.picked === null) return;
  if (r.pos + 1 < r.order.length) { r.pos++; r.picked = null; r.flipped = false; renderRun(true); return; }
  finishRun();
}
async function finishRun() {
  const r = T.run, t = T.cur, secs = (Date.now() - r.start) / 1000;
  stopTimer();
  if (r.practice) {
    const correct = r.order.filter((i) => r.answers[i] === t.questions[i].answer).length;
    showResult({ answers: r.answers, correct, total: r.order.length, score: Math.round(correct * 100 / r.order.length) }, secs, true);
    return;
  }
  try {
    const attempt = await (await api(`/study/tests/${t.id}/attempts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers: r.answers }) })).json();
    t.history.push(attempt);
    showResult(attempt, secs, false);
    loadTests();
  } catch (err) { toast(err.message, "err"); startTimerResume(); }
}
function startTimerResume() { T.view = "run"; renderRun(false); }
$("stageBody").addEventListener("click", (e) => { if (e.target.closest("[data-upload]")) { closeStudy(true); setSideTab("docs"); } }, true);

/* ---- rezultat și greșeli ---- */
function showResult(attempt, secs, practice) {
  const qs = T.cur.questions, order = practice ? T.run.order : [...qs.keys()];
  const wrong = order.filter((i) => attempt.answers[i] !== qs[i].answer);
  T.result = { attempt, secs, practice, order, wrong };
  T.view = "result"; renderStage();
  if (attempt.score >= 80) setTimeout(burst, 300);
}
function verdict(score) {
  if (score === 100) return ["Perfect! 🏆", "52,211,153"];
  if (score >= 80) return ["Excelent! 🎉", "52,211,153"];
  if (score >= 50) return ["Bine, mai ai puțin 💪", "251,191,36"];
  return ["Mai repetă materia 📚", "251,113,133"];
}
function renderResult() {
  const { attempt: a, secs, practice, order, wrong } = T.result, t = T.cur;
  const [title, rc] = verdict(a.score), C = 2 * Math.PI * 52;
  const hist = practice ? [] : t.history.slice(-8);
  $("stageBody").innerHTML = `
    <div class="res-hero glass" style="--rc:${rc}">
      <div class="score-ring"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" id="scoreArc" cx="60" cy="60" r="52" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
        <div class="num"><div><b id="scoreNum">0</b><small>din 100</small></div></div></div>
      <div class="res-txt"><span class="kick">${esc(t.title)} · ${LEVELS[t.difficulty]?.name || ""} · ${practice ? "exersare (nu se salvează)" : `încercarea ${t.history.length}`}</span>
        <h2>${title}</h2>
        <p>Ai răspuns corect la <b>${a.correct} din ${a.total}</b> ${qWord(a.total)}${secs ? ` în <b>${mmss(secs)}</b>` : ""}.${!practice && t.history.length > 1 ? ` Cel mai bun punctaj: <b>${Math.max(...t.history.map((h) => h.score))}</b>.` : ""}</p>
        <div class="res-actions">
          <button class="btn btn-primary" data-retake type="button">↻ Refă testul</button>
          ${wrong.length ? `<button class="btn btn-warn" data-review type="button">Vezi greșelile (${wrong.length})</button><button class="btn btn-ghost" data-practice type="button">Exersează doar greșelile</button>` : '<button class="btn btn-ok" type="button" disabled>Nicio greșeală ✓</button>'}
          <button class="btn btn-ghost" data-newtest type="button">+ Test nou</button>
        </div></div>
    </div>
    <div class="res-grid">
      <div class="res-card glass"><h3>Răspunsurile tale <span>apasă pe una</span></h3>
        <div class="dots">${order.map((i, p) => `<button type="button" class="${a.answers[i] === t.questions[i].answer ? "r" : "w"}" data-goq="${i}" style="animation-delay:${p * 30}ms" title="Întrebarea ${p + 1}">${p + 1}</button>`).join("")}</div></div>
      <div class="res-card glass"><h3>Istoric <span>${practice ? "" : `${t.history.length} ${t.history.length === 1 ? "încercare" : "încercări"}`}</span></h3>
        ${hist.length ? `<div class="hist">${hist.map((h, i) => `<div class="${i === hist.length - 1 ? "last" : ""}"><span>${h.score}</span><i style="height:${Math.max(4, h.score)}%;animation-delay:${i * 60}ms"></i><span>#${t.history.length - hist.length + i + 1}</span></div>`).join("")}</div>`
          : '<p style="color:var(--faint);font-size:13.5px;margin:0">Exersarea greșelilor nu intră în istoric. Refă testul întreg ca să-ți îmbunătățești punctajul.</p>'}</div>
    </div>`;
  requestAnimationFrame(() => {
    const arc = $("scoreArc"); if (arc) arc.style.strokeDashoffset = C - C * a.score / 100;
    countUp($("scoreNum"), a.score);
  });
}
function countUp(el, to) {
  if (!el) return;
  if (reduceMotion) { el.textContent = to; return; }
  const t0 = performance.now();
  const step = (now) => { const p = Math.min(1, (now - t0) / 1300); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function renderReview(focus = null) {
  const { attempt: a, wrong, order } = T.result, t = T.cur;
  const list = focus != null ? [focus] : wrong;
  $("stageBody").innerHTML = `
    <div class="run-top"><div><span class="kick">${esc(t.title)} · ${focus != null ? "o întrebare" : "greșeli"}</span>
      <h2>${focus != null ? `Întrebarea ${order.indexOf(focus) + 1}` : `Întrebările greșite <span>${wrong.length} din ${order.length}</span>`}</h2></div><span class="grow"></span>
      <div class="run-meta"><button class="btn btn-ghost sm" data-back-result type="button">← Rezultat</button>${wrong.length ? '<button class="btn btn-ghost sm" data-practice type="button">Exersează greșelile</button>' : ""}<button class="btn btn-primary sm" data-retake type="button">↻ Refă testul</button></div></div>
    ${list.length ? list.map((i, k) => {
      const q = t.questions[i], mine = a.answers[i], ok = mine === q.answer;
      return `<article class="rev glass" style="animation-delay:${k * 50}ms"><div class="rq"><span class="n" style="${ok ? "color:#6ee7b7;background:rgba(52,211,153,.12);border-color:rgba(52,211,153,.4)" : ""}">${order.indexOf(i) + 1}</span><span>${esc(q.question)}</span></div>
        <div class="ropts">${q.options.map((o, j) => `<div class="opt ${j === q.answer ? "right" : j === mine ? "wrong" : "dim"}"><span class="l">${"ABCD"[j]}</span><span>${esc(o)}</span>${j === q.answer ? "<em>corect</em>" : j === mine ? "<em>ales de tine</em>" : ""}</div>`).join("")}</div>
        ${mine == null ? '<div class="explain" style="background:rgba(251,191,36,.08);color:#fde68a">Nu ai răspuns la această întrebare.</div>' : ""}
        ${q.explanation ? `<div class="explain">💡 ${esc(q.explanation)}</div>` : ""}
        ${q.source ? `<div class="src-pill">↳ ${srcLabel(q.source)}</div>` : ""}</article>`;
    }).join("") : '<div class="all-good glass"><div class="big">🏆</div><h3>Nicio greșeală!</h3><p style="color:var(--muted)">Ai răspuns corect la toate întrebările.</p></div>'}`;
}

/* ---- evenimente în zona principală ---- */
$("stageBody").addEventListener("click", (e) => {
  const tp = e.target.closest("[data-tpick]");
  if (tp) { const id = tp.dataset.tpick; if (id === "*") T.docs.clear(); else T.docs.has(id) ? T.docs.delete(id) : T.docs.add(id); updateSetup(); $("tDocs").querySelector(`[data-tpick="${CSS.escape(id)}"]`)?.focus(); return; }
  const lv = e.target.closest("[data-lvl]"); if (lv) { T.lvl = lv.dataset.lvl; updateSetup(); return; }
  const cn = e.target.closest("[data-cnt]"); if (cn) { T.cnt = +cn.dataset.cnt; updateSetup(); return; }
  if (e.target.closest("#genTest")) { generateTest(); return; }
  const an = e.target.closest("[data-tans]"); if (an) { pickAnswer(+an.dataset.tans); return; }
  if (e.target.closest("[data-tnext]")) { nextQuestion(); return; }
  if (e.target.closest("[data-tflip]")) { T.run.flipped = !T.run.flipped; $("tCard").classList.toggle("flipped", T.run.flipped); $("tCard").classList.remove("enter"); return; }
  if (e.target.closest("[data-quit]")) { if (leaveRunOk()) { stopTimer(); const last = T.cur.history[T.cur.history.length - 1]; if (last) showResult(last, null, false); else newTest(); } return; }
  if (e.target.closest("[data-retake]")) { startRun(); return; }
  if (e.target.closest("[data-practice]")) { startRun(T.result.wrong); return; }
  if (e.target.closest("[data-review]")) { T.view = "review"; renderStage(); return; }
  if (e.target.closest("[data-back-result]")) { T.view = "result"; renderStage(); return; }
  const gq = e.target.closest("[data-goq]"); if (gq) { T.view = "review"; renderReview(+gq.dataset.goq); $("studyStage").scrollTop = 0; return; }
  if (e.target.closest("[data-newtest]")) { newTest(); }
});
document.addEventListener("keydown", (e) => {
  if ($("study").classList.contains("hidden") || T.view !== "run" || !T.run) return;
  if (e.target.closest("input, textarea") || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = "abcd".indexOf(e.key.toLowerCase());
  if (k >= 0 && e.key.length === 1) { pickAnswer(k); return; }
  if (e.key === "Enter" && T.run.picked !== null) { e.preventDefault(); nextQuestion(); }
  else if (e.key === " " && T.run.picked !== null) { e.preventDefault(); $("tCard")?.querySelector("[data-tflip]")?.click(); }
});

function burst() {
  const box = $("confetti"); if (!box || reduceMotion) return;
  const colors = ["#8b5cf6", "#22d3ee", "#f472b6", "#fbbf24", "#34d399"];
  box.innerHTML = Array.from({ length: 26 }, (_, i) => `<i style="left:${3 + i * 3.7}%;background:${colors[i % 5]};animation-delay:${(i % 6) * 40}ms"></i>`).join("");
  clearTimeout(burst.t); burst.t = setTimeout(() => { box.innerHTML = ""; }, 1800);
}

document.addEventListener("click", (e) => { if (e.target.closest("[data-upload]")) { e.preventDefault(); $("file").click(); } });

/* ================= Boot ================= */
if (token) showApp().catch((e) => { console.error("Pornirea aplicației a eșuat:", e); logout(); });
else runDemo();

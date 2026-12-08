// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
/**
 * The welcome screen's holograms: 3D line models that rise from a projector on each side of the orb,
 * spin on their own, can be dragged or flicked, and a double click moves on to the next scene.
 */
import { $, reduceMotion } from "./util";

/** A point or direction: [x, y, z] in model space, or [x, y] on the screen. */
type Vec = number[];
type RGB = readonly number[];
/** A part that turns around an axis (0 = x, 1 = y, 2 = z) through `c`, `sp` radians a second. */
interface Rot { ax: 0 | 1 | 2; c?: Vec; sp: number; ph?: number }
/** Bright dots that run along a line: `n` of them, one lap every `cyc` seconds. */
interface Pulse { cyc: number; n?: number; off?: number; t0?: number; d?: number }
/** A dot that flashes once every `cyc` seconds, at moment `at` (0..1) of the lap. */
interface Flash { cyc: number; at: number; off?: number }
interface LineOpts { c?: number; w?: number; pulse?: Pulse | null; fill?: number; dyn?: boolean; rot?: Rot }
interface DotOpts { r?: number; c?: number; fl?: Flash; dyn?: boolean; rot?: Rot }
interface TextOpts { c?: number; w?: number; f?: string }
/** The parts a model is made of. `b` holds the base points, `p` the points as drawn this frame. */
interface Part { b: Float32Array; p: Float32Array; n: number; c: number; rot?: Rot; tag?: number; fan?: boolean }
interface Poly extends Part { w: number; pulse: Pulse | null; fill: number; sx?: Float32Array; sy?: Float32Array; sz?: Float32Array }
interface Dot extends Part { r: number; fl: Flash | null }
interface Text3 { t: string; o: Vec; ux: Vec; uy: Vec; h: number; c: number; w: number; f: string }
/** How far a model reaches above (t), below (b) and beside (w) its centre. */
interface Extent { t: number; b: number; w: number }
interface ModelOpts { S?: number; pitch?: number; R?: number; oy?: number; spin?: number; ws?: number; c?: RGB[]; ca?: number[] }
/** What one frame of drawing shares between the models: the pointer, points near it and where the reveal line is. */
interface Fx { ptr: Vec | null; verts: Vec[]; clip: number }
interface Drag { s: number; id: number; x: number; t: number; v: number; sign: number }

/** Test hooks, used by the browser tests to move through the scenes and spin the holograms. */
export interface HoloHooks {
  seek(t: number): void;
  ptr(x: number | null, y?: number): void;
  next(): void;
  scene(): number;
  spin(): { ang: number[]; vel: number[]; dir: number[]; bb: (number[] | null)[]; drag: boolean };
}
declare global { interface Window { __holo?: HoloHooks } }

export function startHolograms(): void {
  const c = $<HTMLCanvasElement>("morph"), ctx = c.getContext("2d")!, box = c.parentElement as HTMLElement;
  const TAU = Math.PI * 2, FOC = 1000, SCALE = 1.28, SLOW = .5, GAP = 30, REV = 3.4, DRAIN = 2.2;
  const CYCLE = 200; // seconds for one full round of the six scenes
  const rng = (seed: number) => { let s = Math.abs(seed * 9301 + 49297) % 2147483647 || 1; const f = () => (s = (s * 16807) % 2147483647, (s - 1) / 2147483646); f(); f(); f(); return f; };
  const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const sm = (x: number) => x * x * (3 - 2 * x);
  let rand = Math.random, K = 1, LW = 1, dpr = 1, mini = false; // K scales the whole stage to the free space; LW thins the lines of small holograms
  const C: Record<string, RGB> = { white: [255, 255, 255], main: [56, 189, 248], deep: [37, 99, 235], cyan: [34, 211, 238], violet: [139, 92, 246], pink: [232, 121, 249], ice: [165, 243, 252], gold: [251, 191, 36], mint: [52, 211, 153] };
  const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const TINT = new Map<string, RGB>(), tint = (c: RGB): RGB => { const k = c.join(); if (!TINT.has(k)) TINT.set(k, c.map((v) => Math.round(v + (255 - v) * .62))); return TINT.get(k)!; };
  const X3: Vec = [1, 0, 0], Y3: Vec = [0, 1, 0], Z3: Vec = [0, 0, 1], DN: Vec = [0, -1, 0];
  const ax3 = (c: Vec, u: Vec, v: Vec, a: number, b: number): Vec => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b, c[2] + u[2] * a + v[2] * b];
  const rotY = (p: Vec, a: number, c: Vec = [0, 0, 0]): Vec => { const x = p[0] - c[0], z = p[2] - c[2], cs = Math.cos(a), sn = Math.sin(a); return [c[0] + x * cs + z * sn, p[1], c[2] - x * sn + z * cs]; };

  /* ---------- a 3D line model: polylines, glowing dots and flat text, with y up and +z towards the viewer ---------- */
  class M {
    S = 120; pitch = .2; R = 1.3; oy = 0; spin = 0; ws = .3;
    c: RGB[] = [C.main, C.cyan, C.violet, C.ice]; ca: number[] = [];
    polys: Poly[] = []; dots: Dot[] = []; texts: Text3[] = []; rots: Part[] = [];
    col = 0;
    up?: (m: M, sec: number) => void; // moves parts of the model each frame
    face?: number; // extra turn, so the model looks towards the middle
    ex: Extent = { t: 0, b: 0, w: 0 };
    constructor(o: ModelOpts) { Object.assign(this, o); }
    line(pts: Vec[], o: LineOpts = {}): Poly {
      const n = pts.length, b = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { b[i * 3] = pts[i][0]; b[i * 3 + 1] = pts[i][1]; b[i * 3 + 2] = pts[i][2]; }
      const q: Poly = { b, p: b, n, c: o.c ?? this.col, w: o.w || 1, pulse: o.pulse || null, fill: o.fill || 0 };
      if (o.dyn || o.rot) q.p = new Float32Array(b);
      if (o.rot) { q.rot = o.rot; this.rots.push(q); }
      this.polys.push(q); return q;
    }
    fn(f: (t: number) => Vec, n: number, o?: LineOpts) { const pts: Vec[] = []; for (let i = 0; i <= n; i++) pts.push(f(i / n)); return this.line(pts, o); }
    seg(a: Vec, b: Vec, o?: LineOpts) { return this.line([a, b], o); }
    loop(pts: Vec[], o?: LineOpts) { return this.line([...pts, pts[0]], o); }
    ring(c: Vec, r: number, u = X3, v = Z3, n = 72, o?: LineOpts) { return this.fn((t) => ax3(c, u, v, r * Math.cos(t * TAU), r * Math.sin(t * TAU)), n, o); }
    arc(c: Vec, r: number, u: Vec, v: Vec, a0: number, a1: number, n: number, o?: LineOpts) { return this.fn((t) => { const a = a0 + (a1 - a0) * t; return ax3(c, u, v, r * Math.cos(a), r * Math.sin(a)); }, n, o); }
    rect(c: Vec, u: Vec, v: Vec, w: number, h: number, o?: LineOpts) { const a = w / 2, b = h / 2; return this.loop([ax3(c, u, v, -a, -b), ax3(c, u, v, a, -b), ax3(c, u, v, a, b), ax3(c, u, v, -a, b)], o); }
    rrect(c: Vec, u: Vec, v: Vec, w: number, h: number, r: number, o?: LineOpts) {
      const pts: Vec[] = [], a = w / 2 - r, b = h / 2 - r;
      for (const [x, y, s] of [[a, b, 0], [-a, b, .25], [-a, -b, .5], [a, -b, .75]]) for (let i = 0; i <= 6; i++) { const t = (s + i / 24) * TAU; pts.push(ax3(c, u, v, x + r * Math.cos(t), y + r * Math.sin(t))); }
      return this.loop(pts, o);
    }
    box(a: Vec, b: Vec, o?: LineOpts) {
      const [x0, y0, z0] = a, [x1, y1, z1] = b;
      this.loop([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], o); this.loop([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], o);
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) this.seg([x, y0, z], [x, y1, z], o);
    }
    revolve(prof: Vec[], nm: number, o: LineOpts = {}, om?: LineOpts) {
      for (const [r, y] of prof) if (r > .01) this.ring([0, y, 0], r, X3, Z3, Math.max(24, Math.round(r * 96)), o);
      for (let k = 0; k < nm; k++) { const a = k / nm * TAU, c = Math.cos(a), s = Math.sin(a); this.line(prof.map(([r, y]) => [r * s, y, r * c]), om || o); }
    }
    dot(p: Vec, o: DotOpts = {}): Dot {
      const b = new Float32Array(p);
      const d: Dot = { b, p: o.dyn || o.rot ? new Float32Array(p) : b, n: 1, r: o.r || 4, c: o.c ?? this.col, fl: o.fl || null };
      if (o.rot) { d.rot = o.rot; this.rots.push(d); }
      this.dots.push(d); return d;
    }
    text(t: string, o: Vec, ux: Vec, uy: Vec, h: number, opt: TextOpts = {}) { this.texts.push({ t, o, ux, uy, h, c: opt.c ?? this.col, w: opt.w || 800, f: opt.f || "Manrope" }); }
  }
  function applyRots(m: M, sec: number) {
    for (const q of m.rots) {
      if (!q.rot) continue;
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
  const SPR = new Map<string, HTMLCanvasElement>();
  function sprite(c: RGB): HTMLCanvasElement {
    const k = c.join(), known = SPR.get(k); if (known) return known;
    const s = document.createElement("canvas"); s.width = s.height = 64;
    const g = s.getContext("2d")!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.12, rgba(c, .95)); gr.addColorStop(.34, rgba(c, .3)); gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); SPR.set(k, s); return s;
  }
  function glow(x: number, y: number, r: number, a = 1, c: RGB = C.main) { if (a <= .01 || r <= .5) return; ctx.globalAlpha = Math.min(1, a); ctx.drawImage(sprite(c), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; }
  function halo(x: number, y: number, r: number, a: number, c: RGB) { if (a <= .005 || r <= 1) return; const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(c, a)); g.addColorStop(1, rgba(c, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
  function glow3(P: Path2D, a: number, c: RGB, w = 1, wide = true) {
    if (a <= .01) return;
    ctx.lineCap = ctx.lineJoin = "round";
    if (wide) { ctx.strokeStyle = rgba(c, .085 * a); ctx.lineWidth = 8 * w * LW; ctx.stroke(P); }
    ctx.strokeStyle = rgba(c, .5 * a); ctx.lineWidth = 2.4 * w * LW; ctx.stroke(P);
    ctx.strokeStyle = rgba(tint(c), Math.min(1, .92 * a)); ctx.lineWidth = .95 * w * LW; ctx.stroke(P);
  }
  function boltPts(x1: number, y1: number, x2: number, y2: number, disp: number, levels = 5): Vec[] {
    let pts: Vec[] = [[x1, y1], [x2, y2]], d = disp;
    for (let l = 0; l < levels; l++) {
      const out: Vec[] = [pts[0]];
      for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay) || 1, o = (rand() - .5) * d; out.push([(ax + bx) / 2 - (by - ay) / L * o, (ay + by) / 2 + (bx - ax) / L * o], pts[i]); }
      pts = out; d /= 2;
    }
    return pts;
  }
  function drawBolt(pts: Vec[], a = 1, c: RGB = C.ice, w = 1, branches = 2) {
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
  function arcBolt(x1: number, y1: number, x2: number, y2: number, lift: number, jit: number, a = 1, c: RGB = C.ice, w = 1) {
    const cx = (x1 + x2) / 2, cy = Math.min(y1, y2) - lift, N = 30, pts: Vec[] = [];
    for (let i = 0; i <= N; i++) { const t = i / N, u = 1 - t, e = Math.sin(Math.PI * t); pts.push([u * u * x1 + 2 * u * t * cx + t * t * x2 + (rand() - .5) * jit * e, u * u * y1 + 2 * u * t * cy + t * t * y2 + (rand() - .5) * jit * e]); }
    drawBolt(pts, a, c, w);
  }

  /* ---------- drawing a model: rotate, project, bend around the pointer, then batch by colour and depth ---------- */
  const BINA = [1, .7, .38];
  function drawModel(m: M, X: number, Y: number, yaw: number, pitchAdd: number, alpha: number, sec: number, fx: Fx): number[] {
    if (m.up) m.up(m, sec);
    applyRots(m, sec);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), pt = m.pitch + pitchAdd, cp = Math.cos(pt), sp = Math.sin(pt), S = m.S * SCALE * K, R = m.R, oy = m.oy, ptr = fx.ptr, WR = 155 * K, WP = 40 * K, clip = fx.clip;
    const bb = [1e9, 1e9, -1e9, -1e9], out = [0, 0, 0];
    const proj = (x: number, y: number, z: number) => {
      y -= oy; const xa = x * cy + z * sy, za = -x * sy + z * cy, yb = y * cp - za * sp, zb = y * sp + za * cp, k = FOC / (FOC - zb * S);
      let px = X + xa * S * k, py = Y - yb * S * k;
      if (ptr) { const dx = px - ptr[0], dy = py - ptr[1], d2 = dx * dx + dy * dy; if (d2 < WR * WR) { const d = Math.sqrt(d2) || 1, f = (1 - d / WR) ** 2 * WP; px += dx / d * f; py += dy / d * f; } }
      out[0] = px; out[1] = py; out[2] = zb / R; return out;
    };
    const paths = new Map<number, Path2D>(), verts = fx.verts;
    for (const q of m.polys) {
      const p = q.p, n = q.n;
      const sx = (q.sx ??= new Float32Array(n)), sy = (q.sy ??= new Float32Array(n)), sz = (q.sz ??= new Float32Array(n)); // the points on screen
      for (let i = 0; i < n; i++) {
        proj(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); sx[i] = out[0]; sy[i] = out[1]; sz[i] = out[2];
        if (out[0] < bb[0]) bb[0] = out[0]; if (out[0] > bb[2]) bb[2] = out[0]; if (out[1] < bb[1]) bb[1] = out[1]; if (out[1] > bb[3]) bb[3] = out[1];
        if (verts.length < 1400 && (i & 3) === 0 && out[1] > clip) verts.push([out[0], out[1]]);
      }
      if (q.fill) { const F = new Path2D(); F.moveTo(sx[0], sy[0]); for (let i = 1; i < n; i++) F.lineTo(sx[i], sy[i]); ctx.fillStyle = rgba(m.c[q.c], q.fill * alpha * (m.ca[q.c] ?? 1)); ctx.fill(F); }
      let last = -1, P = new Path2D();
      for (let i = 0; i < n - 1; i++) { // one path per colour, line width and depth band, so the whole model takes a few strokes
        const zm = (sz[i] + sz[i + 1]) / 2, bin = zm > .2 ? 0 : zm > -.25 ? 1 : 2, key = ((q.c * 3 + bin) << 1) + (q.w > 1.2 ? 1 : 0);
        if (bin !== last) { let found = paths.get(key); if (!found) paths.set(key, found = new Path2D()); P = found; P.moveTo(sx[i], sy[i]); last = bin; }
        P.lineTo(sx[i + 1], sy[i + 1]);
      }
    }
    for (const [key, P] of paths) { const w = key & 1, k = key >> 1, bin = k % 3, ci = (k - bin) / 3; const ca = m.ca[ci] ?? 1; glow3(P, alpha * BINA[bin] * ca, m.c[ci], w ? 1.7 : 1, bin < 2 && ca >= .6); }
    for (const q of m.polys) {
      const pl = q.pulse, sx = q.sx, sy = q.sy, sz = q.sz; if (!pl || !sx || !sy || !sz) continue;
      for (let j = 0; j < (pl.n || 1); j++) {
        const tc = (((sec / pl.cyc + (pl.off || 0) + j / (pl.n || 1)) % 1) + 1) % 1, loc = (tc - (pl.t0 || 0)) / (pl.d || 1);
        if (loc < 0 || loc > 1) continue;
        const f = loc * (q.n - 1), i = Math.min(q.n - 2, Math.floor(f)), t = f - i, x = lerp(sx[i], sx[i + 1], t), y = lerp(sy[i], sy[i + 1], t), z = lerp(sz[i], sz[i + 1], t), a = alpha * (z > .2 ? 1 : z > -.25 ? .75 : .45);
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
  function extent(m: M): Extent {
    const S = m.S * SCALE, cp = Math.cos(m.pitch), sp = Math.sin(m.pitch), e = { t: 0, b: 0, w: 0 };
    const add = (x: number, y: number, z: number) => {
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
    for (const t of m.texts) add(t.o[0], t.o[1], t.o[2]);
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
  function gear3(m: M, cx: number, cy: number, r: number, n: number, th: number, c: number, sp: number, ph: number) {
    const rot: Rot = { ax: 2, c: [cx, cy, 0], sp, ph }, N = n * 4, prof = (z: number) => { const pts: Vec[] = []; for (let k = 0; k <= N; k++) { const a = (k - .5) / N * TAU, rr = (k % 4 === 1 || k % 4 === 2) ? r : r * .82; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, z]); } return pts; };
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
      const a = (i - 1.5) * -.16, u = [Math.cos(a), 0, -Math.sin(a)], o = [(i - 1.5) * .14, (i - 1.5) * -.05, (i - 1.5) * .2], P = (x: number, y: number) => ax3(o, u, Y3, x, y), front = i === 3;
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
    m.up = (_m, sec) => { const y = Math.sin(sec * 2.2) * .24, x = Math.sqrt(Math.max(0, .29 ** 2 - y * y)); scan.p.set([L[0] - x, L[1] + y, L[2] + .02, L[0] + x, L[1] + y, L[2] + .02]); };
    return m;
  }
  function mVec() { // the vector space where the answer is found: clusters, the question and its top 5 neighbours
    const m = new M({ S: 84, pitch: .38, R: 1.6, c: [C.main, C.cyan, C.violet, C.pink, C.gold, C.ice], ca: [.4, 1, 1, 1, 1, 1] }), r = rng(21), g = () => (r() + r() + r() - 1.5) * .16;
    for (let i = 0; i <= 6; i++) { const t = -1 + i / 3; m.seg([t, -1, -1], [t, -1, 1], { c: 0 }); m.seg([-1, -1, t], [1, -1, t], { c: 0 }); m.seg([t, -1, -1], [t, 1, -1], { c: 0 }); m.seg([-1, t, -1], [1, t, -1], { c: 0 }); m.seg([-1, t, -1], [-1, t, 1], { c: 0 }); m.seg([-1, -1, t], [-1, 1, t], { c: 0 }); }
    for (const [e, a, b] of [[[1.25, -1, -1], [1.13, -.94, -1], [1.13, -1.06, -1]], [[-1, 1.25, -1], [-.94, 1.13, -1], [-1.06, 1.13, -1]], [[-1, -1, 1.25], [-1, -.94, 1.13], [-1, -1.06, 1.13]]]) { m.seg([-1, -1, -1], e, { c: 5, w: 1.6 }); m.line([a, e, b], { c: 5, w: 1.6 }); }
    const KL: [Vec, number, string][] = [[[-.35, .45, -.25], 2, "capitolul 1"], [[.45, -.2, .35], 1, "capitolul 2"], [[-.45, -.45, .5], 3, "anexa"]], pts: Vec[] = [];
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
      const R = (p: Vec) => rotY(p, s * Math.PI / 2);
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
    const tag = (L: number, fn: () => void, fan?: boolean) => { const a = m.polys.length, d = m.dots.length; fn(); for (const q of m.polys.slice(a)) { q.tag = L; q.fan = fan; q.p = new Float32Array(q.b); } for (const q of m.dots.slice(d)) { q.tag = L; q.p = new Float32Array(q.b); } };
    tag(0, () => { m.rrect([0, Ly[0], 0], X3, Z3, 1.5, 1.5, .08, { c: 0, fill: .05 }); for (let i = 0; i < 6; i++) { const z = -.5 + i * .2; m.line([[-.7, Ly[0], z], [-.3, Ly[0], z], [-.2, Ly[0], z + .1], [.2, Ly[0], z + .1]], { c: 1, pulse: { cyc: 1.8, off: i * .17 } }); } });
    tag(1, () => { m.rect([0, Ly[1], 0], X3, Z3, 1.1, 1.1, { c: 1 }); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) m.dot([-.4 + i * .16, Ly[1], -.4 + j * .16], { r: 2.2, c: 2 }); });
    tag(2, () => { m.rect([0, Ly[2], 0], X3, Z3, .8, .8, { c: 2, w: 1.6, fill: .07 }); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) m.rect([-.27 + i * .18, Ly[2], -.27 + j * .18], X3, Z3, .13, .13, { c: 4, fill: .14 }); m.text("AI", [0, Ly[2] + .01, 0], X3, Z3, .16, { c: 2 }); });
    tag(3, () => { m.rrect([0, Ly[3], 0], X3, Z3, 1.05, 1.05, .12, { c: 3, w: 1.6, fill: .05 }); m.text("LUMEN", [0, Ly[3] + .01, 0], X3, Z3, .14, { c: 3 }); });
    tag(4, () => { m.rect([0, Ly[4], 0], X3, Z3, 1.1, 1.1, { c: 0 }); for (let i = 0; i < 9; i++) m.rect([0, Ly[4] + .19, -.48 + i * .12], X3, Y3, 1.0, .38, { c: 0 }); });
    tag(5, () => { m.ring([0, Ly[5], 0], .56, X3, Z3, 72, { c: 5, w: 1.6 }); m.ring([0, Ly[5], 0], .15, X3, Z3, 30, { c: 5 }); for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; m.fn((t) => { const rr = .15 + t * .38, b = a + t * .9; return [rr * Math.sin(b), Ly[5], rr * Math.cos(b)]; }, 14, { c: 5 }); } }, true);
    for (let L = 0; L < 5; L++) tag(L + .5, () => { for (const [x, z] of [[-.6, -.6], [.6, -.6], [.6, .6], [-.6, .6]]) for (let k = 0; k < 4; k++) { const y0 = Ly[L] + .08, y1 = Ly[L + 1] - .08, a = y0 + (y1 - y0) * k / 4; m.seg([x, a, z], [x, a + (y1 - y0) / 8, z], { c: 4 }); } });
    m.up = (_m, sec) => {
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
    const H = 1.85, r = .55, KH = 2.1 * TAU / (2 * H), off = Math.PI * .78, A = (y: number, o: number, rr = r): Vec => [rr * Math.cos(y * KH + o), y, rr * Math.sin(y * KH + o)];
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
    m.up = (_m, sec) => { for (const o of orb) { const t = sec * o.sp + o.ph; o.e.p.set(ax3([0, 0, 0], o.u, o.v, Math.cos(t), Math.sin(t))); for (let k = 0; k < 16; k++) { const a = t - (15 - k) * .05; o.t.p.set(ax3([0, 0, 0], o.u, o.v, Math.cos(a), Math.sin(a)), k * 3); } } };
    return m;
  }
  function mRobot() { // the assistant: a robot bust that talks
    const m = new M({ S: 118, pitch: .14, R: 1.3, oy: .33, c: [C.main, C.cyan, C.ice, C.violet], ca: [.85, 1, 1, 1] });
    const sp = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e), E = .46, A = .76, B = .62, D = .7, hy = .62;
    const S3 = (u: number, v: number): Vec => [A * sp(Math.cos(u), E) * sp(Math.sin(v), E), hy + B * sp(Math.sin(u), E), D * sp(Math.cos(u), E) * sp(Math.cos(v), E)];
    for (let i = 1; i < 10; i++) { const u = -Math.PI / 2 + i / 10 * Math.PI; m.fn((t) => S3(u, t * TAU), 96, { c: 0 }); }
    for (let k = 0; k < 16; k++) { const v = k / 16 * TAU; m.fn((t) => S3(-Math.PI / 2 + t * Math.PI, v), 40, { c: 0 }); }
    const vis = (u: number, v: number): Vec => { const p = S3(u, v); return [p[0] * 1.05, p[1], p[2] * 1.05]; };
    for (const u of [-.28, .28]) m.fn((t) => vis(u, -1 + t * 2), 40, { c: 1, w: 1.6 });
    for (const v of [-1, 1]) m.fn((t) => vis(-.28 + t * .56, v), 10, { c: 1, w: 1.6 });
    for (const s of [-1, 1]) { const e = vis(0, s * .42); m.dot(e, { r: 9, c: 2, fl: { cyc: 4, at: .5 } }); m.ring(e, .09, X3, Y3, 24, { c: 2 }); }
    const bars: Poly[] = []; for (let i = 0; i < 9; i++) { const x = -.32 + i * .08; bars.push(m.seg([x, .06, .7], [x, .14, .7], { c: 1, dyn: true, w: 1.6 })); }
    for (const s of [-1, 1]) { for (const rr of [.24, .16, .08]) m.ring([s * .82, hy, 0], rr, Y3, Z3, 32, { c: 1 }); m.ring([s * .93, hy, 0], .2, Y3, Z3, 32, { c: 0 }); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; m.seg([s * .82, hy + .2 * Math.cos(a), .2 * Math.sin(a)], [s * .93, hy + .2 * Math.cos(a), .2 * Math.sin(a)], { c: 0 }); } }
    m.seg([0, hy + B, 0], [0, hy + B + .34, 0], { c: 1 }); m.ring([0, hy + B + .4, 0], .06, X3, Y3, 20, { c: 2 }); m.ring([0, hy + B + .4, 0], .06, Z3, Y3, 20, { c: 2 }); m.dot([0, hy + B + .4, 0], { r: 7, c: 2, fl: { cyc: 1.2, at: .2 } });
    for (const y of [-.04, -.14, -.24]) m.ring([0, y, 0], .26, X3, Z3, 40, { c: 0 });
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; m.seg([.26 * Math.sin(a), 0, .26 * Math.cos(a)], [.26 * Math.sin(a), -.28, .26 * Math.cos(a)], { c: 0 }); }
    const rows = [[-.3, .42, .34], [-.38, .82, .48], [-.55, 1.0, .55], [-.78, 1.02, .56], [-1.0, .92, .52]];
    for (const [y, rx, rz] of rows) m.fn((t) => [rx * Math.sin(t * TAU), y, rz * Math.cos(t * TAU)], 90, { c: 3 });
    for (let k = 0; k < 14; k++) { const a = k / 14 * TAU; m.line(rows.map(([y, rx, rz]) => [rx * Math.sin(a), y, rz * Math.cos(a)]), { c: 3 }); }
    m.ring([0, -.7, .58], .19, X3, Y3, 40, { c: 1, w: 1.6 }); m.text("AI", [0, -.7, .59], X3, DN, .18, { c: 2 });
    m.up = (_m, sec) => { const k = .5 + .5 * Math.sin(sec * 1.7); bars.forEach((q, i) => { const h = .025 + .075 * Math.abs(Math.sin(sec * 7 + i * 1.3)) * k; q.p[1] = .1 - h; q.p[4] = .1 + h; }); };
    return m;
  }
  function mBrain() { // a brain in sagittal slices, with neurons that flash
    const m = new M({ S: 122, pitch: .25, R: 1.15, oy: .02, c: [C.violet, C.pink, C.cyan, C.ice], ca: [1, 1, .42, 1] }), r = rng(3);
    const outline = (t: number, k: number, h: number): Vec => {
      const s = Math.sin(t), c = Math.cos(t), x = 1.02 * c; let y = s * (s > 0 ? .78 : .5);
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
  const sph = (lon: number, lat: number, r = 1): Vec => { const a = lon * Math.PI / 180, b = lat * Math.PI / 180; return [r * Math.cos(b) * Math.sin(a), r * Math.sin(b), r * Math.cos(b) * Math.cos(a)]; };
  function mGlobe() { // a dotted globe with links from Bucharest and a satellite on its orbit
    const m = new M({ S: 104, pitch: .32, R: 1.1, spin: 1, ws: .2, c: [C.deep, C.main, C.gold, C.ice, C.cyan], ca: [.6, 1, 1, 1, .5] });
    for (let lat = -60; lat <= 60; lat += 30) m.fn((t) => sph(t * 360, lat), 90, { c: 0 });
    for (let lon = 0; lon < 360; lon += 30) m.fn((t) => sph(lon, -90 + t * 180), 60, { c: 0 });
    const land = (lon: number, lat: number) => LAND.some(([cl, ca, rl, ra, rot]) => { const dl = ((lon - cl + 540) % 360) - 180, da = lat - ca, r = rot * Math.PI / 180, x = dl * Math.cos(r) + da * Math.sin(r), y = -dl * Math.sin(r) + da * Math.cos(r); return (x / rl) ** 2 + (y / ra) ** 2 < 1; });
    for (let lat = -54; lat <= 76; lat += 4.5) { const st = 4.5 / Math.max(.3, Math.cos(lat * Math.PI / 180)); for (let lon = -180; lon < 180; lon += st) if (land(lon, lat)) m.dot(sph(lon, lat, 1.01), { r: 2.1, c: 1 }); }
    const home: [number, number] = [26.1, 44.4], cities: [number, number][] = [[-74, 40.7], [-122.4, 37.8], [-46.6, -23.5], [-.1, 51.5], [139.7, 35.7], [151.2, -33.9], [18.4, -33.9], [72.9, 19], [103.8, 1.4]], A = sph(...home);
    m.dot(sph(...home, 1.02), { r: 7, c: 2, fl: { cyc: 1.5, at: .1 } });
    cities.forEach((cy, i) => {
      const B = sph(...cy), om = Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1)), h = .08 + .3 * om / Math.PI;
      m.fn((t) => { const s = Math.sin(om) || 1, a = Math.sin((1 - t) * om) / s, b = Math.sin(t * om) / s, k = 1 + h * Math.sin(Math.PI * t); return [(A[0] * a + B[0] * b) * k, (A[1] * a + B[1] * b) * k, (A[2] * a + B[2] * b) * k]; }, 48, { c: 2, pulse: { cyc: 2.2, off: i * .13 } });
      m.dot(sph(...cy, 1.02), { r: 4.5, c: 3, fl: { cyc: 2.2, at: (1 - i * .13 % 1 + 1) % 1 } });
    });
    const u = X3, v = [0, Math.sin(.45), Math.cos(.45)]; m.ring([0, 0, 0], 1.34, u, v, 120, { c: 4 });
    const sat = m.dot([1.34, 0, 0], { r: 6, c: 3, dyn: true });
    m.up = (_m, sec) => { const a = sec * .7; sat.p.set(ax3([0, 0, 0], u, v, 1.34 * Math.cos(a), 1.34 * Math.sin(a))); };
    return m;
  }
  function mTrophy() { // a trophy for 100 points, with turning stars and falling confetti
    const m = new M({ S: 112, pitch: .14, R: 1.2, oy: .1, c: [C.gold, C.main, C.ice, C.pink, C.cyan, C.violet], ca: [1, 1, 1, 1, 1, 1] });
    const prof = [[.5, -1.1], [.5, -1.0], [.42, -.95], [.36, -.88], [.16, -.8], [.12, -.7], [.11, -.5], [.18, -.42], [.11, -.34], [.14, -.24], [.28, -.15], [.45, 0], [.56, .2], [.62, .45], [.64, .7], [.66, .9]];
    m.revolve(prof.slice(0, 5), 16, { c: 1 }); m.revolve(prof.slice(4), 16, { c: 0 });
    for (const s of [-1, 1]) for (const o of [0, .06]) m.fn((t) => { const u = 1 - t, P0 = [.62, .74], P1 = [1.08 + o, .8 + o * .5], P2 = [1.04 + o, .2], P3 = [.42, .06]; return [s * (u ** 3 * P0[0] + 3 * u * u * t * P1[0] + 3 * u * t * t * P2[0] + t ** 3 * P3[0]), u ** 3 * P0[1] + 3 * u * u * t * P1[1] + 3 * u * t * t * P2[1] + t ** 3 * P3[1], 0]; }, 30, { c: 0, w: o ? 1 : 1.6 });
    m.text("100", [0, .48, .66], X3, DN, .34, { c: 2 }); m.text("PUNCTE", [0, .22, .6], X3, DN, .09, { c: 2, f: "JetBrains Mono", w: 700 });
    const star = (c: Vec, R0: number, ci: number, sp: number) => { const pts: Vec[] = []; for (let k = 0; k <= 10; k++) { const a = k / 10 * TAU - Math.PI / 2, rr = k % 2 ? R0 * .45 : R0; pts.push([c[0] + rr * Math.cos(a), c[1] - rr * Math.sin(a), c[2]]); } m.line(pts, { c: ci, w: 1.5, rot: { ax: 1, c, sp } }); };
    star([0, 1.32, 0], .2, 0, 1.2); star([-.55, 1.12, .1], .1, 3, -1.6); star([.58, 1.1, -.1], .11, 4, 1.8);
    const r = rng(41), conf = Array.from({ length: 22 }, (_, i) => ({ d: m.dot([0, 0, 0], { r: 3.2, c: [3, 4, 5, 2][i % 4], dyn: true }), x: (r() - .5) * 2, z: (r() - .5) * 1.4, o: r(), s: .25 + r() * .25 }));
    m.up = (_m, sec) => conf.forEach((c) => { const f = (sec * c.s + c.o) % 1; c.d.p.set([c.x + .08 * Math.sin(sec * 3 + c.o * 9), 1.7 - f * 2.9, c.z]); });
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
  let MODELS: M[][] | null = null, HMAX = 520, WMAX = 190, W = 0, H = 0, top0 = 0, bot0 = 0, cl = 0, cr = 0, by = 0, SX = [0, 0], ORB = [0, 0, 40], veils: Vec[] = [];
  let clock = 0, last = performance.now(), measuredAt = -1e9, drawnAt = 0, away = true;
  let PTR: { x: number; y: number; t: number } | null = null, SCAN: CanvasPattern | null = null;
  const look = [0, 0], lookP = [0, 0], BB: (number[] | null)[] = [null, null], vis = [0, 0];
  // turning on the projector: each hologram spins all the way round; a drag turns it by hand and a flick keeps it spinning that way
  const BASE = .45, ang = [.36, -.36], dir = [1, -1], vel = [BASE, -BASE];
  let drag: Drag | null = null, lastTap = { s: -1, t: 0 }, now0 = { si: 0, u: 0, dur: 1 };
  const sparks = [0, 1].map((s) => { const r = rng(50 + s); return Array.from({ length: 80 }, () => ({ a: r() * TAU, rr: .7 + r() * .6, w: (r() - .5) * .5, h: r() * 1.5 - .75, x: 0, y: 0, vx: 0, vy: 0, set: false })); });

  function build(): M[][] {
    const models = SCENES.map((s) => [s.L(), s.R()]);
    for (const pair of models) for (const m of pair) m.ex = extent(m);
    HMAX = Math.max(...models.flat().map((m) => m.ex.t + m.ex.b)); WMAX = Math.max(...models.flat().map((m) => m.ex.w));
    return models;
  }
  function measure() { // canvas size, the free gutters beside the welcome text, the scale and where the projectors stand
    const r = box.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height), d = Math.min(devicePixelRatio || 1, w < 900 ? 2 : 1.5);
    if (w !== W || h !== H || d !== dpr) { W = w; H = h; dpr = d; c.width = W * dpr; c.height = H * dpr; }
    const rel = (q: DOMRect): Vec => [q.left - r.left, q.top - r.top, q.width, q.height];
    const items = [...$("messages").querySelectorAll(".welcome h2, .welcome p, .welcome .btn, .welcome .sugg, .welcome .study-banner, .welcome .orb")].map((e): [Element, Vec] => {
      if (!e.matches("h2, p")) return [e, rel(e.getBoundingClientRect())];
      const rg = document.createRange(); rg.selectNodeContents(e); return [e, rel(rg.getBoundingClientRect())]; // headings and paragraphs: only where the text is
    }).filter(([, v]) => v[2] > 0 && v[3] > 0);
    cl = W / 2 - 320; cr = W / 2 + 320;
    for (const [, [x, , vw]] of items) { cl = Math.min(cl, x); cr = Math.max(cr, x + vw); }
    const head = $("chatHead").getBoundingClientRect(), comp = box.querySelector(".composer");
    top0 = head.height ? head.bottom - r.top : 0; bot0 = comp ? comp.getBoundingClientRect().top - r.top : H;
    const gw = Math.min(cl, W - cr) - 28, avail = bot0 - top0, need = HMAX + GAP + 50;
    K = Math.min(gw / (2 * WMAX * .94), (avail - 20) / need, 1.1);
    const o = $("messages").querySelector<HTMLElement>(".welcome .orb");
    mini = K < .5 && !!o; // no room beside the text (phones): a smaller orb with two small holograms next to it
    box.classList.toggle("holo-mini", mini);
    veils = items.filter(([e]) => !(mini && e === o)).map(([, v]) => v);
    if (mini) { placeMini(); return; }
    by = top0 + (avail - need * K) / 2 + (HMAX + GAP + 12) * K;
    SX = [Math.max((cl - 28) / 2, cl - 28 - (WMAX + 40) * K), Math.min(cr + 28 + (W - cr - 28) / 2, cr + 28 + (WMAX + 40) * K)];
    if (o) { const q = rel(o.getBoundingClientRect()); ORB = [q[0] + q[2] / 2, q[1] + q[3] / 2, q[2] / 2]; } else ORB = [W / 2, top0 + 80, 40];
  }
  function placeMini() { // the orb's layout position (its floating motion left out), and a hologram on each side of it
    const o = $("messages").querySelector<HTMLElement>(".welcome .orb"), p = o?.offsetParent; if (!o || !p) { K = 0; return; }
    const r = box.getBoundingClientRect(), pr = p.getBoundingClientRect(), dm = o.offsetWidth, ro = dm / 2;
    const ox = pr.left - r.left + p.clientLeft + o.offsetLeft - p.scrollLeft + ro, oy = pr.top - r.top + p.clientTop + o.offsetTop - p.scrollTop + o.offsetHeight / 2;
    const need = HMAX + GAP + 50, side = Math.min(ox, W - ox) - ro - 18;
    ORB = [ox, oy, ro];
    K = Math.min(side / (2 * WMAX * .94), clamp(dm * 2.4, 110, 170) / need);
    by = oy - need * K / 2 + (HMAX + GAP + 12) * K;
    const off = ro + 12 + WMAX * K * .9; SX = [ox - off, ox + off];
  }

  function pad(s: number, X: number, colTop: number, hw: number, sec: number, col: RGB, a: number, flare: number) { // the projector: rings on the floor and a column of light up to the hologram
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
  function beam(X: number, y: number, bb: number[], col: RGB, a: number) { // the line of light that builds (or takes apart) the hologram
    const x0 = bb[0] - 14 * K, x1 = bb[2] + 14 * K, cx = (x0 + x1) / 2, hw = (x1 - x0) / 2, hh = 26 * K;
    ctx.save(); ctx.translate(cx, y); ctx.scale(hw / hh, 1); halo(0, 0, hh, .22 * a, col); ctx.restore();
    const F = new Path2D(); F.moveTo(X - 100 * K, by); F.lineTo(x0, y); F.moveTo(X + 100 * K, by); F.lineTo(x1, y);
    glow3(F, .22 * a, col, .6, false);
    const L = new Path2D(); L.moveTo(x0, y); L.lineTo(x1, y); glow3(L, .9 * a, C.ice, 1.3);
    glow(x0, y, 16 * LW, .8 * a, C.ice); glow(x1, y, 16 * LW, .8 * a, C.ice);
    for (let i = 0; i < 6; i++) glow(lerp(x0, x1, rand()), y + (rand() - .5) * 6 * LW, 7 * LW, .55 * a, C.ice);
  }
  function stream(sec: number) { // data flows from the left hologram into the orb and out to the right one
    const L = BB[0], R = BB[1], ro = ORB[2];
    if (!L || !R) return;
    const legs: [Vec, Vec, number][] = [[[(L[0] + L[2]) / 2, L[1] - 8], [ORB[0] - ro * 1.15, ORB[1] + 4], vis[0]], [[ORB[0] + ro * 1.15, ORB[1] + 4], [(R[0] + R[2]) / 2, R[1] - 8], vis[1]]];
    for (const [p, q, a] of legs) {
      if (a < .02) continue;
      const cc = [(p[0] + q[0]) / 2, Math.max(16, Math.min(p[1], q[1]) - 70 * K)], at = (t: number) => { const u = 1 - t; return [u * u * p[0] + 2 * u * t * cc[0] + t * t * q[0], u * u * p[1] + 2 * u * t * cc[1] + t * t * q[1]]; };
      const P = new Path2D(); for (let i = 0; i <= 40; i++) { const [x, y] = at(i / 40); i ? P.lineTo(x, y) : P.moveTo(x, y); }
      ctx.setLineDash([2, 7]); glow3(P, .3 * a, C.main, .7, false); ctx.setLineDash([]);
      for (let k = 0; k < 6; k++) { const t = (sec * .1 + k / 6) % 1, [x, y] = at(t); glow(x, y, 8, .8 * Math.sin(Math.PI * t) * a, C.ice); }
    }
  }
  function swarm(s: number, sec: number, dt: number, P: Vec | null, col: RGB, a: number) { // sparks drift slowly around each hologram and scatter from the pointer
    const b = BB[s]; if (!b) return;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, rx = (b[2] - b[0]) / 2 + 22 * K, ry = (b[3] - b[1]) / 2, k = clamp(dt * 60, .2, 3), damp = Math.pow(.86, k), spr = sprite(col), tr = new Path2D(), PR = 140 * Math.max(K, .7);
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
  function pointerFx(P: Vec | null, verts: Vec[]) { // bolts jump from the cursor to the nearest lines, and the orb reaches out to it
    if (!P) return;
    const near: [number, Vec][] = [], R = 200 * Math.max(K, .7);
    for (const v of verts) { const d = Math.hypot(v[0] - P[0], v[1] - P[1]); if (d < R && d > 14) near.push([d, v]); }
    near.sort((a, b) => a[0] - b[0]);
    const pick: [number, Vec][] = []; for (const n of near) { if (pick.every((q) => Math.hypot(q[1][0] - n[1][0], q[1][1] - n[1][1]) > 34)) pick.push(n); if (pick.length >= 4) break; }
    for (const [d, v] of pick) { drawBolt(boltPts(P[0], P[1], v[0], v[1], d * .3, 4), .8, C.ice, .7, 1); glow(v[0], v[1], 14, .8, C.ice); }
    arcBolt(ORB[0], ORB[1] + ORB[2] * .85, P[0], P[1], 60, 30, .6, C.ice, 1);
    glow(P[0], P[1], 36, .9, C.ice);
  }
  function veil() { // text and buttons stay easy to read: the light is wiped away under them
    ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = "rgba(0,0,0,.32)";
    for (const [x, y, w, h] of veils) for (let i = 0; i < 6; i++) { const e = (5 - i) * 5 + 3; ctx.beginPath(); ctx.roundRect(x - e, y - e, w + 2 * e, h + 2 * e, 12 + e); ctx.fill(); }
  }
  function scanlines(sec: number) {
    if (!SCAN) { const s = document.createElement("canvas"); s.width = s.height = 4; const g = s.getContext("2d")!; g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(0, 3, 4, 1); SCAN = ctx.createPattern(s, "repeat"); }
    if (!SCAN) return;
    ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = SCAN; ctx.save(); ctx.translate(0, (sec * 5) % 4); ctx.fillRect(0, -4, W, H + 8); ctx.restore();
  }

  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const welcome = $("messages").querySelector(".welcome"), inApp = !$("app").classList.contains("hidden");
    if (!welcome || !inApp) away = true;
    if (!welcome || !inApp || document.hidden) { c.classList.remove("on"); box.classList.remove("holo-on"); return; }
    const models = MODELS ?? (MODELS = build());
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
    const real: Vec | null = PTR && now - PTR.t < 4000 && (PTR.x < cl - 12 || PTR.x > cr + 12) && PTR.y > top0 && PTR.y < bot0 ? [PTR.x, PTR.y] : null;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    const fx: Fx = { ptr: real, verts: [], clip: 0 };
    for (let s = 0; s < 2; s++) {
      const m = models[si][s], X = SX[s], Y = by - GAP * K - m.ex.b * K, top = Y - (m.ex.t + 8) * K, bot = Y + (m.ex.b + 4) * K, col = m.c[0];
      // each side rises 0.3 s (left) or 0.7 s (right) into its scene and sinks back into the projector at the end of it
      const a0 = .3 + .4 * s, b0 = dur - .4 + .4 * s - DRAIN;
      let line = -1e5, colTop = top, f = 1, ba = 0, cut = false; // fully formed: nothing is cut off
      if (u < a0 || u >= b0 + DRAIN) { line = bot + 2; colTop = by; f = 0; }
      else if (u < a0 + REV) { const e = sm((u - a0) / REV); line = colTop = lerp(bot, top, e); f = e; cut = true; ba = Math.min(1, e * 6, (1 - e) * 6); }
      else if (u >= b0) { const e = sm((u - b0) / DRAIN); line = colTop = lerp(top, bot, e); f = 1 - e; cut = true; ba = Math.min(1, e * 6, (1 - e) * 6); }
      vis[s] += (f - vis[s]) * Math.min(1, step * 4);
      const mine = real && !drag && (s ? real[0] >= W / 2 : real[0] < W / 2) ? real : null, kk = Math.min(1, step * 2); // the pointer, when it is on this side
      look[s] += ((mine ? clamp((mine[0] - X) / 260, -1, 1) * .8 : 0) - look[s]) * kk;
      lookP[s] += ((mine ? clamp((mine[1] - Y) / 380, -1, 1) * .25 : 0) - lookP[s]) * kk;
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
        const cur = BB[s];
        if (!cur) BB[s] = bb.slice(); else for (let i = 0; i < 4; i++) cur[i] += (bb[i] - cur[i]) * Math.min(1, step * 2.5);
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
  const at = (e: PointerEvent): Vec => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function hitSide(p: Vec): number { // which hologram is under the pointer (text and buttons keep their own clicks)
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
  const release = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const s = drag.s, v = performance.now() - drag.t < 150 && Math.abs(drag.v) > .6 ? drag.v : 0; // a flick keeps its speed, a slow release just sets the direction
    dir[s] = drag.sign; vel[s] = v ? dir[s] * clamp(Math.abs(v) * 1.2, 2.2, 8) : dir[s] * BASE; // a flick always spins visibly faster for a few seconds
    drag = null; box.classList.remove("holo-drag");
  };
  box.addEventListener("pointerup", release);
  box.addEventListener("pointercancel", release);
  box.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !drag) PTR = null; });
  window.__holo = { seek: (t) => { clock = t; }, ptr: (x, y) => { PTR = x == null ? null : { x, y: y ?? 0, t: performance.now() }; }, next: nextScene, scene: () => now0.si, spin: () => ({ ang: ang.slice(), vel: vel.slice(), dir: dir.slice(), bb: BB.map((b) => b && b.map(Math.round)), drag: !!drag }) };
  (document.fonts?.ready || Promise.resolve()).then(() => requestAnimationFrame(frame));
}

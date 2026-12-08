// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
/**
 * The animated background: points drifting in "vector space", linked to their neighbours.
 * Every 1.4 s one point lights up its 4 nearest neighbours, like a similarity search.
 */
import { $, reduceMotion } from "./util";

interface Point { x: number; y: number; vx: number; vy: number; r: number; h: number }
interface Pulse { p: Point; near: Point[]; t: number }

/** Colour between violet (h = 0) and cyan (h = 1). */
const col = (h: number, a: number): string => {
  const r = Math.round(139 + (34 - 139) * h), g = Math.round(92 + (211 - 92) * h), b = Math.round(246 + (238 - 246) * h);
  return `rgba(${r},${g},${b},${a})`;
};

export function startBackground(canvas: HTMLCanvasElement = $<HTMLCanvasElement>("space")): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const mouse = { x: -999, y: -999 };
  let W = 0, H = 0, pts: Point[] = [], pulses: Pulse[] = [];

  function resize() {
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(110, (W * H) / 15000));
    pts = Array.from({ length: n }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25,
      r: Math.random() * 1.6 + 0.6, h: Math.random(),
    }));
  }
  addEventListener("resize", resize);
  resize();
  addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });

  function query() { // a "nearest neighbours" lookup: one point and its 4 closest
    const p = pts[(Math.random() * pts.length) | 0];
    if (!p) return;
    const dist = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y);
    const near = pts.filter((q) => q !== p).sort((a, b) => dist(a) - dist(b)).slice(0, 4);
    pulses.push({ p, near, t: 0 });
  }
  if (!reduceMotion) setInterval(query, 1400);

  function circle(x: number, y: number, r: number) { ctx!.beginPath(); ctx!.arc(x, y, r, 0, 7); }

  function frame() {
    const c = ctx!;
    c.clearRect(0, 0, W, H);
    for (const p of pts) {
      if (!reduceMotion) { p.x += p.vx; p.y += p.vy; }
      if (p.x < 0 || p.x > W) p.vx *= -1;
      if (p.y < 0 || p.y > H) p.vy *= -1;
      if (Math.hypot(p.x - mouse.x, p.y - mouse.y) < 160) { p.x += (mouse.x - p.x) * 0.004; p.y += (mouse.y - p.y) * 0.004; }
    }
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i]!, b = pts[j]!, d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 130) {
        c.strokeStyle = col((a.h + b.h) / 2, (1 - d / 130) * 0.16); c.lineWidth = 1;
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      }
    }
    for (const p of pts) {
      const near = Math.hypot(p.x - mouse.x, p.y - mouse.y) < 160;
      c.fillStyle = col(p.h, near ? 0.95 : 0.55); circle(p.x, p.y, p.r + (near ? 0.8 : 0)); c.fill();
    }
    pulses = pulses.filter((q) => q.t < 1);
    for (const q of pulses) {
      q.t += 0.012;
      const a = Math.sin(q.t * Math.PI);
      c.strokeStyle = `rgba(34,211,238,${a * 0.7})`; c.lineWidth = 1.2;
      for (const n of q.near) {
        c.beginPath(); c.moveTo(q.p.x, q.p.y); c.lineTo(n.x, n.y); c.stroke();
        c.fillStyle = `rgba(165,243,252,${a})`; circle(n.x, n.y, 2.6); c.fill();
      }
      c.fillStyle = `rgba(255,255,255,${a})`; circle(q.p.x, q.p.y, 3.4); c.fill();
      c.strokeStyle = `rgba(139,92,246,${a * 0.6})`; circle(q.p.x, q.p.y, 6 + q.t * 26); c.stroke();
    }
    requestAnimationFrame(frame);
  }
  frame();
}

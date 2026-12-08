// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
/** Small helpers shared by every part of the app: DOM lookups, escaping, numbers, dates, icons, toasts. */

/** The element with this id. The page markup is fixed, so ids the code asks for are expected to exist. */
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Same as `$`, for elements that only exist some of the time (they are drawn on demand). */
export const maybe$ = <T extends HTMLElement = HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;

export const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escapes text before it goes into innerHTML. */
export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

/** A number written the Romanian way: 12.345 */
export const fmt = (n: number | null | undefined): string => (n || 0).toLocaleString("ro-RO");

/** A 15px line icon from the inner SVG of its paths. */
export const IC = (d: string): string =>
  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const ICON_SPARK =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="#fff"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg>';

/** Counts a number up (or down) to `to` over 0.7 s, unless the user prefers less motion. */
export function animateNum(el: HTMLElement, to: number): void {
  const from = Number(el.dataset.v) || 0;
  el.dataset.v = String(to);
  if (reduceMotion || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** "acum", "acum 5 min", "acum 3 h", then the date. */
export function timeAgo(iso: string): string {
  const d = new Date(iso), s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return "acum";
  if (s < 3600) return `acum ${Math.floor(s / 60)} min`;
  if (s < 86400) return `acum ${Math.floor(s / 3600)} h`;
  return d.toLocaleDateString("ro-RO", { day: "numeric", month: "short" });
}

/** The sidebar group a date falls in. */
export function dayGroup(iso: string): string {
  const d = new Date(iso), today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
  return diff <= 0 ? "Azi" : diff === 1 ? "Ieri" : diff < 7 ? "Săptămâna aceasta" : "Mai vechi";
}

export type ToastKind = "ok" | "err";

/** A short message in the corner that goes away by itself. */
export function toast(msg: string, kind: ToastKind = "ok"): void {
  const t = document.createElement("div");
  t.className = `toast glass ${kind}`;
  t.innerHTML = `<span class="ti">${kind === "ok" ? "✓" : "!"}</span><span>${esc(msg)}</span>`;
  $("toasts").appendChild(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 320); }, 3800);
}

/** The element an event happened on. Events here always come from elements, never from window or document. */
export const tgt = (e: Event): HTMLElement => e.target as HTMLElement;

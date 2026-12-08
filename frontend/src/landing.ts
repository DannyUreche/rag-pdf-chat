// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import { $, reduceMotion, sleep, esc } from "./util";
import { renderMd } from "./markdown";

/** One example on the landing page: a PDF, a question, the matches found and the answer. */
interface Demo { file: string; q: string; hits: string[]; a: string }

const DEMOS: Demo[] = [
  { file: "Contract_inchiriere.pdf", q: "Care este termenul de preaviz?", hits: ["pag. 3 · 0.91", "pag. 4 · 0.84"],
    a: "Preavizul este de **30 de zile** și trebuie comunicat în scris [1]. Dacă pleci mai devreme, garanția se reține proporțional [2]." },
  { file: "Curs_Retele_Neuronale.pdf", q: "Explică-mi backpropagation pe scurt.", hits: ["pag. 12 · 0.88", "pag. 14 · 0.81", "pag. 15 · 0.77"],
    a: "Rețeaua calculează eroarea la ieșire și o propagă **înapoi, strat cu strat**, folosind regula lanțului [1]. Fiecare pondere e ajustată proporțional cu gradientul ei [3]." },
  { file: "Raport_anual_2025.pdf", q: "Cum au evoluat veniturile față de anul trecut?", hits: ["pag. 6 · 0.93", "pag. 21 · 0.79"],
    a: "Veniturile au crescut cu **18%** față de 2024 [1], în principal datorită segmentului online, care a urcat la 42% din total [2]." },
];

const MARQUEE = ["FastAPI", "pgvector · HNSW", "Celery workers", "Server-Sent Events", "Embeddings multilingve", "PyMuPDF", "Citări pe pagină", "Claude / Ollama", "JWT auth", "PostgreSQL 16"];

let demoRunning = false;

/** Types the examples one after another, until the landing page is hidden or stopDemo() is called. */
export async function runDemo(): Promise<void> {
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

export function stopDemo(): void { demoRunning = false; }

/** The parts of the landing page that don't need a login: the tech marquee, the health badge and the card spotlight. */
export function startLanding(): void {
  $("marquee").innerHTML = [...MARQUEE, ...MARQUEE].map((t) => `<span>${esc(t)}</span>`).join("");

  fetch("/health").then((r) => r.json()).then((h: { status?: string }) => {
    if (h.status === "ok") return;
    $("healthText").textContent = "Bază de date indisponibilă";
    const dot = document.querySelector<HTMLElement>(".dot-live"); if (dot) dot.style.background = "var(--warn)";
  }).catch(() => {});

  // spotlight that follows the cursor on the auth card
  const form = $("authForm");
  form.addEventListener("pointermove", (e) => {
    const r = form.getBoundingClientRect();
    form.style.setProperty("--mx", e.clientX - r.left + "px"); form.style.setProperty("--my", e.clientY - r.top + "px");
  });
}

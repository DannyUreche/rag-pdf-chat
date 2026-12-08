// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// The chat: the welcome screen, asking a question, the answer streaming in, and the sources it came from.
import { $, esc, ICON_SPARK, tgt, toast } from "./util";
import { api } from "./api";
import { renderMd } from "./markdown";
import { state, sourcesOf } from "./state";
import { docSummary } from "./docs";
import { renderChatHead, renderConvs, loadConvs } from "./convs";
import { openPicker } from "./picker";
import { openStudy } from "./study";
import { showSource } from "./viewer";
import type { Conversation, Source } from "./types";

const SUGGESTIONS: [title: string, hint: string, question: string][] = [
  ["Rezumă documentul", "Ideile principale în 5 puncte", "Fă-mi un rezumat în 5 puncte al documentului."],
  ["Explică simplu", "Ca pentru cineva nou în domeniu", "Explică-mi pe înțelesul tuturor despre ce este vorba în document."],
  ["Date și termene", "Toate datele importante", "Ce date, termene sau cifre importante apar în document?"],
  ["Întrebări de examen", "Testează-ți înțelegerea", "Generează 5 întrebări de verificare pe baza documentului, cu răspunsuri."],
];

const question = () => $<HTMLTextAreaElement>("question");
export const scrollDown = (): void => { const m = $("messages"); m.scrollTop = m.scrollHeight; };

/** The text and button on the welcome screen; they change once a PDF is ready or picked. */
export function welcomeIntro(): string {
  return `<p>${state.docsCache.some((d) => d.status === "completed") ? "Alege PDF-ul despre care vrei să vorbim, apoi pune o întrebare sau pornește de la o sugestie. Îți arăt mereu de unde am luat răspunsul." : "Încarcă un PDF din panoul „Documente” din stânga. După ce apare „gata”, îl alegi aici și îl poți întreba orice."}</p>
    <button class="btn btn-primary welcome-upload" data-pick-pdf><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 14l2 2 4-4"/></svg>${state.selected.size ? `PDF: ${esc(docSummary([...state.selected]).text)} · schimbă` : "Alege PDF-ul"}</button>`;
}

/** Empties the chat and shows the welcome screen. */
export function resetChat(): void {
  state.history = []; renderChatHead(); renderConvs();
  $("messages").innerHTML = `<div class="welcome">
    <div class="orb"></div>
    <h2>Ce vrei să afli azi?</h2>
    <div id="welcomeIntro">${welcomeIntro()}</div>
    <div class="suggestions">${SUGGESTIONS.map(([t, s, q]) => `<button class="sugg" data-q="${esc(q)}"><b>${esc(t)}</b><span>${esc(s)}</span></button>`).join("")}</div>
    <button class="study-banner" data-study><span class="ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg></span><span style="flex:1"><b>Mod studiu: teste cu punctaj din 100</b><span>Alegi PDF-ul, nivelul (ușor, mediu, greu) și 5–20 de întrebări. Testele se salvează și le poți reface.</span></span><span aria-hidden="true">→</span></button>
  </div>`;
}

export function addUser(text: string): void {
  $("messages").querySelector(".welcome")?.remove();
  const el = document.createElement("div"); el.className = "msg user";
  el.innerHTML = `<div class="bubble">${esc(text)}</div>`;
  $("messages").appendChild(el); scrollDown();
}

function addAssistant(): HTMLElement {
  const el = document.createElement("div"); el.className = "msg assistant";
  el.innerHTML = `<div class="av">${ICON_SPARK}</div><div class="content"><div class="stage"><span class="typing"><i></i><i></i><i></i></span><span class="lbl">Caut în documentele tale…</span></div><div class="hits"></div><div class="md"></div></div>`;
  $("messages").appendChild(el); scrollDown();
  return el;
}

// When the question asks for sources we show all of them, otherwise only the best one.
const WANTS_SOURCES = /\b(surse(le)?|sursa|referin[tț]e(le)?|cit[aă]ri(le)?|sources?|references?|citations?)\b/i;

/** The most relevant of the sources cited in the answer; if it cites none, the one with the highest score. Numbered from 1. */
export function bestSource(answer: string, sources: Pick<Source, "score">[]): number {
  const cited = [...new Set([...answer.matchAll(/[[【](\d{1,2})[\]】]/g)].map((m) => +m[1]))].filter((n) => n >= 1 && n <= sources.length);
  const pool = cited.length ? cited : sources.map((_, i) => i + 1);
  return pool.reduce((a, b) => ((sources[b - 1].score || 0) > (sources[a - 1].score || 0) ? b : a));
}

function renderSources(el: HTMLElement, sources: Source[], q = ""): void {
  if (!sources.length) return;
  const all = WANTS_SOURCES.test(q), best = bestSource(el.dataset.raw || "", sources), hidden = all ? 0 : sources.length - 1;
  const box = document.createElement("div"); box.className = "sources" + (all ? " all" : "");
  box.innerHTML = `<div class="sources-head">${all ? `Surse · ${sources.length}` : "Sursa principală"}${hidden ? `<button type="button" class="more-src" data-more>+ încă ${hidden} ${hidden === 1 ? "sursă" : "surse"}</button>` : ""}</div><div class="src-list">${sources.map((s, i) => `
    <button class="src ${i + 1 === best ? "best" : "extra"}" data-n="${i + 1}" type="button">
      <div class="top"><span class="n">${i + 1}</span><span class="f" title="${esc(s.filename)}">${esc(s.filename)}</span></div>
      <div class="pg"><span>${s.page_number ? "pag. " + s.page_number : "—"}</span><span class="score" title="relevanță ${s.score}"><i style="width:${Math.max(4, Math.min(100, s.score * 100))}%"></i></span><span>${Math.round(s.score * 100)}%</span></div>
      <div class="snip">${esc(s.text)}</div>
      <div class="open-pdf">Vezi în PDF <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7M9 7h8v8"/></svg></div>
    </button>`).join("")}</div>`;
  el.querySelector(".content")?.appendChild(box);
}

function revealSources(box: Element | null): void {
  if (!box) return;
  box.classList.add("all");
  const head = box.querySelector(".sources-head");
  if (head?.firstChild) head.firstChild.textContent = `Surse · ${box.querySelectorAll(".src").length}`;
  box.querySelector("[data-more]")?.remove();
}

/** Adds the sources and the copy button under an answer, once it is complete. */
export function finishAnswer(el: HTMLElement, answer: string, sources: Source[], q = ""): void {
  sourcesOf.set(el, sources);
  el.dataset.raw = answer;
  renderSources(el, sources, q);
  el.querySelector(".content")?.insertAdjacentHTML("beforeend", `<div class="msg-tools"><button class="icon-btn" data-copy title="Copiază" aria-label="Copiază răspunsul"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/></svg></button></div>`);
}

/** One server-sent event of /chat/stream: the conversation it was saved in, the sources found, or a piece of the answer. */
type ChatEvent = { ev: "conversation"; data: Conversation } | { ev: "sources"; data: Source[] } | { ev: "token"; data: string } | { ev: "other"; data: unknown };

function parseEvent(raw: string): ChatEvent {
  const ev = (raw.match(/^event: (.*)$/m) || [])[1];
  const data: unknown = JSON.parse((raw.match(/^data: (.*)$/m) || [])[1] ?? "null");
  if (ev === "conversation") return { ev, data: data as Conversation };
  if (ev === "sources") return { ev, data: data as Source[] };
  if (ev === "token") return { ev, data: data as string };
  return { ev: "other", data };
}

/** Asks a question and streams the answer in, word by word. A new chat is saved as a conversation by the server. */
export async function ask(text: string): Promise<void> {
  const q = text.trim(); if (!q || state.busy) return;
  state.busy = true; updateSend();
  addUser(q);
  const el = addAssistant(), md = el.querySelector(".md") as HTMLElement, stage = el.querySelector(".stage") as HTMLElement;
  let answer = "", sources: Source[] = [], raf = 0;
  const paint = (final: boolean) => {
    md.innerHTML = renderMd(answer);
    if (!final) (md.lastElementChild || md).insertAdjacentHTML("beforeend", '<span class="caret"></span>');
    scrollDown();
  };
  try {
    const conv = state.currentConv;
    const res = await api("/chat/stream", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(conv ? { question: q, conversation_id: conv.id } : { question: q, document_ids: state.selected.size ? [...state.selected] : null, project_id: state.activeProject }),
    });
    const body = res?.body; if (!body) throw new Error("Serverul nu a trimis niciun răspuns.");
    const reader = body.getReader(), dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n\n")) !== -1) { // events are separated by a blank line
        const e = parseEvent(buf.slice(0, idx)); buf = buf.slice(idx + 2);
        if (e.ev === "conversation") {
          const fresh = !state.currentConv; state.currentConv = e.data; renderChatHead();
          if (fresh) { const now = new Date().toISOString(); state.convs = [{ ...e.data, created_at: now, updated_at: now }, ...state.convs.filter((c) => c.id !== e.data.id)]; renderConvs(); }
        } else if (e.ev === "sources") {
          sources = e.data; sourcesOf.set(el, sources);
          (stage.querySelector(".lbl") as HTMLElement).textContent = sources.length ? `Am găsit ${sources.length} fragmente relevante. Scriu răspunsul…` : "Scriu răspunsul…";
          if (sources.length) (el.querySelector(".hits") as HTMLElement).innerHTML = "<span>↳ căutare în vectori</span>" + sources.map((s, i) =>
            `<span class="hit" style="animation-delay:${i * 90}ms">${s.page_number ? "pag. " + s.page_number : esc(s.filename)} · ${Math.round(s.score * 100)}%</span>`).join("");
        } else if (e.ev === "token") {
          if (!answer) stage.remove();
          answer += e.data;
          if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(false); }); // at most one redraw per frame
        }
      }
    }
    cancelAnimationFrame(raf); stage.remove();
    if (!answer) answer = "_Nu am primit niciun răspuns._";
    paint(true);
    finishAnswer(el, answer, sources, q);
    void loadConvs();
  } catch (e) {
    stage.remove(); md.innerHTML = `<div class="err-box">${esc((e as Error).message)}</div>`;
  } finally { state.busy = false; updateSend(); scrollDown(); }
}

function updateSend(): void { $<HTMLButtonElement>("send").disabled = state.busy || !question().value.trim(); }

function onMessagesClick(e: MouseEvent): void {
  const el = tgt(e);
  if (el.closest("[data-study]")) { openStudy(); return; }
  if (el.closest("[data-pick-pdf]")) { openPicker("new"); return; }
  const s = el.closest<HTMLElement>(".sugg"); if (s) { void ask(s.dataset.q ?? ""); return; }
  const more = el.closest("[data-more]"); if (more) { revealSources(more.closest(".sources")); return; }
  const c = el.closest<HTMLElement>(".cite");
  if (c) { // a citation scrolls to its source card and opens it in the viewer
    const card = c.closest(".msg")?.querySelector<HTMLElement>(`.src[data-n="${c.dataset.n}"]`); if (!card) return;
    if (card.classList.contains("extra")) revealSources(card.closest(".sources"));
    card.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    card.classList.add("hl", "open"); setTimeout(() => card.classList.remove("hl"), 1400);
    showSource(card); return;
  }
  const src = el.closest<HTMLElement>(".src"); if (src) { src.classList.add("open"); showSource(src); return; }
  const cp = el.closest("[data-copy]");
  if (cp) void navigator.clipboard?.writeText(cp.closest<HTMLElement>(".msg")?.dataset.raw || "").then(() => toast("Copiat în clipboard."));
}

export function initChat(): void {
  const msgs = $("messages"), tip = $("tip"), q = question();
  msgs.addEventListener("click", onMessagesClick);
  // hover a citation → tooltip with the excerpt
  msgs.addEventListener("mouseover", (e) => {
    const c = tgt(e).closest<HTMLElement>(".cite"); if (!c) return;
    const msg = c.closest(".msg"), src = msg && sourcesOf.get(msg)?.[+(c.dataset.n ?? 0) - 1]; if (!msg || !src) return;
    tip.innerHTML = `<b>${esc(src.filename)}${src.page_number ? " · pag. " + src.page_number : ""}</b>${esc(src.text.slice(0, 260))}${src.text.length > 260 ? "…" : ""}`;
    const r = c.getBoundingClientRect(); tip.classList.add("on");
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.max(10, Math.min(innerWidth - tw - 10, r.left + r.width / 2 - tw / 2)) + "px";
    tip.style.top = (r.top - th - 10 < 10 ? r.bottom + 10 : r.top - th - 10) + "px";
    msg.querySelector(`.src[data-n="${c.dataset.n}"]`)?.classList.add("hl");
  });
  msgs.addEventListener("mouseout", (e) => {
    const c = tgt(e).closest<HTMLElement>(".cite"); if (!c) return;
    tip.classList.remove("on");
    c.closest(".msg")?.querySelector(`.src[data-n="${c.dataset.n}"]`)?.classList.remove("hl");
  });

  q.addEventListener("input", () => { q.style.height = "auto"; q.style.height = Math.min(200, q.scrollHeight) + "px"; updateSend(); });
  q.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $<HTMLFormElement>("chatForm").requestSubmit(); } });
  $<HTMLFormElement>("chatForm").onsubmit = (e) => {
    e.preventDefault(); const v = q.value; if (!v.trim() || state.busy) return;
    q.value = ""; q.style.height = "auto"; void ask(v);
  };
}

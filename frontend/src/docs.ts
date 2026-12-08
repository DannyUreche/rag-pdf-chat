// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// The PDF library: what is uploaded, what is ready, and short names for a set of documents.
import { $, esc, fmt, animateNum, tgt, toast } from "./util";
import { api, apiJson, getToken, niceError } from "./api";
import { state } from "./state";
import { setSideTab } from "./sidebar";
import { renderChatHead, renderConvs, syncConvDocs } from "./convs";
import { welcomeIntro } from "./chat";
import { logout } from "./auth";
import type { Doc, DocStatus } from "./types";

/** The documents that finished indexing and can be asked about. */
export const readyDocs = (): Doc[] => state.docsCache.filter((d) => d.status === "completed");

export const docName = (id: string): string | undefined => state.docsCache.find((d) => d.id === id)?.filename;

/** A short label for the documents a chat or test uses: one name, "name +2", or every document. */
export function docSummary(ids: string[] | null | undefined): { pdf: boolean; text: string } {
  if (!ids || !ids.length) return { pdf: false, text: "Toate documentele" };
  const names = ids.map(docName).filter((n): n is string => !!n);
  if (!names.length) return { pdf: true, text: "document șters" };
  return { pdf: true, text: names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}` };
}

const STATUS: Record<DocStatus, string> = { pending: "în așteptare", processing: "se indexează", completed: "gata", failed: "eșuat" };
const working = (d: Doc): boolean => d.status === "pending" || d.status === "processing";

/** Fetches the library and redraws it; while a PDF is still indexing it checks again every 2 seconds. */
export async function loadDocs(first = false): Promise<void> {
  clearTimeout(state.pollTimer);
  let docs: Doc[];
  try { docs = await apiJson<Doc[]>("/documents"); } catch (e) { if (getToken()) toast((e as Error).message, "err"); return; }
  state.docsCache = docs;
  for (const d of docs) { // tell the user when a PDF finishes, but not for what was already done when the app opened
    const prev = state.lastStatus.get(d.id);
    if (!first && prev && prev !== d.status) {
      if (d.status === "completed") toast(`„${d.filename}” e gata. Poți pune întrebări! ✨`);
      if (d.status === "failed") toast(`„${d.filename}” nu a putut fi procesat.`, "err");
    }
    state.lastStatus.set(d.id, d.status);
  }
  for (const id of [...state.selected]) if (!docs.some((d) => d.id === id && d.status === "completed")) state.selected.delete(id);
  renderDocs();
  if (docs.some(working)) state.pollTimer = setTimeout(() => void loadDocs(), 2000);
}

export function renderDocs(): void {
  const intro = document.getElementById("welcomeIntro"); if (intro) intro.innerHTML = welcomeIntro();
  const box = $("docs"), docs = state.docsCache, sel = state.selected;
  const done = docs.filter((d) => d.status === "completed");
  animateNum($("stDocs"), docs.length);
  animateNum($("stPages"), done.reduce((s, d) => s + (d.num_pages || 0), 0));
  animateNum($("stChunks"), done.reduce((s, d) => s + (d.num_chunks || 0), 0));
  $("selCount").textContent = sel.size ? `${sel.size} selectat${sel.size > 1 ? "e" : ""}` : "";
  if (!docs.length) {
    box.innerHTML = '<div class="empty-docs"><div class="stack"><i></i><i></i><i></i></div>Biblioteca e goală.<br>Încarcă primul PDF ca să începi.</div>';
  } else {
    box.innerHTML = docs.map((d) => {
      const ready = d.status === "completed", isNew = !state.seenDocs.has(d.id);
      const meta = ready ? `${fmt(d.num_pages)} pag. · ${fmt(d.num_chunks)} fragmente` : "";
      return `<div class="doc ${ready ? "ready" : ""} ${sel.has(d.id) ? "selected" : ""} ${working(d) ? "busy" : ""} ${isNew ? "enter" : ""}" data-id="${esc(d.id)}" ${ready ? 'tabindex="0" role="checkbox" aria-checked="' + sel.has(d.id) + '"' : ""}>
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
  docs.forEach((d) => state.seenDocs.add(d.id));
  $("docBadge").textContent = docs.length ? String(docs.length) : "";
  renderScope(); renderChatHead(); if (state.convs.length) renderConvs();
}

/** The line above the question box saying which documents the next question searches. */
function renderScope(): void {
  const n = state.selected.size, ready = readyDocs().length, scope = $("scope");
  if (!ready) scope.innerHTML = "<span>Încarcă un PDF ca să poți pune întrebări.</span>";
  else if (!n) scope.innerHTML = `<span>Caut în <b>${ready === 1 ? "documentul tău" : `toate cele ${ready} documente`}</b></span>`;
  else {
    const names = state.docsCache.filter((d) => state.selected.has(d.id)).map((d) => d.filename);
    scope.innerHTML = `<span>Caut în <b>${n === 1 ? esc(names[0]) : n + " documente"}</b></span><button type="button" id="clearSel">toate</button>`;
    $("clearSel").onclick = () => { state.selected.clear(); renderDocs(); };
  }
}

async function onDocClick(e: MouseEvent): Promise<void> {
  const card = tgt(e).closest<HTMLElement>(".doc"); if (!card) return;
  const id = card.dataset.id ?? "", d = state.docsCache.find((x) => x.id === id);
  const act = tgt(e).closest<HTMLElement>("[data-act]")?.dataset.act;
  if (act === "delete") {
    if (!confirm(`Ștergi „${d?.filename}”? Fragmentele indexate vor fi șterse și ele.`)) return;
    try { await api("/documents/" + id, { method: "DELETE" }); state.selected.delete(id); toast("Document șters."); void loadDocs(); } catch (err) { toast((err as Error).message, "err"); }
    return;
  }
  if (act === "reprocess") {
    try { await api(`/documents/${id}/reprocess`, { method: "POST" }); toast("Reprocesare pornită."); void loadDocs(); } catch (err) { toast((err as Error).message, "err"); }
    return;
  }
  if (d?.status === "completed") { // a ready PDF toggles in or out of the search
    if (state.selected.has(id)) state.selected.delete(id); else state.selected.add(id);
    renderDocs(); void syncConvDocs();
  }
}

/* uploads with progress (XHR gives upload progress events, fetch doesn't) */
function uploadFile(file: File): Promise<boolean> {
  const row = document.createElement("div"); row.className = "upl";
  row.innerHTML = `<div class="row"><b>${esc(file.name)}</b><span class="pct">0%</span></div><div class="bar"><i></i></div>`;
  $("uploads").appendChild(row);
  const bar = row.querySelector("i") as HTMLElement, pct = row.querySelector(".pct") as HTMLElement;
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/documents/upload");
    xhr.setRequestHeader("Authorization", "Bearer " + getToken());
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) { const p = Math.round((e.loaded / e.total) * 100); bar.style.width = p + "%"; pct.textContent = p + "%"; } };
    const finish = (ok: boolean, msg = "") => {
      pct.textContent = ok ? "✓" : "✕";
      if (!ok) { toast(`${file.name}: ${msg}`, "err"); bar.style.background = "var(--err)"; }
      setTimeout(() => row.remove(), ok ? 600 : 2500); resolve(ok);
    };
    xhr.onload = () => {
      if (xhr.status === 401) { logout(); return resolve(false); }
      if (xhr.status >= 200 && xhr.status < 300) return finish(true);
      let msg = "Eroare " + xhr.status; try { msg = niceError(JSON.parse(xhr.responseText).detail) || msg; } catch { /* not JSON */ }
      finish(false, msg);
    };
    xhr.onerror = () => finish(false, "Conexiune eșuată");
    const fd = new FormData(); fd.append("file", file); xhr.send(fd);
  });
}

async function handleFiles(files: FileList | null | undefined): Promise<void> {
  const list = [...(files ?? [])];
  const pdfs = list.filter((f) => /\.pdf$/i.test(f.name));
  if (pdfs.length < list.length) toast("Am ignorat fișierele care nu sunt PDF.", "err");
  if (!pdfs.length) return;
  setSideTab("docs");
  const results = await Promise.all(pdfs.map(uploadFile));
  const ok = results.filter(Boolean).length;
  if (ok) { toast(`${ok} fișier(e) încărcat(e). Le indexăm acum…`); void loadDocs(); }
}

export function initDocs(): void {
  $("docs").addEventListener("click", (e) => void onDocClick(e));
  $("docs").addEventListener("keydown", (e) => {
    const el = tgt(e);
    if ((e.key === "Enter" || e.key === " ") && el.classList.contains("doc")) { e.preventDefault(); el.click(); }
  });

  const drop = $("drop"), file = $<HTMLInputElement>("file");
  drop.onclick = () => file.click();
  drop.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } };
  file.onchange = () => { void handleFiles(file.files); file.value = ""; };
  for (const t of ["dragenter", "dragover"]) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); });
  for (const t of ["dragleave", "drop"]) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); });
  drop.addEventListener("drop", (e) => void handleFiles(e.dataTransfer?.files));
  // dropping anywhere in the app also works
  const inApp = () => !$("app").classList.contains("hidden");
  document.addEventListener("dragover", (e) => { if (inApp()) e.preventDefault(); });
  document.addEventListener("drop", (e) => { if (inApp() && !drop.contains(tgt(e))) { e.preventDefault(); void handleFiles(e.dataTransfer?.files); } });
  // any "Încarcă un PDF" button opens the file dialog
  document.addEventListener("click", (e) => { if (tgt(e).closest("[data-upload]")) { e.preventDefault(); file.click(); } });
}

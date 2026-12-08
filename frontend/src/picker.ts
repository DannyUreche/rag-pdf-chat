// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// The dialog that picks the PDFs for a new conversation, or changes them for the open one.
import { $, esc, fmt, tgt, toast } from "./util";
import { state } from "./state";
import { readyDocs, renderDocs } from "./docs";
import { setSideTab } from "./sidebar";
import { projectDocs } from "./projects";
import { syncConvDocs } from "./convs";
import { resetChat } from "./chat";

type PickMode = "new" | "change";
let pickMode: PickMode = "new", picked = new Set<string>();
const TICK = '<span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>';

export function openPicker(mode: PickMode): void {
  if (state.busy) return;
  const ready = readyDocs();
  if (!ready.length) { toast("Încarcă mai întâi un PDF și așteaptă să apară „gata”.", "err"); setSideTab("docs"); return; }
  pickMode = mode;
  // what starts ticked: the current choice, else the open project's PDFs, else the only PDF there is
  const inProject = projectDocs();
  picked = new Set(mode === "change" ? [...state.selected] : inProject.length ? inProject : ready.length === 1 ? [ready[0].id] : []);
  $("pickTitle").innerHTML = mode === "new" ? "Despre ce <em>vorbim</em>?" : "Schimbă <em>documentele</em>";
  $("pickSub").textContent = mode === "new" ? "Alege PDF-ul (sau mai multe) pentru conversația nouă. Răspunsurile vor veni doar din ele." : "Alege în ce documente caut de acum înainte în această conversație.";
  $("pickGo").textContent = mode === "new" ? "Începe conversația" : "Salvează";
  renderPicker();
  $("picker").classList.remove("hidden");
  setTimeout(() => $("pickList").querySelector<HTMLElement>(".pick")?.focus(), 50);
}

function renderPicker(): void {
  const ready = readyDocs();
  $("pickList").innerHTML = (ready.length > 1 ? `<button type="button" class="pick ${picked.size ? "" : "on"}" data-pick="*"><span class="pa"><svg width="17" height="17" viewBox="0 0 24 24" fill="#fff"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg></span><span class="pi"><b>Toate documentele</b><small>Caut în toate cele ${ready.length} PDF-uri</small></span>${TICK}</button>` : "")
    + ready.map((d, i) => `<button type="button" class="pick ${picked.has(d.id) ? "on" : ""}" data-pick="${esc(d.id)}" style="animation-delay:${(i + 1) * 40}ms"><span class="pf"><b>PDF</b></span><span class="pi"><b title="${esc(d.filename)}">${esc(d.filename)}</b><small>${fmt(d.num_pages)} pagini · ${fmt(d.num_chunks)} fragmente</small></span>${TICK}</button>`).join("");
}

export const closePicker = (): void => $("picker").classList.add("hidden");
export const pickerOpen = (): boolean => !$("picker").classList.contains("hidden");

export function initPicker(): void {
  $("pickList").addEventListener("click", (e) => {
    const b = tgt(e).closest<HTMLElement>("[data-pick]"); if (!b) return;
    const id = b.dataset.pick ?? "";
    if (id === "*") picked.clear(); else if (picked.has(id)) picked.delete(id); else picked.add(id);
    renderPicker();
    $("pickList").querySelector<HTMLElement>(`[data-pick="${CSS.escape(id)}"]`)?.focus();
  });
  $("pickCancel").onclick = closePicker;
  $("picker").addEventListener("click", (e) => { if (tgt(e).id === "picker") closePicker(); }); // click on the backdrop
  $("pickGo").onclick = () => {
    state.selected.clear(); picked.forEach((id) => state.selected.add(id));
    closePicker();
    if (pickMode === "new") { state.currentConv = null; renderDocs(); resetChat(); setSideTab("chats"); $("question").focus(); }
    else { renderDocs(); void syncConvDocs(); }
  };
  $("newChat").onclick = () => openPicker("new");
  $("newChatSide").onclick = () => openPicker("new");
}

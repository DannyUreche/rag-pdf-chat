// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// Saved conversations: the list in the sidebar, the ⋯ menu of each one, and the header above the open chat.
import { $, esc, IC, ICON_SPARK, timeAgo, dayGroup, tgt, toast } from "./util";
import { api, apiJson, sendJson } from "./api";
import { renderMd } from "./markdown";
import { state } from "./state";
import { docName, docSummary, renderDocs } from "./docs";
import { openPicker } from "./picker";
import { projectOf, setProject, renderProjBar, createProject, closeProjMenu } from "./projects";
import { setSideTab } from "./sidebar";
import { resetChat, addUser, finishAnswer, scrollDown } from "./chat";
import type { Conversation, ConversationDetail, Project } from "./types";

const ICON_FOLDER = IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>');
const ICON_CHECK = IC('<path d="M20 6L9 17l-5-5"/>');
const ICON_BACK = IC('<path d="M15 18l-6-6 6-6"/>');
const ICON_X = IC('<path d="M18 6L6 18M6 6l12 12"/>');
const ICON_ARCHIVE = IC('<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>');

export async function loadConvs(): Promise<void> {
  try { state.convs = await apiJson<Conversation[]>("/conversations"); } catch { return; }
  renderConvs();
}

function convRow(c: Conversation, i: number): string {
  const sm = docSummary(c.document_ids);
  return `<div class="conv ${state.currentConv?.id === c.id ? "active" : ""}${c.unread ? " unread" : ""}${c.archived ? " archived" : ""}" data-conv="${esc(c.id)}" role="button" tabindex="0" style="animation-delay:${Math.min(i, 12) * 25}ms">
      <div class="ct" title="${esc(c.title)}">${c.pinned ? '<svg class="pin" width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-label="Fixată"><path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z"/></svg>' : ""}${esc(c.title)}</div>
      <div class="cm">${sm.pdf ? '<span class="pd">PDF</span>' : "✦"}<span class="nm">${esc(sm.text)}</span><span>· ${timeAgo(c.updated_at)}</span></div>
      <button class="icon-btn" data-conv-menu title="Opțiuni" aria-label="Opțiuni pentru conversație" aria-haspopup="menu"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
    </div>`;
}

/** Pinned first, then sections A-Z, then the rest grouped by day; archived ones fold away at the bottom. */
export function renderConvs(): void {
  const box = document.getElementById("convs"); if (!box) return;
  if (document.activeElement?.matches("#convs .title-edit")) return; // don't wipe a title being typed; it redraws when done
  const scope = state.convs.filter((c) => !state.activeProject || c.project_id === state.activeProject); // only the open project's conversations
  const live = scope.filter((c) => !c.archived);
  $("convBadge").textContent = live.length ? String(live.length) : "";
  const term = $<HTMLInputElement>("convSearch").value.trim().toLowerCase();
  const match = (c: Conversation) => !term || c.title.toLowerCase().includes(term);
  const rank = (c: Conversation) => (c.pinned ? 0 : c.section ? 1 : 2);
  const list = live.filter(match).sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? (a.section ?? "").localeCompare(b.section ?? "", "ro") : 0));
  const arch = scope.filter((c) => c.archived && match(c));
  if (!scope.length && state.activeProject) {
    box.innerHTML = `<div class="empty-convs"><div class="bub">${ICON_FOLDER}</div>Nicio conversație în „${esc(projectOf(state.activeProject)?.name || "")}” încă.<br>Pune o întrebare și o salvez aici.</div>`;
    return;
  }
  if (!state.convs.length) {
    box.innerHTML = `<div class="empty-convs"><div class="bub"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg></div>Nicio conversație încă.<br>Pune o întrebare și o salvez automat aici.</div>`;
    return;
  }
  let html = "", last = "";
  if (!list.length) html = `<div class="empty-convs">${term ? "Nicio conversație nu se potrivește." : "Toate conversațiile sunt arhivate."}</div>`;
  list.forEach((c, i) => {
    const g = c.pinned ? "Fixate" : c.section ? "§" + c.section : dayGroup(c.updated_at);
    if (g !== last) { html += g[0] === "§" ? `<div class="conv-group sec">${ICON_FOLDER}${esc(c.section)}</div>` : `<div class="conv-group">${g}</div>`; last = g; }
    html += convRow(c, i);
  });
  if (arch.length) {
    const open = state.showArchived || !!term;
    html += `<button type="button" class="arch-toggle${open ? " open" : ""}" data-arch-toggle aria-expanded="${open}">${ICON_ARCHIVE}<span>Arhivate</span><b>${arch.length}</b><i>›</i></button>`;
    if (open) html += arch.map(convRow).join("");
  }
  box.innerHTML = html;
  if (convMenu.el && convMenu.id) { // a menu stays open across redraws, pinned to the new copy of its button
    const b = box.querySelector<HTMLElement>(`[data-conv="${CSS.escape(convMenu.id)}"] [data-conv-menu]`);
    if (b) { convMenu.btn = b; b.closest(".conv")?.classList.add("menu-open"); } else closeConvMenu();
  }
}

async function deleteConv(id: string): Promise<void> {
  if (!confirm("Ștergi conversația? Mesajele ei se pierd definitiv.")) return;
  try {
    await api("/conversations/" + id, { method: "DELETE" });
    state.convs = state.convs.filter((c) => c.id !== id);
    if (state.currentConv?.id === id) { state.currentConv = null; state.selected.clear(); renderDocs(); resetChat(); } else renderConvs();
    toast("Conversație ștearsă.");
  } catch (err) { toast((err as Error).message, "err"); }
}

/* ---- the ⋯ menu ---- */
/** One line of the menu: a separator, a text box, or an entry that runs something or opens a submenu. */
type Action =
  | { sep: true }
  | { input: true; placeholder: string; run: (v: string) => void }
  | { k: string; label: string; icon: string; key?: string; danger?: boolean; run?: () => void; sub?: () => Action[] };

function convActions(c: Conversation): Action[] { // top to bottom
  return [
    { k: "unread", key: "U", label: c.unread ? "Marchează ca citită" : "Marchează ca necitită", icon: IC(c.unread ? '<path d="M20 6L9 17l-5-5"/>' : '<circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="9"/>'),
      run: () => void patchConv(c.id, { unread: !c.unread }) },
    { k: "pin", key: "P", label: c.pinned ? "Anulează fixarea" : "Fixează", icon: IC('<path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5M8 12l-4-4 2-2 5 1 4-4"/>'),
      run: () => void patchConv(c.id, { pinned: !c.pinned }, c.pinned ? "Conversația nu mai e fixată." : "Conversație fixată sus în listă.") },
    { k: "rename", key: "R", label: "Redenumește", icon: IC('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>'),
      run: () => { const el = document.querySelector<HTMLElement>(`[data-conv="${CSS.escape(c.id)}"] .ct`); if (el) editTitle(el, c.id); } },
    { k: "project", label: c.project_id ? "Mută în alt proiect" : "Adaugă în proiect", sub: () => projectActions(c), icon: IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M12 10v6M9 13h6"/>') },
    { k: "section", label: "Mută în secțiune", sub: () => sectionActions(c), icon: ICON_FOLDER },
    { k: "archive", key: "A", label: c.archived ? "Scoate din arhivă" : "Arhivează", icon: ICON_ARCHIVE,
      run: () => void patchConv(c.id, { archived: !c.archived }, c.archived ? "Conversația s-a întors în listă." : "Conversație arhivată. O găsești jos, la Arhivate.") },
    { sep: true },
    { k: "delete", key: "D", label: "Șterge", danger: true, icon: IC('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'), run: () => void deleteConv(c.id) },
  ];
}

/** The "Adaugă în proiect" submenu: your projects, a new one, or none. */
function projectActions(c: Conversation): Action[] {
  const move = (p: Project | null) => void patchConv(c.id, { project_id: p ? p.id : "" }, p ? `Conversația e acum în proiectul „${p.name}”.` : "Conversația nu mai e într-un proiect.");
  return [
    { k: "back", label: "Înapoi", icon: ICON_BACK, sub: () => convActions(c) },
    { sep: true },
    ...state.projects.map((p): Action => ({ k: "p:" + p.id, label: p.name, icon: c.project_id === p.id ? ICON_CHECK : ICON_FOLDER, run: () => { if (c.project_id !== p.id) move(p); } })),
    { input: true, placeholder: state.projects.length ? "Sau un proiect nou…" : "Numele proiectului nou…", run: async (v) => { const p = await createProject(v); if (p) { renderProjBar(); move(p); } } },
    ...(c.project_id ? [{ sep: true } as Action, { k: "noproj", label: "Scoate din proiect", icon: ICON_X, run: () => move(null) }] : []),
  ];
}

/** The "Mută în secțiune" submenu: existing sections, a new one, or none. */
function sectionActions(c: Conversation): Action[] {
  const names = [...new Set(state.convs.map((x) => x.section).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b, "ro"));
  const move = (name: string) => void patchConv(c.id, { section: name }, name ? `Conversația e acum în „${name}”.` : "Conversația nu mai e într-o secțiune.");
  return [
    { k: "back", label: "Înapoi", icon: ICON_BACK, sub: () => convActions(c) },
    { sep: true },
    ...names.map((n): Action => ({ k: "s:" + n, label: n, icon: c.section === n ? ICON_CHECK : ICON_FOLDER, run: () => { if (c.section !== n) move(n); } })),
    { input: true, placeholder: names.length ? "Sau o secțiune nouă…" : "Numele secțiunii noi…", run: (v) => { v = v.trim().slice(0, 60); if (v && v !== c.section) move(v); } },
    ...(c.section ? [{ sep: true } as Action, { k: "nosec", label: "Scoate din secțiune", icon: ICON_X, run: () => move("") }] : []),
  ];
}

const convMenu = { el: null as HTMLElement | null, id: null as string | null, btn: null as HTMLElement | null };

export function closeConvMenu(refocus = false): void {
  if (!convMenu.el) return;
  convMenu.el.remove(); convMenu.btn?.closest(".conv")?.classList.remove("menu-open");
  if (refocus) convMenu.btn?.focus();
  convMenu.el = convMenu.id = convMenu.btn = null;
}

function openConvMenu(id: string, btn: HTMLElement | null): void {
  closeConvMenu(); closeProjMenu();
  const c = state.convs.find((x) => x.id === id); if (!c || !btn) return;
  let acts: Action[] = [];
  const m = document.createElement("div");
  m.className = "conv-menu"; m.setAttribute("role", "menu");
  document.body.appendChild(m);
  Object.assign(convMenu, { el: m, id, btn }); btn.closest(".conv")?.classList.add("menu-open");
  const fill = (list: Action[]) => { // draws a list of entries; submenus replace the list in place
    acts = list;
    m.innerHTML = list.map((a, i) => "sep" in a ? '<div class="cm-sep" role="separator"></div>'
      : "input" in a ? `<div class="cm-input"><input data-i="${i}" maxlength="60" placeholder="${esc(a.placeholder)}" aria-label="${esc(a.placeholder)}"><kbd>↵</kbd></div>`
      : `<button type="button" role="menuitem" class="cm-item${a.danger ? " danger" : ""}" data-i="${i}">${a.icon}<span>${esc(a.label)}</span>${a.sub && a.k !== "back" ? '<i class="cm-arrow">›</i>' : a.key ? `<kbd>${a.key}</kbd>` : ""}</button>`).join("");
    placeConvMenu(); m.querySelector<HTMLElement>(".cm-item")?.focus();
  };
  const run = (a: Action | undefined, v?: string) => {
    if (!a || "sep" in a) return;
    if ("input" in a) { if (v !== undefined) { closeConvMenu(); a.run(v); } return; }
    if (a.sub) return fill(a.sub());
    closeConvMenu(); a.run?.();
  };
  const actAt = (el: Element | null) => el instanceof HTMLElement && el.dataset.i !== undefined ? acts[+el.dataset.i] : undefined;
  m.onclick = (e) => { const b = tgt(e).closest("button[data-i]"); if (b) run(actAt(b)); };
  m.onkeydown = (e) => {
    const items = [...m.querySelectorAll<HTMLElement>(".cm-item, .cm-input input")], at = items.indexOf(document.activeElement as HTMLElement);
    const el = tgt(e);
    if (el instanceof HTMLInputElement && e.key !== "Escape" && e.key !== "ArrowDown" && e.key !== "ArrowUp") { // typing in a text box
      if (e.key === "Enter") { e.preventDefault(); run(actAt(el), el.value); }
      e.stopPropagation(); return;
    }
    const cur = actAt(document.activeElement), first = acts[0];
    if (e.key === "Escape") { e.preventDefault(); closeConvMenu(true); }
    else if (e.key === "ArrowRight" && cur && "sub" in cur && cur.sub) { e.preventDefault(); run(cur); }
    else if (e.key === "ArrowLeft" && first && "k" in first && first.k === "back") { e.preventDefault(); run(first); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { // the letter shown next to an entry runs it
      const a = acts.find((x) => "key" in x && x.key === e.key.toUpperCase()); if (a) { e.preventDefault(); run(a); }
    }
    e.stopPropagation();
  };
  fill(convActions(c));
}

/** Under the ⋯ button, kept inside the screen. */
function placeConvMenu(): void {
  const m = convMenu.el, btn = convMenu.btn; if (!m || !btn) return;
  const r = btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.right - 6)) + "px";
  m.style.top = Math.max(8, Math.min(innerHeight - mh - 8, r.bottom + 4)) + "px";
}

/* ---- opening and changing a conversation ---- */
async function openConv(id: string): Promise<void> {
  if (state.busy) return;
  try {
    const c = await apiJson<ConversationDetail>("/conversations/" + id);
    state.currentConv = c;
    if (c.unread) { c.unread = false; void patchConv(id, { unread: false }); } // opening it means you've read it
    state.selected.clear(); (c.document_ids || []).forEach((d) => { if (docName(d)) state.selected.add(d); });
    renderDocs();
    $("messages").innerHTML = "";
    let lastQuestion = "";
    for (const m of c.messages) {
      if (m.role === "user") { addUser(m.content); lastQuestion = m.content; continue; }
      const el = document.createElement("div"); el.className = "msg assistant";
      el.innerHTML = `<div class="av">${ICON_SPARK}</div><div class="content"><div class="md"></div></div>`;
      $("messages").appendChild(el);
      (el.querySelector(".md") as HTMLElement).innerHTML = renderMd(m.content);
      finishAnswer(el, m.content, m.sources || [], lastQuestion);
    }
    if (!c.messages.length) resetChat();
    renderChatHead(); renderConvs(); scrollDown(); $("question").focus();
  } catch (err) { toast((err as Error).message, "err"); }
}

/** The bar above the chat: project, title (click to rename), export, and the PDFs being searched. */
export function renderChatHead(): void {
  const head = document.getElementById("chatHead"); if (!head) return;
  if (!state.docsCache.some((d) => d.status === "completed")) { head.innerHTML = ""; return; }
  const conv = state.currentConv;
  const ids = conv ? conv.document_ids : (state.selected.size ? [...state.selected] : null);
  const chips = ids && ids.length
    ? ids.map((id) => `<span class="chip"><span class="pd">PDF</span><span title="${esc(docName(id) || "document șters")}">${esc(docName(id) || "document șters")}</span></span>`).join("")
    : '<span class="chip all"><span>✦ Toate documentele</span></span>';
  const proj = projectOf(conv ? conv.project_id : state.activeProject); // the project this chat belongs to
  const projChip = proj ? `<button class="ch-proj" id="chProj" type="button" title="Deschide proiectul „${esc(proj.name)}”">${ICON_FOLDER}<span>${esc(proj.name)}</span></button><span class="ch-sep">/</span>` : "";
  head.innerHTML = `<div class="ch-title"><span class="ch-dot"></span>${projChip}<b class="${conv ? "ch-name" : ""}" ${conv ? 'id="convTitle" tabindex="0" role="button" title="Click ca să redenumești conversația"' : ""}>${esc(conv ? conv.title : "Conversație nouă")}</b>${conv ? '<span class="saved">✓ salvată</span><button class="ch-export" id="exportConv" type="button" title="Descarcă conversația ca fișier Markdown"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>Exportă</button>' : ""}</div>
    <div class="ch-docs"><span class="lbl">Vorbești cu</span>${chips}<button class="ch-change" id="changeDocs" type="button">schimbă</button></div>`;
  $("changeDocs").onclick = () => openPicker("change");
  const exp = document.getElementById("exportConv"); if (exp) exp.onclick = () => void exportConv();
  const chProj = document.getElementById("chProj");
  if (chProj && proj) chProj.onclick = () => { setSideTab("chats"); if (state.activeProject !== proj.id) setProject(proj.id); };
  const t = document.getElementById("convTitle");
  if (t && conv) { t.onclick = () => editTitle(t, conv.id); t.onkeydown = (e) => { if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); editTitle(t, conv.id); } }; }
}

/** What a conversation PATCH may change; "" removes the section or the project. */
type ConvChange = Partial<Pick<Conversation, "title" | "pinned" | "unread" | "archived">> & { section?: string; project_id?: string; document_ids?: string[]; all_documents?: boolean };

/** Saves a change to a conversation and shows it everywhere at once. */
async function patchConv(id: string, body: ConvChange, done?: string): Promise<Conversation | undefined> {
  try {
    const c = await apiJson<Conversation>("/conversations/" + id, sendJson("PATCH", body));
    state.convs = state.convs.map((x) => (x.id === id ? { ...x, ...c } : x));
    if (state.currentConv?.id === id) state.currentConv = { ...state.currentConv, ...c };
    renderChatHead(); renderConvs(); if (done) toast(done);
    return c;
  } catch (err) { toast((err as Error).message, "err"); return undefined; }
}

function renameConv(id: string, title: string): void {
  title = title.trim().slice(0, 200); const old = state.convs.find((c) => c.id === id);
  if (!title || title === old?.title) return;
  void patchConv(id, { title }, "Conversația a fost redenumită.");
}

/** The title turns into a text box: Enter saves, Esc cancels. */
function editTitle(el: HTMLElement, id: string): void {
  if (el.querySelector("input")) return;
  const old = el.textContent ?? "", html = el.innerHTML, inp = document.createElement("input");
  inp.className = "title-edit"; inp.value = old; inp.maxLength = 200; inp.setAttribute("aria-label", "Titlul conversației");
  el.textContent = ""; el.appendChild(inp); inp.focus(); inp.select();
  let done = false;
  const finish = (save: boolean) => { if (done) return; done = true; const v = inp.value; el.innerHTML = html; if (save) renameConv(id, v); renderConvs(); };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); finish(false); } };
  inp.onclick = (e) => e.stopPropagation();
  inp.onblur = () => finish(true);
}

/** The whole conversation as a Markdown file, with the pages each answer came from. */
async function exportConv(): Promise<void> {
  if (!state.currentConv) return;
  try {
    const c = await apiJson<ConversationDetail>("/conversations/" + state.currentConv.id);
    const docs = (c.document_ids || []).map((id) => docName(id) || "document șters");
    const lines = [`# ${c.title}`, "", `_Exportat din Lumen pe ${new Date().toLocaleString("ro-RO")}_`, "", `**Documente:** ${docs.length ? docs.join(", ") : "toate documentele"}`, ""];
    for (const m of c.messages) {
      lines.push("---", "", m.role === "user" ? "### Tu" : "### Lumen", "", m.content.trim(), "");
      const src = [...new Map((m.sources || []).map((x) => [`${x.filename}|${x.page_number}`, x])).values()]; // one entry per page
      if (m.role !== "user" && src.length) lines.push("**Surse:** " + src.map((x) => `${x.filename}${x.page_number ? `, p. ${x.page_number}` : ""}`).join(" · "), "");
    }
    const name = (c.title || "conversatie").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "conversatie";
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" })); a.download = name + ".md";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("Conversația a fost descărcată.");
  } catch (err) { toast((err as Error).message, "err"); }
}

/** Saves the PDFs picked in the sidebar as the open conversation's documents. */
export async function syncConvDocs(): Promise<void> {
  const conv = state.currentConv; if (!conv) return;
  await patchConv(conv.id, state.selected.size ? { document_ids: [...state.selected] } : { all_documents: true });
}

export function initConvs(): void {
  const box = $("convs");
  $("convSearch").addEventListener("input", renderConvs);
  box.addEventListener("click", (e) => {
    const el = tgt(e);
    if (el.closest("[data-arch-toggle]")) { state.showArchived = !state.showArchived; renderConvs(); return; }
    const item = el.closest<HTMLElement>("[data-conv]"); if (!item) return;
    const id = item.dataset.conv ?? "";
    const mb = el.closest<HTMLElement>("[data-conv-menu]");
    if (mb) { e.stopPropagation(); if (convMenu.id === id && convMenu.el) closeConvMenu(); else openConvMenu(id, mb); return; }
    void openConv(id);
  });
  box.addEventListener("keydown", (e) => {
    const el = tgt(e); if (!el.matches("[data-conv]")) return;
    const id = el.dataset.conv ?? "";
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void openConv(id); }
    else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); openConvMenu(id, el.querySelector("[data-conv-menu]")); }
  });
  box.addEventListener("contextmenu", (e) => { // right click on a conversation opens its menu
    const el = tgt(e), item = el.closest<HTMLElement>("[data-conv]"); if (!item || el.closest(".title-edit")) return;
    e.preventDefault(); openConvMenu(item.dataset.conv ?? "", item.querySelector("[data-conv-menu]"));
  });
  document.addEventListener("pointerdown", (e) => { if (convMenu.el && !convMenu.el.contains(tgt(e)) && !tgt(e).closest("[data-conv-menu]")) closeConvMenu(); }, true);
  addEventListener("resize", placeConvMenu);
  document.addEventListener("scroll", placeConvMenu, { capture: true, passive: true });
}

// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// Projects group conversations around a set of PDFs and optional instructions for the model.
import { $, esc, fmt, IC, tgt, toast } from "./util";
import { api, apiJson, sendJson } from "./api";
import { state } from "./state";
import { renderDocs } from "./docs";
import { closeConvMenu, renderConvs, renderChatHead } from "./convs";
import { resetChat } from "./chat";
import type { Project } from "./types";

const ICON_FOLDER = IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>');
const ICON_GRID = IC('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>');
const TICK = '<span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>';
const byName = (a: Project, b: Project) => a.name.localeCompare(b.name, "ro");

export const projectOf = (id: string | null | undefined): Project | undefined => id ? state.projects.find((p) => p.id === id) : undefined;

export async function loadProjects(): Promise<void> {
  try { state.projects = await apiJson<Project[]>("/projects"); } catch { state.projects = []; }
  if (state.activeProject && !projectOf(state.activeProject)) setProject(null); else { renderProjBar(); renderConvs(); }
}

/** Which project the sidebar shows; null = every conversation. Remembered between visits. */
export function setProject(id: string | null): void {
  state.activeProject = id || null;
  try { if (id) localStorage.setItem("project", id); else localStorage.removeItem("project"); } catch { /* storage blocked */ }
  if (state.activeProject && state.currentConv?.project_id !== state.activeProject && !state.busy) { // entering a project starts a fresh chat on its PDFs
    state.currentConv = null; state.selected.clear(); projectDocs().forEach((d) => state.selected.add(d));
    renderDocs(); resetChat();
  }
  renderProjBar(); renderConvs(); renderChatHead();
}

/** The project's PDFs that are processed and still exist. */
export function projectDocs(id = state.activeProject): string[] {
  const p = projectOf(id); if (!p) return [];
  return p.document_ids.filter((d) => state.docsCache.some((x) => x.id === d && x.status === "completed"));
}

/** The project switch at the top of the conversations panel. */
export function renderProjBar(): void {
  const b = document.getElementById("projSwitch"); if (!b) return;
  const p = projectOf(state.activeProject), n = p ? p.document_ids.length : 0;
  b.classList.toggle("on", !!p);
  b.innerHTML = `<span class="pj-ic">${p ? ICON_FOLDER : ICON_GRID}</span>
    <span class="pj-tx"><small>${p ? "Proiect" : "Proiecte"}</small><b>${esc(p ? p.name : "Toate conversațiile")}</b></span>
    ${p ? `<span class="pj-n">${n ? n + " PDF" : "fără PDF"}</span>` : state.projects.length ? `<span class="pj-n">${state.projects.length}</span>` : ""}<i class="pj-arrow">⌄</i>`;
  b.title = p ? `Proiectul „${p.name}”${p.description ? " · " + p.description : ""}. Click ca să schimbi proiectul.` : "Alege un proiect sau creează unul nou";
  $("projGear").hidden = !p;
}

export async function createProject(name: string): Promise<Project | null> {
  name = name.trim().slice(0, 80); if (!name) return null;
  try {
    const p = await apiJson<Project>("/projects", sendJson("POST", { name }));
    state.projects = [...state.projects, p].sort(byName);
    toast(`Proiectul „${p.name}” a fost creat.`);
    return p;
  } catch (err) { toast((err as Error).message, "err"); return null; }
}

/* ---- the settings window: name, description, instructions and PDFs ---- */
let pmId: string | null = null, pmPicked = new Set<string>();
const field = (id: string) => $<HTMLInputElement | HTMLTextAreaElement>(id);

function openProjSettings(id: string | null): void {
  const p = projectOf(id); if (!p) return;
  closeProjMenu(); pmId = p.id; pmPicked = new Set(p.document_ids);
  field("pmName").value = p.name; field("pmDesc").value = p.description || ""; field("pmInstr").value = p.instructions || "";
  renderPmDocs(); $("projModal").classList.remove("hidden");
  setTimeout(() => $("pmName").focus(), 50);
}

function renderPmDocs(): void {
  const ready = state.docsCache.filter((d) => d.status === "completed");
  $("pmCount").textContent = pmPicked.size ? `${pmPicked.size} din ${ready.length}` : "niciunul încă";
  $("pmDocs").innerHTML = ready.length ? ready.map((d) => `<button type="button" class="pick ${pmPicked.has(d.id) ? "on" : ""}" data-pm="${esc(d.id)}"><span class="pf"><b>PDF</b></span><span class="pi"><b title="${esc(d.filename)}">${esc(d.filename)}</b><small>${d.num_pages === 1 ? "1 pagină" : fmt(d.num_pages) + " pagini"}</small></span>${TICK}</button>`).join("")
    : '<div class="pm-empty">Nu ai încă PDF-uri gata. Încarcă unul și apoi îl adaugi aici.</div>';
}

const closeProjSettings = () => { $("projModal").classList.add("hidden"); pmId = null; };

async function saveProjSettings(): Promise<void> {
  if (!pmId) return;
  const name = field("pmName").value.trim();
  if (!name) { toast("Proiectul are nevoie de un nume.", "err"); $("pmName").focus(); return; }
  const save = $<HTMLButtonElement>("pmSave"); save.disabled = true;
  try {
    const body = { name, description: field("pmDesc").value.trim(), instructions: field("pmInstr").value.trim(), document_ids: [...pmPicked] };
    const p = await apiJson<Project>("/projects/" + pmId, sendJson("PATCH", body));
    state.projects = state.projects.map((x) => (x.id === p.id ? p : x)).sort(byName);
    if (p.id === state.activeProject && !state.currentConv && !state.busy) { // a new chat in this project uses the new PDFs straight away
      state.selected.clear(); projectDocs().forEach((d) => state.selected.add(d)); renderDocs(); resetChat();
    }
    renderProjBar(); renderConvs(); closeProjSettings(); toast(`Proiectul „${p.name}” a fost salvat.`);
  } catch (err) { toast((err as Error).message, "err"); }
  finally { save.disabled = false; }
}

async function deleteProject(): Promise<void> {
  const p = projectOf(pmId); if (!p) return;
  if (!confirm(`Ștergi proiectul „${p.name}”? Conversațiile lui rămân, doar ies din proiect.`)) return;
  try {
    await api("/projects/" + p.id, { method: "DELETE" });
    state.projects = state.projects.filter((x) => x.id !== p.id);
    state.convs = state.convs.map((c) => (c.project_id === p.id ? { ...c, project_id: null } : c));
    if (state.currentConv?.project_id === p.id) state.currentConv = { ...state.currentConv, project_id: null };
    closeProjSettings();
    if (state.activeProject === p.id) setProject(null); else { renderProjBar(); renderConvs(); }
    toast(`Proiectul „${p.name}” a fost șters.`);
  } catch (err) { toast((err as Error).message, "err"); }
}

/* ---- the menu under the project switch ---- */
let projMenu: HTMLElement | null = null;

export function closeProjMenu(refocus = false): void {
  if (!projMenu) return;
  projMenu.remove(); projMenu = null; $("projSwitch").classList.remove("open");
  if (refocus) $("projSwitch").focus();
}

function openProjMenu(): void {
  if (projMenu) return closeProjMenu();
  closeConvMenu(false);
  const btn = $("projSwitch"), m = document.createElement("div");
  m.className = "conv-menu proj-menu"; m.setAttribute("role", "menu");
  const count = (id: string | null) => state.convs.filter((c) => !c.archived && (!id || c.project_id === id)).length;
  const tick = IC('<path d="M20 6L9 17l-5-5"/>');
  m.innerHTML = `<button type="button" role="menuitem" class="cm-item" data-proj="">${state.activeProject ? ICON_GRID : tick}<span>Toate conversațiile</span><kbd>${count(null)}</kbd></button>`
    + (state.projects.length ? '<div class="cm-sep" role="separator"></div><div class="cm-head">Proiectele tale</div>' : "")
    + state.projects.map((p) => `<button type="button" role="menuitem" class="cm-item" data-proj="${esc(p.id)}">${p.id === state.activeProject ? tick : ICON_FOLDER}<span>${esc(p.name)}</span><kbd>${count(p.id)}</kbd></button>`).join("")
    + `<div class="cm-sep" role="separator"></div><div class="cm-input"><input maxlength="80" placeholder="Proiect nou…" aria-label="Numele proiectului nou"><kbd>↵</kbd></div>`;
  document.body.appendChild(m); projMenu = m; btn.classList.add("open");
  m.style.minWidth = btn.getBoundingClientRect().width + "px"; placeProjMenu();
  m.onclick = (e) => { const b = tgt(e).closest<HTMLElement>("[data-proj]"); if (b) { closeProjMenu(); setProject(b.dataset.proj || null); } };
  m.onkeydown = async (e) => {
    const items = [...m.querySelectorAll<HTMLElement>(".cm-item, .cm-input input")], at = items.indexOf(document.activeElement as HTMLElement);
    const el = tgt(e);
    if (e.key === "Escape") { e.preventDefault(); closeProjMenu(true); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
    else if (e.key === "Enter" && el instanceof HTMLInputElement) {
      e.preventDefault(); const p = await createProject(el.value);
      if (p) { closeProjMenu(); setProject(p.id); openProjSettings(p.id); } // straight to choosing its PDFs
    }
    e.stopPropagation();
  };
  (m.querySelector<HTMLElement>(`[data-proj="${CSS.escape(state.activeProject || "")}"]`) || m.querySelector<HTMLElement>(".cm-item"))?.focus();
}

/** Under the switch, kept inside the screen. */
function placeProjMenu(): void {
  const m = projMenu; if (!m) return;
  const r = $("projSwitch").getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + "px";
  m.style.top = Math.max(8, Math.min(innerHeight - m.offsetHeight - 8, r.bottom + 6)) + "px";
}

export function initProjects(): void {
  try { state.activeProject = localStorage.getItem("project"); } catch { /* storage blocked */ }
  $("projSwitch").onclick = openProjMenu;
  $("projGear").onclick = () => openProjSettings(state.activeProject);
  document.addEventListener("scroll", placeProjMenu, { capture: true, passive: true });
  addEventListener("resize", placeProjMenu);
  document.addEventListener("pointerdown", (e) => { if (projMenu && !projMenu.contains(tgt(e)) && !tgt(e).closest("#projSwitch")) closeProjMenu(); }, true);

  $("pmDocs").addEventListener("click", (e) => {
    const b = tgt(e).closest<HTMLElement>("[data-pm]"); if (!b) return;
    const id = b.dataset.pm ?? "";
    if (pmPicked.has(id)) pmPicked.delete(id); else pmPicked.add(id);
    renderPmDocs(); $("pmDocs").querySelector<HTMLElement>(`[data-pm="${CSS.escape(id)}"]`)?.focus();
  });
  $("pmCancel").onclick = closeProjSettings;
  $("projModal").addEventListener("click", (e) => { if (tgt(e).id === "projModal") closeProjSettings(); });
  $("projModal").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeProjSettings(); $("projGear").focus(); } });
  $<HTMLFormElement>("pmForm").onsubmit = (e) => { e.preventDefault(); void saveProjSettings(); };
  $("pmDelete").onclick = () => void deleteProject();
}

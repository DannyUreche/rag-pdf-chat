// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// Logging in, creating an account and logging out.
import { $, tgt, toast } from "./util";
import { api, apiJson, sendJson, setToken } from "./api";
import { state } from "./state";
import { runDemo, stopDemo } from "./landing";
import { loadDocs, renderDocs } from "./docs";
import { loadConvs } from "./convs";
import { loadProjects, projectDocs } from "./projects";
import { resetChat } from "./chat";
import { setSideTab } from "./sidebar";
import { closeViewer } from "./viewer";
import { openStudy, resetStudy } from "./study";
import type { User } from "./types";

type AuthMode = typeof state.authMode;

function setMode(mode: AuthMode): void {
  state.authMode = mode;
  $("tabs").dataset.mode = mode;
  document.querySelectorAll<HTMLElement>("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mode === mode)));
  const reg = mode === "register";
  $("authTitle").innerHTML = reg ? "Creează-ți <em>contul</em>" : "Bine ai <em>revenit</em>";
  $("authSub").textContent = reg ? "Durează 10 secunde. Apoi încarci primul PDF." : "Intră în cont ca să continui conversațiile cu documentele tale.";
  $("authBtnText").textContent = reg ? "Creează contul" : "Intră în cont";
  $<HTMLInputElement>("password").autocomplete = reg ? "new-password" : "current-password";
  $("strength").classList.toggle("hidden", !reg);
  $("authError").textContent = "";
}

/** 0–4: length, mixed case, digits and symbols each add a step. */
export function passwordStrength(v: string): number {
  let s = 0;
  if (v.length >= 8) s++;
  if (v.length >= 12) s++;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++;
  if (/\d/.test(v) && /[^\w]/.test(v)) s++;
  return s;
}

async function login(email: string, password: string): Promise<void> {
  const res = await apiJson<{ access_token: string }>("/auth/token", { method: "POST", body: new URLSearchParams({ username: email, password }) });
  setToken(res.access_token);
  await showApp();
}

async function onSubmit(e: SubmitEvent): Promise<void> {
  e.preventDefault(); $("authError").textContent = "";
  const email = $<HTMLInputElement>("email").value.trim(), password = $<HTMLInputElement>("password").value;
  const fail = (msg: string) => { $("authError").textContent = msg; const f = $("authForm"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); };
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail("Introdu o adresă de email validă.");
  if (password.length < 8) return fail("Parola trebuie să aibă cel puțin 8 caractere.");
  const btn = $<HTMLButtonElement>("authBtn"); btn.disabled = true; const old = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span>';
  try {
    if (state.authMode === "register") await api("/users/", sendJson("POST", { email, password }));
    await login(email, password);
    if (state.authMode === "register") toast("Cont creat. Bun venit! 🎉");
  } catch (err) { fail((err as Error).message); }
  finally { btn.disabled = false; btn.innerHTML = old; }
}

/** Forgets the session and everything loaded for it, and goes back to the landing page. */
export function logout(): void {
  setToken(null);
  Object.assign(state, { history: [], currentConv: null, convs: [] });
  state.selected.clear(); state.seenDocs.clear(); state.lastStatus.clear();
  closeViewer();
  clearTimeout(state.pollTimer);
  document.body.classList.remove("in-app");
  resetStudy();
  $("app").classList.add("hidden"); $("landing").classList.remove("hidden");
  void runDemo();
}

/** Loads the account, its documents, conversations and projects, and opens the app. */
export async function showApp(): Promise<void> {
  const me = await apiJson<User>("/users/me");
  $("who").textContent = me.email;
  $("avatar").textContent = (me.email[0] || "?").toUpperCase();
  stopDemo();
  $("landing").classList.add("hidden"); $("app").classList.remove("hidden");
  document.body.classList.add("in-app");
  setSideTab("docs"); // the app always opens on Documente
  await Promise.all([loadDocs(true), loadConvs(), loadProjects()]);
  if (state.activeProject) { projectDocs().forEach((d) => state.selected.add(d)); renderDocs(); } // reopening inside a project
  resetChat();
  if (location.hash === "#studiu") openStudy(); else $("question").focus();
}

export function initAuth(): void {
  $("tabs").addEventListener("click", (e) => { const b = tgt(e).closest<HTMLElement>("button"); if (b) setMode(b.dataset.mode as AuthMode); });
  $("peek").onclick = () => { const p = $<HTMLInputElement>("password"); p.type = p.type === "password" ? "text" : "password"; };
  $("password").addEventListener("input", (e) => {
    const v = (tgt(e) as HTMLInputElement).value, s = passwordStrength(v);
    const bar = $("strength").firstElementChild as HTMLElement;
    bar.style.width = (v ? Math.max(12, s * 25) : 0) + "%";
    bar.style.background = ["var(--err)", "var(--err)", "var(--warn)", "#a3e635", "var(--ok)"][s];
  });
  $<HTMLFormElement>("authForm").onsubmit = (e) => void onSubmit(e);
  $("logout").onclick = logout;
}

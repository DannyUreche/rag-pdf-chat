// @ts-nocheck -- moved over from the old inline script; each part gets real types as it moves into its own module
import "./styles.css";
import { $, reduceMotion, sleep, esc, fmt, IC, ICON_SPARK, animateNum, timeAgo, dayGroup, toast } from "./util";
import { renderMd } from "./markdown";
import { startBackground } from "./background";
import { startHolograms } from "./holograms";
import { runDemo, stopDemo, startLanding } from "./landing";
import { state, sourcesOf } from "./state";
import { initVoice } from "./voice";
import { initStudy, openStudy, closeStudy, resetStudy, studyOpen } from "./study";
import { setSideTab, initSidebar } from "./sidebar";
import { readyDocs, docName, docSummary } from "./docs";
import { initViewer, showSource, closeViewer, viewerOpen } from "./viewer";
import { api, niceError, getToken, setToken, setUnauthorizedHandler } from "./api";



startBackground();

startHolograms();

startLanding();

/* ================= Auth ================= */
function setMode(mode) {
  state.authMode = mode;
  $("tabs").dataset.mode = mode;
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mode === mode)));
  const reg = mode === "register";
  $("authTitle").innerHTML = reg ? "Creează-ți <em>contul</em>" : "Bine ai <em>revenit</em>";
  $("authSub").textContent = reg ? "Durează 10 secunde. Apoi încarci primul PDF." : "Intră în cont ca să continui conversațiile cu documentele tale.";
  $("authBtnText").textContent = reg ? "Creează contul" : "Intră în cont";
  $("password").autocomplete = reg ? "new-password" : "current-password";
  $("strength").classList.toggle("hidden", !reg);
  $("authError").textContent = "";
}
$("tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setMode(b.dataset.mode); });
$("peek").onclick = () => { const p = $("password"); p.type = p.type === "password" ? "text" : "password"; };
$("password").addEventListener("input", (e) => {
  const v = e.target.value; let s = 0;
  if (v.length >= 8) s++; if (v.length >= 12) s++; if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++; if (/\d/.test(v) && /[^\w]/.test(v)) s++;
  const bar = $("strength").firstElementChild;
  bar.style.width = (v ? Math.max(12, s * 25) : 0) + "%";
  bar.style.background = ["var(--err)", "var(--err)", "var(--warn)", "#a3e635", "var(--ok)"][s];
});

async function login(email, password) {
  const res = await api("/auth/token", { method: "POST", body: new URLSearchParams({ username: email, password }) });
  setToken((await res.json()).access_token);
  await showApp();
}
$("authForm").onsubmit = async (e) => {
  e.preventDefault(); $("authError").textContent = "";
  const email = $("email").value.trim(), password = $("password").value;
  const fail = (msg) => { $("authError").textContent = msg; const f = $("authForm"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); };
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail("Introdu o adresă de email validă.");
  if (password.length < 8) return fail("Parola trebuie să aibă cel puțin 8 caractere.");
  const btn = $("authBtn"); btn.disabled = true; const old = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span>';
  try {
    if (state.authMode === "register") await api("/users/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    await login(email, password);
    if (state.authMode === "register") toast("Cont creat. Bun venit! 🎉");
  } catch (err) { fail(err.message); }
  finally { btn.disabled = false; btn.innerHTML = old; }
};

function logout() {
  setToken(null); state.history = []; state.selected.clear(); state.seenDocs.clear(); state.lastStatus.clear(); state.currentConv = null; state.convs = []; closeViewer();
  clearTimeout(state.pollTimer);
  document.body.classList.remove("in-app");
  resetStudy();
  $("app").classList.add("hidden"); $("landing").classList.remove("hidden");
  runDemo();
}
$("logout").onclick = logout;

async function showApp() {
  const me = await (await api("/users/me")).json();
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

/* ================= Documents ================= */
const STATUS = { pending: "în așteptare", processing: "se indexează", completed: "gata", failed: "eșuat" };

async function loadDocs(first = false) {
  clearTimeout(state.pollTimer);
  let docs;
  try { docs = await (await api("/documents")).json(); } catch (e) { if (getToken()) toast(e.message, "err"); return; }
  state.docsCache = docs;
  for (const d of docs) {
    const prev = state.lastStatus.get(d.id);
    if (!first && prev && prev !== d.status) {
      if (d.status === "completed") toast(`„${d.filename}” e gata. Poți pune întrebări! ✨`);
      if (d.status === "failed") toast(`„${d.filename}” nu a putut fi procesat.`, "err");
    }
    state.lastStatus.set(d.id, d.status);
  }
  for (const id of [...state.selected]) if (!docs.some((d) => d.id === id && d.status === "completed")) state.selected.delete(id);
  renderDocs();
  if (docs.some((d) => d.status === "pending" || d.status === "processing")) state.pollTimer = setTimeout(() => loadDocs(), 2000);
}

function renderDocs() {
  if ($("welcomeIntro")) $("welcomeIntro").innerHTML = welcomeIntro();
  const box = $("docs"), docs = state.docsCache;
  const done = docs.filter((d) => d.status === "completed");
  animateNum($("stDocs"), docs.length);
  animateNum($("stPages"), done.reduce((s, d) => s + (d.num_pages || 0), 0));
  animateNum($("stChunks"), done.reduce((s, d) => s + (d.num_chunks || 0), 0));
  $("selCount").textContent = state.selected.size ? `${state.selected.size} selectat${state.selected.size > 1 ? "e" : ""}` : "";
  if (!docs.length) {
    box.innerHTML = '<div class="empty-docs"><div class="stack"><i></i><i></i><i></i></div>Biblioteca e goală.<br>Încarcă primul PDF ca să începi.</div>';
  } else {
    box.innerHTML = docs.map((d) => {
      const ready = d.status === "completed", isNew = !state.seenDocs.has(d.id);
      const meta = ready ? `${fmt(d.num_pages)} pag. · ${fmt(d.num_chunks)} fragmente` : "";
      return `<div class="doc ${ready ? "ready" : ""} ${state.selected.has(d.id) ? "selected" : ""} ${d.status === "pending" || d.status === "processing" ? "busy" : ""} ${isNew ? "enter" : ""}" data-id="${esc(d.id)}" ${ready ? 'tabindex="0" role="checkbox" aria-checked="' + state.selected.has(d.id) + '"' : ""}>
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
  $("docBadge").textContent = docs.length || "";
  renderScope(); renderChatHead(); if (state.convs.length) renderConvs();
}

$("docs").addEventListener("click", async (e) => {
  const card = e.target.closest(".doc"); if (!card) return;
  const id = card.dataset.id, d = state.docsCache.find((x) => x.id === id);
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "delete") {
    if (!confirm(`Ștergi „${d.filename}”? Fragmentele indexate vor fi șterse și ele.`)) return;
    try { await api("/documents/" + id, { method: "DELETE" }); state.selected.delete(id); toast("Document șters."); loadDocs(); } catch (err) { toast(err.message, "err"); }
    return;
  }
  if (act === "reprocess") {
    try { await api(`/documents/${id}/reprocess`, { method: "POST" }); toast("Reprocesare pornită."); loadDocs(); } catch (err) { toast(err.message, "err"); }
    return;
  }
  if (d && d.status === "completed") { state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id); renderDocs(); syncConvDocs(); }
});
$("docs").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("doc")) { e.preventDefault(); e.target.click(); } });

function renderScope() {
  const n = state.selected.size, ready = state.docsCache.filter((d) => d.status === "completed").length;
  if (!ready) $("scope").innerHTML = '<span>Încarcă un PDF ca să poți pune întrebări.</span>';
  else if (!n) $("scope").innerHTML = `<span>Caut în <b>${ready === 1 ? "documentul tău" : `toate cele ${ready} documente`}</b></span>`;
  else {
    const names = state.docsCache.filter((d) => state.selected.has(d.id)).map((d) => d.filename);
    $("scope").innerHTML = `<span>Caut în <b>${n === 1 ? esc(names[0]) : n + " documente"}</b></span><button type="button" id="clearSel">toate</button>`;
    $("clearSel").onclick = () => { state.selected.clear(); renderDocs(); };
  }
}

/* uploads with progress (XHR gives upload progress events, fetch doesn't) */
function uploadFile(file) {
  const row = document.createElement("div"); row.className = "upl";
  row.innerHTML = `<div class="row"><b>${esc(file.name)}</b><span class="pct">0%</span></div><div class="bar"><i></i></div>`;
  $("uploads").appendChild(row);
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/documents/upload");
    xhr.setRequestHeader("Authorization", "Bearer " + getToken());
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) { const p = Math.round((e.loaded / e.total) * 100); row.querySelector("i").style.width = p + "%"; row.querySelector(".pct").textContent = p + "%"; } };
    const finish = (ok, msg) => {
      row.querySelector(".pct").textContent = ok ? "✓" : "✕";
      if (!ok) { toast(`${file.name}: ${msg}`, "err"); row.querySelector("i").style.background = "var(--err)"; }
      setTimeout(() => row.remove(), ok ? 600 : 2500); resolve(ok);
    };
    xhr.onload = () => {
      if (xhr.status === 401) { logout(); return resolve(false); }
      if (xhr.status >= 200 && xhr.status < 300) return finish(true);
      let msg = "Eroare " + xhr.status; try { msg = niceError(JSON.parse(xhr.responseText).detail); } catch (_) {}
      finish(false, msg);
    };
    xhr.onerror = () => finish(false, "Conexiune eșuată");
    const fd = new FormData(); fd.append("file", file); xhr.send(fd);
  });
}
async function handleFiles(files) {
  const list = [...files];
  const pdfs = list.filter((f) => /\.pdf$/i.test(f.name));
  if (pdfs.length < list.length) toast("Am ignorat fișierele care nu sunt PDF.", "err");
  if (!pdfs.length) return;
  setSideTab("docs");
  const results = await Promise.all(pdfs.map(uploadFile));
  if (results.some(Boolean)) { toast(`${results.filter(Boolean).length} fișier(e) încărcat(e). Le indexăm acum…`); loadDocs(); }
}
const drop = $("drop");
drop.onclick = () => $("file").click();
drop.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } };
$("file").onchange = (e) => { handleFiles(e.target.files); e.target.value = ""; };
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => handleFiles(e.dataTransfer.files));
// dropping anywhere in the app also works
document.addEventListener("dragover", (e) => { if (!$("app").classList.contains("hidden")) e.preventDefault(); });
document.addEventListener("drop", (e) => { if (!$("app").classList.contains("hidden") && !drop.contains(e.target)) { e.preventDefault(); handleFiles(e.dataTransfer.files); } });

/* ================= Chat ================= */
const SUGGESTIONS = [
  ["Rezumă documentul", "Ideile principale în 5 puncte", "Fă-mi un rezumat în 5 puncte al documentului."],
  ["Explică simplu", "Ca pentru cineva nou în domeniu", "Explică-mi pe înțelesul tuturor despre ce este vorba în document."],
  ["Date și termene", "Toate datele importante", "Ce date, termene sau cifre importante apar în document?"],
  ["Întrebări de examen", "Testează-ți înțelegerea", "Generează 5 întrebări de verificare pe baza documentului, cu răspunsuri."],
];
function welcomeIntro() {
  return `<p>${state.docsCache.some((d) => d.status === "completed") ? "Alege PDF-ul despre care vrei să vorbim, apoi pune o întrebare sau pornește de la o sugestie. Îți arăt mereu de unde am luat răspunsul." : "Încarcă un PDF din panoul „Documente” din stânga. După ce apare „gata”, îl alegi aici și îl poți întreba orice."}</p>
    <button class="btn btn-primary welcome-upload" data-pick-pdf><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 14l2 2 4-4"/></svg>${state.selected.size ? `PDF: ${esc(docSummary([...state.selected]).text)} · schimbă` : "Alege PDF-ul"}</button>`;
}
function resetChat() {
  state.history = []; renderChatHead(); renderConvs();
  $("messages").innerHTML = `<div class="welcome">
    <div class="orb"></div>
    <h2>Ce vrei să afli azi?</h2>
    <div id="welcomeIntro">${welcomeIntro()}</div>
    <div class="suggestions">${SUGGESTIONS.map(([t, s, q]) => `<button class="sugg" data-q="${esc(q)}"><b>${esc(t)}</b><span>${esc(s)}</span></button>`).join("")}</div>
    <button class="study-banner" data-study><span class="ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg></span><span style="flex:1"><b>Mod studiu: teste cu punctaj din 100</b><span>Alegi PDF-ul, nivelul (ușor, mediu, greu) și 5–20 de întrebări. Testele se salvează și le poți reface.</span></span><span aria-hidden="true">→</span></button>
  </div>`;
}
$("messages").addEventListener("click", (e) => {
  if (e.target.closest("[data-study]")) { openStudy(); return; }
  if (e.target.closest("[data-pick-pdf]")) { openPicker("new"); return; }
  const s = e.target.closest(".sugg"); if (s) { ask(s.dataset.q); return; }
  const c = e.target.closest(".cite");
  const more = e.target.closest("[data-more]"); if (more) { revealSources(more.closest(".sources")); return; }
  if (c) { const card = c.closest(".msg")?.querySelector(`.src[data-n="${c.dataset.n}"]`); if (card) { if (card.classList.contains("extra")) revealSources(card.closest(".sources")); card.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" }); card.classList.add("hl", "open"); setTimeout(() => card.classList.remove("hl"), 1400); showSource(card); } return; }
  const src = e.target.closest(".src"); if (src) { src.classList.add("open"); showSource(src); return; }
  const cp = e.target.closest("[data-copy]");
  if (cp) { navigator.clipboard?.writeText(cp.closest(".msg").dataset.raw || "").then(() => toast("Copiat în clipboard.")); }
});

// hover a citation → tooltip with the excerpt
const tip = $("tip");
$("messages").addEventListener("mouseover", (e) => {
  const c = e.target.closest(".cite"); if (!c) return;
  const msg = c.closest(".msg"), src = msg && sourcesOf.get(msg)?.[+c.dataset.n - 1]; if (!src) return;
  tip.innerHTML = `<b>${esc(src.filename)}${src.page_number ? " · pag. " + src.page_number : ""}</b>${esc(src.text.slice(0, 260))}${src.text.length > 260 ? "…" : ""}`;
  const r = c.getBoundingClientRect(); tip.classList.add("on");
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  tip.style.left = Math.max(10, Math.min(innerWidth - tw - 10, r.left + r.width / 2 - tw / 2)) + "px";
  tip.style.top = (r.top - th - 10 < 10 ? r.bottom + 10 : r.top - th - 10) + "px";
  msg.querySelector(`.src[data-n="${c.dataset.n}"]`)?.classList.add("hl");
});
$("messages").addEventListener("mouseout", (e) => {
  const c = e.target.closest(".cite"); if (!c) return;
  tip.classList.remove("on");
  c.closest(".msg")?.querySelector(`.src[data-n="${c.dataset.n}"]`)?.classList.remove("hl");
});

const scrollDown = () => { const m = $("messages"); m.scrollTop = m.scrollHeight; };

function addUser(text) {
  $("messages").querySelector(".welcome")?.remove();
  const el = document.createElement("div"); el.className = "msg user";
  el.innerHTML = `<div class="bubble">${esc(text)}</div>`;
  $("messages").appendChild(el); scrollDown();
}
function addAssistant() {
  const el = document.createElement("div"); el.className = "msg assistant";
  el.innerHTML = `<div class="av">${ICON_SPARK}</div><div class="content"><div class="stage"><span class="typing"><i></i><i></i><i></i></span><span class="lbl">Caut în documentele tale…</span></div><div class="hits"></div><div class="md"></div></div>`;
  $("messages").appendChild(el); scrollDown();
  return el;
}
// Cereri explicite de surse: atunci le afișăm pe toate, altfel doar pe cea mai bună.
const WANTS_SOURCES = /\b(surse(le)?|sursa|referin[tț]e(le)?|cit[aă]ri(le)?|sources?|references?|citations?)\b/i;
function bestSource(answer, sources) {
  // Cea mai relevantă dintre sursele citate în răspuns; dacă nu citează nimic, cea cu scorul cel mai mare.
  const cited = [...new Set([...String(answer).matchAll(/[\[【](\d{1,2})[\]】]/g)].map((m) => +m[1]))].filter((n) => n >= 1 && n <= sources.length);
  const pool = cited.length ? cited : sources.map((_, i) => i + 1);
  return pool.reduce((a, b) => ((sources[b - 1].score || 0) > (sources[a - 1].score || 0) ? b : a));
}
function renderSources(el, sources, question = "") {
  if (!sources.length) return;
  const all = WANTS_SOURCES.test(question), best = bestSource(el.dataset.raw || "", sources), hidden = all ? 0 : sources.length - 1;
  const box = document.createElement("div"); box.className = "sources" + (all ? " all" : "");
  box.innerHTML = `<div class="sources-head">${all ? `Surse · ${sources.length}` : "Sursa principală"}${hidden ? `<button type="button" class="more-src" data-more>+ încă ${hidden} ${hidden === 1 ? "sursă" : "surse"}</button>` : ""}</div><div class="src-list">${sources.map((s, i) => `
    <button class="src ${i + 1 === best ? "best" : "extra"}" data-n="${i + 1}" type="button">
      <div class="top"><span class="n">${i + 1}</span><span class="f" title="${esc(s.filename)}">${esc(s.filename)}</span></div>
      <div class="pg"><span>${s.page_number ? "pag. " + s.page_number : "—"}</span><span class="score" title="relevanță ${s.score}"><i style="width:${Math.max(4, Math.min(100, s.score * 100))}%"></i></span><span>${Math.round(s.score * 100)}%</span></div>
      <div class="snip">${esc(s.text)}</div>
      <div class="open-pdf">Vezi în PDF <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7M9 7h8v8"/></svg></div>
    </button>`).join("")}</div>`;
  el.querySelector(".content").appendChild(box);
}
function revealSources(box) {
  box.classList.add("all");
  const head = box.querySelector(".sources-head");
  head.firstChild.textContent = `Surse · ${box.querySelectorAll(".src").length}`;
  box.querySelector("[data-more]")?.remove();
}

async function ask(question) {
  question = question.trim(); if (!question || state.busy) return;
  state.busy = true; updateSend();
  addUser(question);
  const el = addAssistant(), md = el.querySelector(".md"), stage = el.querySelector(".stage");
  let answer = "", sources = [], raf = 0;
  const paint = (final) => { md.innerHTML = renderMd(answer); if (!final) { const last = md.lastElementChild || md; last.insertAdjacentHTML("beforeend", '<span class="caret"></span>'); } scrollDown(); };
  try {
    const res = await api("/chat/stream", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state.currentConv ? { question, conversation_id: state.currentConv.id } : { question, document_ids: state.selected.size ? [...state.selected] : null, project_id: state.activeProject }),
    });
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = "";
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n\n")) !== -1) {
        const raw = buf.slice(0, idx); buf = buf.slice(idx + 2);
        const ev = (raw.match(/^event: (.*)$/m) || [])[1];
        const data = JSON.parse((raw.match(/^data: (.*)$/m) || [, "null"])[1]);
        if (ev === "conversation") {
          const fresh = !state.currentConv; state.currentConv = data; renderChatHead();
          if (fresh) { const now = new Date().toISOString(); state.convs = [{ ...data, created_at: now, updated_at: now }, ...state.convs.filter((c) => c.id !== data.id)]; renderConvs(); }
        }
        else if (ev === "sources") {
          sources = data; sourcesOf.set(el, sources);
          stage.querySelector(".lbl").textContent = sources.length ? `Am găsit ${sources.length} fragmente relevante. Scriu răspunsul…` : "Scriu răspunsul…";
          if (sources.length) el.querySelector(".hits").innerHTML = '<span>↳ căutare în vectori</span>' + sources.map((s, i) =>
            `<span class="hit" style="animation-delay:${i * 90}ms">${s.page_number ? "pag. " + s.page_number : esc(s.filename)} · ${Math.round(s.score * 100)}%</span>`).join("");
        }
        else if (ev === "token") {
          if (!answer) stage.remove();
          answer += data;
          if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(false); });
        }
      }
    }
    cancelAnimationFrame(raf); stage.remove();
    if (!answer) answer = "_Nu am primit niciun răspuns._";
    paint(true);
    finishAnswer(el, answer, sources, question);
    loadConvs();
  } catch (e) {
    stage.remove(); md.innerHTML = `<div class="err-box">${esc(e.message)}</div>`;
  } finally { state.busy = false; updateSend(); scrollDown(); }
}

const q = $("question");
function updateSend() { $("send").disabled = state.busy || !q.value.trim(); }
q.addEventListener("input", () => { q.style.height = "auto"; q.style.height = Math.min(200, q.scrollHeight) + "px"; updateSend(); });
q.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("chatForm").requestSubmit(); } });

$("chatForm").onsubmit = (e) => { e.preventDefault(); const v = q.value; if (!v.trim() || state.busy) return; q.value = ""; q.style.height = "auto"; ask(v); };
$("newChat").onclick = () => openPicker("new");
$("newChatSide").onclick = () => openPicker("new");

function finishAnswer(el, answer, sources, question = "") {
  sourcesOf.set(el, sources);
  el.dataset.raw = answer;
  renderSources(el, sources, question);
  el.querySelector(".content").insertAdjacentHTML("beforeend", `<div class="msg-tools"><button class="icon-btn" data-copy title="Copiază" aria-label="Copiază răspunsul"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/></svg></button></div>`);
}

/* ================= Conversații salvate ================= */
async function loadConvs() {
  try { state.convs = await (await api("/conversations")).json(); } catch (_) { return; }
  renderConvs();
}
try { state.activeProject = localStorage.getItem("project"); } catch (_) {}
const projectOf = (id) => state.projects.find((p) => p.id === id);
async function loadProjects() {
  try { state.projects = await (await api("/projects")).json(); } catch (_) { state.projects = []; }
  if (state.activeProject && !projectOf(state.activeProject)) setProject(null); else { renderProjBar(); renderConvs(); }
}
function setProject(id) { // which project the sidebar shows; null = every conversation
  state.activeProject = id || null;
  try { id ? localStorage.setItem("project", id) : localStorage.removeItem("project"); } catch (_) {}
  if (state.activeProject && state.currentConv?.project_id !== state.activeProject && !state.busy) { // entering a project starts a fresh chat on its PDFs
    state.currentConv = null; state.selected.clear(); projectDocs().forEach((d) => state.selected.add(d));
    renderDocs(); resetChat();
  }
  renderProjBar(); renderConvs(); renderChatHead();
}
function projectDocs(id = state.activeProject) { // the project's PDFs that are processed and still exist
  const p = projectOf(id); if (!p) return [];
  return p.document_ids.filter((d) => state.docsCache.some((x) => x.id === d && x.status === "completed"));
}
function renderProjBar() {
  const b = $("projSwitch"); if (!b) return;
  const p = projectOf(state.activeProject), n = p ? p.document_ids.length : 0;
  b.classList.toggle("on", !!p);
  b.innerHTML = `<span class="pj-ic">${IC(p ? '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>' : '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>')}</span>
    <span class="pj-tx"><small>${p ? "Proiect" : "Proiecte"}</small><b>${esc(p ? p.name : "Toate conversațiile")}</b></span>
    ${p ? `<span class="pj-n">${n ? n + " PDF" : "fără PDF"}</span>` : state.projects.length ? `<span class="pj-n">${state.projects.length}</span>` : ""}<i class="pj-arrow">⌄</i>`;
  b.title = p ? `Proiectul „${p.name}”${p.description ? " · " + p.description : ""}. Click ca să schimbi proiectul.` : "Alege un proiect sau creează unul nou";
  $("projGear").hidden = !p;
}
let pmId = null, pmPicked = new Set();
function openProjSettings(id) {
  const p = projectOf(id); if (!p) return;
  closeProjMenu(); pmId = id; pmPicked = new Set(p.document_ids);
  $("pmName").value = p.name; $("pmDesc").value = p.description || ""; $("pmInstr").value = p.instructions || "";
  renderPmDocs(); $("projModal").classList.remove("hidden");
  setTimeout(() => $("pmName").focus(), 50);
}
function renderPmDocs() {
  const ready = state.docsCache.filter((d) => d.status === "completed");
  const tick = '<span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>';
  $("pmCount").textContent = pmPicked.size ? `${pmPicked.size} din ${ready.length}` : "niciunul încă";
  $("pmDocs").innerHTML = ready.length ? ready.map((d) => `<button type="button" class="pick ${pmPicked.has(d.id) ? "on" : ""}" data-pm="${esc(d.id)}"><span class="pf"><b>PDF</b></span><span class="pi"><b title="${esc(d.filename)}">${esc(d.filename)}</b><small>${d.num_pages === 1 ? "1 pagină" : fmt(d.num_pages) + " pagini"}</small></span>${tick}</button>`).join("")
    : '<div class="pm-empty">Nu ai încă PDF-uri gata. Încarcă unul și apoi îl adaugi aici.</div>';
}
$("pmDocs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pm]"); if (!b) return;
  const id = b.dataset.pm; pmPicked.has(id) ? pmPicked.delete(id) : pmPicked.add(id);
  renderPmDocs(); $("pmDocs").querySelector(`[data-pm="${CSS.escape(id)}"]`)?.focus();
});
const closeProjSettings = () => { $("projModal").classList.add("hidden"); pmId = null; };
$("pmCancel").onclick = closeProjSettings;
$("projModal").addEventListener("click", (e) => { if (e.target.id === "projModal") closeProjSettings(); });
$("projModal").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeProjSettings(); $("projGear").focus(); } });
$("pmForm").onsubmit = async (e) => {
  e.preventDefault(); if (!pmId) return;
  const name = $("pmName").value.trim();
  if (!name) { toast("Proiectul are nevoie de un nume.", "err"); $("pmName").focus(); return; }
  $("pmSave").disabled = true;
  try {
    const body = { name, description: $("pmDesc").value.trim(), instructions: $("pmInstr").value.trim(), document_ids: [...pmPicked] };
    const p = await (await api("/projects/" + pmId, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    state.projects = state.projects.map((x) => (x.id === p.id ? p : x)).sort((a, b) => a.name.localeCompare(b.name, "ro"));
    if (p.id === state.activeProject && !state.currentConv && !state.busy) { state.selected.clear(); projectDocs().forEach((d) => state.selected.add(d)); renderDocs(); resetChat(); }
    renderProjBar(); renderConvs(); closeProjSettings(); toast(`Proiectul „${p.name}” a fost salvat.`);
  } catch (err) { toast(err.message, "err"); }
  finally { $("pmSave").disabled = false; }
};
$("pmDelete").onclick = async () => {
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
  } catch (err) { toast(err.message, "err"); }
};
$("projGear").onclick = () => openProjSettings(state.activeProject);
async function createProject(name) {
  name = name.trim().slice(0, 80); if (!name) return null;
  try {
    const p = await (await api("/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) })).json();
    state.projects = [...state.projects, p].sort((a, b) => a.name.localeCompare(b.name, "ro"));
    toast(`Proiectul „${p.name}” a fost creat.`);
    return p;
  } catch (err) { toast(err.message, "err"); return null; }
}
const projMenu = { el: null };
function closeProjMenu(refocus) {
  if (!projMenu.el) return;
  projMenu.el.remove(); projMenu.el = null; $("projSwitch").classList.remove("open");
  if (refocus) $("projSwitch").focus();
}
function openProjMenu() {
  if (projMenu.el) return closeProjMenu();
  closeConvMenu();
  const btn = $("projSwitch"), m = document.createElement("div");
  m.className = "conv-menu proj-menu"; m.setAttribute("role", "menu");
  const count = (id) => state.convs.filter((c) => !c.archived && (!id || c.project_id === id)).length;
  const tick = IC('<path d="M20 6L9 17l-5-5"/>');
  m.innerHTML = `<button type="button" role="menuitem" class="cm-item" data-proj="">${state.activeProject ? IC('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>') : tick}<span>Toate conversațiile</span><kbd>${count(null)}</kbd></button>`
    + (state.projects.length ? '<div class="cm-sep" role="separator"></div><div class="cm-head">Proiectele tale</div>' : "")
    + state.projects.map((p) => `<button type="button" role="menuitem" class="cm-item" data-proj="${esc(p.id)}">${p.id === state.activeProject ? tick : IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}<span>${esc(p.name)}</span><kbd>${count(p.id)}</kbd></button>`).join("")
    + `<div class="cm-sep" role="separator"></div><div class="cm-input"><input maxlength="80" placeholder="Proiect nou…" aria-label="Numele proiectului nou"><kbd>↵</kbd></div>`;
  document.body.appendChild(m); projMenu.el = m; btn.classList.add("open");
  m.style.minWidth = btn.getBoundingClientRect().width + "px"; placeProjMenu();
  m.onclick = (e) => { const b = e.target.closest("[data-proj]"); if (b) { closeProjMenu(); setProject(b.dataset.proj); } };
  m.onkeydown = async (e) => {
    const items = [...m.querySelectorAll(".cm-item, .cm-input input")], at = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); closeProjMenu(true); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
    else if (e.key === "Enter" && e.target.matches(".cm-input input")) {
      e.preventDefault(); const p = await createProject(e.target.value);
      if (p) { closeProjMenu(); setProject(p.id); openProjSettings(p.id); } // straight to choosing its PDFs
    }
    e.stopPropagation();
  };
  (m.querySelector(`[data-proj="${CSS.escape(state.activeProject || "")}"]`) || m.querySelector(".cm-item")).focus();
}
function placeProjMenu() { // under the switch, kept inside the screen
  const m = projMenu.el; if (!m) return;
  const r = $("projSwitch").getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + "px";
  m.style.top = Math.max(8, Math.min(innerHeight - m.offsetHeight - 8, r.bottom + 6)) + "px";
}
document.addEventListener("scroll", placeProjMenu, { capture: true, passive: true });
$("projSwitch").onclick = openProjMenu;
document.addEventListener("pointerdown", (e) => { if (projMenu.el && !projMenu.el.contains(e.target) && !e.target.closest("#projSwitch")) closeProjMenu(); }, true);
addEventListener("resize", placeProjMenu);
const convMenu = { el: null, id: null, btn: null };
function convRow(c, i) {
  const sm = docSummary(c.document_ids);
  return `<div class="conv ${state.currentConv?.id === c.id ? "active" : ""}${c.unread ? " unread" : ""}${c.archived ? " archived" : ""}" data-conv="${esc(c.id)}" role="button" tabindex="0" style="animation-delay:${Math.min(i, 12) * 25}ms">
      <div class="ct" title="${esc(c.title)}">${c.pinned ? '<svg class="pin" width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-label="Fixată"><path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z"/></svg>' : ""}${esc(c.title)}</div>
      <div class="cm">${sm.pdf ? '<span class="pd">PDF</span>' : "✦"}<span class="nm">${esc(sm.text)}</span><span>· ${timeAgo(c.updated_at)}</span></div>
      <button class="icon-btn" data-conv-menu title="Opțiuni" aria-label="Opțiuni pentru conversație" aria-haspopup="menu"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
    </div>`;
}
function renderConvs() {
  const box = $("convs"); if (!box) return;
  if (document.activeElement?.matches("#convs .title-edit")) return; // don't wipe a title being typed; it redraws when done
  const scope = state.convs.filter((c) => !state.activeProject || c.project_id === state.activeProject); // only the open project's conversations
  const live = scope.filter((c) => !c.archived);
  $("convBadge").textContent = live.length || "";
  const term = $("convSearch").value.trim().toLowerCase();
  const match = (c) => !term || c.title.toLowerCase().includes(term);
  const rank = (c) => (c.pinned ? 0 : c.section ? 1 : 2); // pinned first, then sections A-Z, then the rest newest first
  const list = live.filter(match).sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? a.section.localeCompare(b.section, "ro") : 0));
  const arch = scope.filter((c) => c.archived && match(c));
  if (!scope.length && state.activeProject) {
    box.innerHTML = `<div class="empty-convs"><div class="bub">${IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}</div>Nicio conversație în „${esc(projectOf(state.activeProject)?.name || "")}” încă.<br>Pune o întrebare și o salvez aici.</div>`;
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
    if (g !== last) { html += g[0] === "§" ? `<div class="conv-group sec">${IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}${esc(c.section)}</div>` : `<div class="conv-group">${g}</div>`; last = g; }
    html += convRow(c, i);
  });
  if (arch.length) {
    const open = state.showArchived || !!term;
    html += `<button type="button" class="arch-toggle${open ? " open" : ""}" data-arch-toggle aria-expanded="${open}">${IC('<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>')}<span>Arhivate</span><b>${arch.length}</b><i>›</i></button>`;
    if (open) html += arch.map(convRow).join("");
  }
  box.innerHTML = html;
  if (convMenu.el) { // a menu stays open across redraws, pinned to the new copy of its button
    const b = box.querySelector(`[data-conv="${CSS.escape(convMenu.id)}"] [data-conv-menu]`);
    if (b) { convMenu.btn = b; b.closest(".conv").classList.add("menu-open"); } else closeConvMenu();
  }
}
$("convSearch").addEventListener("input", renderConvs);
$("convs").addEventListener("click", async (e) => {
  if (e.target.closest("[data-arch-toggle]")) { state.showArchived = !state.showArchived; renderConvs(); return; }
  const item = e.target.closest("[data-conv]"); if (!item) return;
  const id = item.dataset.conv;
  const mb = e.target.closest("[data-conv-menu]");
  if (mb) { e.stopPropagation(); convMenu.id === id && convMenu.el ? closeConvMenu() : openConvMenu(id, mb); return; }
  openConv(id);
});
async function deleteConv(id) {
  if (!confirm("Ștergi conversația? Mesajele ei se pierd definitiv.")) return;
  try {
    await api("/conversations/" + id, { method: "DELETE" });
    state.convs = state.convs.filter((c) => c.id !== id);
    if (state.currentConv?.id === id) { state.currentConv = null; state.selected.clear(); renderDocs(); resetChat(); } else renderConvs();
    toast("Conversație ștearsă.");
  } catch (err) { toast(err.message, "err"); }
}
function convActions(c) { // the entries of a conversation's ⋯ menu, top to bottom
  return [
    { k: "unread", key: "U", label: c.unread ? "Marchează ca citită" : "Marchează ca necitită", icon: IC(c.unread ? '<path d="M20 6L9 17l-5-5"/>' : '<circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="9"/>'),
      run: () => patchConv(c.id, { unread: !c.unread }) },
    { k: "pin", key: "P", label: c.pinned ? "Anulează fixarea" : "Fixează", icon: IC('<path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5M8 12l-4-4 2-2 5 1 4-4"/>'),
      run: () => patchConv(c.id, { pinned: !c.pinned }, c.pinned ? "Conversația nu mai e fixată." : "Conversație fixată sus în listă.") },
    { k: "rename", key: "R", label: "Redenumește", icon: IC('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>'),
      run: () => { const el = document.querySelector(`[data-conv="${CSS.escape(c.id)}"] .ct`); if (el) editTitle(el, c.id); } },
    { k: "project", label: c.project_id ? "Mută în alt proiect" : "Adaugă în proiect", sub: () => projectActions(c), icon: IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M12 10v6M9 13h6"/>') },
    { k: "section", label: "Mută în secțiune", sub: () => sectionActions(c), icon: IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>') },
    { k: "archive", key: "A", label: c.archived ? "Scoate din arhivă" : "Arhivează", icon: IC('<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>'),
      run: () => patchConv(c.id, { archived: !c.archived }, c.archived ? "Conversația s-a întors în listă." : "Conversație arhivată. O găsești jos, la Arhivate.") },
    { sep: true },
    { k: "delete", key: "D", label: "Șterge", danger: true, icon: IC('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'), run: () => deleteConv(c.id) },
  ];
}
function projectActions(c) { // the "Adaugă în proiect" submenu: your state.projects, a new one, or none
  const move = (p) => patchConv(c.id, { project_id: p ? p.id : "" }, p ? `Conversația e acum în proiectul „${p.name}”.` : "Conversația nu mai e într-un proiect.");
  return [
    { k: "back", label: "Înapoi", icon: IC('<path d="M15 18l-6-6 6-6"/>'), sub: () => convActions(c) },
    { sep: true },
    ...state.projects.map((p) => ({ k: "p:" + p.id, label: p.name, icon: IC(c.project_id === p.id ? '<path d="M20 6L9 17l-5-5"/>' : '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'), run: () => c.project_id !== p.id && move(p) })),
    { input: true, placeholder: state.projects.length ? "Sau un proiect nou…" : "Numele proiectului nou…", run: async (v) => { const p = await createProject(v); if (p) { renderProjBar(); move(p); } } },
    ...(c.project_id ? [{ sep: true }, { k: "noproj", label: "Scoate din proiect", icon: IC('<path d="M18 6L6 18M6 6l12 12"/>'), run: () => move(null) }] : []),
  ];
}
function sectionActions(c) { // the "Mută în secțiune" submenu: existing sections, a new one, or none
  const names = [...new Set(state.convs.map((x) => x.section).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ro"));
  const move = (name) => patchConv(c.id, { section: name }, name ? `Conversația e acum în „${name}”.` : "Conversația nu mai e într-o secțiune.");
  return [
    { k: "back", label: "Înapoi", icon: IC('<path d="M15 18l-6-6 6-6"/>'), sub: () => convActions(c) },
    { sep: true },
    ...names.map((n) => ({ k: "s:" + n, label: n, icon: IC(c.section === n ? '<path d="M20 6L9 17l-5-5"/>' : '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'), run: () => c.section !== n && move(n) })),
    { input: true, placeholder: names.length ? "Sau o secțiune nouă…" : "Numele secțiunii noi…", run: (v) => { v = v.trim().slice(0, 60); if (v && v !== c.section) move(v); } },
    ...(c.section ? [{ sep: true }, { k: "nosec", label: "Scoate din secțiune", icon: IC('<path d="M18 6L6 18M6 6l12 12"/>'), run: () => move("") }] : []),
  ];
}
function closeConvMenu(refocus) {
  if (!convMenu.el) return;
  convMenu.el.remove(); convMenu.btn?.closest(".conv")?.classList.remove("menu-open");
  if (refocus) convMenu.btn?.focus();
  convMenu.el = convMenu.id = convMenu.btn = null;
}
function openConvMenu(id, btn) {
  closeConvMenu(); const c = state.convs.find((x) => x.id === id); if (!c) return;
  let acts = []; const m = document.createElement("div");
  m.className = "conv-menu"; m.setAttribute("role", "menu");
  document.body.appendChild(m);
  Object.assign(convMenu, { el: m, id, btn }); btn.closest(".conv").classList.add("menu-open");
  const fill = (list) => { // draws a list of entries; submenus replace the list in place
    acts = list;
    m.innerHTML = list.map((a, i) => a.sep ? '<div class="cm-sep" role="separator"></div>'
      : a.input ? `<div class="cm-input"><input data-i="${i}" maxlength="60" placeholder="${esc(a.placeholder)}" aria-label="${esc(a.placeholder)}"><kbd>↵</kbd></div>`
      : `<button type="button" role="menuitem" class="cm-item${a.danger ? " danger" : ""}" data-i="${i}">${a.icon}<span>${esc(a.label)}</span>${a.sub && a.k !== "back" ? '<i class="cm-arrow">›</i>' : a.key ? `<kbd>${a.key}</kbd>` : ""}</button>`).join("");
    placeConvMenu(); m.querySelector(".cm-item")?.focus();
  };
  const run = (a, v) => { if (!a || a.sep) return; if (a.sub) return fill(a.sub()); if (a.input && v === undefined) return; closeConvMenu(); a.run(v); };
  m.onclick = (e) => { const b = e.target.closest("button[data-i]"); if (b) run(acts[+b.dataset.i]); };
  m.onkeydown = (e) => {
    const items = [...m.querySelectorAll(".cm-item, .cm-input input")], at = items.indexOf(document.activeElement);
    if (e.target.matches(".cm-input input") && e.key !== "Escape" && e.key !== "ArrowDown" && e.key !== "ArrowUp") {
      if (e.key === "Enter") { e.preventDefault(); run(acts[+e.target.dataset.i], e.target.value); }
      e.stopPropagation(); return;
    }
    if (e.key === "Escape") { e.preventDefault(); closeConvMenu(true); }
    else if (e.key === "ArrowRight" && acts[+document.activeElement.dataset?.i]?.sub) { e.preventDefault(); run(acts[+document.activeElement.dataset.i]); }
    else if (e.key === "ArrowLeft" && acts[0]?.k === "back") { e.preventDefault(); run(acts[0]); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { const a = acts.find((x) => x.key === e.key.toUpperCase()); if (a) { e.preventDefault(); run(a); } }
    e.stopPropagation();
  };
  fill(convActions(c));
}
document.addEventListener("pointerdown", (e) => { if (convMenu.el && !convMenu.el.contains(e.target) && !e.target.closest("[data-conv-menu]")) closeConvMenu(); }, true);
function placeConvMenu() { // under the ⋯ button, kept inside the screen
  const m = convMenu.el; if (!m) return;
  const r = convMenu.btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.right - 6)) + "px";
  m.style.top = Math.max(8, Math.min(innerHeight - mh - 8, r.bottom + 4)) + "px";
}
addEventListener("resize", placeConvMenu); document.addEventListener("scroll", placeConvMenu, { capture: true, passive: true });
$("convs").addEventListener("keydown", (e) => {
  if (!e.target.matches("[data-conv]")) return;
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openConv(e.target.dataset.conv); }
  else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); openConvMenu(e.target.dataset.conv, e.target.querySelector("[data-conv-menu]")); }
});
$("convs").addEventListener("contextmenu", (e) => { // right click on a conversation opens its menu
  const item = e.target.closest("[data-conv]"); if (!item || e.target.closest(".title-edit")) return;
  e.preventDefault(); openConvMenu(item.dataset.conv, item.querySelector("[data-conv-menu]"));
});

async function openConv(id) {
  if (state.busy) return;
  try {
    const c = await (await api("/conversations/" + id)).json();
    state.currentConv = c;
    if (c.unread) { c.unread = false; patchConv(id, { unread: false }); } // opening it means you've read it
    state.selected.clear(); (c.document_ids || []).forEach((d) => { if (docName(d)) state.selected.add(d); });
    renderDocs();
    $("messages").innerHTML = "";
    let lastQuestion = "";
    for (const m of c.messages) {
      if (m.role === "user") { addUser(m.content); lastQuestion = m.content; continue; }
      const el = document.createElement("div"); el.className = "msg assistant";
      el.innerHTML = `<div class="av">${ICON_SPARK}</div><div class="content"><div class="md"></div></div>`;
      $("messages").appendChild(el);
      el.querySelector(".md").innerHTML = renderMd(m.content);
      finishAnswer(el, m.content, m.sources || [], lastQuestion);
    }
    if (!c.messages.length) resetChat();
    renderChatHead(); renderConvs(); scrollDown(); q.focus();
  } catch (err) { toast(err.message, "err"); }
}

function renderChatHead() {
  const head = $("chatHead"); if (!head) return;
  if (!state.docsCache.some((d) => d.status === "completed")) { head.innerHTML = ""; return; }
  const ids = state.currentConv ? state.currentConv.document_ids : (state.selected.size ? [...state.selected] : null);
  const chips = ids && ids.length
    ? ids.map((id) => `<span class="chip"><span class="pd">PDF</span><span title="${esc(docName(id) || "document șters")}">${esc(docName(id) || "document șters")}</span></span>`).join("")
    : '<span class="chip all"><span>✦ Toate documentele</span></span>';
  const proj = projectOf(state.currentConv ? state.currentConv.project_id : state.activeProject); // the project this chat belongs to
  const projChip = proj ? `<button class="ch-proj" id="chProj" type="button" title="Deschide proiectul „${esc(proj.name)}”">${IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}<span>${esc(proj.name)}</span></button><span class="ch-sep">/</span>` : "";
  head.innerHTML = `<div class="ch-title"><span class="ch-dot"></span>${projChip}<b class="${state.currentConv ? "ch-name" : ""}" ${state.currentConv ? 'id="convTitle" tabindex="0" role="button" title="Click ca să redenumești conversația"' : ""}>${esc(state.currentConv ? state.currentConv.title : "Conversație nouă")}</b>${state.currentConv ? '<span class="saved">✓ salvată</span><button class="ch-export" id="exportConv" type="button" title="Descarcă conversația ca fișier Markdown"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>Exportă</button>' : ""}</div>
    <div class="ch-docs"><span class="lbl">Vorbești cu</span>${chips}<button class="ch-change" id="changeDocs" type="button">schimbă</button></div>`;
  $("changeDocs").onclick = () => openPicker("change");
  if ($("exportConv")) $("exportConv").onclick = exportConv;
  if ($("chProj")) $("chProj").onclick = () => { setSideTab("chats"); if (state.activeProject !== proj.id) setProject(proj.id); };
  const t = $("convTitle");
  if (t) { t.onclick = () => editTitle(t, state.currentConv.id); t.onkeydown = (e) => { if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); editTitle(t, state.currentConv.id); } }; }
}
async function patchConv(id, body, done) { // saves a change to a conversation and shows it everywhere at once
  try {
    const c = await (await api("/conversations/" + id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    state.convs = state.convs.map((x) => (x.id === id ? { ...x, ...c } : x));
    if (state.currentConv?.id === id) state.currentConv = { ...state.currentConv, ...c };
    renderChatHead(); renderConvs(); if (done) toast(done);
    return c;
  } catch (err) { toast(err.message, "err"); }
}
function renameConv(id, title) {
  title = title.trim().slice(0, 200); const old = state.convs.find((c) => c.id === id);
  if (!title || title === old?.title) return;
  return patchConv(id, { title }, "Conversația a fost redenumită.");
}
function editTitle(el, id) { // the title turns into a text box: Enter saves, Esc cancels
  if (el.querySelector("input")) return;
  const old = el.textContent, html = el.innerHTML, inp = document.createElement("input");
  inp.className = "title-edit"; inp.value = old; inp.maxLength = 200; inp.setAttribute("aria-label", "Titlul conversației");
  el.textContent = ""; el.appendChild(inp); inp.focus(); inp.select();
  let done = false;
  const finish = (save) => { if (done) return; done = true; const v = inp.value; el.innerHTML = html; if (save) renameConv(id, v); renderConvs(); };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); finish(false); } };
  inp.onclick = (e) => e.stopPropagation();
  inp.onblur = () => finish(true);
}
async function exportConv() { // the whole conversation as a Markdown file, with the pages each answer came from
  if (!state.currentConv) return;
  try {
    const c = await (await api("/conversations/" + state.currentConv.id)).json();
    const docs = (c.document_ids || []).map((id) => docName(id) || "document șters");
    const lines = [`# ${c.title}`, "", `_Exportat din Lumen pe ${new Date().toLocaleString("ro-RO")}_`, "", `**Documente:** ${docs.length ? docs.join(", ") : "toate documentele"}`, ""];
    for (const m of c.messages) {
      lines.push("---", "", m.role === "user" ? "### Tu" : "### Lumen", "", m.content.trim(), "");
      const src = [...new Map((m.sources || []).map((x) => [`${x.filename}|${x.page_number}`, x])).values()];
      if (m.role !== "user" && src.length) lines.push("**Surse:** " + src.map((x) => `${x.filename}${x.page_number ? `, p. ${x.page_number}` : ""}`).join(" · "), "");
    }
    const name = (c.title || "conversatie").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "conversatie";
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.join(String.fromCharCode(10))], { type: "text/markdown;charset=utf-8" })); a.download = name + ".md";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("Conversația a fost descărcată.");
  } catch (err) { toast(err.message, "err"); }
}
async function syncConvDocs() {
  if (!state.currentConv) return;
  try {
    const body = state.selected.size ? { document_ids: [...state.selected] } : { all_documents: true };
    state.currentConv = await (await api("/conversations/" + state.currentConv.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    state.convs = state.convs.map((c) => (c.id === state.currentConv.id ? state.currentConv : c));
    renderChatHead(); renderConvs();
  } catch (err) { toast(err.message, "err"); }
}

/* ---- alegerea PDF-urilor pentru o conversație ---- */
let pickMode = "new", picked = new Set();
function openPicker(mode) {
  if (state.busy) return;
  const ready = state.docsCache.filter((d) => d.status === "completed");
  if (!ready.length) { toast("Încarcă mai întâi un PDF și așteaptă să apară „gata”.", "err"); setSideTab("docs"); return; }
  pickMode = mode;
  picked = new Set(mode === "change" ? [...state.selected] : projectDocs().length ? projectDocs() : ready.length === 1 ? [ready[0].id] : []);
  $("pickTitle").innerHTML = mode === "new" ? "Despre ce <em>vorbim</em>?" : "Schimbă <em>documentele</em>";
  $("pickSub").textContent = mode === "new" ? "Alege PDF-ul (sau mai multe) pentru conversația nouă. Răspunsurile vor veni doar din ele." : "Alege în ce documente caut de acum înainte în această conversație.";
  $("pickGo").textContent = mode === "new" ? "Începe conversația" : "Salvează";
  renderPicker();
  $("picker").classList.remove("hidden");
  setTimeout(() => $("pickList").querySelector(".pick")?.focus(), 50);
}
function renderPicker() {
  const ready = state.docsCache.filter((d) => d.status === "completed");
  const tick = '<span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>';
  $("pickList").innerHTML = (ready.length > 1 ? `<button type="button" class="pick ${picked.size ? "" : "on"}" data-pick="*"><span class="pa"><svg width="17" height="17" viewBox="0 0 24 24" fill="#fff"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg></span><span class="pi"><b>Toate documentele</b><small>Caut în toate cele ${ready.length} PDF-uri</small></span>${tick}</button>` : "")
    + ready.map((d, i) => `<button type="button" class="pick ${picked.has(d.id) ? "on" : ""}" data-pick="${esc(d.id)}" style="animation-delay:${(i + 1) * 40}ms"><span class="pf"><b>PDF</b></span><span class="pi"><b title="${esc(d.filename)}">${esc(d.filename)}</b><small>${fmt(d.num_pages)} pagini · ${fmt(d.num_chunks)} fragmente</small></span>${tick}</button>`).join("");
}
$("pickList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pick]"); if (!b) return;
  const id = b.dataset.pick;
  if (id === "*") picked.clear(); else picked.has(id) ? picked.delete(id) : picked.add(id);
  renderPicker();
  $("pickList").querySelector(`[data-pick="${CSS.escape(id)}"]`)?.focus();
});
const closePicker = () => $("picker").classList.add("hidden");
$("pickCancel").onclick = closePicker;
$("picker").addEventListener("click", (e) => { if (e.target.id === "picker") closePicker(); });
$("pickGo").onclick = () => {
  state.selected.clear(); picked.forEach((id) => state.selected.add(id));
  closePicker();
  if (pickMode === "new") { state.currentConv = null; renderDocs(); resetChat(); setSideTab("chats"); q.focus(); }
  else { renderDocs(); syncConvDocs(); }
};

document.addEventListener("keydown", (e) => { // shortcuts: Ctrl+K searches the conversations, / jumps to the question box
  if ($("app").classList.contains("hidden") || studyOpen()) return;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setSideTab("chats"); $("convSearch").focus(); $("convSearch").select(); return; }
  if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest("input, textarea, [contenteditable]")) { e.preventDefault(); q.focus(); }
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("picker").classList.contains("hidden")) closePicker();
  else if (viewerOpen()) closeViewer();
});



document.addEventListener("click", (e) => { if (e.target.closest("[data-upload]")) { e.preventDefault(); $("file").click(); } });

/* ================= Boot ================= */
initSidebar();
initViewer();
initVoice();
initStudy();
setUnauthorizedHandler(logout);
if (getToken()) showApp().catch((e) => { console.error("Pornirea aplicației a eșuat:", e); logout(); });
else runDemo();

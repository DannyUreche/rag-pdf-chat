// @ts-nocheck -- moved over from the old inline script; each part gets real types as it moves into its own module
import "./styles.css";
import { $, reduceMotion, sleep, esc, fmt, IC, ICON_SPARK, animateNum, timeAgo, dayGroup, toast } from "./util";
import { renderMd } from "./markdown";
import { startBackground } from "./background";
import { startHolograms } from "./holograms";

let token = null, history = [], pollTimer = null, busy = false, authMode = "login";
let docsCache = [], seenDocs = new Set(), lastStatus = new Map(), selected = new Set();
let currentConv = null, convs = [];
try { token = localStorage.getItem("token"); } catch (_) {}


startBackground();

startHolograms();

/* ================= Landing demo ================= */
const DEMOS = [
  { file: "Contract_inchiriere.pdf", q: "Care este termenul de preaviz?", hits: ["pag. 3 · 0.91", "pag. 4 · 0.84"],
    a: "Preavizul este de **30 de zile** și trebuie comunicat în scris [1]. Dacă pleci mai devreme, garanția se reține proporțional [2]." },
  { file: "Curs_Retele_Neuronale.pdf", q: "Explică-mi backpropagation pe scurt.", hits: ["pag. 12 · 0.88", "pag. 14 · 0.81", "pag. 15 · 0.77"],
    a: "Rețeaua calculează eroarea la ieșire și o propagă **înapoi, strat cu strat**, folosind regula lanțului [1]. Fiecare pondere e ajustată proporțional cu gradientul ei [3]." },
  { file: "Raport_anual_2025.pdf", q: "Cum au evoluat veniturile față de anul trecut?", hits: ["pag. 6 · 0.93", "pag. 21 · 0.79"],
    a: "Veniturile au crescut cu **18%** față de 2024 [1], în principal datorită segmentului online, care a urcat la 42% din total [2]." },
];
let demoRunning = false;
async function runDemo() {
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

const MARQUEE = ["FastAPI", "pgvector · HNSW", "Celery workers", "Server-Sent Events", "Embeddings multilingve", "PyMuPDF", "Citări pe pagină", "Claude / Ollama", "JWT auth", "PostgreSQL 16"];
$("marquee").innerHTML = [...MARQUEE, ...MARQUEE].map((t) => `<span>${esc(t)}</span>`).join("");

fetch("/health").then((r) => r.json()).then((h) => { if (h.status !== "ok") { $("healthText").textContent = "Bază de date indisponibilă"; document.querySelector(".dot-live").style.background = "var(--warn)"; } }).catch(() => {});

// spotlight that follows the cursor on the auth card
$("authForm").addEventListener("pointermove", (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", e.clientX - r.left + "px"); e.currentTarget.style.setProperty("--my", e.clientY - r.top + "px");
});

/* ================= API ================= */
function niceError(detail) {
  if (Array.isArray(detail)) return detail.map((d) => d.msg || JSON.stringify(d)).join("; ");
  const map = { "Email already registered": "Există deja un cont cu acest email.", "Not authenticated": "Trebuie să fii autentificat." };
  return map[detail] || detail;
}
async function api(path, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(path, Object.assign({}, opts, { headers }));
  if (res.status === 401 && token) { logout(); throw new Error("Sesiunea a expirat. Intră din nou în cont."); }
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = niceError((await res.json()).detail); } catch (_) {}
    throw new Error(detail || "Eroare " + res.status);
  }
  return res.status === 204 ? null : res;
}


/* ================= Auth ================= */
function setMode(mode) {
  authMode = mode;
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
  token = (await res.json()).access_token;
  try { localStorage.setItem("token", token); } catch (_) {}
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
    if (authMode === "register") await api("/users/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    await login(email, password);
    if (authMode === "register") toast("Cont creat. Bun venit! 🎉");
  } catch (err) { fail(err.message); }
  finally { btn.disabled = false; btn.innerHTML = old; }
};

function logout() {
  token = null; history = []; selected.clear(); seenDocs.clear(); lastStatus.clear(); currentConv = null; convs = []; closeViewer();
  try { localStorage.removeItem("token"); } catch (_) {}
  clearTimeout(pollTimer);
  document.body.classList.remove("in-app");
  closeStudy(true); Object.assign(T, { tests: [], cur: null, run: null, result: null, view: "setup" });
  $("app").classList.add("hidden"); $("landing").classList.remove("hidden");
  runDemo();
}
$("logout").onclick = logout;

async function showApp() {
  const me = await (await api("/users/me")).json();
  $("who").textContent = me.email;
  $("avatar").textContent = (me.email[0] || "?").toUpperCase();
  demoRunning = false;
  $("landing").classList.add("hidden"); $("app").classList.remove("hidden");
  document.body.classList.add("in-app");
  setSideTab("docs"); // the app always opens on Documente
  await Promise.all([loadDocs(true), loadConvs(), loadProjects()]);
  if (activeProject) { projectDocs().forEach((d) => selected.add(d)); renderDocs(); } // reopening inside a project
  resetChat();
  if (location.hash === "#studiu") openStudy(); else $("question").focus();
}

/* ================= Documents ================= */
const STATUS = { pending: "în așteptare", processing: "se indexează", completed: "gata", failed: "eșuat" };

async function loadDocs(first = false) {
  clearTimeout(pollTimer);
  let docs;
  try { docs = await (await api("/documents")).json(); } catch (e) { if (token) toast(e.message, "err"); return; }
  docsCache = docs;
  for (const d of docs) {
    const prev = lastStatus.get(d.id);
    if (!first && prev && prev !== d.status) {
      if (d.status === "completed") toast(`„${d.filename}” e gata. Poți pune întrebări! ✨`);
      if (d.status === "failed") toast(`„${d.filename}” nu a putut fi procesat.`, "err");
    }
    lastStatus.set(d.id, d.status);
  }
  for (const id of [...selected]) if (!docs.some((d) => d.id === id && d.status === "completed")) selected.delete(id);
  renderDocs();
  if (docs.some((d) => d.status === "pending" || d.status === "processing")) pollTimer = setTimeout(() => loadDocs(), 2000);
}

function renderDocs() {
  if ($("welcomeIntro")) $("welcomeIntro").innerHTML = welcomeIntro();
  const box = $("docs"), docs = docsCache;
  const done = docs.filter((d) => d.status === "completed");
  animateNum($("stDocs"), docs.length);
  animateNum($("stPages"), done.reduce((s, d) => s + (d.num_pages || 0), 0));
  animateNum($("stChunks"), done.reduce((s, d) => s + (d.num_chunks || 0), 0));
  $("selCount").textContent = selected.size ? `${selected.size} selectat${selected.size > 1 ? "e" : ""}` : "";
  if (!docs.length) {
    box.innerHTML = '<div class="empty-docs"><div class="stack"><i></i><i></i><i></i></div>Biblioteca e goală.<br>Încarcă primul PDF ca să începi.</div>';
  } else {
    box.innerHTML = docs.map((d) => {
      const ready = d.status === "completed", isNew = !seenDocs.has(d.id);
      const meta = ready ? `${fmt(d.num_pages)} pag. · ${fmt(d.num_chunks)} fragmente` : "";
      return `<div class="doc ${ready ? "ready" : ""} ${selected.has(d.id) ? "selected" : ""} ${d.status === "pending" || d.status === "processing" ? "busy" : ""} ${isNew ? "enter" : ""}" data-id="${esc(d.id)}" ${ready ? 'tabindex="0" role="checkbox" aria-checked="' + selected.has(d.id) + '"' : ""}>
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
  docs.forEach((d) => seenDocs.add(d.id));
  $("docBadge").textContent = docs.length || "";
  renderScope(); renderChatHead(); if (convs.length) renderConvs();
}

$("docs").addEventListener("click", async (e) => {
  const card = e.target.closest(".doc"); if (!card) return;
  const id = card.dataset.id, d = docsCache.find((x) => x.id === id);
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "delete") {
    if (!confirm(`Ștergi „${d.filename}”? Fragmentele indexate vor fi șterse și ele.`)) return;
    try { await api("/documents/" + id, { method: "DELETE" }); selected.delete(id); toast("Document șters."); loadDocs(); } catch (err) { toast(err.message, "err"); }
    return;
  }
  if (act === "reprocess") {
    try { await api(`/documents/${id}/reprocess`, { method: "POST" }); toast("Reprocesare pornită."); loadDocs(); } catch (err) { toast(err.message, "err"); }
    return;
  }
  if (d && d.status === "completed") { selected.has(id) ? selected.delete(id) : selected.add(id); renderDocs(); syncConvDocs(); }
});
$("docs").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("doc")) { e.preventDefault(); e.target.click(); } });

function renderScope() {
  const n = selected.size, ready = docsCache.filter((d) => d.status === "completed").length;
  if (!ready) $("scope").innerHTML = '<span>Încarcă un PDF ca să poți pune întrebări.</span>';
  else if (!n) $("scope").innerHTML = `<span>Caut în <b>${ready === 1 ? "documentul tău" : `toate cele ${ready} documente`}</b></span>`;
  else {
    const names = docsCache.filter((d) => selected.has(d.id)).map((d) => d.filename);
    $("scope").innerHTML = `<span>Caut în <b>${n === 1 ? esc(names[0]) : n + " documente"}</b></span><button type="button" id="clearSel">toate</button>`;
    $("clearSel").onclick = () => { selected.clear(); renderDocs(); };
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
    xhr.setRequestHeader("Authorization", "Bearer " + token);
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
  return `<p>${docsCache.some((d) => d.status === "completed") ? "Alege PDF-ul despre care vrei să vorbim, apoi pune o întrebare sau pornește de la o sugestie. Îți arăt mereu de unde am luat răspunsul." : "Încarcă un PDF din panoul „Documente” din stânga. După ce apare „gata”, îl alegi aici și îl poți întreba orice."}</p>
    <button class="btn btn-primary welcome-upload" data-pick-pdf><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 14l2 2 4-4"/></svg>${selected.size ? `PDF: ${esc(docSummary([...selected]).text)} · schimbă` : "Alege PDF-ul"}</button>`;
}
function resetChat() {
  history = []; renderChatHead(); renderConvs();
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
  const msg = c.closest(".msg"), src = msg?._sources?.[+c.dataset.n - 1]; if (!src) return;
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
  question = question.trim(); if (!question || busy) return;
  busy = true; updateSend();
  addUser(question);
  const el = addAssistant(), md = el.querySelector(".md"), stage = el.querySelector(".stage");
  let answer = "", sources = [], raf = 0;
  const paint = (final) => { md.innerHTML = renderMd(answer); if (!final) { const last = md.lastElementChild || md; last.insertAdjacentHTML("beforeend", '<span class="caret"></span>'); } scrollDown(); };
  try {
    const res = await api("/chat/stream", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(currentConv ? { question, conversation_id: currentConv.id } : { question, document_ids: selected.size ? [...selected] : null, project_id: activeProject }),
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
          const fresh = !currentConv; currentConv = data; renderChatHead();
          if (fresh) { const now = new Date().toISOString(); convs = [{ ...data, created_at: now, updated_at: now }, ...convs.filter((c) => c.id !== data.id)]; renderConvs(); }
        }
        else if (ev === "sources") {
          sources = data; el._sources = sources;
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
  } finally { busy = false; updateSend(); scrollDown(); }
}

const q = $("question");
function updateSend() { $("send").disabled = busy || !q.value.trim(); }
q.addEventListener("input", () => { q.style.height = "auto"; q.style.height = Math.min(200, q.scrollHeight) + "px"; updateSend(); });
q.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("chatForm").requestSubmit(); } });

/* ================= Dictare vocală ================= */
// Înregistrăm în browser și trimitem la /speech/transcribe (Whisper detectează singur limba).
const mic = $("mic");
let rec = null, recStream = null, recChunks = [], recTimer = null;
if (!(navigator.mediaDevices && window.MediaRecorder)) mic.classList.add("hidden");
mic.onclick = () => (rec ? stopRec() : startRec());

async function startRec() {
  try { recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (_) { toast("Permite accesul la microfon din bara de adrese a browserului.", "err"); return; }
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
  rec = new MediaRecorder(recStream, type ? { mimeType: type } : undefined);
  recChunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
  rec.onstop = onRecStop;
  rec.start();
  const t0 = Date.now();
  mic.classList.add("rec"); mic.setAttribute("aria-label", "Oprește înregistrarea"); mic.title = "Apasă ca să oprești";
  $("micTime").textContent = "0:00";
  recTimer = setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    $("micTime").textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    if (s >= 90) stopRec();
  }, 250);
}
function stopRec() { if (rec && rec.state !== "inactive") rec.stop(); }

async function onRecStop() {
  clearInterval(recTimer);
  recStream.getTracks().forEach((t) => t.stop());
  const type = rec.mimeType || "audio/webm"; rec = null;
  mic.classList.remove("rec"); mic.classList.add("busy"); mic.disabled = true;
  try {
    const blob = new Blob(recChunks, { type });
    if (blob.size < 1500) throw new Error("Nu am auzit nimic. Apasă pe microfon, vorbește, apoi apasă din nou.");
    const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
    const fd = new FormData(); fd.append("audio", blob, "dictare." + ext);
    const out = await (await api("/speech/transcribe", { method: "POST", body: fd })).json();
    if (!out.text) throw new Error("Nu am înțeles. Încearcă din nou, mai aproape de microfon.");
    q.value = (q.value.trim() ? q.value.trimEnd() + " " : "") + out.text;
    q.dispatchEvent(new Event("input")); q.focus();
  } catch (e) { toast(e.message, "err"); }
  finally { mic.classList.remove("busy"); mic.disabled = false; mic.setAttribute("aria-label", "Dictează întrebarea"); mic.title = "Dictează întrebarea (română, engleză sau orice altă limbă)"; }
}
$("chatForm").onsubmit = (e) => { e.preventDefault(); const v = q.value; if (!v.trim() || busy) return; q.value = ""; q.style.height = "auto"; ask(v); };
$("newChat").onclick = () => openPicker("new");
$("newChatSide").onclick = () => openPicker("new");

function finishAnswer(el, answer, sources, question = "") {
  el._sources = sources;
  el.dataset.raw = answer;
  renderSources(el, sources, question);
  el.querySelector(".content").insertAdjacentHTML("beforeend", `<div class="msg-tools"><button class="icon-btn" data-copy title="Copiază" aria-label="Copiază răspunsul"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/></svg></button></div>`);
}

/* ================= Conversații salvate ================= */
function setSideTab(tab) {
  $("sideTabs").dataset.tab = tab;
  document.querySelectorAll("#sideTabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  $("panelChats").classList.toggle("hidden", tab !== "chats");
  $("panelDocs").classList.toggle("hidden", tab !== "docs");
}
$("sideTabs").addEventListener("click", (e) => { const b = e.target.closest("button[data-tab]"); if (b) setSideTab(b.dataset.tab); });

const docName = (id) => docsCache.find((d) => d.id === id)?.filename;
function docSummary(ids) {
  if (!ids || !ids.length) return { pdf: false, text: "Toate documentele" };
  const names = ids.map(docName).filter(Boolean);
  if (!names.length) return { pdf: true, text: "document șters" };
  return { pdf: true, text: names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}` };
}
async function loadConvs() {
  try { convs = await (await api("/conversations")).json(); } catch (_) { return; }
  renderConvs();
}
let showArchived = false;
let projects = [], activeProject = null;
try { activeProject = localStorage.getItem("project"); } catch (_) {}
const projectOf = (id) => projects.find((p) => p.id === id);
async function loadProjects() {
  try { projects = await (await api("/projects")).json(); } catch (_) { projects = []; }
  if (activeProject && !projectOf(activeProject)) setProject(null); else { renderProjBar(); renderConvs(); }
}
function setProject(id) { // which project the sidebar shows; null = every conversation
  activeProject = id || null;
  try { id ? localStorage.setItem("project", id) : localStorage.removeItem("project"); } catch (_) {}
  if (activeProject && currentConv?.project_id !== activeProject && !busy) { // entering a project starts a fresh chat on its PDFs
    currentConv = null; selected.clear(); projectDocs().forEach((d) => selected.add(d));
    renderDocs(); resetChat();
  }
  renderProjBar(); renderConvs(); renderChatHead();
}
function projectDocs(id = activeProject) { // the project's PDFs that are processed and still exist
  const p = projectOf(id); if (!p) return [];
  return p.document_ids.filter((d) => docsCache.some((x) => x.id === d && x.status === "completed"));
}
function renderProjBar() {
  const b = $("projSwitch"); if (!b) return;
  const p = projectOf(activeProject), n = p ? p.document_ids.length : 0;
  b.classList.toggle("on", !!p);
  b.innerHTML = `<span class="pj-ic">${IC(p ? '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>' : '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>')}</span>
    <span class="pj-tx"><small>${p ? "Proiect" : "Proiecte"}</small><b>${esc(p ? p.name : "Toate conversațiile")}</b></span>
    ${p ? `<span class="pj-n">${n ? n + " PDF" : "fără PDF"}</span>` : projects.length ? `<span class="pj-n">${projects.length}</span>` : ""}<i class="pj-arrow">⌄</i>`;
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
  const ready = docsCache.filter((d) => d.status === "completed");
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
    projects = projects.map((x) => (x.id === p.id ? p : x)).sort((a, b) => a.name.localeCompare(b.name, "ro"));
    if (p.id === activeProject && !currentConv && !busy) { selected.clear(); projectDocs().forEach((d) => selected.add(d)); renderDocs(); resetChat(); }
    renderProjBar(); renderConvs(); closeProjSettings(); toast(`Proiectul „${p.name}” a fost salvat.`);
  } catch (err) { toast(err.message, "err"); }
  finally { $("pmSave").disabled = false; }
};
$("pmDelete").onclick = async () => {
  const p = projectOf(pmId); if (!p) return;
  if (!confirm(`Ștergi proiectul „${p.name}”? Conversațiile lui rămân, doar ies din proiect.`)) return;
  try {
    await api("/projects/" + p.id, { method: "DELETE" });
    projects = projects.filter((x) => x.id !== p.id);
    convs = convs.map((c) => (c.project_id === p.id ? { ...c, project_id: null } : c));
    if (currentConv?.project_id === p.id) currentConv = { ...currentConv, project_id: null };
    closeProjSettings();
    if (activeProject === p.id) setProject(null); else { renderProjBar(); renderConvs(); }
    toast(`Proiectul „${p.name}” a fost șters.`);
  } catch (err) { toast(err.message, "err"); }
};
$("projGear").onclick = () => openProjSettings(activeProject);
async function createProject(name) {
  name = name.trim().slice(0, 80); if (!name) return null;
  try {
    const p = await (await api("/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) })).json();
    projects = [...projects, p].sort((a, b) => a.name.localeCompare(b.name, "ro"));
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
  const count = (id) => convs.filter((c) => !c.archived && (!id || c.project_id === id)).length;
  const tick = IC('<path d="M20 6L9 17l-5-5"/>');
  m.innerHTML = `<button type="button" role="menuitem" class="cm-item" data-proj="">${activeProject ? IC('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>') : tick}<span>Toate conversațiile</span><kbd>${count(null)}</kbd></button>`
    + (projects.length ? '<div class="cm-sep" role="separator"></div><div class="cm-head">Proiectele tale</div>' : "")
    + projects.map((p) => `<button type="button" role="menuitem" class="cm-item" data-proj="${esc(p.id)}">${p.id === activeProject ? tick : IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}<span>${esc(p.name)}</span><kbd>${count(p.id)}</kbd></button>`).join("")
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
  (m.querySelector(`[data-proj="${CSS.escape(activeProject || "")}"]`) || m.querySelector(".cm-item")).focus();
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
  return `<div class="conv ${currentConv?.id === c.id ? "active" : ""}${c.unread ? " unread" : ""}${c.archived ? " archived" : ""}" data-conv="${esc(c.id)}" role="button" tabindex="0" style="animation-delay:${Math.min(i, 12) * 25}ms">
      <div class="ct" title="${esc(c.title)}">${c.pinned ? '<svg class="pin" width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-label="Fixată"><path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z"/></svg>' : ""}${esc(c.title)}</div>
      <div class="cm">${sm.pdf ? '<span class="pd">PDF</span>' : "✦"}<span class="nm">${esc(sm.text)}</span><span>· ${timeAgo(c.updated_at)}</span></div>
      <button class="icon-btn" data-conv-menu title="Opțiuni" aria-label="Opțiuni pentru conversație" aria-haspopup="menu"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
    </div>`;
}
function renderConvs() {
  const box = $("convs"); if (!box) return;
  if (document.activeElement?.matches("#convs .title-edit")) return; // don't wipe a title being typed; it redraws when done
  const scope = convs.filter((c) => !activeProject || c.project_id === activeProject); // only the open project's conversations
  const live = scope.filter((c) => !c.archived);
  $("convBadge").textContent = live.length || "";
  const term = $("convSearch").value.trim().toLowerCase();
  const match = (c) => !term || c.title.toLowerCase().includes(term);
  const rank = (c) => (c.pinned ? 0 : c.section ? 1 : 2); // pinned first, then sections A-Z, then the rest newest first
  const list = live.filter(match).sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? a.section.localeCompare(b.section, "ro") : 0));
  const arch = scope.filter((c) => c.archived && match(c));
  if (!scope.length && activeProject) {
    box.innerHTML = `<div class="empty-convs"><div class="bub">${IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}</div>Nicio conversație în „${esc(projectOf(activeProject)?.name || "")}” încă.<br>Pune o întrebare și o salvez aici.</div>`;
    return;
  }
  if (!convs.length) {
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
    const open = showArchived || !!term;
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
  if (e.target.closest("[data-arch-toggle]")) { showArchived = !showArchived; renderConvs(); return; }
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
    convs = convs.filter((c) => c.id !== id);
    if (currentConv?.id === id) { currentConv = null; selected.clear(); renderDocs(); resetChat(); } else renderConvs();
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
function projectActions(c) { // the "Adaugă în proiect" submenu: your projects, a new one, or none
  const move = (p) => patchConv(c.id, { project_id: p ? p.id : "" }, p ? `Conversația e acum în proiectul „${p.name}”.` : "Conversația nu mai e într-un proiect.");
  return [
    { k: "back", label: "Înapoi", icon: IC('<path d="M15 18l-6-6 6-6"/>'), sub: () => convActions(c) },
    { sep: true },
    ...projects.map((p) => ({ k: "p:" + p.id, label: p.name, icon: IC(c.project_id === p.id ? '<path d="M20 6L9 17l-5-5"/>' : '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'), run: () => c.project_id !== p.id && move(p) })),
    { input: true, placeholder: projects.length ? "Sau un proiect nou…" : "Numele proiectului nou…", run: async (v) => { const p = await createProject(v); if (p) { renderProjBar(); move(p); } } },
    ...(c.project_id ? [{ sep: true }, { k: "noproj", label: "Scoate din proiect", icon: IC('<path d="M18 6L6 18M6 6l12 12"/>'), run: () => move(null) }] : []),
  ];
}
function sectionActions(c) { // the "Mută în secțiune" submenu: existing sections, a new one, or none
  const names = [...new Set(convs.map((x) => x.section).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ro"));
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
  closeConvMenu(); const c = convs.find((x) => x.id === id); if (!c) return;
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
  if (busy) return;
  try {
    const c = await (await api("/conversations/" + id)).json();
    currentConv = c;
    if (c.unread) { c.unread = false; patchConv(id, { unread: false }); } // opening it means you've read it
    selected.clear(); (c.document_ids || []).forEach((d) => { if (docName(d)) selected.add(d); });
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
  if (!docsCache.some((d) => d.status === "completed")) { head.innerHTML = ""; return; }
  const ids = currentConv ? currentConv.document_ids : (selected.size ? [...selected] : null);
  const chips = ids && ids.length
    ? ids.map((id) => `<span class="chip"><span class="pd">PDF</span><span title="${esc(docName(id) || "document șters")}">${esc(docName(id) || "document șters")}</span></span>`).join("")
    : '<span class="chip all"><span>✦ Toate documentele</span></span>';
  const proj = projectOf(currentConv ? currentConv.project_id : activeProject); // the project this chat belongs to
  const projChip = proj ? `<button class="ch-proj" id="chProj" type="button" title="Deschide proiectul „${esc(proj.name)}”">${IC('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>')}<span>${esc(proj.name)}</span></button><span class="ch-sep">/</span>` : "";
  head.innerHTML = `<div class="ch-title"><span class="ch-dot"></span>${projChip}<b class="${currentConv ? "ch-name" : ""}" ${currentConv ? 'id="convTitle" tabindex="0" role="button" title="Click ca să redenumești conversația"' : ""}>${esc(currentConv ? currentConv.title : "Conversație nouă")}</b>${currentConv ? '<span class="saved">✓ salvată</span><button class="ch-export" id="exportConv" type="button" title="Descarcă conversația ca fișier Markdown"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>Exportă</button>' : ""}</div>
    <div class="ch-docs"><span class="lbl">Vorbești cu</span>${chips}<button class="ch-change" id="changeDocs" type="button">schimbă</button></div>`;
  $("changeDocs").onclick = () => openPicker("change");
  if ($("exportConv")) $("exportConv").onclick = exportConv;
  if ($("chProj")) $("chProj").onclick = () => { setSideTab("chats"); if (activeProject !== proj.id) setProject(proj.id); };
  const t = $("convTitle");
  if (t) { t.onclick = () => editTitle(t, currentConv.id); t.onkeydown = (e) => { if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); editTitle(t, currentConv.id); } }; }
}
async function patchConv(id, body, done) { // saves a change to a conversation and shows it everywhere at once
  try {
    const c = await (await api("/conversations/" + id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    convs = convs.map((x) => (x.id === id ? { ...x, ...c } : x));
    if (currentConv?.id === id) currentConv = { ...currentConv, ...c };
    renderChatHead(); renderConvs(); if (done) toast(done);
    return c;
  } catch (err) { toast(err.message, "err"); }
}
function renameConv(id, title) {
  title = title.trim().slice(0, 200); const old = convs.find((c) => c.id === id);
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
  if (!currentConv) return;
  try {
    const c = await (await api("/conversations/" + currentConv.id)).json();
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
  if (!currentConv) return;
  try {
    const body = selected.size ? { document_ids: [...selected] } : { all_documents: true };
    currentConv = await (await api("/conversations/" + currentConv.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    convs = convs.map((c) => (c.id === currentConv.id ? currentConv : c));
    renderChatHead(); renderConvs();
  } catch (err) { toast(err.message, "err"); }
}

/* ---- alegerea PDF-urilor pentru o conversație ---- */
let pickMode = "new", picked = new Set();
function openPicker(mode) {
  if (busy) return;
  const ready = docsCache.filter((d) => d.status === "completed");
  if (!ready.length) { toast("Încarcă mai întâi un PDF și așteaptă să apară „gata”.", "err"); setSideTab("docs"); return; }
  pickMode = mode;
  picked = new Set(mode === "change" ? [...selected] : projectDocs().length ? projectDocs() : ready.length === 1 ? [ready[0].id] : []);
  $("pickTitle").innerHTML = mode === "new" ? "Despre ce <em>vorbim</em>?" : "Schimbă <em>documentele</em>";
  $("pickSub").textContent = mode === "new" ? "Alege PDF-ul (sau mai multe) pentru conversația nouă. Răspunsurile vor veni doar din ele." : "Alege în ce documente caut de acum înainte în această conversație.";
  $("pickGo").textContent = mode === "new" ? "Începe conversația" : "Salvează";
  renderPicker();
  $("picker").classList.remove("hidden");
  setTimeout(() => $("pickList").querySelector(".pick")?.focus(), 50);
}
function renderPicker() {
  const ready = docsCache.filter((d) => d.status === "completed");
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
  selected.clear(); picked.forEach((id) => selected.add(id));
  closePicker();
  if (pickMode === "new") { currentConv = null; renderDocs(); resetChat(); setSideTab("chats"); q.focus(); }
  else { renderDocs(); syncConvDocs(); }
};

/* ================= PDF în dreapta, cu fragmentul evidențiat ================= */
const viewer = { doc: null, name: "", page: 1, count: 1, chunk: null, srcPage: 1, quote: "", url: null, seq: 0 };
function showSource(card) {
  const src = card.closest(".msg")?._sources?.[+card.dataset.n - 1]; if (!src) return;
  document.querySelectorAll(".src.viewing").forEach((x) => x.classList.remove("viewing"));
  card.classList.add("viewing");
  openViewer(src);
}
async function openViewer(src) {
  if (!src?.document_id) return;
  Object.assign(viewer, { doc: src.document_id, name: src.filename, chunk: src.chunk_id, srcPage: src.page_number || 1, quote: src.text || "" });
  $("vName").textContent = src.filename;
  $("vName").title = src.filename;
  $("viewer").classList.remove("hidden"); $("workspace").classList.add("viewing");
  await showPage(viewer.srcPage);
}
async function showPage(n) {
  const my = ++viewer.seq, onSource = n === viewer.srcPage && viewer.chunk;
  $("vBody").classList.add("loading");
  try {
    const [hl, blob] = await Promise.all([
      api(`/documents/${viewer.doc}/pages/${n}/highlights` + (onSource ? `?chunk_id=${encodeURIComponent(viewer.chunk)}` : "")).then((r) => r.json()),
      api(`/documents/${viewer.doc}/pages/${n}/image`).then((r) => r.blob()),
    ]);
    if (my !== viewer.seq) return;
    if (viewer.url) URL.revokeObjectURL(viewer.url);
    viewer.url = URL.createObjectURL(blob); viewer.page = n; viewer.count = hl.page_count;
    $("vImg").src = viewer.url;
    $("vWrap").style.aspectRatio = `${hl.width} / ${hl.height}`;
    $("vHl").innerHTML = hl.rects.map((r, i) => `<i style="left:${r[0] * 100}%;top:${r[1] * 100}%;width:${(r[2] - r[0]) * 100}%;height:${(r[3] - r[1]) * 100}%;animation-delay:${150 + i * 70}ms"></i>`).join("");
    $("vPage").textContent = `${n} / ${hl.page_count}`;
    $("vPrev").disabled = n <= 1; $("vNext").disabled = n >= hl.page_count;
    $("vFoot").innerHTML = onSource ? `<b>Fragmentul citat${hl.rects.length ? "" : " · nu l-am putut localiza exact pe pagină"}</b>${esc(viewer.quote.slice(0, 320))}${viewer.quote.length > 320 ? "…" : ""}` : "";
    requestAnimationFrame(() => {
      const first = $("vHl").firstElementChild, body = $("vBody");
      body.scrollTo({ top: first ? Math.max(0, $("vWrap").offsetTop + first.offsetTop - 90) : 0, behavior: "smooth" });
    });
  } catch (err) { if (my === viewer.seq) toast(err.message, "err"); }
  finally { if (my === viewer.seq) $("vBody").classList.remove("loading"); }
}
function closeViewer() {
  $("viewer").classList.add("hidden"); $("workspace").classList.remove("viewing");
  document.querySelectorAll(".src.viewing").forEach((x) => x.classList.remove("viewing"));
  if (viewer.url) { URL.revokeObjectURL(viewer.url); viewer.url = null; }
  viewer.seq++;
}
$("vPrev").onclick = () => viewer.page > 1 && showPage(viewer.page - 1);
$("vNext").onclick = () => viewer.page < viewer.count && showPage(viewer.page + 1);
$("vClose").onclick = closeViewer;
$("vOpen").onclick = async () => {
  try {
    const blob = await (await api(`/documents/${viewer.doc}/file`)).blob();
    window.open(URL.createObjectURL(blob) + `#page=${viewer.page}`, "_blank", "noopener");
  } catch (err) { toast(err.message, "err"); }
};
document.addEventListener("keydown", (e) => { // shortcuts: Ctrl+K searches the conversations, / jumps to the question box
  if ($("app").classList.contains("hidden") || !$("study").classList.contains("hidden")) return;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setSideTab("chats"); $("convSearch").focus(); $("convSearch").select(); return; }
  if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest("input, textarea, [contenteditable]")) { e.preventDefault(); q.focus(); }
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("picker").classList.contains("hidden")) closePicker();
  else if (!$("viewer").classList.contains("hidden")) closeViewer();
});



/* ================= Mod studiu: teste salvate ================= */
const LEVELS = {
  usor: { name: "Ușor", em: "🌱", bars: 1, desc: "Fapte spuse direct în text, variante ușor de deosebit." },
  mediu: { name: "Mediu", em: "⚡", bars: 2, desc: "Înțelegere: cauze, scopuri, consecințe. Variante plauzibile." },
  greu: { name: "Greu", em: "🔥", bars: 3, desc: "Detalii exacte și deducții. Variante foarte apropiate." },
};
const COUNTS = [5, 10, 15, 20];
const T = { tests: [], cur: null, view: "setup", docs: new Set(), lvl: "mediu", cnt: 10, run: null, result: null, genSeq: 0, timer: null };
const srcLabel = (s) => s ? `${esc(s.filename)}${s.page_number ? " · pag. " + s.page_number : ""}` : "";
const scoreClass = (v) => v == null ? "new" : v >= 80 ? "good" : v >= 50 ? "mid" : "bad";
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
const qWord = (n) => n === 1 ? "întrebare" : "întrebări";
const TICK = '<span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>';
const ICON_TRASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>';

function openStudy() {
  if (busy) return;
  closeViewer();
  $("workspace").classList.add("hidden");
  $("study").classList.remove("hidden");
  $("openStudy").classList.add("hidden");
  if (location.hash !== "#studiu") window.history.pushState(null, "", "#studiu");
  if (T.view === "setup") resetSetup();
  renderStage();
  loadTests();
}
function closeStudy(silent = false) {
  stopTimer();
  $("study").classList.add("hidden");
  $("workspace").classList.remove("hidden");
  $("openStudy").classList.remove("hidden");
  if (location.hash === "#studiu") window.history.replaceState(null, "", location.pathname);
  if (!silent) $("question").focus();
}
window.addEventListener("popstate", () => {
  if ($("app").classList.contains("hidden")) return;
  if (location.hash === "#studiu") openStudy(); else closeStudy(true);
});
$("openStudy").onclick = () => openStudy();
$("studyBack").onclick = () => { if (leaveRunOk()) closeStudy(); };
$("newTestSide").onclick = () => { if (leaveRunOk()) newTest(); };

/* ---- lista de teste din stânga ---- */
async function loadTests() {
  try { T.tests = await (await api("/study/tests")).json(); } catch (_) { return; }
  if (T.view === "setup" && $("tKick")) updateSetup();
  renderTests();
}
function renderTests() {
  $("testCount").textContent = T.tests.length || "";
  if (!T.tests.length) {
    $("tests").innerHTML = `<div class="empty-convs"><div class="bub" style="border-radius:16px">📝</div>Niciun test încă.<br>Alege un PDF și generează primul test.</div>`;
    return;
  }
  let html = "", last = "";
  T.tests.forEach((t, i) => {
    const g = dayGroup(t.created_at);
    if (g !== last) { html += `<div class="conv-group">${g}</div>`; last = g; }
    const sm = docSummary(t.document_ids), sc = t.last_score;
    html += `<div class="conv test-item ${T.cur?.id === t.id ? "active" : ""}" data-test="${esc(t.id)}" role="button" tabindex="0" style="animation-delay:${Math.min(i, 12) * 25}ms">
      <div class="ct"><span>${esc(t.title)}</span><span class="lvl-tag lvl-${esc(t.difficulty)}">${LEVELS[t.difficulty]?.name || esc(t.difficulty)}</span></div>
      <div class="cm">${sm.pdf ? '<span class="pd">PDF</span>' : "✦"}<span class="nm">${esc(sm.text)}</span><span>· ${t.num_questions} ${qWord(t.num_questions)}</span></div>
      <span class="sc ${scoreClass(sc)}" title="${sc == null ? "Nerezolvat" : `Ultimul punctaj ${sc}/100 · cel mai bun ${t.best_score}/100 · ${t.attempts} încercări`}">${sc == null ? "NOU" : sc}</span>
      <button class="icon-btn danger" data-del-test title="Șterge testul" aria-label="Șterge testul">${ICON_TRASH}</button>
    </div>`;
  });
  $("tests").innerHTML = html;
}
$("tests").addEventListener("click", async (e) => {
  const item = e.target.closest("[data-test]"); if (!item) return;
  const id = item.dataset.test;
  if (e.target.closest("[data-del-test]")) {
    const t = T.tests.find((x) => x.id === id);
    if (!confirm(`Ștergi „${t?.title || "testul"}”? Întrebările și punctajele lui se pierd.`)) return;
    try {
      await api(`/study/tests/${id}`, { method: "DELETE" });
      T.tests = T.tests.filter((x) => x.id !== id);
      if (T.cur?.id === id) { T.cur = null; stopTimer(); T.view = "setup"; resetSetup(); renderStage(); }
      renderTests(); toast("Testul a fost șters.");
    } catch (err) { toast(err.message, "err"); }
    return;
  }
  if (T.cur?.id === id && T.view !== "setup" && T.view !== "gen") return;
  if (leaveRunOk()) openTest(id);
});
$("tests").addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-test]")) { e.preventDefault(); e.target.click(); }
});

function leaveRunOk() {
  const r = T.run;
  if (T.view !== "run" || !r || r.practice || !r.answers.some((a) => a !== null)) return true;
  return confirm("Ai un test în desfășurare. Renunți la el? Răspunsurile de până acum nu se salvează.");
}
async function openTest(id) {
  stopTimer();
  try {
    T.cur = await (await api(`/study/tests/${id}`)).json();
  } catch (err) { toast(err.message, "err"); return; }
  renderTests();
  const last = T.cur.history[T.cur.history.length - 1];
  if (last) showResult(last, null, false); else startRun();
}

/* ---- meniul de test nou ---- */
function readyDocs() { return docsCache.filter((d) => d.status === "completed"); }
function resetSetup() {
  const ready = readyDocs(), ids = new Set(ready.map((d) => d.id));
  T.docs = new Set([...selected].filter((id) => ids.has(id)));
  if (!T.docs.size && ready.length === 1) T.docs.add(ready[0].id);
}
function newTest() {
  stopTimer(); T.cur = null; T.run = null; T.view = "setup";
  resetSetup(); renderTests(); renderStage();
}
function nextTestNumber() { return Math.max(0, ...T.tests.map((t) => t.number)) + 1; }

function renderStage() {
  const body = $("stageBody");
  body.style.animation = "none"; void body.offsetWidth; body.style.animation = "";
  if (T.view === "setup") renderSetup();
  else if (T.view === "gen") renderGen();
  else if (T.view === "run") renderRun(true);
  else if (T.view === "result") renderResult();
  else if (T.view === "review") renderReview();
  $("studyStage").scrollTop = 0;
}

function renderSetup() {
  const ready = readyDocs();
  if (!ready.length) {
    $("stageBody").innerHTML = `<div class="study-empty glass"><div class="orb" style="width:74px;height:74px"></div>
      <h3 style="margin:0;font-size:20px">Încă nu ai documente procesate</h3>
      <p>Încarcă un PDF și așteaptă să apară „gata”. Apoi îți generez teste din el, cu punctaj din 100.</p>
      <button class="btn btn-primary" data-upload>Încarcă un PDF</button></div>`;
    return;
  }
  $("stageBody").innerHTML = `<div class="setup">
    <div class="setup-hero"><span class="kick" id="tKick">Test nou · Test ${nextTestNumber()}</span>
      <h2 class="stage-h2">Verifică-te din <em>documentele tale</em></h2>
      <p class="stage-p">Alege PDF-urile, nivelul și câte întrebări vrei. Corectez fiecare răspuns pe loc, iar la final primești un punctaj din 100.</p></div>
    <section class="setup-step glass"><div class="step-h"><span class="n">1</span><div><b>Din ce PDF-uri?</b><small id="tDocsSub"></small></div></div><div class="pick-grid" id="tDocs"></div></section>
    <section class="setup-step glass"><div class="step-h"><span class="n">2</span><div><b>Dificultate</b><small>Cât de grele să fie întrebările și variantele greșite</small></div></div>
      <div class="lvls" role="radiogroup" aria-label="Dificultate">${Object.entries(LEVELS).map(([k, l]) => `
        <button type="button" class="lvl-card" data-lvl="${k}" role="radio"><span class="em">${l.em}</span><b>${l.name}</b><small>${l.desc}</small>
          <span class="bars">${[1, 2, 3].map((n) => `<i class="${n <= l.bars ? "f" : ""}"></i>`).join("")}</span></button>`).join("")}</div></section>
    <section class="setup-step glass"><div class="step-h"><span class="n">3</span><div><b>Câte întrebări?</b><small>Cu cât sunt mai multe, cu atât acoperă mai mult din document</small></div></div>
      <div class="counts" role="radiogroup" aria-label="Număr de întrebări">${COUNTS.map((n) => `<button type="button" class="cnt" data-cnt="${n}" role="radio">${n}<small>~${Math.max(2, Math.round(n * 0.6))} min</small></button>`).join("")}</div></section>
    <div class="setup-go"><div class="sum" id="tSum"></div>
      <button class="btn btn-primary go-btn" id="genTest" type="button"><span class="sp">✦</span>Generează test</button></div>
  </div>`;
  updateSetup();
}
function updateSetup() {
  const ready = readyDocs();
  $("tDocs").innerHTML = (ready.length > 1 ? `<button type="button" class="pick ${T.docs.size ? "" : "on"}" data-tpick="*"><span class="pa"><svg width="17" height="17" viewBox="0 0 24 24" fill="#fff"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg></span><span class="pi"><b>Toate documentele</b><small>Întrebări din toate cele ${ready.length} PDF-uri</small></span>${TICK}</button>` : "")
    + ready.map((d) => `<button type="button" class="pick ${T.docs.has(d.id) ? "on" : ""}" data-tpick="${esc(d.id)}"><span class="pf"><b>PDF</b></span><span class="pi"><b title="${esc(d.filename)}">${esc(d.filename)}</b><small>${fmt(d.num_pages)} pagini</small></span>${TICK}</button>`).join("");
  $("tDocsSub").textContent = !T.docs.size ? (ready.length === 1 ? "Un singur document" : "Toate documentele") : `${T.docs.size} ${T.docs.size === 1 ? "document ales" : "documente alese"}`;
  document.querySelectorAll("[data-lvl]").forEach((b) => { b.classList.toggle("on", b.dataset.lvl === T.lvl); b.setAttribute("aria-checked", String(b.dataset.lvl === T.lvl)); });
  document.querySelectorAll("[data-cnt]").forEach((b) => { b.classList.toggle("on", +b.dataset.cnt === T.cnt); b.setAttribute("aria-checked", String(+b.dataset.cnt === T.cnt)); });
  const names = ready.filter((d) => T.docs.has(d.id)).map((d) => d.filename);
  const from = !T.docs.size ? (ready.length === 1 ? ready[0].filename : "toate documentele") : names.length === 1 ? names[0] : `${names.length} documente`;
  $("tKick").textContent = `Test nou · Test ${nextTestNumber()}`;
  $("tSum").innerHTML = `<b>Test ${nextTestNumber()}</b> · ${LEVELS[T.lvl].em} ${LEVELS[T.lvl].name} · <b>${T.cnt}</b> întrebări · din <b>${esc(from)}</b>`;
}

async function generateTest() {
  const seq = ++T.genSeq, body = { document_ids: T.docs.size ? [...T.docs] : null, difficulty: T.lvl, num_questions: T.cnt };
  T.view = "gen"; T.cur = null; renderTests(); renderStage();
  const steps = [...document.querySelectorAll(".gen-steps div")];
  let k = 0;
  const tick = setInterval(() => {
    if (k < steps.length - 1) { steps[k].className = "ok"; steps[++k].className = "on"; }
  }, 2600);
  try {
    const test = await (await api("/study/tests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    if (seq !== T.genSeq || T.view !== "gen") return;
    T.cur = test;
    if (test.num_questions < body.num_questions) toast(`Am găsit material doar pentru ${test.num_questions} ${qWord(test.num_questions)}.`);
    await loadTests();
    startRun();
  } catch (err) {
    if (seq !== T.genSeq) return;
    T.view = "setup"; renderStage(); toast(err.message, "err");
  } finally { clearInterval(tick); }
}
function renderGen() {
  $("stageBody").innerHTML = `<div class="gen glass"><div class="orb" style="width:84px;height:84px"></div>
    <span class="kick">Test ${nextTestNumber()} · ${LEVELS[T.lvl].name} · ${T.cnt} întrebări</span>
    <h3 style="margin-top:8px">Îți pregătesc testul…</h3>
    <div class="gen-steps"><div class="on"><i></i>Aleg fragmente din tot documentul</div><div><i></i>Scriu întrebările și variantele</div><div><i></i>Verific răspunsurile corecte</div><div><i></i>Amestec variantele</div></div></div>`;
}

/* ---- rezolvarea testului ---- */
function startRun(only = null) {
  const n = T.cur.questions.length;
  T.run = { order: only ? [...only] : [...Array(n).keys()], pos: 0, answers: Array(n).fill(null), picked: null, flipped: false, start: Date.now(), practice: !!only };
  T.view = "run"; renderTests(); renderStage();
  stopTimer();
  T.timer = setInterval(() => { const el = $("tTimer"); if (el) el.textContent = "⏱ " + mmss((Date.now() - T.run.start) / 1000); else stopTimer(); }, 1000);
}
function stopTimer() { clearInterval(T.timer); T.timer = null; }

function renderRun(enter = false) {
  const r = T.run, t = T.cur, qi = r.order[r.pos], q = t.questions[qi], answered = r.picked !== null;
  const ok = answered && r.picked === q.answer;
  const good = r.order.filter((i) => r.answers[i] !== null && r.answers[i] === t.questions[i].answer).length;
  $("stageBody").innerHTML = `
    <div class="run-top">
      <div><span class="kick">${esc(t.title)} · ${LEVELS[t.difficulty]?.name || ""}${r.practice ? " · exersezi greșelile" : ""}</span>
        <h2>Întrebarea ${r.pos + 1} <span>/ ${r.order.length}</span></h2></div>
      <span class="grow"></span>
      <div class="run-meta"><span class="chip ok">✓ ${good} corecte</span><span class="chip" id="tTimer">⏱ ${mmss((Date.now() - r.start) / 1000)}</span>
        <button class="btn btn-ghost sm" data-quit type="button">Renunță</button></div>
    </div>
    <div class="segs">${r.order.map((i, p) => `<i class="${r.answers[i] === null ? (p === r.pos ? "cur" : "") : r.answers[i] === t.questions[i].answer ? "r" : "w"}"></i>`).join("")}</div>
    <div class="card3d has-choices test-card ${r.flipped ? "flipped" : ""} ${answered ? (ok ? "ok" : "ko") : ""} ${enter ? "enter" : ""}" id="tCard">
      <div class="flip">
        <div class="face front"><div class="tag">Întrebarea ${r.pos + 1}</div><div class="q">${esc(q.question)}</div>
          <div class="choices">${q.options.map((o, i) => {
            const cls = !answered ? "" : i === q.answer ? "right" : i === r.picked ? "wrong" : "";
            return `<button type="button" class="opt choice ${cls}" data-tans="${i}" ${answered ? "disabled" : ""}><span class="l">${"ABCD"[i]}</span><span>${esc(o)}</span></button>`;
          }).join("")}</div>
          <div class="hint2">${answered ? '<button class="btn btn-ghost sm" data-tflip type="button">Vezi explicația ↻</button>' : "Alege varianta corectă"}</div></div>
        <div class="face back">${answered ? `<div class="tag">Întrebarea ${r.pos + 1}</div>
          <div class="verdict">${ok ? "Corect ✓" : "Greșit ✗"}</div>
          ${ok ? "" : `<div class="picked">Răspunsul corect: ${"ABCD"[q.answer]}. ${esc(q.options[q.answer])}</div>`}
          ${q.explanation ? `<div class="why">💡 ${esc(q.explanation)}</div>` : ""}
          ${q.source ? `<div class="src-pill">↳ ${srcLabel(q.source)}</div>` : ""}
          <div class="back-row"><button class="btn btn-white" data-tnext type="button">${r.pos + 1 < r.order.length ? "Următoarea întrebare →" : "Vezi punctajul →"}</button>
            <button class="btn btn-clear sm" data-tflip type="button">↻ Variantele</button></div>` : ""}</div>
      </div>
    </div>
    <div class="kbd-hint"><kbd>A</kbd>–<kbd>D</kbd> alege · <kbd>Enter</kbd> următoarea · <kbd>Spațiu</kbd> întoarce cardul</div>`;
}
function pickAnswer(i) {
  const r = T.run; if (!r || r.picked !== null) return;
  const qi = r.order[r.pos], ok = i === T.cur.questions[qi].answer;
  r.picked = i; r.answers[qi] = i; r.flipped = false;
  renderRun(false); if (ok) burst();
  // Cardul se întoarce singur și arată verdictul, răspunsul corect și explicația.
  const pos = r.pos;
  setTimeout(() => { if (T.run === r && r.pos === pos && T.view === "run") { r.flipped = true; $("tCard")?.classList.add("flipped"); } }, ok ? 850 : 1100);
}
function nextQuestion() {
  const r = T.run; if (!r || r.picked === null) return;
  if (r.pos + 1 < r.order.length) { r.pos++; r.picked = null; r.flipped = false; renderRun(true); return; }
  finishRun();
}
async function finishRun() {
  const r = T.run, t = T.cur, secs = (Date.now() - r.start) / 1000;
  stopTimer();
  if (r.practice) {
    const correct = r.order.filter((i) => r.answers[i] === t.questions[i].answer).length;
    showResult({ answers: r.answers, correct, total: r.order.length, score: Math.round(correct * 100 / r.order.length) }, secs, true);
    return;
  }
  try {
    const attempt = await (await api(`/study/tests/${t.id}/attempts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers: r.answers }) })).json();
    t.history.push(attempt);
    showResult(attempt, secs, false);
    loadTests();
  } catch (err) { toast(err.message, "err"); startTimerResume(); }
}
function startTimerResume() { T.view = "run"; renderRun(false); }
$("stageBody").addEventListener("click", (e) => { if (e.target.closest("[data-upload]")) { closeStudy(true); setSideTab("docs"); } }, true);

/* ---- rezultat și greșeli ---- */
function showResult(attempt, secs, practice) {
  const qs = T.cur.questions, order = practice ? T.run.order : [...qs.keys()];
  const wrong = order.filter((i) => attempt.answers[i] !== qs[i].answer);
  T.result = { attempt, secs, practice, order, wrong };
  T.view = "result"; renderStage();
  if (attempt.score >= 80) setTimeout(burst, 300);
}
function verdict(score) {
  if (score === 100) return ["Perfect! 🏆", "52,211,153"];
  if (score >= 80) return ["Excelent! 🎉", "52,211,153"];
  if (score >= 50) return ["Bine, mai ai puțin 💪", "251,191,36"];
  return ["Mai repetă materia 📚", "251,113,133"];
}
function renderResult() {
  const { attempt: a, secs, practice, order, wrong } = T.result, t = T.cur;
  const [title, rc] = verdict(a.score), C = 2 * Math.PI * 52;
  const hist = practice ? [] : t.history.slice(-8);
  $("stageBody").innerHTML = `
    <div class="res-hero glass" style="--rc:${rc}">
      <div class="score-ring"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" id="scoreArc" cx="60" cy="60" r="52" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
        <div class="num"><div><b id="scoreNum">0</b><small>din 100</small></div></div></div>
      <div class="res-txt"><span class="kick">${esc(t.title)} · ${LEVELS[t.difficulty]?.name || ""} · ${practice ? "exersare (nu se salvează)" : `încercarea ${t.history.length}`}</span>
        <h2>${title}</h2>
        <p>Ai răspuns corect la <b>${a.correct} din ${a.total}</b> ${qWord(a.total)}${secs ? ` în <b>${mmss(secs)}</b>` : ""}.${!practice && t.history.length > 1 ? ` Cel mai bun punctaj: <b>${Math.max(...t.history.map((h) => h.score))}</b>.` : ""}</p>
        <div class="res-actions">
          <button class="btn btn-primary" data-retake type="button">↻ Refă testul</button>
          ${wrong.length ? `<button class="btn btn-warn" data-review type="button">Vezi greșelile (${wrong.length})</button><button class="btn btn-ghost" data-practice type="button">Exersează doar greșelile</button>` : '<button class="btn btn-ok" type="button" disabled>Nicio greșeală ✓</button>'}
          <button class="btn btn-ghost" data-newtest type="button">+ Test nou</button>
        </div></div>
    </div>
    <div class="res-grid">
      <div class="res-card glass"><h3>Răspunsurile tale <span>apasă pe una</span></h3>
        <div class="dots">${order.map((i, p) => `<button type="button" class="${a.answers[i] === t.questions[i].answer ? "r" : "w"}" data-goq="${i}" style="animation-delay:${p * 30}ms" title="Întrebarea ${p + 1}">${p + 1}</button>`).join("")}</div></div>
      <div class="res-card glass"><h3>Istoric <span>${practice ? "" : `${t.history.length} ${t.history.length === 1 ? "încercare" : "încercări"}`}</span></h3>
        ${hist.length ? `<div class="hist">${hist.map((h, i) => `<div class="${i === hist.length - 1 ? "last" : ""}"><span>${h.score}</span><i style="height:${Math.max(4, h.score)}%;animation-delay:${i * 60}ms"></i><span>#${t.history.length - hist.length + i + 1}</span></div>`).join("")}</div>`
          : '<p style="color:var(--faint);font-size:13.5px;margin:0">Exersarea greșelilor nu intră în istoric. Refă testul întreg ca să-ți îmbunătățești punctajul.</p>'}</div>
    </div>`;
  requestAnimationFrame(() => {
    const arc = $("scoreArc"); if (arc) arc.style.strokeDashoffset = C - C * a.score / 100;
    countUp($("scoreNum"), a.score);
  });
}
function countUp(el, to) {
  if (!el) return;
  if (reduceMotion) { el.textContent = to; return; }
  const t0 = performance.now();
  const step = (now) => { const p = Math.min(1, (now - t0) / 1300); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function renderReview(focus = null) {
  const { attempt: a, wrong, order } = T.result, t = T.cur;
  const list = focus != null ? [focus] : wrong;
  $("stageBody").innerHTML = `
    <div class="run-top"><div><span class="kick">${esc(t.title)} · ${focus != null ? "o întrebare" : "greșeli"}</span>
      <h2>${focus != null ? `Întrebarea ${order.indexOf(focus) + 1}` : `Întrebările greșite <span>${wrong.length} din ${order.length}</span>`}</h2></div><span class="grow"></span>
      <div class="run-meta"><button class="btn btn-ghost sm" data-back-result type="button">← Rezultat</button>${wrong.length ? '<button class="btn btn-ghost sm" data-practice type="button">Exersează greșelile</button>' : ""}<button class="btn btn-primary sm" data-retake type="button">↻ Refă testul</button></div></div>
    ${list.length ? list.map((i, k) => {
      const q = t.questions[i], mine = a.answers[i], ok = mine === q.answer;
      return `<article class="rev glass" style="animation-delay:${k * 50}ms"><div class="rq"><span class="n" style="${ok ? "color:#6ee7b7;background:rgba(52,211,153,.12);border-color:rgba(52,211,153,.4)" : ""}">${order.indexOf(i) + 1}</span><span>${esc(q.question)}</span></div>
        <div class="ropts">${q.options.map((o, j) => `<div class="opt ${j === q.answer ? "right" : j === mine ? "wrong" : "dim"}"><span class="l">${"ABCD"[j]}</span><span>${esc(o)}</span>${j === q.answer ? "<em>corect</em>" : j === mine ? "<em>ales de tine</em>" : ""}</div>`).join("")}</div>
        ${mine == null ? '<div class="explain" style="background:rgba(251,191,36,.08);color:#fde68a">Nu ai răspuns la această întrebare.</div>' : ""}
        ${q.explanation ? `<div class="explain">💡 ${esc(q.explanation)}</div>` : ""}
        ${q.source ? `<div class="src-pill">↳ ${srcLabel(q.source)}</div>` : ""}</article>`;
    }).join("") : '<div class="all-good glass"><div class="big">🏆</div><h3>Nicio greșeală!</h3><p style="color:var(--muted)">Ai răspuns corect la toate întrebările.</p></div>'}`;
}

/* ---- evenimente în zona principală ---- */
$("stageBody").addEventListener("click", (e) => {
  const tp = e.target.closest("[data-tpick]");
  if (tp) { const id = tp.dataset.tpick; if (id === "*") T.docs.clear(); else T.docs.has(id) ? T.docs.delete(id) : T.docs.add(id); updateSetup(); $("tDocs").querySelector(`[data-tpick="${CSS.escape(id)}"]`)?.focus(); return; }
  const lv = e.target.closest("[data-lvl]"); if (lv) { T.lvl = lv.dataset.lvl; updateSetup(); return; }
  const cn = e.target.closest("[data-cnt]"); if (cn) { T.cnt = +cn.dataset.cnt; updateSetup(); return; }
  if (e.target.closest("#genTest")) { generateTest(); return; }
  const an = e.target.closest("[data-tans]"); if (an) { pickAnswer(+an.dataset.tans); return; }
  if (e.target.closest("[data-tnext]")) { nextQuestion(); return; }
  if (e.target.closest("[data-tflip]")) { T.run.flipped = !T.run.flipped; $("tCard").classList.toggle("flipped", T.run.flipped); $("tCard").classList.remove("enter"); return; }
  if (e.target.closest("[data-quit]")) { if (leaveRunOk()) { stopTimer(); const last = T.cur.history[T.cur.history.length - 1]; if (last) showResult(last, null, false); else newTest(); } return; }
  if (e.target.closest("[data-retake]")) { startRun(); return; }
  if (e.target.closest("[data-practice]")) { startRun(T.result.wrong); return; }
  if (e.target.closest("[data-review]")) { T.view = "review"; renderStage(); return; }
  if (e.target.closest("[data-back-result]")) { T.view = "result"; renderStage(); return; }
  const gq = e.target.closest("[data-goq]"); if (gq) { T.view = "review"; renderReview(+gq.dataset.goq); $("studyStage").scrollTop = 0; return; }
  if (e.target.closest("[data-newtest]")) { newTest(); }
});
document.addEventListener("keydown", (e) => {
  if ($("study").classList.contains("hidden") || T.view !== "run" || !T.run) return;
  if (e.target.closest("input, textarea") || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = "abcd".indexOf(e.key.toLowerCase());
  if (k >= 0 && e.key.length === 1) { pickAnswer(k); return; }
  if (e.key === "Enter" && T.run.picked !== null) { e.preventDefault(); nextQuestion(); }
  else if (e.key === " " && T.run.picked !== null) { e.preventDefault(); $("tCard")?.querySelector("[data-tflip]")?.click(); }
});

function burst() {
  const box = $("confetti"); if (!box || reduceMotion) return;
  const colors = ["#8b5cf6", "#22d3ee", "#f472b6", "#fbbf24", "#34d399"];
  box.innerHTML = Array.from({ length: 26 }, (_, i) => `<i style="left:${3 + i * 3.7}%;background:${colors[i % 5]};animation-delay:${(i % 6) * 40}ms"></i>`).join("");
  clearTimeout(burst.t); burst.t = setTimeout(() => { box.innerHTML = ""; }, 1800);
}

document.addEventListener("click", (e) => { if (e.target.closest("[data-upload]")) { e.preventDefault(); $("file").click(); } });

/* ================= Boot ================= */
if (token) showApp().catch((e) => { console.error("Pornirea aplicației a eșuat:", e); logout(); });
else runDemo();

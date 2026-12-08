// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// Study mode: tests generated from your PDFs, answered one card at a time and scored out of 100. Tests and attempts are saved.
import { $, esc, fmt, dayGroup, reduceMotion, tgt, toast } from "./util";
import { apiJson, api, sendJson } from "./api";
import { state } from "./state";
import { readyDocs, docSummary } from "./docs";
import { closeViewer } from "./viewer";
import { setSideTab } from "./sidebar";
import type { Attempt, Difficulty, StudySource, TestDetail, TestSummary } from "./types";

interface Level { name: string; em: string; bars: number; desc: string }
const LEVELS: Record<Difficulty, Level> = {
  usor: { name: "Ușor", em: "🌱", bars: 1, desc: "Fapte spuse direct în text, variante ușor de deosebit." },
  mediu: { name: "Mediu", em: "⚡", bars: 2, desc: "Înțelegere: cauze, scopuri, consecințe. Variante plauzibile." },
  greu: { name: "Greu", em: "🔥", bars: 3, desc: "Detalii exacte și deducții. Variante foarte apropiate." },
};
const levelName = (d: string): string => LEVELS[d as Difficulty]?.name ?? "";
const COUNTS = [5, 10, 15, 20];

/** A test being answered. `order` holds the question indexes asked; practice runs ask only the wrong ones and aren't saved. */
interface Run { order: number[]; pos: number; answers: (number | null)[]; picked: number | null; flipped: boolean; start: number; practice: boolean; saving?: boolean }
type Score = Pick<Attempt, "answers" | "correct" | "total" | "score">;
interface Result { attempt: Score; secs: number | null; practice: boolean; order: number[]; wrong: number[] }
type View = "setup" | "gen" | "run" | "result" | "review";

const T = {
  tests: [] as TestSummary[],
  cur: null as TestDetail | null,
  view: "setup" as View,
  docs: new Set<string>(), // the PDFs picked for a new test; empty = all
  lvl: "mediu" as Difficulty,
  cnt: 10,
  run: null as Run | null,
  result: null as Result | null,
  genSeq: 0, // so a test that finishes generating after you moved on is ignored
  timer: undefined as ReturnType<typeof setInterval> | undefined,
};

const srcLabel = (s: StudySource | null | undefined): string => s ? `${esc(s.filename)}${s.page_number ? " · pag. " + s.page_number : ""}` : "";
const scoreClass = (v: number | null): string => v == null ? "new" : v >= 80 ? "good" : v >= 50 ? "mid" : "bad";
const mmss = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
const qWord = (n: number): string => n === 1 ? "întrebare" : "întrebări";
const TICK = '<span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>';
const ICON_TRASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>';
const stage = () => $("stageBody");

export function openStudy(): void {
  if (state.busy) return;
  closeViewer();
  $("workspace").classList.add("hidden");
  $("study").classList.remove("hidden");
  $("openStudy").classList.add("hidden");
  if (location.hash !== "#studiu") window.history.pushState(null, "", "#studiu");
  if (T.view === "setup") resetSetup();
  renderStage();
  void loadTests();
}

export function closeStudy(silent = false): void {
  stopTimer();
  $("study").classList.add("hidden");
  $("workspace").classList.remove("hidden");
  $("openStudy").classList.remove("hidden");
  if (location.hash === "#studiu") window.history.replaceState(null, "", location.pathname);
  if (!silent) $("question").focus();
}

export const studyOpen = (): boolean => !$("study").classList.contains("hidden");

/** Forgets everything on logout. */
export function resetStudy(): void {
  closeStudy(true);
  Object.assign(T, { tests: [], cur: null, run: null, result: null, view: "setup" });
}

/* ---- the list of tests on the left ---- */
async function loadTests(): Promise<void> {
  try { T.tests = await apiJson<TestSummary[]>("/study/tests"); } catch { return; }
  if (T.view === "setup" && document.getElementById("tKick")) updateSetup();
  renderTests();
}

function renderTests(): void {
  $("testCount").textContent = T.tests.length ? String(T.tests.length) : "";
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
      <div class="ct"><span>${esc(t.title)}</span><span class="lvl-tag lvl-${esc(t.difficulty)}">${levelName(t.difficulty) || esc(t.difficulty)}</span></div>
      <div class="cm">${sm.pdf ? '<span class="pd">PDF</span>' : "✦"}<span class="nm">${esc(sm.text)}</span><span>· ${t.num_questions} ${qWord(t.num_questions)}</span></div>
      <span class="sc ${scoreClass(sc)}" title="${sc == null ? "Nerezolvat" : `Ultimul punctaj ${sc}/100 · cel mai bun ${t.best_score}/100 · ${t.attempts} încercări`}">${sc == null ? "NOU" : sc}</span>
      <button class="icon-btn danger" data-del-test title="Șterge testul" aria-label="Șterge testul">${ICON_TRASH}</button>
    </div>`;
  });
  $("tests").innerHTML = html;
}

async function deleteTest(id: string): Promise<void> {
  const t = T.tests.find((x) => x.id === id);
  if (!confirm(`Ștergi „${t?.title || "testul"}”? Întrebările și punctajele lui se pierd.`)) return;
  try {
    await api(`/study/tests/${id}`, { method: "DELETE" });
    T.tests = T.tests.filter((x) => x.id !== id);
    if (T.cur?.id === id) { T.cur = null; stopTimer(); T.view = "setup"; resetSetup(); renderStage(); }
    renderTests(); toast("Testul a fost șters.");
  } catch (err) { toast((err as Error).message, "err"); }
}

/** Asks before throwing away a saved test that is half answered. */
function leaveRunOk(): boolean {
  const r = T.run;
  if (T.view !== "run" || !r || r.practice || !r.answers.some((a) => a !== null)) return true;
  return confirm("Ai un test în desfășurare. Renunți la el? Răspunsurile de până acum nu se salvează.");
}

/** Opens a saved test on its last result, or starts it if it was never answered. */
async function openTest(id: string): Promise<void> {
  stopTimer();
  try { T.cur = await apiJson<TestDetail>(`/study/tests/${id}`); } catch (err) { toast((err as Error).message, "err"); return; }
  renderTests();
  showLastResultOr(startRun);
}

function showLastResultOr(otherwise: () => void): void {
  const last = T.cur?.history[T.cur.history.length - 1];
  if (last) showResult(last, null, false); else otherwise();
}

/* ---- a new test ---- */
function resetSetup(): void {
  const ready = readyDocs(), ids = new Set(ready.map((d) => d.id));
  T.docs = new Set([...state.selected].filter((id) => ids.has(id))); // start from the PDFs picked in the chat
  if (!T.docs.size && ready.length === 1) T.docs.add(ready[0].id);
}
function newTest(): void {
  stopTimer(); T.cur = null; T.run = null; T.view = "setup";
  resetSetup(); renderTests(); renderStage();
}
const nextTestNumber = (): number => Math.max(0, ...T.tests.map((t) => t.number)) + 1;

function renderStage(): void {
  const body = stage();
  body.style.animation = "none"; void body.offsetWidth; body.style.animation = ""; // replay the entrance animation
  if (T.view === "setup") renderSetup();
  else if (T.view === "gen") renderGen();
  else if (T.view === "run") renderRun(true);
  else if (T.view === "result") renderResult();
  else renderReview();
  $("studyStage").scrollTop = 0;
}

function renderSetup(): void {
  if (!readyDocs().length) {
    stage().innerHTML = `<div class="study-empty glass"><div class="orb" style="width:74px;height:74px"></div>
      <h3 style="margin:0;font-size:20px">Încă nu ai documente procesate</h3>
      <p>Încarcă un PDF și așteaptă să apară „gata”. Apoi îți generez teste din el, cu punctaj din 100.</p>
      <button class="btn btn-primary" data-upload>Încarcă un PDF</button></div>`;
    return;
  }
  stage().innerHTML = `<div class="setup">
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

/** Redraws the choices of the new-test form without rebuilding it, so focus stays put. */
function updateSetup(): void {
  const ready = readyDocs();
  $("tDocs").innerHTML = (ready.length > 1 ? `<button type="button" class="pick ${T.docs.size ? "" : "on"}" data-tpick="*"><span class="pa"><svg width="17" height="17" viewBox="0 0 24 24" fill="#fff"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg></span><span class="pi"><b>Toate documentele</b><small>Întrebări din toate cele ${ready.length} PDF-uri</small></span>${TICK}</button>` : "")
    + ready.map((d) => `<button type="button" class="pick ${T.docs.has(d.id) ? "on" : ""}" data-tpick="${esc(d.id)}"><span class="pf"><b>PDF</b></span><span class="pi"><b title="${esc(d.filename)}">${esc(d.filename)}</b><small>${fmt(d.num_pages)} pagini</small></span>${TICK}</button>`).join("");
  $("tDocsSub").textContent = !T.docs.size ? (ready.length === 1 ? "Un singur document" : "Toate documentele") : `${T.docs.size} ${T.docs.size === 1 ? "document ales" : "documente alese"}`;
  document.querySelectorAll<HTMLElement>("[data-lvl]").forEach((b) => { b.classList.toggle("on", b.dataset.lvl === T.lvl); b.setAttribute("aria-checked", String(b.dataset.lvl === T.lvl)); });
  document.querySelectorAll<HTMLElement>("[data-cnt]").forEach((b) => { b.classList.toggle("on", +(b.dataset.cnt ?? 0) === T.cnt); b.setAttribute("aria-checked", String(+(b.dataset.cnt ?? 0) === T.cnt)); });
  const names = ready.filter((d) => T.docs.has(d.id)).map((d) => d.filename);
  const from = !T.docs.size ? (ready.length === 1 ? ready[0].filename : "toate documentele") : names.length === 1 ? names[0] : `${names.length} documente`;
  $("tKick").textContent = `Test nou · Test ${nextTestNumber()}`;
  $("tSum").innerHTML = `<b>Test ${nextTestNumber()}</b> · ${LEVELS[T.lvl].em} ${LEVELS[T.lvl].name} · <b>${T.cnt}</b> întrebări · din <b>${esc(from)}</b>`;
}

async function generateTest(): Promise<void> {
  const seq = ++T.genSeq, body = { document_ids: T.docs.size ? [...T.docs] : null, difficulty: T.lvl, num_questions: T.cnt };
  T.view = "gen"; T.cur = null; renderTests(); renderStage();
  const steps = [...document.querySelectorAll(".gen-steps div")];
  let k = 0;
  const tick = setInterval(() => { // the steps light up one by one while the model works
    if (k < steps.length - 1) { steps[k].className = "ok"; steps[++k].className = "on"; }
  }, 2600);
  try {
    const test = await apiJson<TestDetail>("/study/tests", sendJson("POST", body));
    if (seq !== T.genSeq || T.view !== "gen") return;
    T.cur = test;
    if (test.num_questions < body.num_questions) toast(`Am găsit material doar pentru ${test.num_questions} ${qWord(test.num_questions)}.`);
    await loadTests();
    startRun();
  } catch (err) {
    if (seq !== T.genSeq) return;
    T.view = "setup"; renderStage(); toast((err as Error).message, "err");
  } finally { clearInterval(tick); }
}

function renderGen(): void {
  stage().innerHTML = `<div class="gen glass"><div class="orb" style="width:84px;height:84px"></div>
    <span class="kick">Test ${nextTestNumber()} · ${LEVELS[T.lvl].name} · ${T.cnt} întrebări</span>
    <h3 style="margin-top:8px">Îți pregătesc testul…</h3>
    <div class="gen-steps"><div class="on"><i></i>Aleg fragmente din tot documentul</div><div><i></i>Scriu întrebările și variantele</div><div><i></i>Verific răspunsurile corecte</div><div><i></i>Amestec variantele</div></div></div>`;
}

/* ---- answering ---- */
/** Starts the current test: every question, or only `only` (practising the wrong ones). */
function startRun(only: number[] | null = null): void {
  if (!T.cur) return;
  const n = T.cur.questions.length;
  const run: Run = { order: only ? [...only] : [...Array(n).keys()], pos: 0, answers: Array<number | null>(n).fill(null), picked: null, flipped: false, start: Date.now(), practice: !!only };
  T.run = run; T.view = "run"; renderTests(); renderStage();
  stopTimer();
  T.timer = setInterval(() => { const el = document.getElementById("tTimer"); if (el) el.textContent = "⏱ " + mmss((Date.now() - run.start) / 1000); else stopTimer(); }, 1000);
}
function stopTimer(): void { clearInterval(T.timer); T.timer = undefined; }

function renderRun(enter = false): void {
  const r = T.run, t = T.cur; if (!r || !t) return;
  const qi = r.order[r.pos], q = t.questions[qi], answered = r.picked !== null;
  const ok = answered && r.picked === q.answer;
  const good = r.order.filter((i) => r.answers[i] !== null && r.answers[i] === t.questions[i].answer).length;
  stage().innerHTML = `
    <div class="run-top">
      <div><span class="kick">${esc(t.title)} · ${levelName(t.difficulty)}${r.practice ? " · exersezi greșelile" : ""}</span>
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

function pickAnswer(i: number): void {
  const r = T.run, t = T.cur; if (!r || !t || r.picked !== null) return;
  const qi = r.order[r.pos], ok = i === t.questions[qi].answer;
  r.picked = i; r.answers[qi] = i; r.flipped = false;
  renderRun(false); if (ok) burst();
  // The card turns over by itself and shows the verdict, the right answer and the explanation.
  const pos = r.pos;
  setTimeout(() => { if (T.run === r && r.pos === pos && T.view === "run") { r.flipped = true; document.getElementById("tCard")?.classList.add("flipped"); } }, ok ? 850 : 1100);
}

function nextQuestion(): void {
  const r = T.run; if (!r || r.picked === null) return;
  if (r.pos + 1 < r.order.length) { r.pos++; r.picked = null; r.flipped = false; renderRun(true); return; }
  void finishRun();
}

async function finishRun(): Promise<void> {
  const r = T.run, t = T.cur; if (!r || !t || r.saving) return; // a second Enter while saving would save the attempt twice
  const secs = (Date.now() - r.start) / 1000;
  stopTimer();
  if (r.practice) { // practice is scored here and not saved
    const correct = r.order.filter((i) => r.answers[i] === t.questions[i].answer).length;
    showResult({ answers: r.answers, correct, total: r.order.length, score: Math.round(correct * 100 / r.order.length) }, secs, true);
    return;
  }
  r.saving = true;
  try {
    const attempt = await apiJson<Attempt>(`/study/tests/${t.id}/attempts`, sendJson("POST", { answers: r.answers }));
    t.history.push(attempt);
    showResult(attempt, secs, false);
    void loadTests();
  } catch (err) { r.saving = false; toast((err as Error).message, "err"); T.view = "run"; renderRun(false); }
}

/* ---- result and mistakes ---- */
function showResult(attempt: Score, secs: number | null, practice: boolean): void {
  const qs = T.cur?.questions ?? [], order = practice && T.run ? T.run.order : [...qs.keys()];
  const wrong = order.filter((i) => attempt.answers[i] !== qs[i].answer);
  T.result = { attempt, secs, practice, order, wrong };
  T.view = "result"; renderStage();
  if (attempt.score >= 80) setTimeout(burst, 300);
}

function verdict(score: number): [string, string] {
  if (score === 100) return ["Perfect! 🏆", "52,211,153"];
  if (score >= 80) return ["Excelent! 🎉", "52,211,153"];
  if (score >= 50) return ["Bine, mai ai puțin 💪", "251,191,36"];
  return ["Mai repetă materia 📚", "251,113,133"];
}

function renderResult(): void {
  const res = T.result, t = T.cur; if (!res || !t) return;
  const { attempt: a, secs, practice, order, wrong } = res;
  const [title, rc] = verdict(a.score), C = 2 * Math.PI * 52;
  const hist = practice ? [] : t.history.slice(-8);
  stage().innerHTML = `
    <div class="res-hero glass" style="--rc:${rc}">
      <div class="score-ring"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" id="scoreArc" cx="60" cy="60" r="52" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
        <div class="num"><div><b id="scoreNum">0</b><small>din 100</small></div></div></div>
      <div class="res-txt"><span class="kick">${esc(t.title)} · ${levelName(t.difficulty)} · ${practice ? "exersare (nu se salvează)" : `încercarea ${t.history.length}`}</span>
        <h2>${title}</h2>
        <p>Ai răspuns corect la <b>${a.correct} din ${a.total}</b> ${qWord(a.total)}${secs ? ` în <b>${mmss(secs)}</b>` : ""}.${!practice && t.history.length > 1 ? ` Cel mai bun punctaj: <b>${Math.max(...t.history.map((h) => h.score))}</b>.` : ""}</p>
        <div class="res-actions">
          <button class="btn btn-primary" data-retake type="button">↻ Refă testul</button>
          ${wrong.length ? `<button class="btn btn-warn" data-review type="button">Vezi greșelile (${wrong.length})</button><button class="btn btn-ghost" data-practice type="button">Exersează doar greșelile</button>` : '<button class="btn btn-ok" type="button" disabled>Nicio greșeală ✓</button>'}
          ${practice ? "" : '<button class="btn btn-ghost" data-report type="button">⬇ Raport PDF</button>'}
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
  requestAnimationFrame(() => { // the ring fills and the number counts up to the score
    const arc = document.getElementById("scoreArc"); if (arc) arc.style.strokeDashoffset = String(C - C * a.score / 100);
    countUp(document.getElementById("scoreNum"), a.score);
  });
}

function countUp(el: HTMLElement | null, to: number): void {
  if (!el) return;
  if (reduceMotion) { el.textContent = String(to); return; }
  const t0 = performance.now();
  const step = (now: number) => { const p = Math.min(1, (now - t0) / 1300); el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/** The wrong answers, or just question `focus`, with the right option, the explanation and the page it came from. */
function renderReview(focus: number | null = null): void {
  const res = T.result, t = T.cur; if (!res || !t) return;
  const { attempt: a, wrong, order } = res;
  const list = focus != null ? [focus] : wrong;
  stage().innerHTML = `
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

let burstTimer: ReturnType<typeof setTimeout> | undefined;
/** A little confetti for a right answer or a good score. */
function burst(): void {
  const box = document.getElementById("confetti"); if (!box || reduceMotion) return;
  const colors = ["#8b5cf6", "#22d3ee", "#f472b6", "#fbbf24", "#34d399"];
  box.innerHTML = Array.from({ length: 26 }, (_, i) => `<i style="left:${3 + i * 3.7}%;background:${colors[i % 5]};animation-delay:${(i % 6) * 40}ms"></i>`).join("");
  clearTimeout(burstTimer); burstTimer = setTimeout(() => { box.innerHTML = ""; }, 1800);
}

/** Clicks inside the study area; every button says what it does with a data- attribute. */
function onStageClick(e: MouseEvent): void {
  const el = tgt(e), at = (sel: string) => el.closest<HTMLElement>(sel);
  const tp = at("[data-tpick]");
  if (tp) {
    const id = tp.dataset.tpick ?? "";
    if (id === "*") T.docs.clear(); else if (T.docs.has(id)) T.docs.delete(id); else T.docs.add(id);
    updateSetup(); $("tDocs").querySelector<HTMLElement>(`[data-tpick="${CSS.escape(id)}"]`)?.focus(); return;
  }
  const lv = at("[data-lvl]"); if (lv) { T.lvl = lv.dataset.lvl as Difficulty; updateSetup(); return; }
  const cn = at("[data-cnt]"); if (cn) { T.cnt = +(cn.dataset.cnt ?? 10); updateSetup(); return; }
  if (at("#genTest")) { void generateTest(); return; }
  const an = at("[data-tans]"); if (an) { pickAnswer(+(an.dataset.tans ?? 0)); return; }
  if (at("[data-tnext]")) { nextQuestion(); return; }
  if (at("[data-tflip]") && T.run) { T.run.flipped = !T.run.flipped; const card = $("tCard"); card.classList.toggle("flipped", T.run.flipped); card.classList.remove("enter"); return; }
  if (at("[data-quit]")) { if (leaveRunOk()) { stopTimer(); showLastResultOr(newTest); } return; }
  if (at("[data-retake]")) { startRun(); return; }
  if (at("[data-practice]") && T.result) { startRun(T.result.wrong); return; }
  if (at("[data-review]")) { T.view = "review"; renderStage(); return; }
  if (at("[data-back-result]")) { T.view = "result"; renderStage(); return; }
  const gq = at("[data-goq]"); if (gq) { T.view = "review"; renderReview(+(gq.dataset.goq ?? 0)); $("studyStage").scrollTop = 0; return; }
  const rep = at("[data-report]"); if (rep) { void downloadReport(rep as HTMLButtonElement); return; }
  if (at("[data-newtest]")) newTest();
}

/** The test as a PDF (questions, right answers, explanations, score history), made by the Java reports service. */
async function downloadReport(btn: HTMLButtonElement): Promise<void> {
  const t = T.cur; if (!t || btn.disabled) return;
  const label = btn.textContent; btn.disabled = true; btn.textContent = "Se generează…";
  try {
    const blob = await (await api(`/study/tests/${t.id}/report`))!.blob();
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `raport-${t.title.toLowerCase().replace(/[^\w-]+/g, "-")}.pdf`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("Raportul PDF a fost descărcat.");
  } catch (err) { toast((err as Error).message, "err"); }
  finally { btn.disabled = false; btn.textContent = label; }
}

export function initStudy(): void {
  window.addEventListener("popstate", () => { // the back button leaves study mode, forward reopens it
    if ($("app").classList.contains("hidden")) return;
    if (location.hash === "#studiu") openStudy(); else closeStudy(true);
  });
  $("openStudy").onclick = () => openStudy();
  $("studyBack").onclick = () => { if (leaveRunOk()) closeStudy(); };
  $("newTestSide").onclick = () => { if (leaveRunOk()) newTest(); };

  $("tests").addEventListener("click", (e) => {
    const item = tgt(e).closest<HTMLElement>("[data-test]"); if (!item) return;
    const id = item.dataset.test ?? "";
    if (tgt(e).closest("[data-del-test]")) { void deleteTest(id); return; }
    if (T.cur?.id === id && T.view !== "setup" && T.view !== "gen") return; // already open
    if (leaveRunOk()) void openTest(id);
  });
  $("tests").addEventListener("keydown", (e) => {
    const el = tgt(e);
    if ((e.key === "Enter" || e.key === " ") && el.matches("[data-test]")) { e.preventDefault(); el.click(); }
  });

  // "Încarcă un PDF" in an empty study area goes back to the Documente panel (the file dialog opens too)
  stage().addEventListener("click", (e) => { if (tgt(e).closest("[data-upload]")) { closeStudy(true); setSideTab("docs"); } }, true);
  stage().addEventListener("click", onStageClick);

  document.addEventListener("keydown", (e) => { // A–D answers, Enter goes on, Space turns the card
    const r = T.run;
    if (!studyOpen() || T.view !== "run" || !r) return;
    if (tgt(e).closest("input, textarea") || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = "abcd".indexOf(e.key.toLowerCase());
    if (k >= 0 && e.key.length === 1) { pickAnswer(k); return; }
    if (e.key === "Enter" && r.picked !== null) { e.preventDefault(); nextQuestion(); }
    else if (e.key === " " && r.picked !== null) { e.preventDefault(); document.getElementById("tCard")?.querySelector<HTMLElement>("[data-tflip]")?.click(); }
  });
}

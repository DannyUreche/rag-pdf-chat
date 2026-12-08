// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// Voice dictation: records in the browser and sends the audio to /speech/transcribe (Whisper finds the language itself).
import { $, toast } from "./util";
import { apiJson } from "./api";

const MAX_SECONDS = 90;
let rec: MediaRecorder | null = null, recStream: MediaStream | null = null, recChunks: Blob[] = [];
let recTimer: ReturnType<typeof setInterval> | undefined;

const mic = () => $<HTMLButtonElement>("mic");
const question = () => $<HTMLTextAreaElement>("question");

async function startRec(): Promise<void> {
  try { recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { toast("Permite accesul la microfon din bara de adrese a browserului.", "err"); return; }
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
  rec = new MediaRecorder(recStream, type ? { mimeType: type } : undefined);
  recChunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
  rec.onstop = () => void onRecStop();
  rec.start();
  const t0 = Date.now(), m = mic();
  m.classList.add("rec"); m.setAttribute("aria-label", "Oprește înregistrarea"); m.title = "Apasă ca să oprești";
  $("micTime").textContent = "0:00";
  recTimer = setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    $("micTime").textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    if (s >= MAX_SECONDS) stopRec();
  }, 250);
}

function stopRec(): void { if (rec && rec.state !== "inactive") rec.stop(); }

async function onRecStop(): Promise<void> {
  clearInterval(recTimer);
  recStream?.getTracks().forEach((t) => t.stop());
  const type = rec?.mimeType || "audio/webm"; rec = null;
  const m = mic(), q = question();
  m.classList.remove("rec"); m.classList.add("busy"); m.disabled = true;
  try {
    const blob = new Blob(recChunks, { type });
    if (blob.size < 1500) throw new Error("Nu am auzit nimic. Apasă pe microfon, vorbește, apoi apasă din nou.");
    const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
    const fd = new FormData(); fd.append("audio", blob, "dictare." + ext);
    const out = await apiJson<{ text: string }>("/speech/transcribe", { method: "POST", body: fd });
    if (!out.text) throw new Error("Nu am înțeles. Încearcă din nou, mai aproape de microfon.");
    q.value = (q.value.trim() ? q.value.trimEnd() + " " : "") + out.text; // added after what was already typed
    q.dispatchEvent(new Event("input")); q.focus();
  } catch (e) { toast((e as Error).message, "err"); }
  finally { m.classList.remove("busy"); m.disabled = false; m.setAttribute("aria-label", "Dictează întrebarea"); m.title = "Dictează întrebarea (română, engleză sau orice altă limbă)"; }
}

export function initVoice(): void {
  const m = mic();
  if (!(navigator.mediaDevices && "MediaRecorder" in window)) { m.classList.add("hidden"); return; }
  m.onclick = () => (rec ? stopRec() : void startRec());
}

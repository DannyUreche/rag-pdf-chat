// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// Starts the app: the background, the landing page, every part of the UI, and the session if one is saved.
import "./styles.css";
import { $, tgt } from "./util";
import { getToken, setUnauthorizedHandler } from "./api";
import { startBackground } from "./background";
import { startHolograms } from "./holograms";
import { runDemo, startLanding } from "./landing";
import { initAuth, logout, showApp } from "./auth";
import { initSidebar, setSideTab } from "./sidebar";
import { initDocs } from "./docs";
import { initPicker, closePicker, pickerOpen } from "./picker";
import { initProjects } from "./projects";
import { initConvs } from "./convs";
import { initChat } from "./chat";
import { initViewer, closeViewer, viewerOpen } from "./viewer";
import { initVoice } from "./voice";
import { initStudy, studyOpen } from "./study";

startBackground();
startHolograms();
startLanding();

initAuth();
initSidebar();
initDocs();
initPicker();
initProjects();
initConvs();
initChat();
initViewer();
initVoice();
initStudy();

document.addEventListener("keydown", (e) => { // shortcuts: Ctrl+K searches the conversations, / jumps to the question box
  if ($("app").classList.contains("hidden") || studyOpen()) return;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
    e.preventDefault(); setSideTab("chats");
    const s = $<HTMLInputElement>("convSearch"); s.focus(); s.select(); return;
  }
  if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !tgt(e).closest("input, textarea, [contenteditable]")) { e.preventDefault(); $("question").focus(); }
});
document.addEventListener("keydown", (e) => { // Escape closes the PDF picker, else the PDF viewer
  if (e.key !== "Escape") return;
  if (pickerOpen()) closePicker();
  else if (viewerOpen()) closeViewer();
});

setUnauthorizedHandler(logout);
if (getToken()) showApp().catch((e: unknown) => { console.error("Pornirea aplicației a eșuat:", e); logout(); });
else void runDemo();

// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import { $, tgt } from "./util";

export type SideTab = "docs" | "chats";

/** Shows one of the sidebar panels: Documente or Conversații. */
export function setSideTab(tab: SideTab): void {
  $("sideTabs").dataset.tab = tab;
  document.querySelectorAll<HTMLElement>("#sideTabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  $("panelChats").classList.toggle("hidden", tab !== "chats");
  $("panelDocs").classList.toggle("hidden", tab !== "docs");
}

export function initSidebar(): void {
  $("sideTabs").addEventListener("click", (e) => {
    const b = tgt(e).closest<HTMLElement>("button[data-tab]"); if (b) setSideTab(b.dataset.tab as SideTab);
  });
}

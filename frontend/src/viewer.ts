// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// The PDF on the right: the page a source came from, with the cited passage highlighted.
import { $, esc, toast } from "./util";
import { api, apiJson } from "./api";
import { sourcesOf } from "./state";
import type { PageHighlights, Source } from "./types";

const viewer = { doc: "", name: "", page: 1, count: 1, chunk: null as string | null, srcPage: 1, quote: "", url: null as string | null, seq: 0 };

/** Opens the source behind a source card (or a citation's card) in the viewer. */
export function showSource(card: HTMLElement): void {
  const msg = card.closest(".msg"), src = msg && sourcesOf.get(msg)?.[+(card.dataset.n ?? 0) - 1]; if (!src) return;
  document.querySelectorAll(".src.viewing").forEach((x) => x.classList.remove("viewing"));
  card.classList.add("viewing");
  void openViewer(src);
}

async function openViewer(src: Source): Promise<void> {
  if (!src.document_id) return;
  Object.assign(viewer, { doc: src.document_id, name: src.filename, chunk: src.chunk_id, srcPage: src.page_number || 1, quote: src.text || "" });
  $("vName").textContent = src.filename;
  $("vName").title = src.filename;
  $("viewer").classList.remove("hidden"); $("workspace").classList.add("viewing");
  await showPage(viewer.srcPage);
}

async function showPage(n: number): Promise<void> {
  const my = ++viewer.seq, onSource = n === viewer.srcPage && viewer.chunk;
  $("vBody").classList.add("loading");
  try {
    const [hl, blob] = await Promise.all([
      apiJson<PageHighlights>(`/documents/${viewer.doc}/pages/${n}/highlights` + (onSource ? `?chunk_id=${encodeURIComponent(onSource)}` : "")),
      api(`/documents/${viewer.doc}/pages/${n}/image`).then((r) => r!.blob()),
    ]);
    if (my !== viewer.seq) return; // a newer page was asked for meanwhile
    if (viewer.url) URL.revokeObjectURL(viewer.url);
    viewer.url = URL.createObjectURL(blob); viewer.page = n; viewer.count = hl.page_count;
    $<HTMLImageElement>("vImg").src = viewer.url;
    $("vWrap").style.aspectRatio = `${hl.width} / ${hl.height}`;
    $("vHl").innerHTML = hl.rects.map((r, i) => `<i style="left:${r[0] * 100}%;top:${r[1] * 100}%;width:${(r[2] - r[0]) * 100}%;height:${(r[3] - r[1]) * 100}%;animation-delay:${150 + i * 70}ms"></i>`).join("");
    $("vPage").textContent = `${n} / ${hl.page_count}`;
    $<HTMLButtonElement>("vPrev").disabled = n <= 1; $<HTMLButtonElement>("vNext").disabled = n >= hl.page_count;
    $("vFoot").innerHTML = onSource ? `<b>Fragmentul citat${hl.rects.length ? "" : " · nu l-am putut localiza exact pe pagină"}</b>${esc(viewer.quote.slice(0, 320))}${viewer.quote.length > 320 ? "…" : ""}` : "";
    requestAnimationFrame(() => { // scroll to the first highlight
      const first = $("vHl").firstElementChild as HTMLElement | null, body = $("vBody");
      body.scrollTo({ top: first ? Math.max(0, $("vWrap").offsetTop + first.offsetTop - 90) : 0, behavior: "smooth" });
    });
  } catch (err) { if (my === viewer.seq) toast((err as Error).message, "err"); }
  finally { if (my === viewer.seq) $("vBody").classList.remove("loading"); }
}

export function closeViewer(): void {
  $("viewer").classList.add("hidden"); $("workspace").classList.remove("viewing");
  document.querySelectorAll(".src.viewing").forEach((x) => x.classList.remove("viewing"));
  if (viewer.url) { URL.revokeObjectURL(viewer.url); viewer.url = null; }
  viewer.seq++;
}

export const viewerOpen = (): boolean => !$("viewer").classList.contains("hidden");

export function initViewer(): void {
  $("vPrev").onclick = () => { if (viewer.page > 1) void showPage(viewer.page - 1); };
  $("vNext").onclick = () => { if (viewer.page < viewer.count) void showPage(viewer.page + 1); };
  $("vClose").onclick = closeViewer;
  $("vOpen").onclick = async () => { // the whole PDF in a new tab, on the same page
    try {
      const blob = await (await api(`/documents/${viewer.doc}/file`))!.blob();
      window.open(URL.createObjectURL(blob) + `#page=${viewer.page}`, "_blank", "noopener");
    } catch (err) { toast((err as Error).message, "err"); }
  };
}

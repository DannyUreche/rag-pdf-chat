// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
/** A small, safe Markdown renderer for answers: everything is escaped first, then a few rules add markup. */
import { esc } from "./util";

/** Inline rules: code, bold, italics and source citations like [1] (also 【1】 or 【[1]】, which some models write). */
export function inline(s: string): string {
  return s
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/[\[【［]\s*(\d{1,2})\s*[\]】］]/g, '<span class="cite" data-n="$1">$1</span>')
    .replace(/[【［〔]\s*(<span class="cite" data-n="\d+">\d+<\/span>)\s*[】］〕]/g, "$1");
}

interface List { tag: "ul" | "ol"; items: string[] }

/** Paragraphs, headings, bullet and numbered lists, and ``` code blocks. */
export function renderMd(src: string): string {
  let html = "";
  esc(src).split(/```/).forEach((part, idx) => {
    if (idx % 2 === 1) { html += `<pre><code>${part.replace(/^\w*\n/, "")}</code></pre>`; return; }
    let list: List | null = null;
    let para: string[] = [];
    const flushP = () => { if (para.length) { html += `<p>${inline(para.join("<br>"))}</p>`; para = []; } };
    const flushL = () => {
      if (list) { html += `<${list.tag}>${list.items.map((x) => `<li>${inline(x)}</li>`).join("")}</${list.tag}>`; list = null; }
    };
    const addItem = (tag: List["tag"], text: string) => {
      flushP();
      if (!list || list.tag !== tag) { flushL(); list = { tag, items: [] }; }
      list.items.push(text);
    };
    for (const raw of part.split("\n")) {
      const line = raw.trimEnd();
      let m: RegExpMatchArray | null;
      if (!line.trim()) { flushP(); flushL(); continue; }
      if ((m = line.match(/^\s*#{1,6}\s+(.*)$/))) { flushP(); flushL(); html += `<h4>${inline(m[1] ?? "")}</h4>`; continue; }
      if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { addItem("ul", m[1] ?? ""); continue; }
      if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { addItem("ol", m[1] ?? ""); continue; }
      flushL();
      para.push(line);
    }
    flushP(); flushL();
  });
  return html;
}

// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { inline, renderMd } from "../markdown";

describe("renderMd", () => {
  it("escapes HTML before adding any markup", () => {
    expect(renderMd('<img src=x onerror="alert(1)">')).toBe("<p>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>");
  });

  it("turns lines into paragraphs, headings and lists", () => {
    const html = renderMd("# Titlu\nPrimul rând\nal doilea\n\n- unu\n- doi\n1. trei");
    expect(html).toBe("<h4>Titlu</h4><p>Primul rând<br>al doilea</p><ul><li>unu</li><li>doi</li></ul><ol><li>trei</li></ol>");
  });

  it("keeps code blocks as they are", () => {
    expect(renderMd("```py\nx = **1**\n```")).toBe("<pre><code>x = **1**\n</code></pre>");
  });
});

describe("inline", () => {
  it("formats bold, italics and code", () => {
    expect(inline("**gras** și *cursiv* cu `cod`")).toBe("<strong>gras</strong> și <em>cursiv</em> cu <code>cod</code>");
  });

  it.each(["[1]", "【1】", "【[1]】", "［ 1 ］", "【 [1] 】"])("shows %s as one citation badge", (cite) => {
    expect(inline(`frunze ${cite}.`)).toBe('frunze <span class="cite" data-n="1">1</span>.');
  });
});

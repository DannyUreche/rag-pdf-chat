// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import { afterEach, describe, expect, it, vi } from "vitest";
import { dayGroup, esc, fmt, timeAgo } from "../util";

afterEach(() => vi.useRealTimers());

describe("esc", () => {
  it("escapes the characters that matter in HTML", () => {
    expect(esc(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
  it("treats null and undefined as empty", () => {
    expect(esc(null)).toBe("");
    expect(esc(undefined)).toBe("");
  });
});

describe("fmt", () => {
  it("groups thousands the Romanian way", () => {
    expect(fmt(12345)).toBe("12.345");
    expect(fmt(null)).toBe("0");
  });
});

describe("timeAgo and dayGroup", () => {
  it("say how long ago something happened", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T12:00:00"));
    expect(timeAgo("2026-12-07T11:59:30")).toBe("acum");
    expect(timeAgo("2026-12-07T11:45:00")).toBe("acum 15 min");
    expect(timeAgo("2026-12-07T09:00:00")).toBe("acum 3 h");
  });

  it("put dates into the sidebar groups", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T12:00:00"));
    expect(dayGroup("2026-12-07T01:00:00")).toBe("Azi");
    expect(dayGroup("2026-12-06T23:00:00")).toBe("Ieri");
    expect(dayGroup("2026-12-03T10:00:00")).toBe("Săptămâna aceasta");
    expect(dayGroup("2026-11-01T10:00:00")).toBe("Mai vechi");
  });
});

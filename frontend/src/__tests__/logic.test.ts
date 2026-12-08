// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { bestSource } from "../chat";
import { passwordStrength } from "../auth";

describe("bestSource", () => {
  const sources = [{ score: 0.5 }, { score: 0.9 }, { score: 0.7 }];

  it("picks the highest scoring source among the ones the answer cites", () => {
    expect(bestSource("Vezi [1] și [3].", sources)).toBe(3);
  });

  it("understands the 【n】 citation style too", () => {
    expect(bestSource("Răspuns【1】", sources)).toBe(1);
  });

  it("falls back to the best score when nothing is cited", () => {
    expect(bestSource("Fără citări.", sources)).toBe(2);
  });

  it("ignores citations that point past the list", () => {
    expect(bestSource("Vezi [7] și [1].", sources)).toBe(1);
  });
});

describe("passwordStrength", () => {
  it("rates short passwords 0", () => expect(passwordStrength("abc")).toBe(0));
  it("counts length, mixed case and digits with symbols", () => {
    expect(passwordStrength("abcdefgh")).toBe(1);
    expect(passwordStrength("abcdefghijkl")).toBe(2);
    expect(passwordStrength("Abcdefghijkl")).toBe(3);
    expect(passwordStrength("Abcdefghij1!")).toBe(4);
  });
});

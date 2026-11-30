import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, WIDGETS, cleanLayout } from "./widgets";

describe("cleanLayout", () => {
  it("keeps known widgets in order with their widths", () => {
    expect(cleanLayout([{ id: "tujuan", span: 2 }, { id: "arus", span: 6 }])).toEqual([
      { id: "tujuan", span: 2 },
      { id: "arus", span: 6 },
    ]);
  });

  it("drops unknown and repeated widgets", () => {
    expect(cleanLayout([{ id: "lama", span: 2 }, { id: "arus", span: 4 }, { id: "arus", span: 2 }])).toEqual([{ id: "arus", span: 4 }]);
  });

  it("falls back to the default for anything malformed", () => {
    expect(cleanLayout("x")).toEqual(DEFAULT_LAYOUT);
    expect(cleanLayout([{ id: "arus", span: 9 }])).toEqual(DEFAULT_LAYOUT);
  });

  it("allows an empty Beranda", () => {
    expect(cleanLayout([])).toEqual([]);
  });

  it("has a description and a valid width for every widget", () => {
    for (const w of WIDGETS) {
      expect(w.description.length).toBeGreaterThan(10);
      expect(w.defaultSpan === 2 || w.defaultSpan === 6).toBe(true);
    }
  });
});

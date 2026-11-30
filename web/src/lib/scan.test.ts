import { describe, expect, it, vi } from "vitest";
import type { Category } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("sharp", () => ({ default: () => ({}) }));
const { normalize } = await import("./scan");

const cats = [
  { id: "food", name: "Makan & minum", type: "expense", icon: "makan", sort_order: 1 },
  { id: "other", name: "Lainnya", type: "expense", icon: "lainnya", sort_order: 2 },
  { id: "pay", name: "Gaji", type: "income", icon: "gaji", sort_order: 3 },
] as unknown as Category[];
const codes = new Map([
  ["e1", "food"],
  ["e2", "other"],
  ["i1", "pay"],
]);
const receipt = (extra: Record<string, unknown>) => ({ kind: "receipt", merchant: "7-Eleven", date: "2026-11-30", date_clear: true, category: "e1", items: [], transactions: [], ...extra });

describe("normalize with currencies", () => {
  it("reads a Ringgit receipt into sen", () => {
    const r = normalize(receipt({ currency: "MYR", total: 67.4, items: [{ name: "Milo 3in1", qty: 1, amount: 11.1, category: "e1" }, { name: "Diskon", qty: null, amount: 4.2, category: "e1" }] }), codes, cats, "IDR");
    expect(r.currency).toBe("MYR");
    expect(r.total).toBe(6740);
    expect(r.items.map((i) => i.amount)).toEqual([1110, -420]);
    expect(r.needsReview).toBeFalsy();
  });

  it("accepts amounts written as strings with a decimal comma or point", () => {
    expect(normalize(receipt({ currency: "MYR", total: "67.40" }), codes, cats, "IDR").total).toBe(6740);
    expect(normalize(receipt({ currency: "MYR", total: "67,40" }), codes, cats, "IDR").total).toBe(6740);
    expect(normalize(receipt({ currency: "MYR", total: "1,067.40" }), codes, cats, "IDR").total).toBe(106740);
  });

  it("reads ',00' cents on whole-unit currencies without multiplying", () => {
    expect(normalize(receipt({ currency: "IDR", total: "86.500,00" }), codes, cats, "IDR").total).toBe(86500);
    expect(normalize(receipt({ currency: "IDR", total: "Rp 1.250.000,00" }), codes, cats, "IDR").total).toBe(1250000);
    expect(normalize(receipt({ currency: "JPY", total: "1,200.00" }), codes, cats, "IDR").total).toBe(1200);
  });

  it("keeps Rupiah receipts unchanged", () => {
    const r = normalize(receipt({ currency: "IDR", total: 86500 }), codes, cats, "IDR");
    expect(r).toMatchObject({ currency: "IDR", total: 86500 });
    expect(normalize(receipt({ currency: "IDR", total: "86.500" }), codes, cats, "IDR").total).toBe(86500);
  });

  it("falls back to the main currency without a currency, and flags an unknown one", () => {
    const none = normalize(receipt({ total: 86500 }), codes, cats, "IDR");
    expect(none).toMatchObject({ currency: "IDR", total: 86500 });
    expect(none.needsReview).toBeFalsy();
    const odd = normalize(receipt({ currency: "XYZ", total: 12 }), codes, cats, "MYR");
    expect(odd).toMatchObject({ currency: "MYR", total: 1200, needsReview: true });
  });

  it("converts statement rows too", () => {
    const r = normalize({ kind: "statement", currency: "SGD", transactions: [{ date: "2026-11-29", description: "Grab", amount: -12.5, type: "expense", category: "e2" }] }, codes, cats, "IDR");
    expect(r.transactions[0]).toMatchObject({ amount: 1250, type: "expense" });
  });
});

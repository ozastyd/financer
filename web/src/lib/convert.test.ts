import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDbPath } from "./test-db";

vi.mock("server-only", () => ({}));
const rate = vi.fn();
vi.mock("./fx", async () => {
  class FxUnavailable extends Error {}
  return { FxUnavailable, getRate: (...a: unknown[]) => rate(...a) };
});
freshDbPath();

let cv: typeof import("./convert");
let dbm: typeof import("./db");
let fx: typeof import("./fx");
let idr: string;
let myr: string;
beforeAll(async () => {
  cv = await import("./convert");
  dbm = await import("./db");
  fx = await import("./fx");
  idr = dbm.createUser("idr@example.com", "x")!;
  myr = dbm.createUser("myr@example.com", "x")!;
  dbm.upsertProfile("user_profiles", myr, { display_name: "M", currency: "MYR" });
});
beforeEach(() => {
  rate.mockReset();
  rate.mockResolvedValue({ rate: 3578.5, date: "2026-11-30", source: "ecb", stale: false });
});

const base = { amount: 1, transaction_date: "2026-11-30" };

describe("resolveAmount", () => {
  it("converts a foreign amount into the main currency", async () => {
    const r = await cv.resolveAmount(idr, { ...base, original_amount: 6740, original_currency: "MYR" });
    expect(r).toEqual({ amount: 241191, original_amount: 6740, original_currency: "MYR", fx_rate: 3578.5 });
    expect(rate).toHaveBeenCalledWith("MYR", "IDR", "2026-11-30");
  });

  it("converts into a two-decimal main currency", async () => {
    rate.mockResolvedValue({ rate: 0.0002247, date: "2026-11-30", source: "ecb", stale: false });
    const r = await cv.resolveAmount(myr, { ...base, original_amount: 241000, original_currency: "IDR" });
    expect(r.amount).toBe(5415); // 241000 × 0.0002247 = RM54,15
  });

  it("keeps plain rows plain", async () => {
    expect(await cv.resolveAmount(idr, { ...base, amount: 15000 })).toEqual({ amount: 15000, original_amount: null, original_currency: null, fx_rate: null });
    expect(rate).not.toHaveBeenCalled();
  });

  it("drops an original that is already the main currency", async () => {
    expect(await cv.resolveAmount(idr, { ...base, amount: 15000, original_amount: 15000, original_currency: "IDR" })).toMatchObject({ amount: 15000, original_amount: null });
  });

  it("edit keeps stored rate when only other fields change", async () => {
    const existing = { amount: 240000, original_amount: 6740, original_currency: "MYR", fx_rate: 3560.8 };
    const r = await cv.resolveAmount(idr, { ...base, amount: 999, original_amount: 6740, original_currency: "MYR" }, existing);
    expect(r).toEqual({ amount: 240000, original_amount: 6740, original_currency: "MYR", fx_rate: 3560.8 });
    expect(rate).not.toHaveBeenCalled();
  });

  it("re-converts when the foreign amount changes", async () => {
    const existing = { amount: 240000, original_amount: 6740, original_currency: "MYR", fx_rate: 3560.8 };
    const r = await cv.resolveAmount(idr, { ...base, original_amount: 7000, original_currency: "MYR" }, existing);
    expect(r.amount).toBe(250495);
  });

  it("takes the user's own converted amount and derives the rate", async () => {
    const r = await cv.resolveAmount(idr, { ...base, amount: 250000, amount_edited: true, original_amount: 6740, original_currency: "MYR" });
    expect(r.amount).toBe(250000);
    expect(r.fx_rate).toBeCloseTo(250000 / 67.4, 4);
    expect(rate).not.toHaveBeenCalled();
  });

  it("surfaces FxUnavailable when no rate exists and nothing was typed", async () => {
    rate.mockRejectedValue(new fx.FxUnavailable());
    await expect(cv.resolveAmount(idr, { ...base, original_amount: 6740, original_currency: "MYR" })).rejects.toBeInstanceOf(fx.FxUnavailable);
  });

  it("never returns zero", async () => {
    rate.mockResolvedValue({ rate: 0.00001, date: "2026-11-30", source: "ecb", stale: false });
    expect((await cv.resolveAmount(idr, { ...base, original_amount: 1, original_currency: "VND" })).amount).toBe(1);
  });

  it("uses the main currency as it is after waiting for the rate", async () => {
    const uid = dbm.createUser("switch@example.com", "x")!;
    dbm.upsertProfile("user_profiles", uid, { display_name: "S" });
    rate.mockImplementation(async (from: string, to: string) => {
      // the user switches to MYR while this request waits for a rate
      if (to === "IDR") dbm.db().prepare("update user_profiles set currency = 'MYR' where user_id = ?").run(uid);
      return { rate: to === "MYR" ? 1 : 3578.5, date: "2026-11-30", source: "ecb", stale: false };
    });
    const r = await cv.resolveAmount(uid, { ...base, original_amount: 6740, original_currency: "MYR" });
    expect(r).toMatchObject({ amount: 6740, original_amount: null, original_currency: null });
  });
});

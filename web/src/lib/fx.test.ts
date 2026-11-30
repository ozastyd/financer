import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { todayJakarta } from "./date";
import { freshDbPath } from "./test-db";

vi.mock("server-only", () => ({}));
freshDbPath();
let fx: typeof import("./fx");
let dbm: typeof import("./db");
beforeAll(async () => {
  fx = await import("./fx");
  dbm = await import("./db");
});

type Reply = { ok: boolean; body?: unknown } | Error;
let calls: string[] = [];
function serve(...replies: Reply[]) {
  calls = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(String(url));
    const r = replies.shift() ?? new Error("no more replies");
    if (r instanceof Error) throw r;
    return { ok: r.ok, status: r.ok ? 200 : 500, json: async () => r.body } as Response;
  });
}
const ecb = (base: string, date: string, rates: Record<string, number>) => ({ ok: true, body: { amount: 1, base, date, rates } });
const erapi = (base: string, rates: Record<string, number>) => ({ ok: true, body: { result: "success", base_code: base, time_last_update_utc: "Mon, 30 Nov 2026 00:02:32 +0000", rates } });

const today = todayJakarta();
beforeEach(() => dbm.db().exec("delete from fx_rates"));
afterEach(() => vi.unstubAllGlobals());

describe("getRate", () => {
  it("needs no lookup for the same currency", async () => {
    serve();
    expect(await fx.getRate("MYR", "MYR", today)).toMatchObject({ rate: 1, stale: false });
    expect(calls).toHaveLength(0);
  });

  it("uses the ECB for ECB currencies and caches today's rate", async () => {
    serve(ecb("MYR", "2026-11-27", { IDR: 4458.05, USD: 0.22 }));
    const r = await fx.getRate("MYR", "IDR", today);
    expect(r).toEqual({ rate: 4458.05, date: "2026-11-27", source: "ecb", stale: false });
    expect(calls[0]).toBe("https://api.frankfurter.dev/v1/latest?base=MYR");
    serve();
    expect((await fx.getRate("MYR", "USD", today)).rate).toBe(0.22);
    expect(calls).toHaveLength(0);
  });

  it("asks the ECB for a past date's rate", async () => {
    serve(ecb("MYR", "2026-11-02", { IDR: 4400 }));
    const r = await fx.getRate("MYR", "IDR", "2026-11-02");
    expect(calls[0]).toBe("https://api.frankfurter.dev/v1/2026-11-02?base=MYR");
    expect(r).toMatchObject({ rate: 4400, date: "2026-11-02", source: "ecb" });
  });

  it("uses open.er-api for codes the ECB lacks", async () => {
    serve(erapi("VND", { IDR: 0.63 }));
    const r = await fx.getRate("VND", "IDR", today);
    expect(calls[0]).toBe("https://open.er-api.com/v6/latest/VND");
    expect(r).toMatchObject({ rate: 0.63, source: "er-api", date: "2026-11-30", stale: false });
  });

  it("falls back to open.er-api when the ECB is down", async () => {
    serve(new Error("down"), erapi("MYR", { IDR: 4460 }));
    expect(await fx.getRate("MYR", "IDR", today)).toMatchObject({ rate: 4460, source: "er-api" });
  });

  it("uses the newest stored rate when both are down, marked stale", async () => {
    dbm.db().prepare("insert into fx_rates values (?, ?, ?, ?, ?)").run("MYR", "2026-11-20", JSON.stringify({ date: "2026-11-20", rates: { IDR: 4300 } }), "ecb", "2026-11-20T00:00:00Z");
    serve(new Error("down"), { ok: false });
    expect(await fx.getRate("MYR", "IDR", today)).toEqual({ rate: 4300, date: "2026-11-20", source: "cache", stale: true });
  });

  it("throws FxUnavailable with nothing stored and both down", async () => {
    serve(new Error("down"), new Error("down"));
    await expect(fx.getRate("MYR", "IDR", today)).rejects.toBeInstanceOf(fx.FxUnavailable);
  });

  it("refetches today's rate after 6 hours", async () => {
    const old = new Date(Date.now() - 7 * 3600_000).toISOString();
    dbm.db().prepare("insert into fx_rates values (?, ?, ?, ?, ?)").run("MYR", today, JSON.stringify({ date: today, rates: { IDR: 1 } }), "ecb", old);
    serve(ecb("MYR", today, { IDR: 4458 }));
    expect((await fx.getRate("MYR", "IDR", today)).rate).toBe(4458);
    expect(calls).toHaveLength(1);
  });
});

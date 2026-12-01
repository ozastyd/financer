import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDbPath } from "./test-db";

vi.mock("server-only", () => ({}));

freshDbPath();
type Db = typeof import("./db");
let m: Db;
beforeAll(async () => {
  m = await import("./db");
});

const future = () => new Date(Date.now() + 30 * 60_000).toISOString();
const usedAt = (hash: string) => (m.db().prepare("select used_at from password_resets where token_hash = ?").get(hash) as { used_at: string | null }).used_at;

describe("password reset links", () => {
  it("can be used only once, even by two requests at the same moment", () => {
    const uid = m.createUser("r1@example.com", "old")!;
    m.createPasswordReset(uid, "h1", future());
    expect(m.consumePasswordReset("h1", "new-hash")).toBe(uid);
    expect(m.consumePasswordReset("h1", "other-hash")).toBeUndefined();
    expect(m.getPasswordHash(uid)).toBe("new-hash");
  });
  it("stop working once the password is changed another way", () => {
    const uid = m.createUser("r2@example.com", "old")!;
    m.createPasswordReset(uid, "h2", future());
    m.setPasswordHash(uid, "changed");
    expect(usedAt("h2")).not.toBeNull();
    expect(m.consumePasswordReset("h2", "x")).toBeUndefined();
  });
  it("refuse expired links", () => {
    const uid = m.createUser("r3@example.com", "old")!;
    m.createPasswordReset(uid, "h3", new Date(Date.now() - 1000).toISOString());
    expect(m.consumePasswordReset("h3", "x")).toBeUndefined();
    expect(m.getPasswordHash(uid)).toBe("old");
  });
});

const pending = (fp: string) => ({
  source: "gopay", type: "expense" as const, amount: 5000, description: "x", counterparty: null, category_hint: null, maybe_transfer: 0,
  occurred_date: "2026-12-01", occurred_time: null, raw_title: null, raw_text: null, fingerprint: fp, original_amount: null, original_currency: null, fx_rate: null,
});

describe("inbox limits", () => {
  it("stops adding once 500 items wait to be checked", () => {
    const uid = m.createUser("p1@example.com", "x")!;
    for (let i = 0; i < 500; i++) expect(m.addPending(uid, pending(`f${i}`))).toBe(true);
    expect(m.addPending(uid, pending("one-more"))).toBe(false);
    expect(m.countPending(uid)).toBe(500);
  });
  it("accepts an item only once", () => {
    const uid = m.createUser("p2@example.com", "x")!;
    m.addPending(uid, pending("a"));
    const item = m.listPending(uid)[0];
    const cat = m.listCategories(uid).find((c) => c.type === "expense")!;
    const rec = { type: "expense" as const, category_id: cat.id, amount: 5000, description: null, transaction_date: "2026-12-01", transaction_time: null };
    expect(m.acceptPending(uid, item.id, rec)).toEqual(expect.any(String));
    expect(m.acceptPending(uid, item.id, rec)).toBeNull();
    expect((m.db().prepare("select count(*) as n from transactions where user_id = ?").get(uid) as { n: number }).n).toBe(1);
  });
});

describe("connected devices", () => {
  it("keeps at most 10 per account, dropping the least recently used", () => {
    const uid = m.createUser("d1@example.com", "x")!;
    const ids = Array.from({ length: 10 }, (_, i) => m.createDevice(uid, `t${i}`, null));
    for (const id of ids.slice(1)) m.touchDevice(id);
    m.createDevice(uid, "t-new", null);
    const left = m.listDevices(uid).map((d) => d.id);
    expect(left).toHaveLength(10);
    expect(left).not.toContain(ids[0]);
  });
});

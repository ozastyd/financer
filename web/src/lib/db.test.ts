import { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDbPath, resetDbHandle } from "./test-db";

vi.mock("server-only", () => ({}));

const path = freshDbPath();
type Db = typeof import("./db");
let m: Db;
beforeAll(async () => {
  m = await import("./db");
});

const cols = (d: DatabaseSync, t: string) => (d.prepare(`pragma table_info(${t})`).all() as { name: string }[]).map((c) => c.name);

describe("schema v5", () => {
  it("migrates a v4 database without touching amounts", () => {
    const uid = m.createUser("a@example.com", "x")!;
    const cat = m.listCategories(uid).find((c) => c.type === "expense")!;
    m.insertOwned("transactions", uid, { id: "t1", type: "expense", category_id: cat.id, amount: 241000, transaction_date: "2026-11-30" });
    resetDbHandle();

    // Turn it back into a v4 file.
    const raw = new DatabaseSync(path);
    for (const t of ["transactions", "pending_transactions"]) for (const c of ["original_amount", "original_currency", "fx_rate"]) raw.exec(`alter table ${t} drop column ${c}`);
    raw.exec("alter table user_profiles drop column currency; drop table fx_rates; pragma user_version = 4");
    raw.close();

    const d = m.db();
    expect((d.prepare("pragma user_version").get() as { user_version: number }).user_version).toBe(5);
    for (const t of ["transactions", "pending_transactions"]) expect(cols(d, t)).toEqual(expect.arrayContaining(["original_amount", "original_currency", "fx_rate"]));
    expect(cols(d, "user_profiles")).toContain("currency");
    expect(cols(d, "fx_rates")).toEqual(["base", "date", "rates_json", "source", "fetched_at"]);
    const row = m.getTransaction(uid, "t1") as Record<string, unknown>;
    expect(row.amount).toBe(241000);
    expect(row.original_amount).toBeNull();
    expect(row.original_currency).toBeNull();
    expect(m.getUserCurrency(uid)).toBe("IDR");
  });

  it("reads a user's main currency", () => {
    const uid = m.createUser("b@example.com", "x")!;
    m.upsertProfile("user_profiles", uid, { display_name: "B", currency: "MYR" });
    expect(m.getUserCurrency(uid)).toBe("MYR");
    expect(m.getUserProfile(uid)?.currency).toBe("MYR");
  });
});

describe("findSimilarTransaction", () => {
  it("matches exact amounts, and within a tolerance for converted ones", () => {
    const uid = m.createUser("dup@example.com", "x")!;
    const cat = m.listCategories(uid).find((c) => c.type === "expense")!;
    m.insertOwned("transactions", uid, { id: "dup1", type: "expense", category_id: cat.id, amount: 300_000, transaction_date: "2026-11-30" });
    expect(m.findSimilarTransaction(uid, "2026-11-30", "expense", 300_000)).toBeTruthy();
    expect(m.findSimilarTransaction(uid, "2026-11-30", "expense", 305_000)).toBeUndefined();
    expect(m.findSimilarTransaction(uid, "2026-11-30", "expense", 305_000, 0.02)).toBeTruthy();
    expect(m.findSimilarTransaction(uid, "2026-11-30", "expense", 310_000, 0.02)).toBeUndefined();
  });
});

describe("exportRows", () => {
  it("carries the original amount of converted rows and blanks for goal entries", () => {
    const uid = m.createUser("exp@example.com", "x")!;
    const cat = m.listCategories(uid).find((c) => c.type === "expense")!;
    m.insertOwned("transactions", uid, { id: "ex1", type: "expense", category_id: cat.id, amount: 300_473, transaction_date: "2026-11-30", original_amount: 6740, original_currency: "MYR", fx_rate: 4458.05 });
    m.insertOwned("financial_goals", uid, { id: "g1", title: "Liburan", target_amount: 1_000_000 });
    m.insertOwned("goal_contributions", uid, { id: "c1", goal_id: "g1", kind: "deposit", amount: 50_000, contribution_date: "2026-11-29" });
    const rows = m.exportRows(uid);
    expect(rows.find((r) => r.amount === 300_473)).toMatchObject({ original_amount: 6740, original_currency: "MYR", fx_rate: 4458.05 });
    expect(rows.find((r) => r.amount === 50_000)).toMatchObject({ original_amount: null, original_currency: null });
  });
});

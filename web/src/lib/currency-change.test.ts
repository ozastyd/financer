import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDbPath } from "./test-db";

vi.mock("server-only", () => ({}));
freshDbPath();
let m: typeof import("./db");
let cc: typeof import("./currency-change");
beforeAll(async () => {
  m = await import("./db");
  cc = await import("./currency-change");
});

const IDR_TO_MYR = 0.0002247; // RM per Rupiah
const MYR_TO_IDR = 4450.4; // Rupiah per RM

function seed(email: string) {
  const uid = m.createUser(email, "x")!;
  const cat = m.listCategories(uid).find((c) => c.type === "expense")!;
  const d = m.db();
  m.upsertProfile("user_profiles", uid, { display_name: "T" });
  m.upsertProfile("financial_profiles", uid, { monthly_income: 4_000_000, current_savings: 1_000_000, existing_debt: 0 });
  m.insertOwned("transactions", uid, { id: `${email}-t1`, type: "expense", category_id: cat.id, amount: 241_000, transaction_date: "2026-11-30" });
  m.insertOwned("transactions", uid, { id: `${email}-t2`, type: "expense", category_id: cat.id, amount: 300_473, transaction_date: "2026-11-30", original_amount: 6740, original_currency: "MYR", fx_rate: 4458.05 });
  m.insertOwned("transactions", uid, { id: `${email}-t3`, type: "expense", category_id: cat.id, amount: 1_000, transaction_date: "2026-11-30", original_amount: 6, original_currency: "SGD", fx_rate: 166.6 });
  // A finished goal: 2 deposits reach the target exactly, then part is spent on a purchase.
  m.insertOwned("financial_goals", uid, { id: `${email}-g1`, title: "HP", target_amount: 2_000_001, monthly_plan: 500_000 });
  m.insertOwned("goal_contributions", uid, { id: `${email}-c1`, goal_id: `${email}-g1`, kind: "deposit", amount: 1_000_000, contribution_date: "2026-11-01" });
  m.insertOwned("goal_contributions", uid, { id: `${email}-c2`, goal_id: `${email}-g1`, kind: "deposit", amount: 1_000_001, contribution_date: "2026-11-02" });
  m.insertOwned("goal_contributions", uid, { id: `${email}-c3`, goal_id: `${email}-g1`, kind: "spend", amount: 241_000, contribution_date: "2026-11-30", transaction_id: `${email}-t1` });
  // A goal emptied by withdrawals: rounding must not push it below zero.
  m.insertOwned("financial_goals", uid, { id: `${email}-g2`, title: "Kecil", target_amount: 50_000 });
  for (const [i, kind] of (["deposit", "deposit", "deposit", "withdrawal"] as const).entries()) {
    m.insertOwned("goal_contributions", uid, { id: `${email}-k${i}`, goal_id: `${email}-g2`, kind, amount: kind === "deposit" ? 1_000 : 3_000, contribution_date: "2026-11-03" });
  }
  d.prepare("insert into pending_transactions (id, user_id, source, type, amount, occurred_date, fingerprint) values (?, ?, 'test', 'expense', 15000, '2026-11-30', ?)").run(`${email}-p1`, uid, `${email}-fp`);
  return uid;
}

const tx = (id: string) => m.db().prepare("select amount, original_amount, original_currency, fx_rate from transactions where id = ?").get(id) as Record<string, unknown>;
const goal = (id: string) => m.db().prepare("select target_amount, current_amount, monthly_plan, status from financial_goals where id = ?").get(id) as Record<string, number | string>;

describe("changeMainCurrency", () => {
  it("converts every money column and remembers the old amount", () => {
    const uid = seed("a@x.co");
    const statusBefore = goal("a@x.co-g1").status;
    cc.changeMainCurrency(uid, "MYR", IDR_TO_MYR);
    expect(m.getUserCurrency(uid)).toBe("MYR");
    expect(tx("a@x.co-t1")).toMatchObject({ amount: 5415, original_amount: 241_000, original_currency: "IDR", fx_rate: IDR_TO_MYR });
    // Recorded in RM originally: becomes a plain RM row, exactly as typed.
    expect(tx("a@x.co-t2")).toMatchObject({ amount: 6740, original_amount: null, original_currency: null, fx_rate: null });
    // Another foreign original stays, re-converted.
    expect(tx("a@x.co-t3")).toMatchObject({ amount: 22, original_amount: 6, original_currency: "SGD" });
    const fp = m.getFinancialProfile(uid)!;
    expect(fp.monthly_income).toBe(89_880);
    expect(fp.existing_debt).toBe(0);
    expect((m.db().prepare("select amount from pending_transactions where id = ?").get("a@x.co-p1") as { amount: number }).amount).toBe(337);
    expect(goal("a@x.co-g1")).toMatchObject({ target_amount: 44_940, monthly_plan: 11_235, status: statusBefore });
  });

  it("keeps a spend entry equal to its purchase", () => {
    const spend = m.db().prepare("select amount from goal_contributions where id = ?").get("a@x.co-c3") as { amount: number };
    expect(spend.amount).toBe(tx("a@x.co-t1").amount);
  });

  it("never lets rounding push a goal below zero", () => {
    expect(goal("a@x.co-g2").current_amount).toBe(0);
  });

  it("round trip restores the original Rupiah amounts exactly", () => {
    const uid = seed("b@x.co");
    cc.changeMainCurrency(uid, "MYR", IDR_TO_MYR);
    cc.changeMainCurrency(uid, "IDR", MYR_TO_IDR);
    expect(tx("b@x.co-t1")).toMatchObject({ amount: 241_000, original_amount: null, original_currency: null });
    expect(tx("b@x.co-t2")).toMatchObject({ amount: 299_957, original_amount: 6740, original_currency: "MYR" });
    expect(m.getUserCurrency(uid)).toBe("IDR");
  });
});

describe("after a currency change", () => {
  it("goal balances still follow new entries", () => {
    const before = goal("a@x.co-g2").current_amount as number;
    const uid = m.findUserByEmail("a@x.co")!.id;
    m.insertOwned("goal_contributions", uid, { id: "after-1", goal_id: "a@x.co-g2", kind: "deposit", amount: 500, contribution_date: "2026-11-30" });
    expect(goal("a@x.co-g2").current_amount).toBe(before + 500);
  });
});

describe("guarding against a change that already happened", () => {
  it("refuses when the main currency is no longer the expected one", () => {
    const uid = seed("race@x.co");
    const before = tx("race@x.co-t1");
    expect(() => cc.changeMainCurrency(uid, "USD", 0.0000625, "MYR")).toThrow(cc.CurrencyChanged);
    expect(tx("race@x.co-t1")).toEqual(before);
    expect(m.getUserCurrency(uid)).toBe("IDR");
  });

  it("keeps a completed goal complete: balance still reaches the target", () => {
    const uid = m.createUser("done@x.co", "x")!;
    m.upsertProfile("user_profiles", uid, { display_name: "D" });
    m.insertOwned("financial_goals", uid, { id: "done-g", title: "Done", target_amount: 3_000 });
    for (const i of [0, 1, 2]) m.insertOwned("goal_contributions", uid, { id: `done-c${i}`, goal_id: "done-g", kind: "deposit", amount: 1_000, contribution_date: "2026-11-01" });
    expect(goal("done-g").status).toBe("completed");
    cc.changeMainCurrency(uid, "MYR", IDR_TO_MYR);
    const g = goal("done-g");
    expect(g.current_amount as number).toBeGreaterThanOrEqual(g.target_amount as number);
    // the next entry must not reopen it
    m.insertOwned("goal_contributions", uid, { id: "done-c9", goal_id: "done-g", kind: "deposit", amount: 1, contribution_date: "2026-11-02" });
    m.db().prepare("delete from goal_contributions where id = 'done-c9'").run();
    expect(goal("done-g").status).toBe("completed");
  });
});

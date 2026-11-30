import "server-only";

import { type CurrencyCode, convertMinor, isCurrency, toMajor } from "./currency";
import { db, getUserCurrency, tx, withGoalSyncPaused } from "./db";

// Changing the main currency converts everything already recorded at one rate
// (today's), in one database transaction. Each converted transaction remembers
// what it was, so the history can still show "dulu Rp240.000", and a row first
// recorded in the new currency gets its exact original back.

const PROFILE_MONEY = ["monthly_income", "additional_income", "current_savings", "monthly_expenses", "existing_debt", "monthly_obligations"] as const;

/** The account's main currency changed since the caller read it (another tab, a double tap). */
export class CurrencyChanged extends Error {
  constructor() {
    super("Mata uang utama baru saja berubah. Muat ulang lalu coba lagi.");
  }
}

type MoneyRow = { id: string; amount: number; original_amount: number | null; original_currency: string | null };

/** `rate` = units of `to` per 1 unit of the current main currency. Returns how many rows changed. */
export function changeMainCurrency(uid: string, to: CurrencyCode, rate: number, expectedFrom?: CurrencyCode): { converted: number } {
  const from = expectedFrom ?? getUserCurrency(uid);
  if (from === to) return { converted: 0 };
  if (!(rate > 0)) throw new Error("rate must be positive");
  const d = db();
  const conv = (minor: number) => convertMinor(minor, from, to, rate);
  const conv0 = (minor: number) => (minor > 0 ? conv(minor) : 0);
  let converted = 0;

  const rewrite = (table: "transactions" | "pending_transactions") => {
    const rows = d.prepare(`select id, amount, original_amount, original_currency from ${table} where user_id = ?`).all(uid) as unknown as MoneyRow[];
    const set = d.prepare(`update ${table} set amount = ?, original_amount = ?, original_currency = ?, fx_rate = ? where id = ? and user_id = ?`);
    const out = new Map<string, number>();
    for (const r of rows) {
      let next: [number, number | null, string | null, number | null];
      if (r.original_currency === to && r.original_amount) next = [r.original_amount, null, null, null];
      else if (isCurrency(r.original_currency) && r.original_amount) {
        const amount = conv(r.amount);
        next = [amount, r.original_amount, r.original_currency, toMajor(amount, to) / toMajor(r.original_amount, r.original_currency)];
      } else next = [conv(r.amount), r.amount, from, rate];
      set.run(...next, r.id, uid);
      out.set(r.id, next[0]);
      converted++;
    }
    return out;
  };

  tx(() => {
    // The rate was fetched for `from`; if the currency moved on meanwhile, converting would mix two currencies.
    if (getUserCurrency(uid) !== from) throw new CurrencyChanged();
    const goals = d.prepare("select id, status, completed_at, target_amount, current_amount from financial_goals where user_id = ?").all(uid) as {
      id: string;
      status: string;
      completed_at: string | null;
      target_amount: number;
      current_amount: number;
    }[];
    const reached = new Set(goals.filter((g) => g.current_amount >= g.target_amount).map((g) => g.id));
    const newBalance = new Map<string, number>();
    const newTx = rewrite("transactions");
    rewrite("pending_transactions");

    withGoalSyncPaused(() => {
      const contribs = d
        .prepare(
          `select g.id, g.goal_id, g.kind, g.amount, g.transaction_id, t.amount as old_tx_amount
           from goal_contributions g left join (select id, original_amount as amount from transactions where user_id = ? and original_currency = ?) t on t.id = g.transaction_id
           where g.user_id = ? order by g.goal_id`,
        )
        .all(uid, from, uid) as { id: string; goal_id: string; kind: string; amount: number; transaction_id: string | null; old_tx_amount: number | null }[];
      const byGoal = new Map<string, { id: string; kind: string; amount: number }[]>();
      for (const c of contribs) {
        // A spend that paid exactly for a purchase stays exactly that purchase's amount.
        const linked = c.kind === "spend" && c.transaction_id && c.old_tx_amount === c.amount ? newTx.get(c.transaction_id) : undefined;
        const list = byGoal.get(c.goal_id) ?? [];
        list.push({ id: c.id, kind: c.kind, amount: linked ?? conv(c.amount) });
        byGoal.set(c.goal_id, list);
      }
      const setC = d.prepare("update goal_contributions set amount = ? where id = ? and user_id = ?");
      for (const [goalId, list] of byGoal) {
        // Rounding each entry can leave money out going past money in by a few units; take it off the largest outgoing entry.
        let balance = list.reduce((a, c) => a + (c.kind === "deposit" ? c.amount : -c.amount), 0);
        if (balance < 0) {
          const outs = list.filter((c) => c.kind !== "deposit").sort((a, b) => b.amount - a.amount);
          for (const o of outs) {
            if (balance >= 0) break;
            const cut = Math.min(-balance, o.amount - 1);
            o.amount -= cut;
            balance += cut;
          }
        }
        for (const c of list) setC.run(c.amount, c.id, uid);
        newBalance.set(goalId, balance);
        converted += list.length;
      }
      const goalRows = d.prepare("select id, target_amount, monthly_plan from financial_goals where user_id = ?").all(uid) as { id: string; target_amount: number; monthly_plan: number | null }[];
      const setG = d.prepare("update financial_goals set target_amount = ?, monthly_plan = ? where id = ? and user_id = ?");
      for (const g of goalRows) {
        // A goal that had reached its target still has: rounding each entry may leave the balance a unit short.
        const target = conv(g.target_amount);
        const balance = newBalance.get(g.id) ?? 0;
        setG.run(reached.has(g.id) && balance > 0 && balance < target ? balance : target, g.monthly_plan ? conv(g.monthly_plan) : null, g.id, uid);
      }
      d.prepare(
        `update financial_goals set current_amount = (select coalesce(sum(case when kind = 'deposit' then amount else -amount end), 0) from goal_contributions c where c.goal_id = financial_goals.id)
         where user_id = ?`,
      ).run(uid);
    });

    // Rounding must not complete or reopen a goal.
    const restore = d.prepare("update financial_goals set status = ?, completed_at = ? where id = ? and user_id = ?");
    for (const g of goals) restore.run(g.status, g.completed_at, g.id, uid);

    const fp = d.prepare(`select ${PROFILE_MONEY.join(", ")} from financial_profiles where user_id = ?`).get(uid) as Record<string, number> | undefined;
    if (fp) d.prepare(`update financial_profiles set ${PROFILE_MONEY.map((k) => `${k} = ?`).join(", ")} where user_id = ?`).run(...PROFILE_MONEY.map((k) => conv0(fp[k] ?? 0)), uid);
    // Every account that can reach this has a profile (onboarding creates it); upsertProfile would need the name.
    d.prepare("update user_profiles set currency = ? where user_id = ?").run(to, uid);
  });
  return { converted };
}

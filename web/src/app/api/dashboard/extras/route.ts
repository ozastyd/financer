import { NextResponse } from "next/server";
import { addDays, todayJakarta } from "@/lib/date";
import { recentTransactions, recordedDays } from "@/lib/db";
import { requireUser } from "@/lib/server";

/**
 * Small facts for Beranda widgets that the period dashboard doesn't carry:
 * the latest records, and the recording streak (days in a row with at least
 * one record, ending today, or yesterday when today has none yet).
 */
export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const today = todayJakarta();
  const days = new Set(recordedDays(auth.uid, addDays(today, -365), today));
  let streak = 0;
  for (let d = days.has(today) ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) streak++;
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return { date, recorded: days.has(date) };
  });
  const recent = recentTransactions(auth.uid).map((t) => ({ ...t, amount: Number(t.amount) }));
  return NextResponse.json({ recent, streak, week }, { headers: { "cache-control": "no-store" } });
}

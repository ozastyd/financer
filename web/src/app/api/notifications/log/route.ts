import { NextResponse } from "next/server";
import { addDays, todayJakarta } from "@/lib/date";
import { notificationReads } from "@/lib/db";
import { requireUser } from "@/lib/server";

/** Enough history for the longest view (30 days) plus the 30 before it. */
const DAYS = 60;

/** Notifications read per day, oldest first, with empty days filled in. */
export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const today = todayJakarta();
  const from = addDays(today, -(DAYS - 1));
  const byDay = new Map(notificationReads(auth.uid, from).map((r) => [r.day, r]));
  const days = Array.from({ length: DAYS }, (_, i) => {
    const day = addDays(from, i);
    const r = byDay.get(day);
    return { date: day, read: r?.read ?? 0, unread: r?.unread ?? 0 };
  });
  return NextResponse.json({ days }, { headers: { "cache-control": "no-store" } });
}

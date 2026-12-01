import { UUID_RE } from "@/lib/api";
import { NextResponse } from "next/server";
import { addDays, todayJakarta } from "@/lib/date";
import { hideFromHistory, notificationHistory, notificationReads } from "@/lib/db";
import { requireUser } from "@/lib/server";

/**
 * "Riwayat pembacaan": the latest notifications read into transactions, plus
 * how many supported notifications were read or skipped in the last 7 days.
 */
export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const week = notificationReads(auth.uid, addDays(todayJakarta(), -6)).reduce(
    (sum, d) => ({ read: sum.read + Number(d.read), unread: sum.unread + Number(d.unread) }),
    { read: 0, unread: 0 },
  );
  const items = notificationHistory(auth.uid).map((r) => ({ ...r, amount: Number(r.amount) }));
  return NextResponse.json({ items, week }, { headers: { "cache-control": "no-store" } });
}

/** Removes one entry from the history list only; the inbox and transactions stay as they are. */
export async function DELETE(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Data tidak valid." }, { status: 400 });
  hideFromHistory(auth.uid, id);
  return NextResponse.json({ ok: true });
}

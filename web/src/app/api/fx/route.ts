import { NextResponse, type NextRequest } from "next/server";
import { bad } from "@/lib/api";
import { CURRENCIES, isCurrency } from "@/lib/currency";
import { isValidDate, todayJakarta } from "@/lib/date";
import { getUserCurrency } from "@/lib/db";
import { FxUnavailable, getRate } from "@/lib/fx";
import { makeLimiter, requireUser } from "@/lib/server";

const perUser = makeLimiter(120, 60 * 60 * 1000);

/** Rate from a foreign currency to the user's main currency, for the live preview. */
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const q = req.nextUrl.searchParams;
  const from = q.get("from");
  if (!isCurrency(from)) return bad("Mata uang tidak dikenal.");
  const date = q.get("date") ?? todayJakarta();
  if (!isValidDate(date)) return bad("Tanggal tidak valid.");
  const wait = perUser.blocked(auth.uid);
  if (wait) return NextResponse.json({ error: "Terlalu sering. Coba lagi sebentar lagi." }, { status: 429, headers: { "retry-after": String(wait) } });
  perUser.hit(auth.uid);

  const to = getUserCurrency(auth.uid);
  try {
    const r = await getRate(from, to, date);
    return NextResponse.json({ from, to, ...r });
  } catch (e) {
    if (e instanceof FxUnavailable) {
      return NextResponse.json({ error: `Kurs belum bisa diambil. Isi jumlah dalam ${CURRENCIES[to].name} manual.` }, { status: 503 });
    }
    throw e;
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { bad, parseBody } from "@/lib/api";
import { CURRENCIES, CURRENCY_CODES, isCurrency } from "@/lib/currency";
import { CurrencyChanged, changeMainCurrency } from "@/lib/currency-change";
import { todayJakarta } from "@/lib/date";
import { backupBeforeChange, db, getUserCurrency, getUserProfile } from "@/lib/db";
import { FxUnavailable, getRate } from "@/lib/fx";
import { dbError, makeLimiter, requireUser } from "@/lib/server";

const perUser = makeLimiter(5, 60 * 60 * 1000);
const previews = makeLimiter(60, 60 * 60 * 1000);
const UNAVAILABLE = "Kurs belum bisa diambil. Coba lagi nanti.";

/** Preview for the confirmation sheet: today's rate and how many records would change. */
export async function GET(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const wait = previews.blocked(auth.uid);
  if (wait) return NextResponse.json({ error: "Terlalu sering. Coba lagi sebentar lagi." }, { status: 429, headers: { "retry-after": String(wait) } });
  previews.hit(auth.uid);
  const to = new URL(req.url).searchParams.get("to");
  if (!isCurrency(to)) return bad("Mata uang tidak dikenal.");
  const from = getUserCurrency(auth.uid);
  const count = (db().prepare("select (select count(*) from transactions where user_id = ?) + (select count(*) from financial_goals where user_id = ?) as n").get(auth.uid, auth.uid) as { n: number }).n;
  try {
    const r = await getRate(from, to, todayJakarta());
    return NextResponse.json({ from, to, rate: r.rate, date: r.date, stale: r.stale, count });
  } catch (e) {
    if (e instanceof FxUnavailable) return bad(UNAVAILABLE, 503);
    throw e;
  }
}

const body = z.object({ to: z.enum(CURRENCY_CODES) });

/** Switches the main currency, converting everything recorded at today's rate. Backs up first. */
export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const input = await parseBody(req, body);
  if (input instanceof NextResponse) return input;
  if (!getUserProfile(auth.uid)) return bad("Lengkapi profilmu dulu.");
  const from = getUserCurrency(auth.uid);
  if (from === input.to) return NextResponse.json({ ok: true, converted: 0 });
  const wait = perUser.blocked(auth.uid);
  if (wait) return NextResponse.json({ error: "Terlalu sering ganti mata uang. Coba lagi nanti." }, { status: 429, headers: { "retry-after": String(wait) } });
  perUser.hit(auth.uid);

  let rate: number;
  try {
    rate = (await getRate(from, input.to, todayJakarta())).rate;
  } catch (e) {
    if (e instanceof FxUnavailable) return bad(UNAVAILABLE, 503);
    throw e;
  }
  try {
    backupBeforeChange(`currency-${auth.uid.slice(0, 8)}`);
    // Fails without changing anything if another request switched the currency meanwhile.
    const { converted } = changeMainCurrency(auth.uid, input.to, rate, from);
    console.info(`currency: ${from} -> ${input.to} at ${rate}, ${converted} rows`);
    return NextResponse.json({ ok: true, converted, currency: input.to, name: CURRENCIES[input.to].name });
  } catch (e) {
    if (e instanceof CurrencyChanged) return bad(e.message, 409);
    return dbError(e, "Gagal mengganti mata uang. Tidak ada yang berubah.");
  }
}

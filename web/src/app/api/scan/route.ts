import { NextResponse } from "next/server";
import { todayJakarta } from "@/lib/date";
import { convertMinor } from "@/lib/currency";
import { findSimilarTransaction, getUserCurrency, listCategories } from "@/lib/db";
import { type Rate, getRate } from "@/lib/fx";
import { ScanError, scanEnabled, scanImage, scanPdf } from "@/lib/scan";
import { makeLimiter, requireUser } from "@/lib/server";
import { bodyTooLarge, sniffType } from "@/lib/upload";

// Reads an uploaded receipt photo, bank-app screenshot or statement PDF and
// returns the transactions found, for the user to review before saving.
// The file is never stored.

const MAX_BYTES = 10 * 1024 * 1024;
// Each scan uses the shared free-tier vision quota; keep one account from using it all.
// Rows that move money between the user's own pockets are not spending: an
// e-wallet top-up is spent later (and recorded then), cash from an ATM too.
const TRANSFER_RULES: { kind: "topup" | "atm" | "own"; re: RegExp }[] = [
  { kind: "topup", re: /top\s?-?up|isi\s?saldo|reload\s?(saldo|wallet)/i },
  { kind: "atm", re: /tarik\s?tunai|penarikan\s?tunai|\batm\b/i },
  { kind: "own", re: /rek(ening)?\s?sendiri|pindah\s?(dana|buku)|own\s?account|tabungan\s?sendiri/i },
];
const transferKind = (description: string, type: string) => (type === "expense" ? (TRANSFER_RULES.find((r) => r.re.test(description))?.kind ?? null) : null);

const perUser = makeLimiter(30, 60 * 60 * 1000);

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  if (!scanEnabled) return NextResponse.json({ error: "Fitur scan sedang tidak tersedia." }, { status: 503 });

  const wait = perUser.blocked(auth.uid);
  if (wait) return NextResponse.json({ error: "Kamu sudah banyak scan dalam sejam terakhir." }, { status: 429, headers: { "retry-after": String(wait) } });

  if (bodyTooLarge(req, MAX_BYTES)) return NextResponse.json({ error: "File terlalu besar (maksimal 10 MB)." }, { status: 413 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "File tidak terkirim. Coba lagi." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Pilih foto atau file dulu." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "File terlalu besar (maksimal 10 MB)." }, { status: 413 });
  const buf = Buffer.from(await file.arrayBuffer());
  // What the file really is, from its bytes (not its name or the browser's label).
  const kind = sniffType(buf);
  if (!kind) return NextResponse.json({ error: "Format belum didukung. Pakai foto (JPG/PNG) atau PDF." }, { status: 415 });
  const isPdf = kind === "pdf";
  const password = form.get("password");
  if (typeof password === "string" && password.length > 200) return NextResponse.json({ error: "Kata sandi PDF terlalu panjang." }, { status: 400 });

  perUser.hit(auth.uid);
  const categories = listCategories(auth.uid);
  const today = todayJakarta();
  const main = getUserCurrency(auth.uid);
  try {
    const result = isPdf
      ? await scanPdf(buf, typeof password === "string" && password ? password : undefined, categories, today, Date.now() + 60_000, main)
      : await scanImage(buf, categories, today, main);
    // A foreign document: show what it comes to in the main currency. Saving converts
    // again on the server (lib/convert); this is for the review screen and duplicates.
    let fx: Rate | null = null;
    if (result.currency !== main) fx = await getRate(result.currency, main, result.date ?? today).catch(() => null);
    const inMain = (minor: number) => (result.currency === main ? minor : fx ? convertMinor(minor, result.currency, main, fx.rate) : null);
    const tolerance = result.currency === main ? 0 : 0.02;
    const transactions = result.transactions.map((t) => {
      const converted = inMain(t.amount);
      const match = t.date && converted ? (findSimilarTransaction(auth.uid, t.date, t.type, converted, tolerance) ?? null) : null;
      return { ...t, converted, duplicate: Boolean(match), match, transfer: transferKind(t.description, t.type) };
    });
    const totalConverted = result.total ? inMain(result.total) : null;
    const receiptMatch =
      result.kind === "receipt" && result.date && totalConverted ? (findSimilarTransaction(auth.uid, result.date, "expense", totalConverted, tolerance) ?? null) : null;
    return NextResponse.json({ ...result, main, fx, totalConverted, transactions, receiptMatch, source: isPdf ? "pdf" : "image" });
  } catch (e) {
    if (e instanceof ScanError) {
      const status = e.code === "busy" ? 429 : e.code === "password" ? 422 : 422;
      return NextResponse.json(
        { error: e.message, code: e.code },
        { status, headers: e.retryAfter ? { "retry-after": String(e.retryAfter) } : undefined },
      );
    }
    console.error("scan: failed", e instanceof Error ? e.name : "");
    return NextResponse.json({ error: "Gagal membaca file. Coba lagi.", code: "failed" }, { status: 502 });
  }
}

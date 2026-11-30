import { CURRENCIES, type CurrencyCode, currencyScale, toMajor, toMinor } from "./currency";

const MINUS = "−";

export const MAX_AMOUNT = 1_000_000_000_000;

/* ---------- Multi-currency: amounts are integers in the currency's minor unit ---------- */

// The account's main currency. Set once data loads (AppProvider) or per request on
// the server; every formatter defaults to it so call sites stay short.
let current: CurrencyCode = "IDR";
export function setMainCurrency(c: CurrencyCode) {
  current = c;
}
export function mainCurrency(): CurrencyCode {
  return current;
}

const numberFormats = new Map<number, Intl.NumberFormat>();
function numberIn(decimals: number): Intl.NumberFormat {
  let f = numberFormats.get(decimals);
  if (!f) {
    f = new Intl.NumberFormat("id-ID", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    numberFormats.set(decimals, f);
  }
  return f;
}

function body(minor: number, c: CurrencyCode): string {
  const { symbol, decimals } = CURRENCIES[c];
  return `${symbol}${numberIn(decimals).format(toMajor(Math.abs(minor), c))}`;
}

/** Rp1.500.000 · RM67,40 · −US$12,50 */
export function formatMoney(minor: number, c: CurrencyCode = current): string {
  const n = Math.round(minor);
  return n < 0 ? `${MINUS}${body(n, c)}` : body(n, c);
}

/** +Rp350.000 / −RM12,00. Zero has no sign. */
export function formatSignedMoney(minor: number, c: CurrencyCode = current): string {
  const n = Math.round(minor);
  if (n === 0) return body(0, c);
  return `${n > 0 ? "+" : MINUS}${body(n, c)}`;
}

/** Chart-centre short form: "1,2 jt" for Rupiah (unchanged), "RM1,25 jt" for others. */
export function formatShortMoney(minor: number, c: CurrencyCode = current): string {
  const major = Math.round(toMajor(minor, c));
  if (c === "IDR") return formatShort(major);
  const s = formatShort(major);
  return s.startsWith(MINUS) ? `${MINUS}${CURRENCIES[c].symbol}${s.slice(1)}` : `${CURRENCIES[c].symbol}${s}`;
}

/**
 * A Rupiah-sized step or threshold ("round to Rp5.000", "worth mentioning above
 * Rp10.000") as a round amount in another currency, in its minor units. Uses the
 * rough fixed scale, never live rates: RM1, RM2, RM10, RM200.
 */
export function idrStep(idr: number, c: CurrencyCode = current): number {
  if (c === "IDR") return idr;
  const x = idr / currencyScale(c);
  const k = 10 ** Math.floor(Math.log10(x));
  const m = x / k;
  const nice = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * k;
  return Math.max(1, toMinor(nice, c));
}

/** "1 RM = Rp4.458", or "RM1 = Rp4.458" when one unit of `from` is worth less than a cent of `to`. */
export function rateText(rate: number, from: CurrencyCode, to: CurrencyCode): string {
  if (toMinor(rate, to) >= 1) return `1 ${CURRENCIES[from].symbol} = ${formatMoney(toMinor(rate, to), to)}`;
  return `${CURRENCIES[to].symbol}1 = ${formatMoney(toMinor(1 / rate, from), from)}`;
}

/** Short form for tight spots, sign dropped: Rp910 rb, Rp1,2 jt, RM67,40. */
export function shortMoney(minor: number, c: CurrencyCode = current): string {
  const a = Math.abs(toMajor(minor, c));
  const { symbol } = CURRENCIES[c];
  if (a >= 1_000_000) return `${symbol}${(a / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  if (a >= 1_000) return `${symbol}${Math.round(a / 1_000).toLocaleString("id-ID")} rb`;
  return formatMoney(Math.abs(minor), c);
}

/**
 * Typed text → minor units. Rupiah keeps digits-only parsing ("1.500.000").
 * For currencies with decimals, the last "," or "." followed by 1–2 digits is the
 * decimal mark ("67,40", "67.4", "1.500,50", "1,500.50").
 */
export function parseMoneyInput(text: string, c: CurrencyCode = current): number | null {
  if (CURRENCIES[c].decimals === 0) return parseWholeInput(text);
  const clean = text.replace(/[^\d.,]/g, "");
  if (!/\d/.test(clean)) return null;
  const m = clean.match(/^(.*?)[.,](\d{1,2})$/);
  const whole = (m ? m[1] : clean).replace(/\D/g, "") || "0";
  const frac = m ? m[2].padEnd(2, "0") : "00";
  const n = Number(whole) * 100 + Number(frac);
  if (!Number.isSafeInteger(n) || n > MAX_AMOUNT) return null;
  return n;
}

/** Minor units → text for an input field: 1500000 → "1.500.000", 6740 MYR → "67,40". */
export function formatMoneyInput(minor: number | null | undefined, c: CurrencyCode = current): string {
  if (minor == null) return "";
  return numberIn(CURRENCIES[c].decimals).format(toMajor(minor, c));
}

/** Compact label for chart centres: 2,93 jt · 750 rb · 1,2 M. */
export function formatShort(value: number): string {
  const n = Math.abs(value);
  const sign = value < 0 ? MINUS : "";
  const fmt = (x: number, unit: string) =>
    `${sign}${new Intl.NumberFormat("id-ID", { maximumFractionDigits: x < 10 ? 2 : 1 }).format(x)} ${unit}`;
  if (n >= 1_000_000_000) return fmt(n / 1_000_000_000, "M");
  if (n >= 1_000_000) return fmt(n / 1_000_000, "jt");
  if (n >= 1_000) return `${sign}${Math.floor(n / 1_000)} rb`;
  return `${sign}${n}`;
}

/** Digits only: "Rp 1.500.000" → 1500000 (whole-unit currencies). */
function parseWholeInput(text: string): number | null {
  const digits = text.replace(/\D/g, "");
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isSafeInteger(n) || n > MAX_AMOUNT) return null;
  return n;
}

export function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.max(0, Math.min(100, (part / whole) * 100));
}

/** 42,5% — one decimal only when needed. */
export function formatPercent(p: number): string {
  const r = Math.round(p * 10) / 10;
  return `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(r)}%`;
}

export function roundUpTo(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

export function roundDownTo(value: number, step: number): number {
  return Math.floor(value / step) * step;
}

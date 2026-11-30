// Currencies the app can count in or convert from. Amounts are always stored as
// integers in the currency's minor unit; Rupiah has no minor unit here (ISO
// lists 2 decimals, but nobody writes Rp15.000,00), so existing data is plain
// whole Rupiah.

export const CURRENCY_CODES = ["IDR", "MYR", "SGD", "USD", "EUR", "JPY", "THB", "AUD", "GBP", "CNY", "KRW", "SAR", "HKD", "PHP", "VND", "INR", "TWD", "AED"] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

type Info = { symbol: string; decimals: 0 | 2; name: string; /** published by the ECB (Frankfurter) */ ecb: boolean; /** rough Rupiah per unit, for thresholds only (never for conversion) */ scale: number };

export const CURRENCIES: Record<CurrencyCode, Info> = {
  IDR: { symbol: "Rp", decimals: 0, name: "Rupiah Indonesia", ecb: true, scale: 1 },
  MYR: { symbol: "RM", decimals: 2, name: "Ringgit Malaysia", ecb: true, scale: 4_450 },
  SGD: { symbol: "S$", decimals: 2, name: "Dolar Singapura", ecb: true, scale: 12_000 },
  USD: { symbol: "US$", decimals: 2, name: "Dolar Amerika", ecb: true, scale: 16_000 },
  EUR: { symbol: "€", decimals: 2, name: "Euro", ecb: true, scale: 17_000 },
  JPY: { symbol: "¥", decimals: 0, name: "Yen Jepang", ecb: true, scale: 105 },
  THB: { symbol: "฿", decimals: 2, name: "Baht Thailand", ecb: true, scale: 450 },
  AUD: { symbol: "A$", decimals: 2, name: "Dolar Australia", ecb: true, scale: 10_500 },
  GBP: { symbol: "£", decimals: 2, name: "Pound Inggris", ecb: true, scale: 20_000 },
  CNY: { symbol: "CN¥", decimals: 2, name: "Yuan Tiongkok", ecb: true, scale: 2_200 },
  KRW: { symbol: "₩", decimals: 0, name: "Won Korea", ecb: true, scale: 11 },
  SAR: { symbol: "SR", decimals: 2, name: "Riyal Saudi", ecb: false, scale: 4_300 },
  HKD: { symbol: "HK$", decimals: 2, name: "Dolar Hong Kong", ecb: true, scale: 2_050 },
  PHP: { symbol: "₱", decimals: 2, name: "Peso Filipina", ecb: true, scale: 280 },
  VND: { symbol: "₫", decimals: 0, name: "Dong Vietnam", ecb: false, scale: 0.62 },
  INR: { symbol: "₹", decimals: 2, name: "Rupee India", ecb: true, scale: 190 },
  TWD: { symbol: "NT$", decimals: 2, name: "Dolar Taiwan", ecb: false, scale: 500 },
  AED: { symbol: "AED", decimals: 2, name: "Dirham UEA", ecb: false, scale: 4_400 },
};

export function isCurrency(x: unknown): x is CurrencyCode {
  return typeof x === "string" && (CURRENCY_CODES as readonly string[]).includes(x);
}

const factor = (c: CurrencyCode) => 10 ** CURRENCIES[c].decimals;

/** 67.4 MYR → 6740 (sen). Rounds away float noise. */
export function toMinor(major: number, c: CurrencyCode): number {
  return Math.round(major * factor(c));
}

/** 6740 MYR → 67.4 */
export function toMajor(minor: number, c: CurrencyCode): number {
  return minor / factor(c);
}

/** `minor` of `from` at `rate` (to per 1 from), in minor units of `to`; never below 1. */
export function convertMinor(minor: number, from: CurrencyCode, to: CurrencyCode, rate: number): number {
  return Math.max(1, toMinor(toMajor(minor, from) * rate, to));
}

/** Rough Rupiah per unit, for "is this amount worth mentioning" thresholds. */
export function currencyScale(c: CurrencyCode): number {
  return CURRENCIES[c].scale;
}

// Longest/most specific first: "US$" before "$", "S$" before "$".
const SYMBOLS: [RegExp, CurrencyCode][] = [
  [/US\$/i, "USD"],
  [/S\$/i, "SGD"],
  [/A\$/i, "AUD"],
  [/HK\$/i, "HKD"],
  [/NT\$/i, "TWD"],
  [/CN¥|RMB/i, "CNY"],
  [/(^|[^a-z])RM(?![a-z])/i, "MYR"],
  [/(^|[^a-z])Rp(?![a-z])/i, "IDR"],
  [/€/, "EUR"],
  [/£/, "GBP"],
  [/¥/, "JPY"],
  [/฿/, "THB"],
  [/₩/, "KRW"],
  [/₱/, "PHP"],
  [/₫/, "VND"],
  [/₹/, "INR"],
  [/\$/, "USD"],
];

/** Finds a currency hint in typed or scanned text ("RM67.40", "S$ 8", "120 aud"). */
export function detectCurrency(text: string): CurrencyCode | null {
  const code = text.match(/(?:^|[^a-z])([a-z]{3})(?![a-z])/gi);
  if (code) {
    for (const m of code) {
      const c = m.replace(/[^a-z]/gi, "").toUpperCase();
      if (isCurrency(c)) return c;
    }
  }
  for (const [re, c] of SYMBOLS) if (re.test(text)) return c;
  return null;
}

const BY_ZONE: Record<string, CurrencyCode> = {
  "Asia/Kuala_Lumpur": "MYR",
  "Asia/Kuching": "MYR",
  "Asia/Singapore": "SGD",
  "Asia/Bangkok": "THB",
  "Asia/Tokyo": "JPY",
  "Asia/Seoul": "KRW",
  "Asia/Manila": "PHP",
  "Asia/Ho_Chi_Minh": "VND",
  "Asia/Hong_Kong": "HKD",
  "Asia/Shanghai": "CNY",
  "Asia/Taipei": "TWD",
  "Asia/Kolkata": "INR",
  "Asia/Dubai": "AED",
  "Asia/Riyadh": "SAR",
  "Australia/Sydney": "AUD",
  "Australia/Melbourne": "AUD",
  "Europe/London": "GBP",
};

const BY_REGION: Record<string, CurrencyCode> = {
  ID: "IDR", MY: "MYR", SG: "SGD", US: "USD", JP: "JPY", TH: "THB", AU: "AUD", GB: "GBP", CN: "CNY", KR: "KRW",
  SA: "SAR", HK: "HKD", PH: "PHP", VN: "VND", IN: "INR", TW: "TWD", AE: "AED",
  DE: "EUR", FR: "EUR", NL: "EUR", IT: "EUR", ES: "EUR", BE: "EUR", AT: "EUR", IE: "EUR", PT: "EUR", FI: "EUR",
};

/**
 * A first guess at someone's main currency from where their phone thinks it is:
 * time zone first (Asia/Kuala_Lumpur → MYR), then the language's region, else Rupiah.
 */
export function guessCurrency(
  timeZone = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "",
  language = typeof navigator !== "undefined" ? navigator.language : "",
): CurrencyCode {
  if (BY_ZONE[timeZone]) return BY_ZONE[timeZone];
  if (timeZone.startsWith("Europe/")) return "EUR";
  if (timeZone.startsWith("America/") && /^en|^es-US/.test(language)) return "USD";
  const region = language.split("-")[1]?.toUpperCase();
  return (region && BY_REGION[region]) || "IDR";
}

/** The same written number in another currency's minor units (fixing a wrongly detected currency). */
export function rescaleMinor(minor: number, from: CurrencyCode, to: CurrencyCode): number {
  return toMinor(toMajor(minor, from), to);
}

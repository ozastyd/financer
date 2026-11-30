import "server-only";

import { CURRENCIES, type CurrencyCode, convertMinor, isCurrency, toMajor } from "./currency";
import { getUserCurrency } from "./db";
import { getRate } from "./fx";

// The one place a foreign amount becomes a main-currency amount. Every write path
// (add, edit, batch, scan save, inbox accept) goes through here.

export type AmountInput = {
  amount: number;
  transaction_date: string;
  original_amount?: number | null;
  original_currency?: string | null;
  /** The user changed the converted value themselves (e.g. to match the bank charge). */
  amount_edited?: boolean;
};

export type Existing = { amount: number; original_amount: number | null; original_currency: string | null; fx_rate: number | null };

export type Resolved = { amount: number; original_amount: number | null; original_currency: CurrencyCode | null; fx_rate: number | null };

/** Shown when a conversion is needed but no rate can be found at all. */
export function fxUnavailableMessage(uid: string): string {
  return `Kurs belum bisa diambil. Isi jumlah dalam ${CURRENCIES[getUserCurrency(uid)].name} manual.`;
}

/** Request fields without the amount_edited flag, ready for the database. */
export function withoutFlag<T extends { amount_edited?: boolean }>(input: T): Omit<T, "amount_edited"> {
  const copy = { ...input };
  delete copy.amount_edited;
  return copy;
}

const plain = (amount: number): Resolved => ({ amount, original_amount: null, original_currency: null, fx_rate: null });

/** Throws FxUnavailable (from ./fx) when a conversion is needed and no rate exists. */
export async function resolveAmount(uid: string, input: AmountInput, existing?: Existing): Promise<Resolved> {
  const main = getUserCurrency(uid);
  const orig = input.original_currency;
  const origAmount = input.original_amount;
  if (!isCurrency(orig) || !origAmount) return plain(input.amount);
  // Typed in what is (now) the main currency: that is the amount.
  if (orig === main) return plain(origAmount);

  // An edit that leaves the foreign amount alone keeps its saved value and rate.
  if (existing && !input.amount_edited && existing.original_amount === origAmount && existing.original_currency === orig) {
    return { amount: existing.amount, original_amount: origAmount, original_currency: orig, fx_rate: existing.fx_rate };
  }

  if (input.amount_edited) {
    return { amount: input.amount, original_amount: origAmount, original_currency: orig, fx_rate: toMajor(input.amount, main) / toMajor(origAmount, orig) };
  }

  const { rate } = await getRate(orig, main, input.transaction_date);
  // The main currency may have changed while waiting for the rate; start over with the new one.
  if (getUserCurrency(uid) !== main) return resolveAmount(uid, input, existing);
  const amount = convertMinor(origAmount, orig, main, rate);
  return { amount, original_amount: origAmount, original_currency: orig, fx_rate: rate };
}

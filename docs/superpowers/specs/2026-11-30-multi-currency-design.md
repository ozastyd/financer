# Multi-currency: main currency + foreign transactions

Date: 2026-11-30 · Status: awaiting approval (builder-checked)

## Why

The owner spends in Malaysian Ringgit as well as Rupiah. Today every amount in
Financer is whole Rupiah: an RM67,40 7-Eleven receipt is read by the scan AI as
Rp67 or Rp6.740, which silently corrupts totals, budgets and Coach advice.
Users should be able to (1) pick the currency the app counts in, and (2) record
a purchase in any other currency, typed or detected by the AI, converted to
their main currency at the current rate.

## Goals

- **Main currency per account** (`IDR` default). Every total, chart, budget,
  goal, onboarding figure and Coach answer is in it.
- **Foreign transactions**: a transaction can be entered in another currency;
  it is converted to the main currency at the day's rate when saved. The
  original amount, currency and rate are kept and shown on the row
  ("RM67,40 ≈ Rp241.000").
- **Detection**: the receipt/screenshot/PDF scanner and the iOS Shortcut
  capture return the currency they see; the add-transaction sheet guesses from
  text like "RM", "MYR", "$", "S$".
- **Changing main currency later** converts all existing money data at
  today's rate (owner's choice, option 1), after a confirmation screen and a
  DB backup.
- Free, keyless exchange-rate source, cached server-side.

## Non-goals

- Holding balances in several currencies (wallets per currency). There is one
  main currency; foreign amounts are converted on entry.
- Live re-valuation: a saved transaction never changes when rates move.
- Card/bank fee modelling. The converted amount is editable instead.
- Timezone / language changes. App stays Indonesian, dates stay Asia/Jakarta.
- Non-Indonesian bank notification parsing (Android AutoRecord stays IDR-only;
  if the main currency isn't IDR, notification amounts are treated as IDR
  foreign amounts and converted).

## Anti-goals (a failure even if it "works")

- Any existing IDR user sees a different number after the release.
- Mixing currencies in a sum without conversion anywhere (totals, Coach, export).
- Floating-point money: amounts stay integers.
- The app blocking a save because the rate service is down.

## Approaches considered

1. **Store everything in the main currency's minor units + keep the original
   on foreign rows (chosen).** Integers in the smallest unit of the main
   currency (IDR exponent 0 → unchanged data; MYR/USD exponent 2 → sen/cents).
   Totals stay simple sums. Rate is fixed at save time.
2. Store each transaction in its own currency and convert when displaying.
   Every total needs a rate lookup, history drifts with the market, Coach and
   SQL aggregates get much harder. Rejected.
3. Rupiah-only with foreign conversion. Smaller, but the owner asked for a
   selectable main currency. Rejected (it is phase 1 of the chosen approach).

Changing main currency: owner picked **convert everything at today's rate**
over "lock after first record" and "historical rate per record".

## Design

### Currencies

A fixed list in `lib/currency.ts`: code, symbol, decimals (ISO 4217
exponent), Indonesian name. Start with IDR, MYR, SGD, USD, EUR, JPY, THB,
AUD, GBP, CNY, KRW, SAR, HKD, PHP, VND, INR, TWD, AED (covers ECB set plus
common travel destinations). Formatting uses `Intl.NumberFormat("id-ID",
{ style: "currency", currency })` with decimals forced from the table, so
current users see exactly the same text. **IDR is overridden to 0
decimals** (ISO says 2, which would add ",00" to every Rupiah amount). Examples: so RM67,40,
Rp241.000, US$12,50, ¥1.200.

### Storage (SQLite, additive migration)

- `user_profiles.currency text not null default 'IDR'`.
- `transactions` and `pending_transactions`: nullable
  `original_amount integer` (minor units of `original_currency`),
  `original_currency text`, `fx_rate real` (main units per 1 original unit,
  for display only). All three set together or all null (check constraint).
- `amount` and every other money column keep meaning "minor units of the
  user's main currency". For IDR users nothing changes. The existing
  `amount <= 1e12` ceiling stays (1e12 sen = RM10 bn, fine).
- New table `fx_rates(base text, date text, rates_json text, source text,
  fetched_at text, primary key(base, date))`.

### Exchange rates (`lib/fx.ts`, server only)

- Primary: **Frankfurter** (`api.frankfurter.app/latest?from=XXX`), ECB
  reference rates, free, no key, updated once per working day.
- Fallback for codes ECB lacks (VND, SAR, AED, TWD…) or when Frankfurter
  fails: **open.er-api.com** (`/v6/latest/XXX`, free, no key, daily;
  attribution line in Profil › Bantuan).
- Cache one row per (base, date) in `fx_rates`; refetch at most every 6 h.
  If both sources fail, use the newest cached row and flag the rate as
  "kurs terakhir tanggal …". If there is no cached row at all, the save still
  succeeds as long as the user typed the converted amount themselves;
  otherwise the sheet asks them to.
- `GET /api/fx?from=MYR` → `{ to, rate, date, source, stale }` for the sheet's
  live preview. Rate-limited per user.

### Entering a foreign transaction

- Transaction sheet: a currency chip next to the amount field (default: main
  currency). Tapping it opens a searchable list, recent picks first. When a
  foreign currency is picked: the field takes that currency's decimals, and a
  live line under it shows "≈ Rp241.000 · kurs 1 RM = Rp3.578 (30 Nov)".
  The converted value is editable ("Ubah hasil konversi") for the real bank
  charge; editing it recomputes `fx_rate` for display.
- Typing "RM 67,40" / "$12.5" / "S$8" into the amount field switches the chip
  automatically.
- Server (`POST /api/transactions`, batch, edit) recomputes `amount` from the
  cached rate whenever `original_*` is sent, unless the request carries
  `amount_edited: true` (the user changed the converted value), in which case
  the client's `amount` is accepted as-is and `fx_rate` is derived from it.

### Scanning and capture

- `lib/scan.ts` prompt: return `currency` (ISO code) and amounts in that
  currency's minor units; examples for RM and US$. Validate with zod; unknown
  code → treat as main currency and mark the result for review.
- Scan review screen shows the detected currency as an editable chip and the
  converted total; rows saved with `original_*` filled.
- iOS Shortcut capture (`api/shortcut/capture`) uses the same scan path.
- `findSimilarTransaction` duplicate check compares converted amounts with a
  ±2 % tolerance when either side is foreign.

### Main currency setting

- **Onboarding**: currency picker on the first money step, pre-selected from
  the browser's time zone/locale (Asia/Kuala_Lumpur → MYR, else IDR).
  Onboarding amount inputs use it.
- **Profil › Akun & pengaturan › Mata uang utama**: shows current currency.
  Changing it opens a confirmation sheet: "Semua catatan, anggaran, tujuan
  dan profil keuangan akan dikonversi ke RM dengan kurs hari ini
  (1 RM = Rp3.578). Tindakan ini tidak bisa dibatalkan otomatis." Then:
  backup (`ops/backup-db.mjs` logic) → one SQLite transaction converting
  `transactions.amount`, `pending_transactions.amount`,
  `goal_contributions.amount`, `financial_goals.target_amount/monthly_plan`
  and every `financial_profiles` money column, rounding to the new minor
  unit (see "Goals on a currency change" below). Rows
  without `original_*` get `original_amount/currency/fx_rate` set to their
  old values so the history still shows "dulu Rp240.000". Rows that already
  had a foreign original keep it (if the original equals the new main
  currency, use it exactly instead of double conversion).
  If no rate is available, the change is refused with a friendly message.

### Formatting through the app

- Replace `formatRupiah / formatSigned / formatShort / parseRupiahInput /
  formatAmountInput` with currency-aware versions in `lib/money.ts` taking a
  `currency` (default from a module-level "current main currency" set by
  `AppProvider`, so ~150 client call sites don't all need threading). Keep
  the old names as thin aliases during the migration, then remove.
- Short form (chart centres, widgets): keep the Indonesian "rb / jt / M"
  words for every currency, prefixed with the symbol for non-IDR
  ("RM1,2 rb"); the app is in Indonesian, so the words stay consistent.
- Hardcoded "Rp" strings (~30) and the AnimatedRupiah component read the
  current currency.
- Server: Coach system prompt and fallback answers use the user's currency
  ("Tulis jumlah seperti RM1.500,00"); the question amount parser
  understands the main currency's symbol. CSV export adds
  `currency, original_amount, original_currency, fx_rate` columns.
- Thresholds that are Rupiah-specific (e.g. delta shown only if ≥ Rp10.000,
  `roundUpTo` steps, quick-amount chips, onboarding presets) get a per-
  currency scale (value in IDR × rough fixed factor table, not live rates).

### Testing

- Unit: currency formatting/parsing per currency, conversion rounding,
  fx cache + fallback + stale path, scan zod with currency, change-currency
  conversion (incl. rows whose original equals the new currency).
- Browser on a throwaway DB: add RM transaction, scan an RM receipt image,
  switch main currency IDR→MYR and back, check Beranda/Transaksi/Tujuan/
  Coach/export; existing IDR user sees identical numbers before/after.

### Rules settled after review (builder's calls, marked as such)

- **Edits keep the stored rate.** Editing description/category/date of a
  foreign row never touches `amount` or `fx_rate`. Conversion is recomputed
  only when `original_amount` or `original_currency` changes.
- **Rate date = the transaction's date.** Frankfurter supports past dates
  (`/YYYY-MM-DD?from=`), so backdated receipts use that day's ECB rate;
  `fx_rates` is keyed by (base, date). For fallback-only codes (open.er-api
  has no history on the free tier) or dates ECB has no rate for (weekends →
  Frankfurter returns the prior working day), the latest rate is used and
  the row's caption says which date it came from.
- **Goals on a currency change:** `financial_goals.current_amount` is
  derived by triggers from `goal_contributions`, so the change converts
  `goal_contributions.amount`, `financial_goals.target_amount` and
  `monthly_plan`; triggers recompute balances. Each goal's `status` and
  `completed_at` are saved before and restored after the conversion, so
  rounding can never complete or reopen a goal. A `spend` contribution
  linked to a transaction gets exactly the converted amount of that
  transaction.
- **No category budgets exist**; nothing to convert there.
- **CSV export** unions transactions and goal contributions; contribution
  rows get the main currency in `currency` and empty `original_*` columns.
- **Duplicate check** (`findSimilarTransaction`, used by scan and inbox):
  exact match stays for same-currency amounts; when the incoming amount was
  converted, match within ±2 % of the converted value.
- **Shortcut capture** lands in `pending_transactions` (via `addPending`),
  which gets the same `original_*` columns and carries them to the real
  transaction when approved.

## Left to the builder

Exact UI layout of the currency chip/list, the rough scale table values,
which Coach phrasing to use, file/test organisation, order of work.

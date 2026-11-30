# Multi-currency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each account counts money in a chosen main currency; transactions in other currencies (typed, scanned, captured) are converted to it at the ECB/open.er-api rate and keep their original amount.

**Architecture:** All money columns hold integer minor units of the user's main currency (IDR = exponent 0, so existing data is unchanged). Foreign rows carry `original_amount/original_currency/fx_rate`. A server-side `lib/fx.ts` fetches and caches daily rates; `lib/convert.ts` is the single place amounts are converted. Client formatting reads a module-level current currency set by `AppProvider`.

**Tech Stack:** Next.js 16 app router, React 19, TypeScript, `node:sqlite`, zod, vitest, Groq vision (scan), Frankfurter + open.er-api.com.

**Spec:** `docs/superpowers/specs/2026-11-30-multi-currency-design.md` (read it; this plan argues from it).

## Global Constraints

- Work in `/data/workspace/financer/app/web`. Never touch `/data/workspace/financer/data/financer.db`; tests and browser checks use a throwaway DB copy via `DATABASE_PATH`.
- **No git commits** until the owner says "yessir". "Checkpoint" steps = tsc + eslint + vitest green.
- Money is always an integer. No floats are stored except `fx_rate` (display only).
- IDR has 0 decimals (override ISO's 2). Existing IDR users must see byte-identical text.
- A save must never fail because the rate service is down (use newest cached rate; flag stale).
- UI copy in natural Indonesian, no tester wording. Tap targets ≥ 44 px, text ≥ 16 px for inputs.
- React compiler lint: no ref reads during render, no setState directly in effects.
- Don't `next build` in `web/` unless the restart is in the same command (deploy command in Task 11).

## Review Focus

1. **IDR user after release** sees identical numbers everywhere (Beranda, Transaksi, Tujuan, Coach, CSV) → Task 1 snapshot test of `formatMoney` vs old `formatRupiah` for IDR; Task 11 browser diff.
2. **Editing an old foreign row's description** must not revalue it → Task 4 test `edit keeps stored rate`.
3. **Rate service down with no cache** → typed amount with user-entered converted value still saves; auto-convert returns a clear error → Task 3 test `both sources fail, no cache`.
4. **Changing main currency twice (IDR→MYR→IDR)** must not compound rounding on rows whose original equals the new currency → Task 10 test `round trip restores originals exactly`.
5. **Scan returns a currency code not in the table, or decimals as "67.40"** → treated as main currency, flagged for review, no ×100 errors → Task 7 test.

---

### Task 1: Currency table and currency-aware money formatting

**Files:**
- Create: `src/lib/currency.ts`, `src/lib/currency.test.ts`
- Modify: `src/lib/money.ts`, `src/lib/money.test.ts`

**Interfaces:**
- Produces:
  - `type CurrencyCode = "IDR"|"MYR"|"SGD"|"USD"|"EUR"|"JPY"|"THB"|"AUD"|"GBP"|"CNY"|"KRW"|"SAR"|"HKD"|"PHP"|"VND"|"INR"|"TWD"|"AED"`
  - `CURRENCIES: Record<CurrencyCode, { symbol: string; decimals: 0|2; name: string; ecb: boolean }>` (IDR, JPY, KRW, VND decimals 0; `ecb` true for codes Frankfurter serves: all except SAR, VND, TWD, AED)
  - `isCurrency(x: unknown): x is CurrencyCode`
  - `toMinor(major: number, c: CurrencyCode): number` / `toMajor(minor: number, c: CurrencyCode): number`
  - `detectCurrency(text: string): CurrencyCode | null` — "RM", "MYR" → MYR; "S$","SGD" → SGD; "US$","USD","$" → USD; "€" → EUR; "¥","JPY" → JPY; "฿","THB" → THB; "Rp","IDR" → IDR; "£" → GBP; any listed ISO code word.
  - `money.ts`: `setMainCurrency(c)`, `mainCurrency()`, `formatMoney(minor, c = mainCurrency())`, `formatSignedMoney`, `formatShortMoney`, `parseMoneyInput(text, c = mainCurrency()): number | null` (returns minor units; accepts "67,40", "67.40", "1.500.000", "RM 67,40"), `formatAmountInput(minor, c)`. Keep `formatRupiah = (v) => formatMoney(v)` etc. as aliases (removed in Task 5).
  - `currencyScale(c): number` — rough fixed IDR-per-unit table for thresholds (MYR 3500, SGD 12000, USD 16000, EUR 17000, …; IDR 1), used as `idrThreshold / currencyScale(c)` converted to minor units.

- [ ] **Step 1: Tests** in `currency.test.ts` / `money.test.ts`:
  - `formatMoney(241000, "IDR") === formatRupiah_old(241000)` for a list of values incl. 0, negatives, 1e12 (copy old implementation into the test as reference).
  - `formatMoney(6740, "MYR") === "RM67,40"`; `formatMoney(1250, "USD") === "US$12,50"`; `formatMoney(1200, "JPY") === "¥1.200"` (assert with `.replace(/\s/g, " ")` normalising NBSP).
  - `parseMoneyInput("RM 67,40", "MYR") === 6740`; `parseMoneyInput("67.40","MYR") === 6740`; `parseMoneyInput("1.500.000","IDR") === 1500000`; `parseMoneyInput("67,4","MYR") === 6740`.
  - `detectCurrency("RM67.40") === "MYR"`, `("S$ 8") === "SGD"`, `("Rp 15.000") === "IDR"`, `("abc") === null`.
  - `formatShortMoney(1_200_000,"IDR") === "1,2 jt"` (unchanged) and `formatShortMoney(120000,"MYR")` starts with `"RM1,2 rb"`.
- [ ] **Step 2:** Run `npx vitest run src/lib/currency.test.ts src/lib/money.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Format via `Intl.NumberFormat("id-ID", { style: "currency", currency: c, minimumFractionDigits: d, maximumFractionDigits: d })`, but keep the existing `"Rp" + nf.format()` path for IDR so output is byte-identical. MYR symbol must render "RM" (Intl id-ID gives "MYR"): build `symbol + number` from the table for all codes instead of Intl's currency style.
- [ ] **Step 4:** Tests pass. **Checkpoint.**

### Task 2: Schema v5

**Files:**
- Modify: `src/lib/db.ts` (`SCHEMA_VERSION = 5`, `migrateToV5`, `SCHEMA`), `src/lib/types.ts`
- Create: `src/lib/db.test.ts` (helper: set `process.env.DATABASE_PATH` to a temp file before `await import("./db")`; reset `globalThis.__financerDb` between files)

**Interfaces:**
- Produces: columns `user_profiles.currency text not null default 'IDR'`; on `transactions` and `pending_transactions`: `original_amount integer`, `original_currency text`, `fx_rate real`, with check `(original_amount is null) = (original_currency is null) and (original_amount is null) = (fx_rate is null)` (add via `alter table` without the table check for old DBs; put the check in `SCHEMA` for new ones and enforce in zod); table `fx_rates(base text, date text, rates_json text not null, source text not null, fetched_at text not null, primary key (base, date))`.
- `Transaction` type gains `original_amount: number|null; original_currency: CurrencyCode|null; fx_rate: number|null`; `UserProfile` gains `currency: CurrencyCode`.
- `getUserCurrency(uid): CurrencyCode`.

- [ ] **Step 1: Test** `migrates a v4 DB`: create a v4 DB with one transaction, open via `db()`, assert `user_version = 5`, new columns exist and are null, amount unchanged, `getUserCurrency` = "IDR".
- [ ] **Step 2:** FAIL → **Step 3:** implement (call `migrateToV5` for version 2–4 chains; idempotent `pragma table_info` checks like `migrateToV4`) → **Step 4:** PASS. Make `transactionsPage`, `getTransaction`, `recentTransactions`, `listPending` select the new columns. **Checkpoint.**

### Task 3: Exchange rates service + `/api/fx`

**Files:**
- Create: `src/lib/fx.ts`, `src/lib/fx.test.ts`, `src/app/api/fx/route.ts`

**Interfaces:**
- Produces: `getRate(from: CurrencyCode, to: CurrencyCode, date: string /*YYYY-MM-DD*/): Promise<{ rate: number; date: string; source: "ecb"|"er-api"|"cache"; stale: boolean }>` — `rate` = units of `to` per 1 unit of `from` (major units). Throws `FxUnavailable` when nothing is available.
  - Same currency → `{rate:1, date, source:"ecb", stale:false}` without I/O.
  - Both `ecb`: Frankfurter `https://api.frankfurter.app/{date|latest}?from=FROM&to=TO` (date in the past → historical; today → `latest`). Otherwise open.er-api `https://open.er-api.com/v6/latest/FROM` (latest only; result `date` = its `time_last_update_utc` date).
  - Cache in `fx_rates` keyed (base=FROM, date=returned rate date); reuse a row fetched < 6 h ago for "today"; historical rows never refetched. On network failure use newest row for FROM with `stale: true`. 8 s timeout per request (`AbortSignal.timeout`).
- `GET /api/fx?from=MYR&date=2026-11-30` (requireUser; `to` = user's currency) → `{ to, rate, date, source, stale }`; 503 `{error:"Kurs belum bisa diambil. Isi jumlah dalam {main} manual."}` on `FxUnavailable`. Limiter `makeLimiter(120, 1h)`.

- [ ] **Step 1: Tests** with `vi.stubGlobal("fetch", …)` and temp DB: ECB path builds the right URL and caches; second call within 6 h makes no fetch; non-ECB uses er-api; ECB fails → er-api fallback; both fail with old cache → `stale: true`; both fail, no cache → throws `FxUnavailable`; past date hits `/2026-11-02?from=`.
- [ ] **Steps 2–4:** FAIL → implement → PASS. **Checkpoint.**

### Task 4: Server-side conversion on every write path

**Files:**
- Create: `src/lib/convert.ts`, `src/lib/convert.test.ts`
- Modify: `src/lib/schemas.ts` (`transactionInput` adds optional `original_amount` (amountSchema), `original_currency` (enum of codes), `amount_edited` boolean; `amount` stays required but is ignored unless `amount_edited` or no original), `src/app/api/transactions/route.ts`, `src/app/api/transactions/[id]/route.ts`, `src/app/api/transactions/batch/route.ts`, `src/app/api/inbox/[id]/route.ts` (accept pending), `src/lib/db.ts` (`acceptPending`, `addPending` carry originals)

**Interfaces:**
- Consumes: `getRate`, `toMajor`, `getUserCurrency`.
- Produces: `resolveAmount(uid, input: {amount:number; original_amount?:number|null; original_currency?:CurrencyCode|null; amount_edited?:boolean; transaction_date:string}, existing?: {amount:number; original_amount:number|null; original_currency:string|null; fx_rate:number|null}): Promise<{ amount:number; original_amount:number|null; original_currency:CurrencyCode|null; fx_rate:number|null }>`
  - No original, or original_currency === main → plain row (originals null).
  - `existing` given and original amount+currency unchanged and not `amount_edited` → return existing amount/rate unchanged (**edit keeps rate**).
  - `amount_edited` → keep client amount; `fx_rate = toMajor(amount, main) / toMajor(original_amount, orig)`.
  - else `amount = round(toMinor(toMajor(original_amount, orig) * rate, main))`, min 1.
  - `FxUnavailable` without `amount_edited` → API returns 503 with the `/api/fx` message.

- [ ] **Step 1: Tests:** MYR 6740 at 3578.5 → 241191 IDR; edit keeps stored rate when only description changes; changing original_amount recomputes; amount_edited derives rate; same-currency original is dropped; FxUnavailable surfaces.
- [ ] **Steps 2–4:** FAIL → implement + wire routes → PASS. **Checkpoint.**

### Task 5: Currency-aware display across the app

**Files:**
- Modify: `src/components/app-provider.tsx` (call `setMainCurrency(data.userProfile?.currency ?? "IDR")` when data loads, before children render), every file using `formatRupiah/shortRupiah/formatShort/formatSigned/parseRupiahInput/formatAmountInput` (list: `lib/date.ts, lib/coach.ts, lib/coach-server.ts, lib/profile.ts, components/beranda-widgets.tsx, components/auto-record.tsx, components/charts.tsx, components/goal-sheets.tsx, components/kokonutui/spending-ring.tsx, components/ui/controls.tsx, components/ui/animated-number.tsx, components/transaction-sheet.tsx, app/(app)/{beranda,transaksi,perlu-dicek,scan,profil}/page.tsx, app/(app)/tujuan/page.tsx, app/(app)/tujuan/[id]/page.tsx, app/onboarding/page.tsx, app/api/coach/route.ts`), plus the ~30 hardcoded `"Rp"` strings (`grep -rn '"Rp\|`Rp' src`).
- Rename to the new names, remove the aliases from `money.ts`. Rupiah-specific thresholds (delta ≥ 10 000 on Beranda, quick-amount chips, `roundUpTo` steps, onboarding presets) use `currencyScale`. `AnimatedRupiah` → `AnimatedMoney` (keep file).
- Transaksi rows with `original_currency` show a second line `RM67,40 · 1 RM = Rp3.578`.

- [ ] **Step 1:** `grep -rn "formatRupiah\|Rupiah\b\|\"Rp" src --include=*.ts*` returns only `lib/currency.ts`/tests and natural Indonesian copy.
- [ ] **Step 2:** Browser on throwaway DB, IDR user: collect the visible text of Beranda/Transaksi/Tujuan with the dev server on the old code (before Task 5) and again after; the texts must be identical. Set test user's currency to MYR via SQL: amounts render `RM…` with 2 decimals, no "Rp" anywhere. **Checkpoint.**

### Task 6: Transaction sheet currency picker + live preview

**Files:**
- Create: `src/components/currency-picker.tsx` (bottom `Sheet` with search + recent list; recent stored in localStorage `financer:recent-currencies`, try/catch), `src/lib/fx-client.ts` (`useRate(from, date)` via TanStack query on `/api/fx`, staleTime 1 h)
- Modify: `src/components/transaction-sheet.tsx`, `src/lib/store/*` save path (send `original_*`, `amount_edited`)

**Interfaces:**
- Consumes: `detectCurrency`, `parseMoneyInput`, `formatMoney`, `/api/fx`.
- Behaviour: chip left of the amount (shows symbol; default main). Typing text where `detectCurrency` ≠ current chip switches it. Foreign: line under field `≈ Rp241.191 · 1 RM = Rp3.578 (30 Nov)` (+ "kurs terakhir" when stale); button "Ubah hasil" turns it into an editable main-currency field (sets `amount_edited`). Rate unavailable → that field appears automatically with hint "Kurs belum bisa diambil. Isi jumlah dalam Rupiah." Editing an existing foreign row opens with its original amount/currency and stored rate.

- [ ] **Step 1:** Playwright on throwaway DB (390 px, light+dark): add "RM 67,40" expense → chip MYR, preview shows; save; Transaksi row shows both amounts; reopen and change description only → amount unchanged; change to 70,00 → re-converted; offline `/api/fx` (route block) → manual field shown and save works. **Checkpoint.**

### Task 7: Scan, Shortcut capture and duplicate check

**Files:**
- Modify: `src/lib/scan.ts` (prompt line 129 + zod: top-level `currency` string; amounts in that currency's major units as numbers, converted to minor with `toMinor`), `src/app/api/scan/route.ts` (convert each row and total via `resolveAmount`-style helper `convertScan(uid, result)`; response rows carry `original_*`, `fx`), `src/app/(app)/scan/page.tsx` (editable currency chip in review; changing it re-requests `/api/fx` and recomputes client-side preview; save sends originals), `src/app/api/shortcut/capture/route.ts` + `lib/notifications/capture.ts` (pending rows store originals; reply text uses `formatMoney` of original), `src/lib/db.ts` `findSimilarTransaction(uid, date, type, amount, tolerance = 0)` (`amount between amount*(1-t) and amount*(1+t)`), callers pass `0.02` when converted.

- [ ] **Step 1: Tests** (`scan.test.ts`, parse function only, no network): JSON `{currency:"MYR", total: 67.4}` → total 6740 MYR minor; `{currency:"XYZ"}` → main currency + `needsReview: true`; `{total:"67.40"}` string coerced correctly; IDR `{total: 86500}` unchanged.
- [ ] **Step 2:** Real-AI check (Groq key in `.env.local`) on an RM receipt image (owner's photo at `/data/home/.claude/uploads/305c5a44-7026-4ea8-81b8-5c4a10fd73c6/2a8d5421-image.jpg`): detected MYR, total RM67,40, converted ≈ Rp241k for an IDR user. **Checkpoint.**

### Task 8: Coach and CSV export

**Files:**
- Modify: `src/lib/coach.ts` (line 127 "Tulis rupiah seperti Rp1.500.000" → `Tulis jumlah seperti ${formatMoney(example, c)}` where example = 1 500 000 IDR scaled by `currencyScale(c)` and rounded to a whole unit; amount extractor at line 159 understands main currency symbol and sen), `src/lib/coach-server.ts` (summary mentions main currency code), `src/lib/db.ts` `exportRows` + `src/app/api/account/export/route.ts` (columns `currency, original_amount, original_currency, fx_rate`; contribution rows: main currency + empty originals; amounts written in major units with "." decimal for non-IDR).
- [ ] **Step 1: Tests:** `coach.test.ts` — MYR user prompt contains "RM", not "Rp"; extractor parses "RM1.500" as 150000 sen. Export test (db.test.ts): header has 4 new columns; foreign row values present. **Checkpoint.**

### Task 9: Onboarding main currency

**Files:**
- Modify: `src/app/onboarding/page.tsx` (currency picker on first money step, default `guessCurrency()`), `src/lib/onboarding-store.ts`, `src/app/api/onboarding/route.ts` + `src/app/api/signup/route.ts` (accept `currency`, save to `user_profiles.currency`), `src/lib/currency.ts` add `guessCurrency(): CurrencyCode` (`Intl.DateTimeFormat().resolvedOptions().timeZone` map: Asia/Kuala_Lumpur|Asia/Kuching → MYR, Asia/Singapore → SGD, Asia/Bangkok → THB, Asia/Tokyo → JPY, else by `navigator.language` region, fallback IDR).
- [ ] **Step 1:** Unit test `guessCurrency` with stubbed Intl; Playwright: fresh sign-up with timezone `Asia/Kuala_Lumpur` → MYR preselected, onboarding inputs show RM, profile saved MYR. **Checkpoint.**

### Task 10: Changing the main currency

**Files:**
- Create: `src/lib/currency-change.ts` (+ test), `src/app/api/account/currency/route.ts`
- Modify: `src/app/(app)/profil/page.tsx` (row "Mata uang utama" in Akun & pengaturan → picker → confirmation `Sheet`)

**Interfaces:**
- `changeMainCurrency(uid, to: CurrencyCode, rate: number /* new per 1 old */): { converted: number }` — one `tx()`:
  1. Save `(id, status, completed_at)` of the user's goals.
  2. `transactions`: if `original_currency === to` → `amount = original_amount`, originals null; else if originals null → set `original_amount = amount, original_currency = old, fx_rate = rate`, `amount = round(convert)`; else keep originals, `amount = round(convert)`, `fx_rate` recomputed from originals → new.
  3. Same for `pending_transactions`.
  4. `goal_contributions.amount` converted; `spend` rows linked to a transaction set to that transaction's new amount. `financial_goals.target_amount`, `monthly_plan` converted (min 1).
  5. `financial_profiles` money columns converted.
  6. Restore saved goal `status/completed_at`. 7. `user_profiles.currency = to`.
- `POST /api/account/currency {to, rate_date}`: requireUser; fetch `getRate(old, to, today)` (refuse 503 if unavailable: "Kurs belum bisa diambil, coba lagi nanti."); run `node ../ops/backup-db.mjs`-equivalent `VACUUM INTO` backup to `backups/` first (import shared helper from `ops/backup-db.mjs` logic or replicate `VACUUM INTO` with timestamped name); then `changeMainCurrency`. `GET` returns preview `{from,to,rate,date,count}` for the sheet.
- Confirmation copy (spec): "Semua catatan, anggaran, tujuan dan profil keuangan akan dikonversi ke {name} dengan kurs hari ini (1 {sym} = {rate}). Tindakan ini tidak bisa dibatalkan otomatis." Buttons "Konversi ke {code}" / "Batal".

- [ ] **Step 1: Tests:** IDR→MYR converts every table; completed goal stays completed even when rounding drops balance below target; spend contribution equals its transaction amount; MYR row created in IDR era becomes plain MYR row with exact original; **round trip IDR→MYR→IDR restores original IDR amounts exactly** for rows that started in IDR; constraint `current_amount >= 0` never violated.
- [ ] **Step 2:** Playwright: Profil → Mata uang utama → MYR → confirm → Beranda shows RM, backup file created. **Checkpoint.**

### Task 11: Full verification and deploy

- [ ] `npx tsc --noEmit -p . && npx eslint src && npx vitest run` — all green.
- [ ] Browser regression on a fresh copy of the real DB (copied to scratchpad): an untouched IDR user's Beranda/Transaksi/Tujuan/Coach numbers match the live site before deploy.
- [ ] Deploy: `npm run build && node ../ops/backup-db.mjs && sudo -n systemctl restart financer`; then `systemctl is-active financer`, live CSS 200, `curl -s https://financer.my.id/api/fx?from=MYR` returns 401 (route exists, auth required).
- [ ] Report to owner; commit only on "yessir".

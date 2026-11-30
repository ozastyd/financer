import "server-only";

import { CURRENCIES, type CurrencyCode } from "./currency";
import { todayJakarta } from "./date";
import { db } from "./db";

// Exchange rates. ECB reference rates through Frankfurter first (free, no key,
// past dates too); open.er-api.com for codes the ECB doesn't publish or when
// Frankfurter is down (free, no key, latest only). One row per (base, requested
// day) in fx_rates; today's row is refreshed at most every 6 hours, past days
// never. If both services fail, the newest stored rate is used and marked stale.

export class FxUnavailable extends Error {
  constructor() {
    super("Kurs belum bisa diambil.");
  }
}

export type Rate = { rate: number; date: string; source: "ecb" | "er-api" | "cache"; stale: boolean };
type Stored = { date: string; rates: Record<string, number> };

const FRESH_MS = 6 * 3600_000;
const TIMEOUT_MS = 8_000;

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`fx ${res.status}`);
  return res.json();
}

async function fromEcb(base: CurrencyCode, day: string | "latest"): Promise<Stored> {
  const j = (await getJson(`https://api.frankfurter.dev/v1/${day}?base=${base}`)) as { date?: string; rates?: Record<string, number> };
  if (!j?.date || !j.rates) throw new Error("fx: bad ecb reply");
  return { date: j.date, rates: j.rates };
}

async function fromErApi(base: CurrencyCode): Promise<Stored> {
  const j = (await getJson(`https://open.er-api.com/v6/latest/${base}`)) as { result?: string; time_last_update_utc?: string; rates?: Record<string, number> };
  if (j?.result !== "success" || !j.rates) throw new Error("fx: bad er-api reply");
  const updated = j.time_last_update_utc ? new Date(j.time_last_update_utc) : new Date();
  return { date: updated.toISOString().slice(0, 10), rates: j.rates };
}

function read(base: string, key: string): { stored: Stored; source: string; fetched_at: string } | undefined {
  const r = db().prepare("select rates_json, source, fetched_at from fx_rates where base = ? and date = ?").get(base, key) as
    | { rates_json: string; source: string; fetched_at: string }
    | undefined;
  return r && { stored: JSON.parse(r.rates_json) as Stored, source: r.source, fetched_at: r.fetched_at };
}

function write(base: string, key: string, stored: Stored, source: "ecb" | "er-api") {
  db()
    .prepare(
      `insert into fx_rates (base, date, rates_json, source, fetched_at) values (?, ?, ?, ?, ?)
       on conflict (base, date) do update set rates_json = excluded.rates_json, source = excluded.source, fetched_at = excluded.fetched_at`,
    )
    .run(base, key, JSON.stringify(stored), source, new Date().toISOString());
}

/** Newest stored rate for base → to, from any day. */
function newestStored(base: string, to: string): Rate | null {
  const rows = db().prepare("select rates_json from fx_rates where base = ? order by date desc, fetched_at desc").all(base) as { rates_json: string }[];
  for (const r of rows) {
    const s = JSON.parse(r.rates_json) as Stored;
    if (s.rates[to] > 0) return { rate: s.rates[to], date: s.date, source: "cache", stale: true };
  }
  return null;
}

/**
 * How many `to` one `from` is worth (major units) on `date` (YYYY-MM-DD).
 * Today or later uses the latest rate; a past date uses that day's ECB rate when
 * both currencies are ECB ones, else the latest available.
 */
export async function getRate(from: CurrencyCode, to: CurrencyCode, date: string): Promise<Rate> {
  const today = todayJakarta();
  if (from === to) return { rate: 1, date, source: "ecb", stale: false };
  const ecb = CURRENCIES[from].ecb && CURRENCIES[to].ecb;
  const past = ecb && date < today;
  const key = past ? date : today;

  const hit = read(from, key);
  if (hit && hit.stored.rates[to] > 0 && (past || Date.now() - Date.parse(hit.fetched_at) < FRESH_MS)) {
    return { rate: hit.stored.rates[to], date: hit.stored.date, source: hit.source as Rate["source"], stale: false };
  }

  const tries: [() => Promise<Stored>, "ecb" | "er-api"][] = ecb
    ? [
        [() => fromEcb(from, past ? date : "latest"), "ecb"],
        [() => fromErApi(from), "er-api"],
      ]
    : [[() => fromErApi(from), "er-api"]];
  for (const [load, source] of tries) {
    try {
      const stored = await load();
      if (!(stored.rates[to] > 0)) continue;
      // An er-api fallback for a past day is today's rate; store it under today.
      write(from, source === "er-api" ? today : key, stored, source);
      return { rate: stored.rates[to], date: stored.date, source, stale: false };
    } catch {
      /* try the next source */
    }
  }

  const old = newestStored(from, to);
  if (old) return old;
  throw new FxUnavailable();
}

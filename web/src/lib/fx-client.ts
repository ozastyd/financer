"use client";

import { useQuery } from "@tanstack/react-query";
import { type CurrencyCode, isCurrency } from "./currency";
import { api } from "./store/local";

export type LiveRate = { from: CurrencyCode; to: CurrencyCode; rate: number; date: string; source: string; stale: boolean };

/** Rate from `from` to the main currency on `date`; disabled for the main currency itself. */
export function useRate(from: CurrencyCode, date: string, main: CurrencyCode) {
  return useQuery<LiveRate>({
    queryKey: ["fx", from, date, main],
    enabled: from !== main,
    staleTime: 60 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      const r = await api<LiveRate>(`/api/fx?${new URLSearchParams({ from, date })}`);
      if (!isCurrency(r.to) || !(r.rate > 0)) throw new Error("bad rate");
      return r;
    },
  });
}

const RECENT_KEY = "financer:recent-currencies";

export function readRecentCurrencies(): CurrencyCode[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter(isCurrency).slice(0, 4) : [];
  } catch {
    return [];
  }
}

export function rememberCurrency(c: CurrencyCode) {
  try {
    const next = [c, ...readRecentCurrencies().filter((x) => x !== c)].slice(0, 4);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* optional */
  }
}

// Rate limits kept in memory (reset on restart).

/** Sliding-window counter kept in memory (resets on restart). */
export function makeLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  let lastSweep = Date.now();
  const recentOf = (key: string, now: number) => (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  /** Drops keys with nothing left in the window, at most once per window. */
  const sweep = (now: number) => {
    if (now - lastSweep < windowMs) return;
    lastSweep = now;
    for (const [k, ts] of hits) if (!ts.some((t) => now - t < windowMs)) hits.delete(k);
  };
  return {
    /** Seconds until key may try again, or 0 when under the limit. */
    blocked(key: string): number {
      const now = Date.now();
      sweep(now);
      const recent = recentOf(key, now);
      if (recent.length) hits.set(key, recent);
      else hits.delete(key);
      return recent.length >= max ? Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000)) : 0;
    },
    hit(key: string) {
      const now = Date.now();
      sweep(now);
      hits.set(key, [...recentOf(key, now), now]);
    },
    clear(key: string) {
      hits.delete(key);
    },
    /** Keys currently tracked (for tests). */
    size: () => hits.size,
  };
}

import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.useRealTimers());

describe("makeLimiter", () => {
  it("forgets keys whose window has passed, so memory doesn't grow forever", async () => {
    vi.useFakeTimers();
    const { makeLimiter } = await import("./limiter");
    const l = makeLimiter(3, 1000);
    for (let i = 0; i < 50; i++) l.hit(`ip-${i}`);
    expect(l.size()).toBe(50);
    vi.advanceTimersByTime(1500);
    l.hit("fresh");
    expect(l.size()).toBe(1);
    expect(l.blocked("ip-1")).toBe(0);
    expect(l.size()).toBe(1);
  });
});

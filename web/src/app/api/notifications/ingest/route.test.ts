import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDbPath } from "@/lib/test-db";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/fx", () => {
  class FxUnavailable extends Error {}
  return { FxUnavailable, getRate: async () => ({ rate: 0.0002247, date: "2026-11-30", source: "ecb", stale: false }) };
});
freshDbPath();

let m: typeof import("@/lib/db");
let route: typeof import("./route");
beforeAll(async () => {
  m = await import("@/lib/db");
  route = await import("./route");
});

const post = (token: string, text: string) =>
  route.POST(
    new Request("http://x/api/notifications/ingest", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ notifications: [{ packageName: "id.dana", title: "DANA", text, postedAt: new Date().toISOString() }] }),
    }),
  );

describe("notification ingest for a non-Rupiah account", () => {
  it("converts the Rupiah amount into the main currency and keeps the original", async () => {
    const uid = m.createUser("myr@x.co", "x")!;
    m.upsertProfile("user_profiles", uid, { display_name: "M", currency: "MYR" });
    const token = "t".repeat(32);
    m.createDevice(uid, createHash("sha256").update(token).digest("hex"), "test");
    const res = await post(token, "Rp50.000 telah diterima dari BUDI SANTOSO 💰");
    expect(res.status).toBe(200);
    const row = m.listPending(uid)[0];
    expect(row).toMatchObject({ amount: 1124, original_amount: 50_000, original_currency: "IDR" });
  });
});

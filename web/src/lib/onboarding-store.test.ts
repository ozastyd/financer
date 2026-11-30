import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDbPath } from "./test-db";

vi.mock("server-only", () => ({}));
freshDbPath();
let dbm: typeof import("./db");
let ob: typeof import("./onboarding-store");
beforeAll(async () => {
  dbm = await import("./db");
  ob = await import("./onboarding-store");
});

const input = { step: 2, completed: false, profile: { display_name: "Fedo", currency: "MYR" as const } };

describe("saveOnboarding currency", () => {
  it("sets the main currency for a new sign-up", () => {
    const uid = dbm.createUser("new@example.com", "x")!;
    ob.saveOnboarding(uid, input, { newAccount: true });
    expect(dbm.getUserCurrency(uid)).toBe("MYR");
  });
  it("ignores a currency sent while editing answers later (that needs a conversion)", () => {
    const uid = dbm.createUser("old@example.com", "x")!;
    ob.saveOnboarding(uid, input);
    expect(dbm.getUserCurrency(uid)).toBe("IDR");
  });
});

import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { NextResponse } from "next/server";

vi.mock("server-only", () => ({}));

describe("parseBody", () => {
  const schema = z.object({ a: z.number() });
  it("refuses bodies that aren't sent as JSON (blocks plain cross-site form posts)", async () => {
    const { parseBody } = await import("./api");
    const r = await parseBody(new Request("http://x/", { method: "POST", headers: { "content-type": "text/plain" }, body: '{"a":1}' }), schema);
    expect(r).toBeInstanceOf(NextResponse);
    expect((r as NextResponse).status).toBe(415);
  });
  it("accepts JSON", async () => {
    const { parseBody } = await import("./api");
    const r = await parseBody(new Request("http://x/", { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: '{"a":1}' }), schema);
    expect(r).toEqual({ a: 1 });
  });
});

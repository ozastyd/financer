import { describe, expect, it } from "vitest";
import { bodyTooLarge, sniffType } from "./upload";

const bytes = (...b: (number | string)[]) => new Uint8Array(b.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x])));

describe("sniffType", () => {
  it("knows files by their first bytes, not their name", () => {
    expect(sniffType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe("image");
    expect(sniffType(bytes(0x89, "PNG\r\n", 0x1a, "\n", 0, 0))).toBe("image");
    expect(sniffType(bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 "))).toBe("image");
    expect(sniffType(bytes(0, 0, 0, 0x18, "ftypheic", 0, 0))).toBe("image");
    expect(sniffType(bytes("%PDF-1.7\n"))).toBe("pdf");
    expect(sniffType(bytes("<svg xmlns"))).toBeNull();
    expect(sniffType(bytes("MZ", 0x90, 0))).toBeNull();
    expect(sniffType(bytes())).toBeNull();
  });
});

describe("bodyTooLarge", () => {
  const req = (len?: string) => new Request("http://x/", { method: "POST", headers: len ? { "content-length": len } : {} });
  it("refuses a declared body over the limit before it is read", () => {
    expect(bodyTooLarge(req(String(11 * 1024 * 1024)), 10 * 1024 * 1024)).toBe(true);
    expect(bodyTooLarge(req(String(10 * 1024 * 1024 + 1000)), 10 * 1024 * 1024)).toBe(false); // form overhead allowed
    expect(bodyTooLarge(req(), 10 * 1024 * 1024)).toBe(false);
  });
});

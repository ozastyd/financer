import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** A minimal valid PDF with `n` blank pages. */
function blankPdf(n: number): Buffer {
  const objs: string[] = [];
  const kids = Array.from({ length: n }, (_, i) => `${3 + i} 0 R`).join(" ");
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
  for (let i = 0; i < n; i++) objs.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>");
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

describe("scanPdf", () => {
  it("refuses very long PDFs before reading their text", async () => {
    const { scanPdf } = await import("./scan");
    await expect(scanPdf(blankPdf(61), undefined, [], "2026-12-01", Date.now() + 60_000)).rejects.toMatchObject({ code: "too_big" });
  });
  it("still opens a short one (and says it has no text)", async () => {
    const { scanPdf } = await import("./scan");
    await expect(scanPdf(blankPdf(2), undefined, [], "2026-12-01", Date.now() + 60_000)).rejects.toMatchObject({ code: "unreadable" });
  });
});

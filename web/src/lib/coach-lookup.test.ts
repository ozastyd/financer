import { describe, expect, it } from "vitest";
import { lookupOutcome } from "./coach-lookup";

const result = JSON.stringify({
  rentang: "2026-11-01 sampai 2026-11-30",
  jumlah_cocok: 12,
  total_pengeluaran: "Rp464.442",
  total_pemasukan: "Rp0",
  ditampilkan: 2,
  transaksi: [
    { tanggal: "2026-11-30", jam: "11:25", jenis: "pengeluaran", jumlah: "Rp300.473", kategori: "Makan & minum", keterangan: "7-Eleven KL" },
    { tanggal: "2026-11-29", jam: null, jenis: "pemasukan", jumlah: "Rp50.000", kategori: "Gaji", keterangan: null },
  ],
});

describe("lookupOutcome", () => {
  it("lists the transactions the Coach read, with totals", () => {
    const o = lookupOutcome(result);
    expect(o.state).toBe("output-available");
    expect(o.result).toBe("12 transaksi");
    expect(o.items).toEqual([
      { date: "2026-11-30", time: "11:25", income: false, amount: "Rp300.473", category: "Makan & minum", description: "7-Eleven KL" },
      { date: "2026-11-29", time: null, income: true, amount: "Rp50.000", category: "Gaji", description: null },
    ]);
    expect(o.total).toEqual({ expense: "Rp464.442", income: null, more: 10, range: "2026-11-01 sampai 2026-11-30" });
  });
  it("reports nothing found and failures", () => {
    expect(lookupOutcome("Tidak ada transaksi yang cocok (…)")).toEqual({ state: "output-available", result: "Tidak ketemu" });
    expect(lookupOutcome("oops")).toEqual({ state: "output-error", result: "Gagal" });
  });
});

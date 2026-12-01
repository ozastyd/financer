import { describe, expect, it } from "vitest";
import { exportCsv } from "./export";

const row = { date: "2026-11-30", kind: "Pengeluaran", label: "Makan & minum", note: "7-Eleven, KL" };

describe("exportCsv", () => {
  it("adds currency columns and keeps Rupiah amounts whole", () => {
    const csv = exportCsv([{ ...row, amount: 300_473, original_amount: 6740, original_currency: "MYR", fx_rate: 4458.05 }], "IDR");
    const [head, line] = csv.replace(/^﻿/, "").trim().split("\r\n");
    expect(head).toBe("Tanggal,Jenis,Kategori / tujuan,Jumlah,Mata uang,Jumlah asli,Mata uang asli,Kurs,Catatan");
    expect(line).toBe('2026-11-30,Pengeluaran,Makan & minum,300473,IDR,67.40,MYR,4458.05,"7-Eleven, KL"');
  });
  it("writes two-decimal main currencies with a decimal point, and blanks for plain rows", () => {
    const csv = exportCsv([{ ...row, kind: "Setoran tujuan", label: "Liburan", note: null, amount: 6740, original_amount: null, original_currency: null, fx_rate: null }], "MYR");
    expect(csv.trim().split("\r\n")[1]).toBe("2026-11-30,Setoran tujuan,Liburan,67.40,MYR,,,,");
  });
  it("neutralises text cells a spreadsheet would run as a formula", () => {
    const csv = exportCsv([{ ...row, label: "@SUM(A1)", note: "=HYPERLINK(\"http://x\")", amount: -5000, original_amount: null, original_currency: null, fx_rate: null }], "IDR");
    const line = csv.trim().split("\r\n")[1];
    expect(line).toBe(`2026-11-30,Pengeluaran,'@SUM(A1),-5000,IDR,,,,"'=HYPERLINK(""http://x"")"`);
  });
});

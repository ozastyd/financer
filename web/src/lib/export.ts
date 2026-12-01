import { CURRENCIES, type CurrencyCode, isCurrency, toMajor } from "./currency";

export interface ExportLine {
  date: string;
  kind: string;
  label: string;
  /** Minor units of the main currency. */
  amount: number;
  note: string | null;
  original_amount: number | null;
  original_currency: string | null;
  fx_rate: number | null;
}

const cell = (v: string | number | null) => {
  // Text a spreadsheet would run as a formula (descriptions can come from bank
  // notifications or receipts) gets a leading apostrophe; numbers stay numbers.
  const s = v == null ? "" : typeof v === "string" && /^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Plain number for spreadsheets: 300473, 67.40 (a point, no thousands separators). */
const plain = (minor: number, c: CurrencyCode) => toMajor(minor, c).toFixed(CURRENCIES[c].decimals);

/** Everything the user recorded as CSV (opens in Excel and Google Sheets). */
export function exportCsv(rows: ExportLine[], main: CurrencyCode): string {
  const lines = [["Tanggal", "Jenis", "Kategori / tujuan", "Jumlah", "Mata uang", "Jumlah asli", "Mata uang asli", "Kurs", "Catatan"].join(",")];
  for (const r of rows) {
    const orig = isCurrency(r.original_currency) && r.original_amount ? r.original_currency : null;
    lines.push(
      [r.date, r.kind, r.label, plain(r.amount, main), main, orig ? plain(r.original_amount!, orig) : null, orig, orig && r.fx_rate ? r.fx_rate : null, r.note].map(cell).join(","),
    );
  }
  // The byte-order mark makes Excel read the file as UTF-8.
  return `﻿${lines.join("\r\n")}\r\n`;
}

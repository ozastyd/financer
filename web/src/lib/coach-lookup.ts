// What the Coach's "Baca catatanmu" step shows when opened: the transactions it
// read and their totals, taken from the same result the model received.

export interface LookupItem {
  date: string;
  time: string | null;
  income: boolean;
  /** Already formatted in the main currency, e.g. "Rp300.473". */
  amount: string;
  category: string;
  description: string | null;
}

export interface LookupTotal {
  expense: string | null;
  income: string | null;
  /** Matches not listed (the lookup shows at most a page of them). */
  more: number;
  range: string;
}

export interface LookupOutcome {
  state: "output-available" | "output-error";
  /** Short label, e.g. "4 transaksi". */
  result: string;
  items?: LookupItem[];
  total?: LookupTotal;
}

type Raw = {
  rentang?: string;
  jumlah_cocok?: number;
  total_pengeluaran?: string;
  total_pemasukan?: string;
  transaksi?: { tanggal: string; jam: string | null; jenis: string; jumlah: string; kategori: string; keterangan: string | null }[];
};

const nonZero = (s: string | undefined) => (s && /[1-9]/.test(s) ? s : null);

/** "4 transaksi" plus the rows, from a cari_transaksi result; or how it ended. */
export function lookupOutcome(result: string): LookupOutcome {
  if (result.startsWith("{")) {
    try {
      const r = JSON.parse(result) as Raw;
      const rows = (r.transaksi ?? []).map((t) => ({
        date: t.tanggal,
        time: t.jam ?? null,
        income: t.jenis === "pemasukan",
        amount: t.jumlah,
        category: t.kategori,
        description: t.keterangan ?? null,
      }));
      const n = r.jumlah_cocok ?? rows.length;
      return {
        state: "output-available",
        result: `${n} transaksi`,
        items: rows,
        total: { expense: nonZero(r.total_pengeluaran), income: nonZero(r.total_pemasukan), more: Math.max(0, n - rows.length), range: r.rentang ?? "" },
      };
    } catch {
      // fall through
    }
  }
  if (result.startsWith("Tidak ada")) return { state: "output-available", result: "Tidak ketemu" };
  return { state: "output-error", result: "Gagal" };
}

// The Beranda widget catalog, shared by the page, the layout API and tests.
// A layout is the user's own order and widths; ids outside the catalog are
// dropped, so retiring a widget never breaks a saved layout.
import { z } from "zod";

export const WIDGET_IDS = ["harian", "misi", "arus", "kategori", "tujuan", "terakhir", "tren", "tetap", "disisihkan", "pemasukan", "coach"] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

export type WidgetGroup = "Ringkasan" | "Kebiasaan" | "Tujuan" | "Bantuan";

export interface WidgetMeta {
  id: WidgetId;
  title: string;
  /** One line for the "Tambah widget" list. */
  description: string;
  group: WidgetGroup;
  /** Width in the 6-column grid when added: 2 = half on a phone, 6 = full. */
  defaultSpan: number;
}

export const WIDGETS: WidgetMeta[] = [
  { id: "harian", title: "Belanja harian", description: "Jatah belanja bulan ini dan sisanya per hari", group: "Ringkasan", defaultSpan: 6 },
  { id: "arus", title: "Masuk & keluar", description: "Pemasukan dan pengeluaran dibanding periode lalu", group: "Ringkasan", defaultSpan: 6 },
  { id: "kategori", title: "Kategori", description: "Ke mana uangmu paling banyak pergi", group: "Ringkasan", defaultSpan: 6 },
  { id: "tren", title: "Arus harian", description: "Uang masuk dikurangi keluar, per hari", group: "Ringkasan", defaultSpan: 6 },
  { id: "tetap", title: "Tetap & fleksibel", description: "Biaya tetap dibanding belanja harian", group: "Ringkasan", defaultSpan: 2 },
  { id: "pemasukan", title: "Pemasukan", description: "Dari mana saja uangmu masuk", group: "Ringkasan", defaultSpan: 2 },
  { id: "misi", title: "Kebiasaan mencatat", description: "Misi hari ini dan berapa hari berturut-turut kamu mencatat", group: "Kebiasaan", defaultSpan: 6 },
  { id: "terakhir", title: "Transaksi terakhir", description: "Catatan terbaru, untuk cek cepat", group: "Kebiasaan", defaultSpan: 6 },
  { id: "tujuan", title: "Tujuan", description: "Progres tabungan untuk tujuanmu", group: "Tujuan", defaultSpan: 6 },
  { id: "disisihkan", title: "Disisihkan", description: "Uang yang masuk ke tujuan periode ini", group: "Tujuan", defaultSpan: 2 },
  { id: "coach", title: "Tanya Coach", description: "Pertanyaan yang bisa langsung kamu tanyakan", group: "Bantuan", defaultSpan: 2 },
];

export const WIDGET_BY_ID = new Map(WIDGETS.map((w) => [w.id, w]));

export interface LayoutEntry {
  id: WidgetId;
  span: number;
}

/** Beranda as it was before widgets: the same cards in the same order. */
export const DEFAULT_LAYOUT: LayoutEntry[] = [
  { id: "harian", span: 6 },
  { id: "misi", span: 6 },
  { id: "arus", span: 6 },
  { id: "kategori", span: 6 },
  { id: "tujuan", span: 6 },
];

export const layoutSchema = z
  .array(z.object({ id: z.string().max(20), span: z.number().int().min(2).max(6) }))
  .max(WIDGET_IDS.length * 2);

/** Known widgets only, each once, widths in range. */
export function cleanLayout(raw: unknown): LayoutEntry[] {
  const parsed = layoutSchema.safeParse(raw);
  if (!parsed.success) return DEFAULT_LAYOUT;
  const seen = new Set<string>();
  const out: LayoutEntry[] = [];
  for (const e of parsed.data) {
    if (!WIDGET_BY_ID.has(e.id as WidgetId) || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push({ id: e.id as WidgetId, span: e.span });
  }
  return out;
}

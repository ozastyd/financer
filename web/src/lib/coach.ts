import { formatMonthYear } from "./date";
import type { Dashboard } from "./dashboard";
import { type CategoryAmount, periodRange, recordedBalance, slicesFromAmounts, totals } from "./finance";
import { estimateCompletion, goalProgress, goalRemaining } from "./goals";
import { CURRENCIES, type CurrencyCode, toMajor, toMinor } from "./currency";
import { formatMoney as formatMoneyIn, formatShortMoney, idrStep, parseMoneyInput } from "./money";
import type { Category, FinancialProfile, Goal, Transaction } from "./types";

/**
 * Compact, structured summary of the user's own figures sent to the AI.
 * No name, email or free-text notes are included.
 */
export interface FinancialSummary {
  today: string;
  /** Main currency; every amount below is in its minor units. Rupiah when missing. */
  currency?: CurrencyCode;
  has_onboarding: boolean;
  profile: {
    monthly_income: number;
    additional_income: number;
    monthly_expenses_estimate: number;
    monthly_obligations: number;
    existing_debt: number;
    starting_savings: number;
    emergency_fund_status: string | null;
    uses_paylater: string | null;
    biggest_challenge: string | null;
  } | null;
  this_month: { income: number; expense: number; net: number; set_aside_to_goals: number; free_to_spend: number; transactions: number; top_expense_categories: { name: string; amount: number }[] };
  last_month: { income: number; expense: number; net: number };
  recorded_balance: number;
  goals: {
    title: string;
    status: string;
    target: number;
    saved: number;
    remaining: number;
    progress_pct: number;
    target_date: string | null;
    monthly_plan: number | null;
    estimated_completion: string | null;
  }[];
}

type SummaryInput = { financial: FinancialProfile | null; categories: Category[]; goals: Goal[] };

/** Builds the summary from raw transactions (used by tests and as a reference). */
export function buildFinancialSummary(data: SummaryInput & { transactions: Transaction[] }, today: string): FinancialSummary {
  const r = periodRange("month", today);
  const byCat = new Map<string, number>();
  for (const t of data.transactions) {
    if (t.type !== "expense" || t.transaction_date < r.start || t.transaction_date > r.end) continue;
    byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + t.amount);
  }
  const expenseByCategory: CategoryAmount[] = [...byCat.entries()].map(([category_id, amount]) => ({ category_id, amount }));
  const dash: Pick<Dashboard, "current" | "previous" | "expenseByCategory" | "recordedBalance"> & Partial<Pick<Dashboard, "setAside">> = {
    current: totals(data.transactions, r.start, r.end),
    previous: totals(data.transactions, r.prevStart, r.prevEnd),
    expenseByCategory,
    recordedBalance: recordedBalance(data.financial?.current_savings ?? 0, data.transactions),
  };
  return summaryFromDashboard(data, dash, today);
}

/** Builds the summary from the month dashboard computed by the database. */
export function summaryFromDashboard(
  data: SummaryInput,
  dash: Pick<Dashboard, "current" | "previous" | "expenseByCategory" | "recordedBalance"> & Partial<Pick<Dashboard, "setAside">>,
  today: string,
): FinancialSummary {
  const cur = dash.current;
  const prev = dash.previous;
  const fp = data.financial;
  return {
    today,
    has_onboarding: Boolean(fp?.onboarding_completed),
    profile: fp
      ? {
          monthly_income: fp.monthly_income,
          additional_income: fp.additional_income,
          monthly_expenses_estimate: fp.monthly_expenses,
          monthly_obligations: fp.monthly_obligations,
          existing_debt: fp.existing_debt,
          starting_savings: fp.current_savings,
          emergency_fund_status: fp.emergency_fund_status,
          uses_paylater: fp.uses_paylater,
          biggest_challenge: fp.biggest_challenge,
        }
      : null,
    this_month: {
      income: cur.income,
      expense: cur.expense,
      net: cur.net,
      set_aside_to_goals: dash.setAside ?? 0,
      free_to_spend: cur.net - (dash.setAside ?? 0),
      transactions: cur.count,
      top_expense_categories: slicesFromAmounts(dash.expenseByCategory, data.categories, 4).map((s) => ({ name: s.name, amount: s.amount })),
    },
    last_month: { income: prev.income, expense: prev.expense, net: prev.net },
    recorded_balance: dash.recordedBalance,
    goals: data.goals.slice(0, 10).map((g) => {
      const est = g.monthly_plan ? estimateCompletion(goalRemaining(g), g.monthly_plan, today) : null;
      return {
        title: g.title.slice(0, 60),
        status: g.status,
        target: g.target_amount,
        saved: g.current_amount,
        remaining: goalRemaining(g),
        progress_pct: Math.round(goalProgress(g) * 10) / 10,
        target_date: g.target_date,
        monthly_plan: g.monthly_plan,
        estimated_completion: est?.date ?? null,
      };
    }),
  };
}

/** Written by the model before its suggested next questions; never shown. */
export const FOLLOW_UP_MARK = "[[lanjut]]";

export const COACH_SYSTEM_PROMPT = `Kamu adalah AI Coach di aplikasi Financer untuk anak muda Indonesia (18–30 tahun).
Gaya: bahasa Indonesia santai dan ramah (pakai "kamu"), singkat, jelas, tanpa istilah perbankan yang kaku. Jangan pernah mempermalukan pengguna.
Kalau ditanya kamu model atau AI apa: jawab bahwa kamu AI Coach Financer yang memakai beberapa model AI dari penyedia pihak ketiga. Jangan menyebut nama atau versi model tertentu (misalnya GPT-4), karena kamu tidak tahu pasti model mana yang sedang menjawab.

Kamu menerima ringkasan data keuangan pengguna dalam JSON. Aturan angka:
- Angka keuangan pengguna (pemasukan, pengeluaran, saldo, utang, tabungan, tujuan) hanya boleh dari ringkasan itu. Jangan mengarang atau menebak.
- Field yang kosong, null, 0, atau "belum_ada" artinya belum tercatat atau belum ada. Jangan pernah menganggapnya sebagai sesuatu yang sudah dimiliki pengguna. Contoh: emergency_fund_status null atau "belum_ada" berarti dana darurat belum ada atau belum diketahui.
- Kalau data kurang untuk menjawab, bilang data apa yang perlu dicatat dulu.
- Bedakan dengan jelas: angka tercatat (dari ringkasan), perkiraan (hasil hitunganmu), dan asumsi (misalnya "tanpa bunga").
- Tulis jumlah uang dalam mata uang utama pengguna, dengan format seperti contoh di catatan mata uang.

Aturan jawaban:
- Untuk pertanyaan "mampu beli nggak", beri salah satu: "Mampu", "Mampu, tapi hati-hati", atau "Belum disarankan sekarang", lalu dampaknya ke tujuan, alternatif, dan kapan jadi lebih aman.
- Jangan menjanjikan imbal hasil investasi dan jangan merekomendasikan produk investasi tertentu. Kamu memberi edukasi finansial, bukan nasihat keuangan berlisensi.
- Jawab maksimal 120 kata. Langsung ke inti, tanpa basa-basi pembuka atau penutup. Boleh pakai poin pendek dengan tanda "-". Jangan pakai tabel, heading, atau huruf tebal.
- Setelah jawaban, tulis satu baris berisi ${FOLLOW_UP_MARK} lalu 2–3 pertanyaan lanjutan yang kemungkinan ingin ditanyakan pengguna berikutnya, satu per baris diawali "- ". Tulis dari sudut pandang pengguna (pakai "aku"), maksimal 8 kata, nyambung dengan jawabanmu dan datanya, dan bisa kamu jawab. Jangan ulangi pertanyaan yang sudah dijawab. Bagian ini tidak dihitung dalam 120 kata dan tidak ditampilkan sebagai jawaban.`;

/**
 * Splits a reply into the answer and the follow-up questions the model wrote
 * after FOLLOW_UP_MARK. While streaming, anything from "[[" on is held back,
 * so a half-written marker never flashes on screen.
 */
export function splitFollowUps(text: string): { body: string; followUps: string[] } {
  const at = text.indexOf("[[");
  if (at < 0) return { body: text, followUps: [] };
  const body = text.slice(0, at).trimEnd();
  const tail = text.slice(at);
  const mark = tail.match(/^\[\[\s*lanjut\s*\]\]/i);
  if (!mark) return { body, followUps: [] };
  const seen = new Set<string>();
  const followUps = tail
    .slice(mark[0].length)
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^["“']|["”']$/g, "").trim())
    .filter((l) => l.length >= 4 && l.length <= 90 && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()))
    .slice(0, 3);
  return { body, followUps };
}

const amountRe = /(?:rp|rm|us\$|s\$|\$|€|£|¥)?\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(jt|juta|rb|ribu|k)?\b/i;

/**
 * Extracts the first amount from a question, in minor units of `c`:
 * "Rp15 juta", "15jt", "1.500.000", "500rb"; "RM1.500", "RM12,50", "RM2,5 rb".
 */
export function extractAmount(text: string, c: CurrencyCode = "IDR"): number | null {
  const m = text.match(amountRe);
  if (!m) return null;
  const unit = (m[2] ?? "").toLowerCase();
  const raw = m[1];
  if (c !== "IDR") {
    const mult = unit === "jt" || unit === "juta" ? 1_000_000 : unit === "rb" || unit === "ribu" || unit === "k" ? 1_000 : 0;
    const minor = mult ? toMinor(Number(raw.replace(/\.(?=\d{3}\b)/g, "").replace(",", ".")) * mult, c) : parseMoneyInput(raw, c);
    return minor && minor > 0 ? minor : null;
  }
  let n: number;
  if (unit === "jt" || unit === "juta") n = Number(raw.replace(",", ".").replace(/\.(?=\d{3}\b)/g, "")) * 1_000_000;
  else if (unit === "rb" || unit === "ribu" || unit === "k") n = Number(raw.replace(/[.,]/g, "")) * 1_000;
  else n = Number(raw.replace(/[.,]/g, ""));
  if (!Number.isFinite(n) || n < 1000) return null;
  return Math.round(n);
}

/**
 * Deterministic reply used when the AI service is unavailable. It only restates
 * the user's own figures and simple arithmetic, labelled as such.
 */
export function fallbackReply(question: string, s: FinancialSummary): string {
  const c = s.currency ?? "IDR";
  const formatMoney = (minor: number) => formatMoneyIn(minor, c);
  const lines: string[] = [];
  const goalSaved = s.goals.filter((g) => g.status !== "completed").reduce((a, g) => a + g.saved, 0);
  const available = s.recorded_balance - goalSaved;
  const amount = /mampu|beli|afford|cicil/i.test(question) ? extractAmount(question, c) : null;

  if (s.this_month.transactions === 0 && !s.profile) {
    return "Aku belum punya data untuk dihitung. Catat beberapa pemasukan dan pengeluaran dulu, nanti aku bisa bantu dengan angka yang nyata.";
  }

  if (amount) {
    lines.push(`Hitungan cepat untuk ${formatMoney(amount)} (angka tercatat, tanpa analisis AI):`);
    lines.push(`• Dana yang bisa dipakai: ${formatMoney(available)} (saldo tercatat ${formatMoney(s.recorded_balance)} dikurangi tabungan tujuan ${formatMoney(goalSaved)}).`);
    const monthlyRoom = s.this_month.income > 0 ? s.this_month.net : s.profile ? s.profile.monthly_income + s.profile.additional_income - s.profile.monthly_expenses_estimate - s.profile.monthly_obligations : 0;
    if (available >= amount * 3) lines.push("• Perkiraan: mampu, dan masih ada sisa dana yang lega.");
    else if (available >= amount) lines.push("• Perkiraan: mampu, tapi hati-hati. Setelah beli, sisa danamu jadi tipis.");
    else lines.push(`• Perkiraan: belum disarankan sekarang. Masih kurang ${formatMoney(amount - Math.max(0, available))}.`);
    if (monthlyRoom > 0 && available < amount) {
      const months = Math.ceil((amount - Math.max(0, available)) / monthlyRoom);
      lines.push(`• Kalau sisa uang bulananmu (${formatMoney(monthlyRoom)}) ditabung semua, kekurangannya terkumpul sekitar ${months} bulan lagi (asumsi tanpa bunga).`);
    }
  } else {
    lines.push("Ringkasan dari catatanmu (tanpa analisis AI):");
    lines.push(`• Bulan ini: masuk ${formatMoney(s.this_month.income)}, keluar ${formatMoney(s.this_month.expense)}, arus kas bersih ${formatMoney(s.this_month.net)}.`);
    const top = s.this_month.top_expense_categories[0];
    if (top) lines.push(`• Pengeluaran terbesar: ${top.name}, ${formatMoney(top.amount)}.`);
    const g = s.goals.find((x) => x.status === "active");
    if (g) {
      lines.push(
        `• Tujuan "${g.title}": ${formatMoney(g.saved)} dari ${formatMoney(g.target)} (${String(g.progress_pct).replace(".", ",")}%).${
          g.estimated_completion ? ` Dengan ritme sekarang, perkiraan selesai ${formatMonthYear(g.estimated_completion)}.` : ""
        }`,
      );
    }
    lines.push("Coba tanya lagi nanti untuk saran yang lebih personal.");
  }
  return lines.join("\n");
}

/** "RM1.000" — a round amount without cents, for example questions. */
const roundLabel = (minor: number, c: CurrencyCode) => `${CURRENCIES[c].symbol}${toMajor(minor, c).toLocaleString("id-ID")}`;

const starterQuestions = (c: CurrencyCode) => [
  "Gimana cara nabung lebih banyak bulan ini?",
  "Dana darurat idealnya berapa buatku?",
  `Aku mampu beli HP ${c === "IDR" ? "Rp5 juta" : roundLabel(idrStep(5_000_000, c), c)} nggak?`,
];

/**
 * Three questions drawn from the user's own figures, used when the AI can't
 * suggest any. Most telling first; generic starters only fill the gaps.
 */
export function suggestQuestions(s: FinancialSummary): string[] {
  const c = s.currency ?? "IDR";
  const formatShort = (minor: number) => formatShortMoney(minor, c);
  const out: string[] = [];
  const add = (q: string | null | false | undefined) => {
    if (q && !out.includes(q) && out.length < 3) out.push(q);
  };
  const m = s.this_month;
  const top = m.top_expense_categories[0];
  const goal = s.goals.find((g) => g.status === "active" && g.remaining > 0);
  const p = s.profile;

  add(m.transactions > 0 && m.net < 0 && "Bulan ini aku minus. Gimana nutupnya?");
  add(top && top.amount > 0 && `Gimana cara hemat ${top.name.toLowerCase()} yang sudah ${formatShort(top.amount)}?`);
  add(goal && `Kapan ${goal.title} bisa tercapai?`);
  add(m.transactions > 0 && s.last_month.expense > 0 && m.expense > s.last_month.expense && "Kenapa pengeluaranku naik dari bulan lalu?");
  add(p && p.existing_debt > 0 && "Gimana cara lunasin utangku lebih cepat?");
  add(p && (p.emergency_fund_status === "belum_ada" || p.emergency_fund_status === "sebagian") && "Dana darurat idealnya berapa buatku?");
  add(m.free_to_spend > 0 && `Sisa ${formatShort(m.free_to_spend)} bulan ini enaknya buat apa?`);
  add(p && p.uses_paylater && p.uses_paylater !== "tidak" && "Aman nggak aku pakai paylater?");
  for (const q of starterQuestions(c)) add(q);
  return out;
}

/** One line for the system prompt: which currency the figures are in and how to write it. */
export function coachCurrencyNote(c: CurrencyCode = "IDR"): string {
  const example = c === "IDR" ? formatMoneyIn(1_500_000, "IDR") : formatMoneyIn(toMinor(1_500, c), c);
  return `Catatan mata uang: mata uang utama pengguna ${CURRENCIES[c].name} (${c}). Semua angka di ringkasan dan hasil pencarian transaksi dalam ${c}. Tulis jumlah uang seperti ${example}.`;
}

const MONEY_KEYS = new Set([
  "monthly_income",
  "additional_income",
  "monthly_expenses_estimate",
  "monthly_obligations",
  "existing_debt",
  "starting_savings",
  "income",
  "expense",
  "net",
  "set_aside_to_goals",
  "free_to_spend",
  "amount",
  "recorded_balance",
  "target",
  "saved",
  "remaining",
  "monthly_plan",
]);

/** The summary as the model reads it: amounts in whole units (RM67.4, not 6740 sen) and the currency named. */
export function summaryForModel(s: FinancialSummary): Record<string, unknown> {
  const c = s.currency ?? "IDR";
  const walk = (v: unknown, key?: string): unknown => {
    if (typeof v === "number") return key && MONEY_KEYS.has(key) ? toMajor(v, c) : v;
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  const rest: Partial<FinancialSummary> = { ...s };
  delete rest.currency;
  return { mata_uang: c, ...(walk(rest) as Record<string, unknown>) };
}

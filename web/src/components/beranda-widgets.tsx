"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  ChartColumn,
  ChevronRight,
  Flame,
  LayoutGrid,
  PieChart,
  PiggyBank,
  Plus,
  ReceiptText,
  Scale,
  Sparkles,
  Target,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/app-provider";
import { SLICE_COLORS } from "@/components/charts";
import WidgetGrid, { type WidgetGridItem, type WidgetLayoutItem, type WidgetSize } from "@/components/kokonutui/bento-grid";
import SpendingRing from "@/components/kokonutui/spending-ring";
import { useShell } from "@/components/shell";
import { useToast } from "@/components/toast";
import { CategoryIcon, GoalIcon } from "@/components/ui/icons";
import { ProgressRing } from "@/components/ui/progress";
import { Sheet } from "@/components/ui/sheet";
import type { Dashboard } from "@/lib/dashboard";
import { addDays, relativeDayLabel } from "@/lib/date";
import { type Period, flexiblePlan, periodRange, planCheck, roundedPercents, slicesFromAmounts } from "@/lib/finance";
import { goalProgress, goalRemaining, sortGoals } from "@/lib/goals";
import { formatMoney, formatPercent, shortMoney } from "@/lib/money";
import { goalTemplates } from "@/lib/options";
import { QK, useCoachSuggestions, useDashboard } from "@/lib/queries";
import { api } from "@/lib/store/local";
import { DEFAULT_LAYOUT, type LayoutEntry, WIDGETS, WIDGET_BY_ID, type WidgetGroup, type WidgetId } from "@/lib/widgets";

interface Extras {
  recent: { id: string; type: "income" | "expense"; amount: number; description: string | null; transaction_date: string; transaction_time: string | null; category: string; icon: string }[];
  streak: number;
  week: { date: string; recorded: boolean }[];
}

/** Everything a widget may read; each widget takes only what it needs. */
interface WidgetCtx {
  dash: Dashboard | undefined;
  monthDash: Dashboard | undefined;
  extras: Extras | undefined;
  period: Period;
  periodName: string;
  today: string;
}

const ICONS: Record<WidgetId, ReactNode> = {
  harian: <Wallet size={15} />,
  misi: <Flame size={15} />,
  arus: <ArrowLeftRight size={15} />,
  kategori: <PieChart size={15} />,
  tujuan: <Target size={15} />,
  terakhir: <ReceiptText size={15} />,
  tren: <ChartColumn size={15} />,
  tetap: <Scale size={15} />,
  disisihkan: <PiggyBank size={15} />,
  pemasukan: <Banknote size={15} />,
  coach: <Sparkles size={15} />,
};

/** Rows tall per size; one row is ROW px. */
const ROWS: Partial<Record<WidgetId, Partial<Record<WidgetSize, number>>>> = {
  kategori: { m: 3, l: 2 },
  terakhir: { m: 2, l: 2 },
};
const ROW = 156;

/* ----------------------------- small pieces ----------------------------- */

function Big({ children, tone }: { children: ReactNode; tone?: "pos" | "neg" }) {
  return (
    <p className="num" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2, letterSpacing: "-0.01em", color: tone === "neg" ? "var(--red)" : tone === "pos" ? "var(--pri)" : "var(--ink)" }}>
      {children}
    </p>
  );
}

function Line({ children, strong }: { children: ReactNode; strong?: boolean }) {
  return (
    <p className={`s ${strong ? "b" : "mut"} pretty`} style={{ lineHeight: 1.4 }}>
      {children}
    </p>
  );
}

function Quiet({ children }: { children: ReactNode }) {
  return <p className="s mut pretty">{children}</p>;
}

function Loading() {
  return (
    <div className="col" style={{ gap: 8 }} aria-hidden="true">
      <span className="skel" style={{ width: "60%", height: 22 }} />
      <span className="skel" style={{ width: "85%", height: 12 }} />
    </div>
  );
}

/** A horizontal bar split into parts; amounts are real, never decoration. */
function SplitBar({ parts, label }: { parts: { value: number; color: string }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div role="img" aria-label={label} style={{ height: 8, borderRadius: 99, overflow: "hidden", background: "var(--sf2)" }}>
      <div className="wg-reveal" style={{ display: "flex", height: "100%", gap: 2 }}>
        {parts.map((p, i) => (p.value > 0 ? <span key={i} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} /> : null))}
      </div>
    </div>
  );
}

const fill = { height: "100%", display: "flex", flexDirection: "column" as const, gap: 6, minHeight: 0 };

/* -------------------------------- widgets -------------------------------- */

function Harian({ size, ctx }: { size: WidgetSize; ctx: WidgetCtx }) {
  const { data } = useApp();
  const fp = data.financial;
  const d = ctx.monthDash;
  if (!fp || fp.monthly_expenses + fp.monthly_obligations <= 0)
    return (
      <div style={fill}>
        <Quiet>Isi rencana pengeluaran bulanan dulu, nanti jatah harianmu muncul di sini.</Quiet>
        <Link className="lnk" href="/onboarding" style={{ minHeight: 44 }}>
          Isi rencana <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
    );
  if (!d) return <Loading />;
  const plan = fp.monthly_expenses + fp.monthly_obligations;
  const check = planCheck(flexiblePlan(plan, fp.monthly_obligations, d.fixedExpense), d.flexibleExpense, ctx.today);
  if (!check) return <Quiet>Belum ada rencana belanja harian bulan ini.</Quiet>;
  const ok = check.aheadBy >= 0;
  const bar = (
    <div
      className="plan-bar"
      style={{ color: ok ? "var(--pri)" : "var(--red)" }}
      role="img"
      aria-label={`Belanja harian ${formatMoney(check.spent)} dari rencana ${formatMoney(check.plan)}. Sampai hari ini rencananya ${formatMoney(check.expectedByToday)}.`}
    >
      <i className="wg-grow-x" style={{ width: `${Math.min(100, (check.spent / check.plan) * 100)}%` }} />
      <b style={{ left: `${check.elapsed * 100}%` }} />
    </div>
  );
  if (size === "s")
    return (
      <div style={fill}>
        <Big tone={ok ? undefined : "neg"}>{shortMoney(check.perDay)}</Big>
        <Line>per hari, {check.daysLeft} hari lagi</Line>
        {/* room for the today marker, which reaches past the bar */}
        <div style={{ marginTop: "auto", paddingBottom: 4 }}>{bar}</div>
      </div>
    );
  return (
    <div style={fill}>
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <p className="t b" style={{ color: ok ? "var(--ink)" : "var(--red)" }}>
          {ok ? "Masih aman" : "Lewat rencana"}
        </p>
        <p className="s num mut nowrap">
          {shortMoney(check.spent)} / {shortMoney(check.plan)}
        </p>
      </div>
      {bar}
      <Line>
        {ok ? (
          <>
            Hemat <span className="b num">{shortMoney(check.aheadBy)}</span> dari jatah sampai hari ini. Sisa{" "}
            <span className="b num">{shortMoney(check.perDay)}/hari</span> untuk {check.daysLeft} hari.
          </>
        ) : check.left > 0 ? (
          <>
            Lebih <span className="b num">{shortMoney(-check.aheadBy)}</span>. Coba tahan di <span className="b num">{shortMoney(check.perDay)}/hari</span>.
          </>
        ) : (
          "Rencana bulan ini sudah habis terpakai."
        )}
      </Line>
    </div>
  );
}

const WEEKDAY = ["M", "S", "S", "R", "K", "J", "S"];

function Misi({ size, ctx }: { size: WidgetSize; ctx: WidgetCtx }) {
  const { openAddTx } = useShell();
  const x = ctx.extras;
  if (!x) return <Loading />;
  const today = x.week[x.week.length - 1]?.recorded ?? false;
  const catat = (
    <button className="btn sm" type="button" onClick={() => openAddTx()} style={{ flex: "none" }}>
      <Plus size={16} aria-hidden="true" />
      Catat
    </button>
  );
  const dots = (
    <ol className="row" style={{ gap: 8, listStyle: "none" }} aria-label={`${x.week.filter((d) => d.recorded).length} dari 7 hari terakhir ada catatan`}>
      {x.week.map((d, i) => (
        <li key={d.date} className="col" style={{ alignItems: "center", gap: 2 }}>
          <span aria-hidden="true" className="wg-dot" style={{ "--i": i, width: 12, height: 12, borderRadius: 99, background: d.recorded ? "var(--pri)" : "var(--sf2)", boxShadow: d.date === ctx.today ? "0 0 0 2px var(--sf), 0 0 0 3.5px var(--ink)" : undefined } as CSSProperties} />
          <span aria-hidden="true" style={{ fontSize: 10, lineHeight: 1.2, color: "var(--mut)" }}>
            {WEEKDAY[new Date(`${d.date}T00:00:00Z`).getUTCDay()]}
          </span>
        </li>
      ))}
    </ol>
  );
  const title = x.streak > 0 ? `${x.streak} hari` : "Mulai hari ini";
  const sub = x.streak > 0 ? (today ? "berturut-turut mencatat" : "berturut-turut. Catat hari ini supaya tidak putus.") : "Catat satu transaksi untuk memulai.";
  if (size === "s")
    return (
      <div style={fill}>
        <Big>{title}</Big>
        {today ? <Line>Hari ini sudah dicatat</Line> : <div style={{ marginTop: "auto" }}>{catat}</div>}
      </div>
    );
  return (
    <div style={{ ...fill, gap: 4 }}>
      <div className="row" style={{ gap: 12, alignItems: "flex-start" }}>
        <div className="col sp" style={{ gap: 0 }}>
          <Big>{title}</Big>
          <Line>{sub}</Line>
        </div>
        {catat}
      </div>
      <div style={{ marginTop: "auto" }}>{dots}</div>
    </div>
  );
}

function Arus({ size, ctx }: { size: WidgetSize; ctx: WidgetCtx }) {
  const { data } = useApp();
  const d = ctx.dash;
  if (!d) return <Loading />;
  const { income, expense } = d.current;
  if (d.current.count === 0) return <Quiet>Belum ada catatan {ctx.periodName}.</Quiet>;
  if (size === "s")
    return (
      <div style={{ ...fill, gap: 8 }}>
        <div>
          <p className="s mut row" style={{ gap: 4 }}>
            <ArrowDownLeft size={14} aria-hidden="true" style={{ color: "var(--pri)" }} /> Masuk
          </p>
          <p className="t b num">{shortMoney(income)}</p>
        </div>
        <div>
          <p className="s mut row" style={{ gap: 4 }}>
            <ArrowUpRight size={14} aria-hidden="true" style={{ color: "var(--red)" }} /> Keluar
          </p>
          <p className="t b num">{shortMoney(expense)}</p>
        </div>
      </div>
    );
  const names = slicesFromAmounts(d.incomeByCategory, data.categories, 2)
    .map((s) => s.name)
    .slice(0, 2);
  const change = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
  const ci = change(income, d.previous.income);
  const ce = change(expense, d.previous.expense);
  const r = periodRange(ctx.period, ctx.today);
  return (
    <div className="g2" style={{ height: "100%", alignItems: "start" }}>
      <div className="col" style={{ gap: 2 }}>
        <p className="s mut">Pemasukan</p>
        <p className="h3 num">{formatMoney(income)}</p>
        <Line>{names.length ? names.join(" + ") : `Belum ada ${ctx.periodName}`}</Line>
        {ci !== null && <Line>{`${ci >= 0 ? "+" : "−"}${Math.abs(ci)}% dari ${r.prevLabel}`}</Line>}
      </div>
      <div className="col" style={{ gap: 2 }}>
        <p className="s mut">Pengeluaran</p>
        <p className="h3 num">{formatMoney(expense)}</p>
        <Line>{income > 0 ? `${Math.round((expense / income) * 100)}% dari pemasukan` : "Pemasukan belum dicatat"}</Line>
        {ce !== null && <Line>{`${ce >= 0 ? "+" : "−"}${Math.abs(ce)}% dari ${r.prevLabel}`}</Line>}
      </div>
    </div>
  );
}

function Kategori({ size, ctx }: { size: WidgetSize; ctx: WidgetCtx }) {
  const { data } = useApp();
  const { openCoach } = useShell();
  const d = ctx.dash;
  const slices = useMemo(() => (d ? slicesFromAmounts(d.expenseByCategory, data.categories, 4) : []), [d, data.categories]);
  if (!d) return <Loading />;
  if (!slices.length) return <Quiet>Belum ada pengeluaran {ctx.periodName}.</Quiet>;
  const pcts = roundedPercents(slices.map((s) => s.amount));
  const top = slices[0];
  const colored = slices.map((s, i) => ({ value: s.amount, color: SLICE_COLORS[i % SLICE_COLORS.length] }));
  const barLabel = slices.map((s, i) => `${s.name} ${pcts[i]}%`).join(", ");
  if (size === "s")
    return (
      <div style={fill}>
        <p className="t b" style={{ overflowWrap: "anywhere", lineHeight: 1.25 }}>
          {top.name}
        </p>
        <Line>
          <span className="num">
            {pcts[0]}% · {shortMoney(top.amount)}
          </span>
        </Line>
        <div style={{ marginTop: "auto" }}>
          <SplitBar parts={colored} label={barLabel} />
        </div>
      </div>
    );
  return (
    <div style={{ ...fill, gap: 8 }}>
      <SpendingRing categories={slices.map((s, i) => ({ name: s.name, amount: s.amount, color: SLICE_COLORS[i % SLICE_COLORS.length] }))} percents={pcts} />
      <button
        className="lnk"
        type="button"
        style={{ alignSelf: "flex-start", minHeight: 44, marginTop: "auto" }}
        onClick={() => {
          const parts = slices.map((sl, i) => `${sl.name} ${formatMoney(sl.amount)} (${pcts[i]}%)`).join(", ");
          const money = d.current.income > 0 ? ` dari pemasukan ${formatMoney(d.current.income)}` : "";
          openCoach(`Pengeluaranku ${ctx.periodName} ${formatMoney(d.current.expense)}${money}. Paling banyak untuk: ${parts}. Gimana cara menghematnya?`);
        }}
      >
        <Sparkles size={16} aria-hidden="true" />
        Tanya Coach cara menghematnya
      </button>
    </div>
  );
}

function Tujuan({ size }: { size: WidgetSize }) {
  const { data } = useApp();
  const goals = sortGoals(data.goals);
  const active = goals.filter((g) => g.status === "active");
  const primary = active[0];
  if (!primary)
    return (
      <div style={fill}>
        <Quiet>Belum ada tujuan aktif. Mulai dari yang kecil, misalnya {goalTemplates()[0].label}.</Quiet>
        <Link className="lnk" href="/tujuan?baru=1" style={{ minHeight: 44, marginTop: "auto" }}>
          <Plus size={16} aria-hidden="true" /> Buat tujuan
        </Link>
      </div>
    );
  const pct = goalProgress(primary);
  if (size === "s")
    return (
      <Link href={`/tujuan/${primary.id}`} style={{ ...fill, textDecoration: "none", color: "var(--ink)" }}>
        <Big>{formatPercent(pct)}</Big>
        <Line strong>{primary.title}</Line>
        <div style={{ marginTop: "auto" }}>
          <SplitBar parts={[{ value: pct, color: "var(--pri)" }, { value: 100 - pct, color: "transparent" }]} label={`${primary.title} ${formatPercent(pct)}`} />
        </div>
      </Link>
    );
  const several = active.length > 1;
  return (
    <div style={{ ...fill, gap: 10 }}>
      {active.slice(0, 3).map((g) => {
        const p = goalProgress(g);
        return (
          <Link key={g.id} href={`/tujuan/${g.id}`} className="row" style={{ gap: 10, minHeight: 44, textDecoration: "none", color: "var(--ink)" }}>
            <ProgressRing value={p} size={44} stroke={4} label={`${g.title}, ${formatPercent(p)}`}>
              <GoalIcon icon={g.category} size={18} />
            </ProgressRing>
            <div className="col sp" style={{ gap: 0, minWidth: 0 }}>
              <p className="t b" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {g.title}
              </p>
              <p className="s mut num">
                {formatPercent(p)} · kurang {shortMoney(goalRemaining(g))}
              </p>
            </div>
            <ChevronRight size={18} aria-hidden="true" style={{ color: "var(--ctl)" }} />
          </Link>
        );
      })}
      {several ? (
        <Link className="lnk" href="/tujuan" style={{ minHeight: 44, marginTop: "auto" }}>
          {goals.length > 3 ? `Lihat semua ${goals.length} tujuan` : "Lihat semua tujuan"}
        </Link>
      ) : (
        <p className="s mut">
          {goals.length > 1 ? `+${goals.length - 1} tujuan selesai atau dijeda` : "Tambah tujuan lain di halaman Tujuan."}
        </p>
      )}
    </div>
  );
}

function Terakhir({ size, ctx }: { size: WidgetSize; ctx: WidgetCtx }) {
  const x = ctx.extras;
  if (!x) return <Loading />;
  if (!x.recent.length) return <Quiet>Belum ada transaksi.</Quiet>;
  const row = (t: Extras["recent"][number]) => (
    <Link key={t.id} href="/transaksi" className="row" style={{ gap: 10, minHeight: 44, textDecoration: "none", color: "var(--ink)" }}>
      <span className="icb" style={{ width: 36, height: 36, borderRadius: 12 }}>
        <CategoryIcon icon={t.icon} size={18} />
      </span>
      <span className="col sp" style={{ gap: 0, minWidth: 0 }}>
        <span className="s b" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {t.description || t.category}
        </span>
        <span className="s mut">
          {relativeDayLabel(t.transaction_date, ctx.today)}
          {t.transaction_time ? ` · ${t.transaction_time}` : ""}
        </span>
      </span>
      <span className="s b num nowrap" style={{ color: t.type === "income" ? "var(--pri)" : "var(--ink)" }}>
        {t.type === "income" ? "+" : "−"}
        {shortMoney(t.amount)}
      </span>
    </Link>
  );
  if (size === "s") {
    const t = x.recent[0];
    return (
      <Link href="/transaksi" style={{ ...fill, textDecoration: "none", color: "var(--ink)" }}>
        <Big tone={t.type === "income" ? "pos" : undefined}>
          {t.type === "income" ? "+" : "−"}
          {shortMoney(t.amount)}
        </Big>
        <Line strong>{t.description || t.category}</Line>
        <Line>{relativeDayLabel(t.transaction_date, ctx.today)}</Line>
      </Link>
    );
  }
  return <div style={{ ...fill, gap: 2 }}>{x.recent.slice(0, 5).map(row)}</div>;
}

function Tren({ size, ctx }: { size: WidgetSize; ctx: WidgetCtx }) {
  const d = ctx.dash;
  const bars = useMemo(() => {
    if (!d) return [];
    const r = periodRange(ctx.period, ctx.today);
    const out: { key: string; net: number; future: boolean }[] = [];
    if (ctx.period === "year") {
      for (let m = 0; m < 12; m++) {
        const key = `${r.start.slice(0, 4)}-${String(m + 1).padStart(2, "0")}-01`;
        out.push({ key, net: d.netByDay.get(key) ?? 0, future: key > ctx.today });
      }
    } else {
      for (let day = r.start; day <= r.end; day = addDays(day, 1)) out.push({ key: day, net: d.netByDay.get(day) ?? 0, future: day > ctx.today });
    }
    return size === "s" ? out.filter((b) => !b.future).slice(-7) : out;
  }, [d, ctx.period, ctx.today, size]);
  if (!d) return <Loading />;
  if (d.current.count === 0) return <Quiet>Belum ada catatan {ctx.periodName}.</Quiet>;
  const max = Math.max(1, ...bars.map((b) => Math.abs(b.net)));
  const plus = bars.filter((b) => b.net > 0).length;
  const minus = bars.filter((b) => b.net < 0).length;
  const unit = ctx.period === "year" ? "bulan" : "hari";
  return (
    <div style={fill}>
      {size === "s" ? (
        <Line>
          <span className="b" style={{ color: "var(--ink)" }}>
            {plus}
          </span>{" "}
          {unit} plus · <span className="b" style={{ color: "var(--ink)" }}>{minus}</span> minus
        </Line>
      ) : (
        <Line>
          <span className="b" style={{ color: "var(--ink)" }}>
            {plus} {unit}
          </span>{" "}
          lebih banyak masuk, {minus} {unit} lebih banyak keluar
        </Line>
      )}
      <div
        role="img"
        aria-label={`Arus harian ${ctx.periodName}: ${plus} ${unit} plus, ${minus} ${unit} minus.`}
        style={{ flex: 1, minHeight: 40, display: "flex", alignItems: "stretch", gap: bars.length > 20 ? 2 : 4 }}
      >
        {bars.map((b, i) => (
          <span key={b.key} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <span style={{ height: "50%", display: "flex", alignItems: "flex-end" }}>
              {b.net > 0 && <span className="wg-grow-up" style={{ "--i": i, width: "100%", height: `${(b.net / max) * 100}%`, minHeight: 2, background: "var(--pri)", borderRadius: "3px 3px 0 0" } as CSSProperties} />}
            </span>
            <span style={{ height: 1, background: b.future ? "var(--sf2)" : "var(--line)" }} />
            <span style={{ height: "50%" }}>
              {b.net < 0 && <span className="wg-grow-down" style={{ "--i": i, display: "block", width: "100%", height: `${(-b.net / max) * 100}%`, minHeight: 2, background: "var(--red)", opacity: 0.75, borderRadius: "0 0 3px 3px" } as CSSProperties} />}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Tetap({ size, ctx }: { size: WidgetSize; ctx: WidgetCtx }) {
  const d = ctx.dash;
  if (!d) return <Loading />;
  const fixed = d.fixedExpense;
  const flex = d.flexibleExpense;
  if (fixed + flex === 0) return <Quiet>Belum ada pengeluaran {ctx.periodName}.</Quiet>;
  const pct = Math.round((fixed / (fixed + flex)) * 100);
  return (
    <div style={fill}>
      <Big>{pct}%</Big>
      <Line>biaya tetap (kos, tagihan, cicilan)</Line>
      <div style={{ marginTop: "auto" }} className="col">
        <SplitBar
          parts={[
            { value: fixed, color: "var(--c3)" },
            { value: flex, color: "var(--c4)" },
          ]}
          label={`Biaya tetap ${formatMoney(fixed)}, fleksibel ${formatMoney(flex)}`}
        />
        {size !== "s" && (
          <p className="s mut num" style={{ marginTop: 6 }}>
            Tetap {formatMoney(fixed)} · Fleksibel {formatMoney(flex)}
          </p>
        )}
      </div>
    </div>
  );
}

function Disisihkan({ ctx }: { ctx: WidgetCtx }) {
  const d = ctx.dash;
  if (!d) return <Loading />;
  const r = periodRange(ctx.period, ctx.today);
  if (d.setAside === 0)
    return (
      <Link href="/tujuan" style={{ ...fill, textDecoration: "none" }}>
        <Quiet>Belum ada uang yang masuk ke tujuan {ctx.periodName}.</Quiet>
      </Link>
    );
  return (
    <Link href="/tujuan" style={{ ...fill, textDecoration: "none", color: "var(--ink)" }}>
      <Big tone={d.setAside < 0 ? "neg" : "pos"}>{shortMoney(d.setAside)}</Big>
      <Line>{d.setAside > 0 ? `masuk ke tujuan ${ctx.periodName}` : `diambil dari tujuan ${ctx.periodName}`}</Line>
      {d.prevSetAside !== 0 && <Line>{`${r.prevLabel}: ${shortMoney(d.prevSetAside)}`}</Line>}
    </Link>
  );
}

function Pemasukan({ size, ctx }: { size: WidgetSize; ctx: WidgetCtx }) {
  const { data } = useApp();
  const d = ctx.dash;
  if (!d) return <Loading />;
  const slices = slicesFromAmounts(d.incomeByCategory, data.categories, 3);
  if (!slices.length) return <Quiet>Belum ada pemasukan {ctx.periodName}.</Quiet>;
  if (size === "s")
    return (
      <div style={fill}>
        <Big tone="pos">{shortMoney(slices[0].amount)}</Big>
        <Line strong>{slices[0].name}</Line>
        {slices.length > 1 && <Line>+{slices.length - 1} sumber lain</Line>}
      </div>
    );
  const max = slices[0].amount || 1;
  const total = slices.reduce((sum, s) => sum + s.amount, 0);
  return (
    <div style={{ ...fill, gap: 10 }}>
      {/* One source alone leaves room for the total above it. */}
      {slices.length === 1 && (
        <div>
          <Big tone="pos">{formatMoney(total)}</Big>
          <Line>masuk {ctx.periodName}</Line>
        </div>
      )}
    <ul className="col" style={{ gap: 8, listStyle: "none", marginTop: slices.length === 1 ? "auto" : 0 }}>
      {slices.map((s) => (
        <li key={s.name} className="col" style={{ gap: 4 }}>
          <span className="row s" style={{ justifyContent: "space-between", gap: 8 }}>
            <span className="b">{s.name}</span>
            <span className="num">{formatMoney(s.amount)}</span>
          </span>
          <span aria-hidden="true" style={{ height: 6, borderRadius: 99, background: "var(--sf2)", overflow: "hidden" }}>
            <span className="wg-grow-x" style={{ display: "block", height: "100%", width: `${(s.amount / max) * 100}%`, background: "var(--pri)" }} />
          </span>
        </li>
      ))}
    </ul>
    </div>
  );
}

function Coach({ size }: { size: WidgetSize }) {
  const { openCoach } = useShell();
  const suggest = useCoachSuggestions(size !== "s");
  if (size === "s")
    return (
      <button type="button" onClick={() => openCoach()} className="col" style={{ ...fill, alignItems: "flex-start", textAlign: "left", background: "none", border: 0, padding: 0, color: "var(--ink)", cursor: "pointer" }}>
        <p className="t b pretty">Tanya apa saja soal uangmu</p>
        <span className="lnk" style={{ marginTop: "auto", minHeight: 44 }}>
          Buka Coach <ChevronRight size={16} aria-hidden="true" />
        </span>
      </button>
    );
  const qs = (suggest.data ?? []).slice(0, 2);
  return (
    <div style={{ ...fill, gap: 8 }}>
      {qs.length === 0 ? (
        <p className="t b pretty">Tanya apa saja soal uangmu, Coach jawab pakai angkamu sendiri.</p>
      ) : (
        qs.map((q) => (
          <button key={q} type="button" className="chip" style={{ justifyContent: "flex-start", textAlign: "left", minHeight: 44 }} onClick={() => openCoach(q)}>
            {q}
          </button>
        ))
      )}
      {qs.length === 0 && (
        <button className="btn sm" type="button" style={{ alignSelf: "flex-start", marginTop: "auto" }} onClick={() => openCoach()}>
          <Sparkles size={16} aria-hidden="true" /> Tanya Coach
        </button>
      )}
    </div>
  );
}

function renderWidget(id: WidgetId, size: WidgetSize, ctx: WidgetCtx): ReactNode {
  switch (id) {
    case "harian":
      return <Harian size={size} ctx={ctx} />;
    case "misi":
      return <Misi size={size} ctx={ctx} />;
    case "arus":
      return <Arus size={size} ctx={ctx} />;
    case "kategori":
      return <Kategori size={size} ctx={ctx} />;
    case "tujuan":
      return <Tujuan size={size} />;
    case "terakhir":
      return <Terakhir size={size} ctx={ctx} />;
    case "tren":
      return <Tren size={size} ctx={ctx} />;
    case "tetap":
      return <Tetap size={size} ctx={ctx} />;
    case "disisihkan":
      return <Disisihkan ctx={ctx} />;
    case "pemasukan":
      return <Pemasukan size={size} ctx={ctx} />;
    case "coach":
      return <Coach size={size} />;
  }
}

/* ------------------------------ the section ------------------------------ */

const LAYOUT_KEY = [...QK.dashboard, "layout"] as const;
const GROUPS: WidgetGroup[] = ["Ringkasan", "Kebiasaan", "Tujuan", "Bantuan"];

/**
 * Beranda's widgets: the user's own set, order and widths, saved to the
 * account. "Atur" switches to arranging (drag, resize, remove, add).
 */
export function BerandaWidgets({ period, periodName }: { period: Period; periodName: string }) {
  const { today, data } = useApp();
  const toast = useToast();
  // Tujuan grows to two rows only when there is more than one goal to list.
  const activeGoals = data.goals.filter((g) => g.status === "active").length;
  const rowsFor = (id: WidgetId) => (id === "tujuan" ? { m: activeGoals > 1 ? 2 : 1, l: activeGoals > 1 ? 2 : 1 } : ROWS[id]);
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);

  const layoutQuery = useQuery<{ layout: LayoutEntry[]; custom: boolean }>({
    queryKey: LAYOUT_KEY,
    queryFn: () => api("/api/dashboard/layout"),
    staleTime: Infinity,
  });
  const layout = layoutQuery.data?.layout ?? DEFAULT_LAYOUT;
  const ids = new Set(layout.map((e) => e.id));

  const dash = useDashboard(period, today).data;
  const monthDash = useDashboard("month", today, ids.has("harian")).data;
  const extras = useQuery<Extras>({
    queryKey: [...QK.dashboard, "extras", today],
    queryFn: () => api("/api/dashboard/extras"),
    enabled: ids.has("misi") || ids.has("terakhir"),
  }).data;
  const ctx: WidgetCtx = { dash, monthDash, extras, period, periodName, today };

  // Saved a moment after the last change, so a drag is one request.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<LayoutEntry[] | null>(null);
  const flush = () => {
    clearTimeout(saveTimer.current);
    const next = pending.current;
    pending.current = null;
    if (!next) return;
    api("/api/dashboard/layout", "PUT", { layout: next }).catch(() => toast.error("Susunan widget gagal disimpan. Coba lagi."));
  };
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => () => flushRef.current(), []);

  const change = (next: LayoutEntry[]) => {
    qc.setQueryData(LAYOUT_KEY, { layout: next, custom: true });
    pending.current = next;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => flushRef.current(), 800);
  };

  const items: WidgetGridItem[] = layout.map((e) => {
    const meta = WIDGET_BY_ID.get(e.id)!;
    return { id: e.id, title: meta.title, icon: ICONS[e.id], defaultSpan: meta.defaultSpan, rows: rowsFor(e.id), render: (size) => renderWidget(e.id, size, ctx) };
  });
  const missing = WIDGETS.filter((w) => !ids.has(w.id));

  return (
    <section className="col" style={{ gap: 10 }} aria-labelledby="widgets-title" data-tour="widgets">
      <div className="row" style={{ minHeight: 44 }}>
        <h2 id="widgets-title" key={editing ? "edit" : "view"} className="sec sp wg-enter">
          {editing ? "Atur Beranda" : "Ringkasanmu"}
        </h2>
        {editing ? (
          <button
            key="done"
            className="btn sm wg-pop"
            type="button"
            onClick={() => {
              flush();
              setEditing(false);
            }}
          >
            Selesai
          </button>
        ) : (
          <button key="edit" className="lnk wg-enter" type="button" style={{ minHeight: 44 }} onClick={() => setEditing(true)}>
            <LayoutGrid size={16} aria-hidden="true" />
            Atur
          </button>
        )}
      </div>
      {editing && <p className="s mut pretty wg-enter">Tahan lalu geser untuk memindahkan. Ketuk ikon ukuran untuk membuat widget kecil atau lebar.</p>}

      {layoutQuery.isPending ? (
        <div className="col" style={{ gap: 12 }} aria-busy="true" aria-label="Memuat widget">
          <span className="skel" style={{ height: ROW, borderRadius: 18 }} />
          <span className="skel" style={{ height: ROW, borderRadius: 18 }} />
        </div>
      ) : layout.length === 0 ? (
        <div className="card wg-enter" style={{ alignItems: "flex-start" }}>
          <p className="t b">Beranda-mu masih kosong</p>
          <p className="s mut">Pilih widget yang mau kamu lihat setiap buka aplikasi.</p>
          <button className="btn sm" type="button" onClick={() => setAdding(true)}>
            <Plus size={16} aria-hidden="true" /> Tambah widget
          </button>
        </div>
      ) : (
        <WidgetGrid
          editing={editing}
          items={items}
          layout={layout as WidgetLayoutItem[]}
          onLayoutChange={(next) => change(next as LayoutEntry[])}
          onRemove={(id) => change(layout.filter((e) => e.id !== id))}
          rowHeight={ROW}
        />
      )}

      {editing && (
        <div className="col wg-enter" style={{ gap: 4, animationDelay: "60ms" }}>
          <button className="widget-add" type="button" onClick={() => setAdding(true)} disabled={missing.length === 0}>
            <Plus size={18} aria-hidden="true" />
            {missing.length ? "Tambah widget" : "Semua widget sudah dipasang"}
          </button>
          {layoutQuery.data?.custom && (
            <button
              className="lnk"
              type="button"
              style={{ minHeight: 44, alignSelf: "center" }}
              onClick={() => {
                pending.current = null;
                clearTimeout(saveTimer.current);
                qc.setQueryData(LAYOUT_KEY, { layout: DEFAULT_LAYOUT, custom: false });
                toast.promise(() => api("/api/dashboard/layout", "DELETE"), {
                  loading: "Mengembalikan susunan…",
                  success: "Beranda kembali ke susunan awal.",
                  error: "Gagal mengembalikan.",
                });
              }}
            >
              Kembalikan ke awal
            </button>
          )}
        </div>
      )}

      <Sheet open={adding} onOpenChange={setAdding} title="Tambah widget" subtitle="Pilih yang mau kamu lihat di Beranda">
        {missing.length === 0 ? (
          <p className="s mut">Semua widget sudah ada di Beranda-mu.</p>
        ) : (
          <div className="col" style={{ gap: 16 }}>
            {GROUPS.map((group) => {
              const list = missing.filter((w) => w.group === group);
              if (!list.length) return null;
              return (
                <div key={group} className="col" style={{ gap: 6 }}>
                  <h3 className="sec">{group}</h3>
                  <ul className="menu" style={{ listStyle: "none" }}>
                    {list.map((w) => (
                      <li key={w.id}>
                        <button
                          type="button"
                          className="menu-item"
                          style={{ width: "100%" }}
                          onClick={() => {
                            change([...layout, { id: w.id, span: w.defaultSpan }]);
                            toast.success(`${w.title} ditambahkan`);
                            if (missing.length === 1) setAdding(false);
                          }}
                        >
                          <span className="icb" aria-hidden="true">
                            {ICONS[w.id]}
                          </span>
                          <span className="col sp" style={{ gap: 0 }}>
                            <span className="t">{w.title}</span>
                            <span className="s mut">{w.description}</span>
                          </span>
                          <Plus size={18} aria-hidden="true" style={{ color: "var(--pri)" }} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </Sheet>
    </section>
  );
}

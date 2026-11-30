"use client";

import { BellRing, ChevronRight, CircleHelp, PiggyBank, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useApp } from "@/components/app-provider";
import { CashFlowChart } from "@/components/charts";
import { BerandaWidgets } from "@/components/beranda-widgets";
import { IPhoneCard } from "@/components/iphone-record";
import { useShell } from "@/components/shell";
import { Segmented } from "@/components/ui/controls";
import { AnimatedMoney } from "@/components/ui/animated-number";
import { banterLine, greeting, timeOfDay } from "@/lib/date";
import { type Period, cumulativeSeriesFromNet, periodRange, sameDayComparison } from "@/lib/finance";
import { formatMoney, idrStep, shortMoney } from "@/lib/money";
import { useDashboard } from "@/lib/queries";

const PERIOD_LABEL: Record<Period, string> = { week: "Minggu", month: "Bulan", year: "Tahun" };

// One line per part of the day, picked once per app open so it stays put while moving between tabs.
const banterPicked = new Map<string, string>();
function currentBanter(): string {
  const tod = timeOfDay();
  let line = banterPicked.get(tod);
  if (!line) {
    line = banterLine();
    banterPicked.set(tod, line);
  }
  return line;
}
const noSubscribe = () => () => {};

/** A friendly line under the greeting; picked in the browser only, so the server render matches. */
function Banter() {
  const line = useSyncExternalStore(noSubscribe, currentBanter, () => "\u00a0");
  return <p className="s mut pretty">{line}</p>;
}

export default function BerandaPage() {
  const { data, today, session } = useApp();
  const { openAddTx } = useShell();
  const [period, setPeriod] = useState<Period>("month");
  const [explain, setExplain] = useState(false);

  const dashQuery = useDashboard(period, today);
  const dash = dashQuery.data;
  const r = useMemo(() => periodRange(period, today), [period, today]);
  const zero = { income: 0, expense: 0, net: 0, count: 0 };
  const cur = dash?.current ?? zero;
  const prev = dash?.previous ?? zero;
  const series = useMemo(() => (dash ? cumulativeSeriesFromNet(dash.netByDay, period, today) : []), [dash, period, today]);
  const balance = dash?.recordedBalance ?? 0;
  const name = data.userProfile?.display_name ?? session?.email.split("@")[0] ?? "";
  const periodName = period === "month" ? `bulan ${r.label}` : period === "week" ? "minggu ini" : `tahun ${r.label}`;
  const empty = Boolean(dash) && cur.count === 0;

  // Fair comparison: the previous period at the same point (same day / same month), in Rupiah.
  const same = sameDayComparison(series);
  const delta = same && same.previous !== null && prev.count > 0 ? same.current - same.previous : null;
  const deltaWorth = delta !== null && Math.abs(delta) >= idrStep(10_000);

  const fp = data.financial;

  // Money moved into goals is no longer free to spend.
  const setAside = dash?.setAside ?? 0;
  const sisa = cur.net - setAside;
  const goalsBalance = dash?.goalsBalance ?? 0;
  // Before the very first record, show what onboarding estimated instead of an empty card.
  const estimate =
    fp && dash && dash.allTimeCount === 0 && period === "month" && fp.monthly_income + fp.additional_income > 0
      ? fp.monthly_income + fp.additional_income - fp.monthly_expenses - fp.monthly_obligations
      : null;

  const headline = period === "month" ? `Sisa uang ${r.label}` : period === "week" ? "Sisa uang minggu ini" : `Sisa uang ${r.label}`;

  return (
    <main className="scr safe beranda" style={{ paddingBottom: 24 }}>
      <header className="row">
        <div className="col sp" style={{ gap: 0 }}>
          <h1 className="h2" style={{ fontSize: 22 }}>
            {greeting()}
            {name ? `, ${name}` : ""}
          </h1>
          <Banter />
        </div>
      </header>

      <IPhoneCard />

      {(data.pendingCount ?? 0) > 0 && (
        <Link className="aside-row pending-row" href="/perlu-dicek">
          <span className="icb am" aria-hidden="true">
            <BellRing size={18} />
          </span>
          <span className="s sp">
            <span className="b">{data.pendingCount} transaksi</span> dari notifikasi perlu dicek
          </span>
          <ChevronRight size={18} aria-hidden="true" style={{ color: "var(--mut)" }} />
        </Link>
      )}

      <Segmented label="Rentang waktu" value={period} onChange={setPeriod} options={(["week", "month", "year"] as Period[]).map((p) => ({ value: p, label: PERIOD_LABEL[p] }))} />

      <section className="col" style={{ gap: 10 }} aria-labelledby="hero-title" data-tour="sisa">
        <h2 id="hero-title" className="sec">
          {headline}
        </h2>
        {!dash ? (
          <div className="card" aria-busy={dashQuery.isPending}>
            {dashQuery.isError ? (
              <>
                <p className="h3">Gagal memuat ringkasan</p>
                <p className="s mut">Periksa koneksimu, lalu coba lagi.</p>
                <button className="btn sm" type="button" style={{ alignSelf: "flex-start" }} onClick={() => void dashQuery.refetch()}>
                  Coba lagi
                </button>
              </>
            ) : (
              <p className="s mut">Memuat ringkasan…</p>
            )}
          </div>
        ) : empty ? (
          <div className="card">
            {estimate !== null ? (
              <>
                <p className="s mut">Perkiraan dari jawabanmu saat daftar</p>
                <p className="big num" style={{ fontSize: 30 }}>
                  {estimate < 0 ? "−" : ""}
                  {formatMoney(Math.abs(estimate))}
                  <span className="s mut" style={{ fontWeight: 600 }}>
                    {" "}
                    / bulan
                  </span>
                </p>
                <p className="s mut pretty">
                  {estimate >= 0 ? "Kira-kira segini sisa uangmu tiap bulan." : "Kira-kira segini kurangnya tiap bulan."} Catat uang masuk dan keluarmu, nanti angka aslinya muncul di sini.
                </p>
              </>
            ) : (
              <>
                <p className="h3">Belum ada catatan {periodName}</p>
                <p className="s mut">Catat uang masuk dan keluarmu. Di sini nanti kelihatan sisa uangmu dan apakah pengeluaranmu masih sesuai rencana.</p>
              </>
            )}
            <button className="btn sm" type="button" style={{ alignSelf: "flex-start" }} onClick={() => openAddTx()}>
              <Plus size={18} aria-hidden="true" />
              Catat transaksi
            </button>
          </div>
        ) : (
          <>
            <AnimatedMoney className="big" style={{ fontSize: 38 }} value={sisa} />
            <p className="s mut">
              Pemasukan dikurangi pengeluaran{setAside !== 0 ? " dan tabungan tujuan" : ""} {periodName}.
              {deltaWorth && delta !== null && (
                <>
                  {" "}
                  <span className={`b ${delta >= 0 ? "pos" : "warn-text"}`}>
                    {shortMoney(delta)} {delta >= 0 ? "lebih banyak" : "lebih sedikit"}
                  </span>{" "}
                  dari {r.prevLabel} di {period === "year" ? "bulan" : "hari"} yang sama.
                </>
              )}
            </p>
            {/* screen readers hear the new figure when the range changes */}
            <p className="sr-only" aria-live="polite">
              {headline}: {formatMoney(sisa)}
            </p>
            {setAside !== 0 && (
              <Link className="aside-row" href="/tujuan">
                <span className="icb g" aria-hidden="true">
                  <PiggyBank size={18} />
                </span>
                <span className="s sp">
                  {setAside > 0 ? (
                    <>
                      <span className="b num">{formatMoney(setAside)}</span> sudah disisihkan ke tujuan {periodName}
                    </>
                  ) : (
                    <>
                      <span className="b num">{formatMoney(-setAside)}</span> diambil dari tujuan {periodName}
                    </>
                  )}
                </span>
                <ChevronRight size={18} aria-hidden="true" style={{ color: "var(--mut)" }} />
              </Link>
            )}

            <div className="chart-legend" aria-hidden="true">
              <span>
                <i className="now" /> {period === "week" ? "Minggu ini" : r.label}
              </span>
              {prev.count > 0 && (
                <span>
                  <i className="before" /> {r.prevLabel}
                </span>
              )}
            </div>
            <CashFlowChart
              series={series}
              prevLabel={r.prevLabel}
              showPrevious={prev.count > 0}
              ariaLabel={`Grafik sisa uang ${periodName}${prev.count > 0 ? ` dibanding ${r.prevLabel}` : ""}. Saat ini ${formatMoney(sisa)}.`}
            />
          </>
        )}

        <div className="balance-row">
          <div className="col sp" style={{ gap: 0 }}>
            <p className="s mut">Total uang tercatat</p>
            <p className="t b num">{formatMoney(balance)}</p>
            {goalsBalance > 0 && <p className="s mut num">termasuk {formatMoney(goalsBalance)} di tujuan</p>}
          </div>
          <button type="button" className="ibtn" aria-expanded={explain} aria-controls="balance-why" aria-label="Apa itu total uang tercatat?" onClick={() => setExplain((v) => !v)}>
            <CircleHelp size={20} aria-hidden="true" />
          </button>
        </div>
        {explain && (
          <p id="balance-why" className="s mut">
            Tabungan awal yang kamu isi saat daftar, ditambah semua pemasukan dan dikurangi semua pengeluaran yang kamu catat. Uang di tujuan tetap uangmu, jadi ikut dihitung. Bisa beda dengan saldo bank kalau ada yang belum dicatat.
          </p>
        )}
      </section>

      <BerandaWidgets period={period} periodName={periodName} />
    </main>
  );
}

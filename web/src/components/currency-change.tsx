"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CURRENCIES, type CurrencyCode } from "@/lib/currency";
import { toAppError } from "@/lib/errors";
import { rateText } from "@/lib/money";
import { api } from "@/lib/store/local";
import { CurrencyPicker } from "./currency-picker";
import { ErrorNote, Spinner } from "./ui/controls";
import { Sheet } from "./ui/sheet";

type Preview = { from: CurrencyCode; to: CurrencyCode; rate: number; date: string; stale: boolean; count: number };

/**
 * Picking a new main currency, then a confirmation that converts everything at
 * today's rate. The app reloads afterwards so every screen shows the new currency.
 */
export function CurrencyChange({ open, onClose, main }: { open: boolean; onClose: () => void; main: CurrencyCode }) {
  const [to, setTo] = useState<CurrencyCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useQuery<Preview>({
    queryKey: ["currency-preview", to],
    enabled: Boolean(to),
    retry: 1,
    staleTime: 5 * 60 * 1000,
    queryFn: () => api<Preview>(`/api/account/currency?to=${to}`),
  });
  const reset = () => {
    setTo(null);
    setError(null);
    onClose();
  };

  const convert = async () => {
    if (!to) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/account/currency", "POST", { to });
      window.location.reload();
    } catch (e) {
      setError(toAppError(e, "Gagal mengganti mata uang. Tidak ada yang berubah.").message);
      setBusy(false);
    }
  };

  const p = preview.data;
  const target = to ? CURRENCIES[to] : null;
  return (
    <>
      <CurrencyPicker
        open={open && !to}
        onOpenChange={(o) => !o && reset()}
        title="Mata uang utama"
        value={main}
        main={main}
        recent={[]}
        onPick={(c) => (c === main ? reset() : setTo(c))}
      />
      <Sheet open={open && Boolean(to)} onOpenChange={(o) => !o && !busy && reset()} title={target ? `Ganti ke ${target.name}?` : "Ganti mata uang"}>
        <div className="col" style={{ gap: 14 }}>
          {preview.isPending ? (
            <p className="t mut" role="status">
              Mengambil kurs hari ini…
            </p>
          ) : preview.isError || !p || !target ? (
            <ErrorNote message={toAppError(preview.error, "Kurs belum bisa diambil. Coba lagi nanti.").message} />
          ) : (
            <>
              <p className="t pretty">
                {p.count > 0 ? `${p.count} catatan dan tujuan, ` : "Catatan, tujuan, "}
                beserta profil keuanganmu akan dikonversi ke {target.name} dengan kurs hari ini:
              </p>
              <p className="h3 num" style={{ textAlign: "center" }}>
                {rateText(p.rate, p.from, p.to)}
              </p>
              <p className="s mut pretty">
                Setiap catatan tetap menyimpan jumlah aslinya. Cadangan datamu disimpan dulu, tapi perubahan ini tidak bisa dibatalkan dari aplikasi.
                {p.stale ? " Kurs ini kurs terakhir yang tersedia." : ""}
              </p>
            </>
          )}
          <ErrorNote message={error} />
          <div className="col" style={{ gap: 10 }}>
            <button className="btn" type="button" disabled={busy || !p} onClick={() => void convert()}>
              {busy ? <Spinner label="Mengonversi" /> : `Konversi ke ${to ?? ""}`}
            </button>
            <button className="btn ghost" type="button" disabled={busy} onClick={reset}>
              Batal
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

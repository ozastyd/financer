"use client";

import { Camera, Check, ChevronDown, Clock, Delete, FileUp, LayoutGrid, Pencil, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./app-provider";
import { InlineError, useToast } from "./toast";
import { CurrencyPicker } from "./currency-picker";
import { AmountInput, ErrorNote, Segmented, Spinner } from "./ui/controls";
import { CategoryIcon } from "./ui/icons";
import { Sheet } from "./ui/sheet";
import { formatLongDate, relativeDayLabel, timeJakarta, todayJakarta } from "@/lib/date";
import { toAppError } from "@/lib/errors";
import { CURRENCIES, type CurrencyCode, detectCurrency, isCurrency, toMajor, toMinor } from "@/lib/currency";
import { readRecentCurrencies, rememberCurrency, useRate } from "@/lib/fx-client";
import { MAX_AMOUNT, formatMoney, mainCurrency, rateText } from "@/lib/money";
import { firstError, transactionInput } from "@/lib/schemas";
import type { Category, Transaction, TxType } from "@/lib/types";

/** Values to start a new transaction with (e.g. what a scan managed to read). */
export interface TxPrefill {
  /** In `currency` (default: the main currency), minor units. */
  amount?: number;
  currency?: CurrencyCode;
  date?: string;
  note?: string;
  categoryId?: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialType: TxType;
  edit?: Transaction;
  prefill?: TxPrefill;
  /** Opens the camera or file picker for scanning instead of typing. */
  onScan?: (source: "camera" | "upload") => void;
}

// ---------------------------------------------------------------------------
// Categories the user picks often come first (kept in this browser).
// ---------------------------------------------------------------------------

const RECENT_KEY = "financer:recent-categories";
/** Categories shown as chips; the rest are one tap away in "Kategori lain". */
const QUICK = 4;

function readRecent(): string[] {
  try {
    return JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

function rememberCategory(id: string) {
  try {
    const next = [id, ...readRecent().filter((x) => x !== id)].slice(0, 12);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* optional */
  }
}

/** Most used (last 90 days, from the server) first; ties go to this browser's recent picks, then the default order. */
function orderByUse(categories: Category[], recent: string[]): Category[] {
  const rank = new Map(recent.map((id, i) => [id, i]));
  return [...categories].sort(
    (a, b) => (b.usage ?? 0) - (a.usage ?? 0) || (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99) || a.sort_order - b.sort_order,
  );
}

// ---------------------------------------------------------------------------
// Sheet: new entry, or a transaction's details with "Ubah" / "Hapus".
// ---------------------------------------------------------------------------

export function TransactionSheet({ open, onOpenChange, initialType, edit, prefill, onScan }: Props) {
  const [mode, setMode] = useState<"detail" | "form">(edit ? "detail" : "form");
  const [dirty, setDirty] = useState(false);

  // A new open starts from the right view.
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the sheet opens
    setMode(edit ? "detail" : "form");
    setDirty(false);
  }, [open, edit]);

  const close = () => {
    setDirty(false);
    onOpenChange(false);
  };

  const title = mode === "detail" ? "Detail transaksi" : edit ? "Ubah transaksi" : "Catat transaksi";

  // Tapping outside, Esc, the close button or dragging down must not lose what
  // was typed: the sheet asks first (dirty).
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => (o ? onOpenChange(true) : close())}
      title={title}
      dirty={mode === "form" && dirty}
      discardText="Transaksi yang sedang kamu isi belum disimpan."
    >
      {mode === "detail" && edit ? (
        <TransactionDetail tx={edit} onEdit={() => setMode("form")} onDone={close} />
      ) : (
        <TransactionForm initialType={initialType} edit={edit} prefill={prefill} onDirty={setDirty} onDone={close} onScan={onScan} />
      )}
    </Sheet>
  );
}

function TransactionDetail({ tx, onEdit, onDone }: { tx: Transaction; onEdit: () => void; onDone: () => void }) {
  const { data, mutate } = useApp();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cat = data.categories.find((c) => c.id === tx.category_id);
  const income = tx.type === "income";

  const remove = async () => {
    setBusy(true);
    setError(null);
    const { type, category_id, amount, description, transaction_date } = tx;
    // Undo brings back the exact converted amount, not a fresh conversion.
    const original = isCurrency(tx.original_currency) && tx.original_amount ? { original_amount: tx.original_amount, original_currency: tx.original_currency, amount_edited: true } : {};
    try {
      await mutate((s) => s.deleteTransaction(tx.id));
      onDone();
      toast.success("Transaksi dihapus.", {
        label: "Urungkan",
        run: () => {
          mutate((s) => s.addTransaction({ type, category_id, amount, ...original, description: description ?? "", transaction_date }))
            .then(() => toast.success("Transaksi dikembalikan."))
            .catch((e) => toast.error(toAppError(e).message));
        },
      });
    } catch (e) {
      const err = toAppError(e);
      if (err.kind !== "session") setError(err.kind === "rejected" ? err.message : "Gagal menghapus. Coba lagi.");
      setBusy(false);
    }
  };

  return (
    <div className="col" style={{ gap: 18 }}>
      <div className="tx-detail">
        <span className={`icb${income ? " g" : ""}`} style={{ width: 52, height: 52, borderRadius: 16 }}>
          <CategoryIcon icon={cat?.icon ?? "lainnya"} size={24} />
        </span>
        <p className={`num tx-detail-amt${income ? " pos" : ""}`}>
          {income ? "+" : "−"}
          {formatMoney(tx.amount)}
        </p>
        <p className="t b">{tx.description || cat?.name || "Transaksi"}</p>
      </div>
      <dl className="tx-facts">
        <div>
          <dt>Jenis</dt>
          <dd>{income ? "Pemasukan" : "Pengeluaran"}</dd>
        </div>
        <div>
          <dt>Kategori</dt>
          <dd>{cat?.name ?? "Tanpa kategori"}</dd>
        </div>
        {isCurrency(tx.original_currency) && tx.original_amount ? (
          <div>
            <dt>Jumlah asli</dt>
            <dd className="num">
              {formatMoney(tx.original_amount, tx.original_currency)}
              {tx.fx_rate ? <span className="mut"> · {rateText(tx.fx_rate, tx.original_currency, mainCurrency())}</span> : null}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Waktu</dt>
          <dd>
            {formatLongDate(tx.transaction_date)}
            {tx.transaction_time ? `, ${tx.transaction_time}` : ""}
          </dd>
        </div>
      </dl>
      <InlineError message={error} />
      {confirm ? (
        <div className="discard" role="alertdialog" aria-labelledby="del-title">
          <p id="del-title" className="t b">
            Hapus transaksi ini?
          </p>
          <p className="s mut">Masih bisa diurungkan sesaat setelah dihapus.</p>
          <div className="g2">
            <button type="button" className="btn ghost sm" onClick={() => setConfirm(false)}>
              Batal
            </button>
            <button type="button" className="btn danger sm" onClick={remove} disabled={busy}>
              {busy ? <Spinner label="Menghapus" /> : "Ya, hapus"}
            </button>
          </div>
        </div>
      ) : (
        <div className="sheet-foot">
          <button type="button" className="btn" onClick={onEdit}>
            <Pencil size={18} aria-hidden="true" />
            Ubah
          </button>
          <button type="button" className="btn ghost" onClick={() => setConfirm(true)}>
            <Trash2 size={18} aria-hidden="true" />
            Hapus
          </button>
        </div>
      )}
    </div>
  );
}

function TransactionForm({
  initialType,
  edit,
  prefill,
  onDirty,
  onDone,
  onScan,
}: {
  initialType: TxType;
  edit?: Transaction;
  prefill?: TxPrefill;
  onDirty: (d: boolean) => void;
  onDone: () => void;
  onScan?: (source: "camera" | "upload") => void;
}) {
  const { data, today, mutate, online } = useApp();
  const toast = useToast();
  const [requestError, setRequestError] = useState<string | null>(null);
  const [type, setType] = useState<TxType>(edit?.type ?? initialType);
  const main = mainCurrency();
  const editForeign = edit && isCurrency(edit.original_currency) && edit.original_amount ? { amount: edit.original_amount, currency: edit.original_currency } : null;
  // The currency the amount is typed in; anything but the main one is converted when saved.
  const [cur, setCur] = useState<CurrencyCode>(editForeign?.currency ?? prefill?.currency ?? main);
  const [pickCurrency, setPickCurrency] = useState(false);
  const [recentCur] = useState<CurrencyCode[]>(() => (typeof window === "undefined" ? [] : readRecentCurrencies()));
  // The converted amount typed by hand (to match the bank's charge, or when no rate is available).
  const [manual, setManual] = useState(false);
  const [mainTyped, setMainTyped] = useState<number | null>(editForeign ? edit!.amount : null);
  const [amount, setAmount] = useState<string>(edit ? String(editForeign?.amount ?? edit.amount) : prefill?.amount ? String(prefill.amount) : "");
  // When editing, the first key press replaces the amount instead of adding digits to it.
  const [fresh, setFresh] = useState(Boolean(edit));
  const [categoryId, setCategoryId] = useState<string | null>(edit?.category_id ?? prefill?.categoryId ?? null);
  const [date, setDate] = useState(edit?.transaction_date ?? prefill?.date ?? today);
  const [time, setTime] = useState<string | null>(edit ? (edit.transaction_time ?? null) : null);
  // Untouched, a new entry is dated "now" at the moment it is saved.
  const [whenSet, setWhenSet] = useState(Boolean(edit || prefill?.date));
  const [pickCategory, setPickCategory] = useState(false);
  const [note, setNote] = useState(edit?.description ?? prefill?.note ?? "");
  const [error, setError] = useState<{ field: "amount" | "category" | "other"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [recent] = useState<string[]>(() => (typeof window === "undefined" ? [] : readRecent()));

  const categories = useMemo(() => orderByUse(data.categories.filter((c) => c.type === type), recent), [data.categories, type, recent]);
  const quick = categories.slice(0, QUICK);
  const chosen = categories.find((c) => c.id === categoryId);
  // A category picked from the full list stays visible next to the top four.
  const shown = chosen && !quick.includes(chosen) ? [...quick, chosen] : quick;
  const value = amount ? Number(amount) : 0;
  const now = useNow(!whenSet);

  const foreign = cur !== main;
  const rateDate = whenSet ? date : now.date;
  const rateQ = useRate(cur, rateDate, main);
  // An edited foreign row keeps its saved conversion until its foreign amount or currency changes.
  const keepsSaved = Boolean(editForeign && editForeign.currency === cur && editForeign.amount === value);
  const rate = keepsSaved && edit?.fx_rate ? edit.fx_rate : rateQ.data?.rate;
  const converted = !foreign || !value ? value : keepsSaved ? edit!.amount : rate ? Math.max(1, toMinor(toMajor(value, cur) * rate, main)) : null;
  const typeByHand = foreign && (manual || (!keepsSaved && rateQ.isError));

  const switchCurrency = (c: CurrencyCode) => {
    setCur(c);
    setManual(false);
    setError(null);
    touch();
  };

  const touch = () => onDirty(true);

  const press = (k: string) => {
    setError(null);
    touch();
    setAmount((a) => {
      const base = fresh ? "" : a;
      if (k === "del") return fresh ? "" : base.slice(0, -1);
      const next = (base + k).replace(/^0+/, "");
      return next && Number(next) <= MAX_AMOUNT ? next : base;
    });
    setFresh(false);
  };

  // Switching between expense and income keeps a same-named category (e.g. "Lainnya").
  const switchType = (t: TxType) => {
    const name = data.categories.find((c) => c.id === categoryId)?.name;
    setType(t);
    setCategoryId(data.categories.find((c) => c.type === t && c.name === name)?.id ?? null);
    touch();
  };

  const submit = async (again = false) => {
    if (!value) return setError({ field: "amount", message: "Masukkan jumlahnya dulu." });
    if (typeByHand && !mainTyped) return setError({ field: "amount", message: `Isi jumlahnya dalam ${CURRENCIES[main].name} dulu.` });
    if (!categoryId) return setError({ field: "category", message: "Pilih kategorinya dulu." });
    const when = whenSet ? { transaction_date: date, transaction_time: time } : { transaction_date: todayJakarta(), transaction_time: timeJakarta() };
    if (when.transaction_date === todayJakarta() && when.transaction_time && when.transaction_time > timeJakarta()) {
      return setError({ field: "other", message: "Jamnya belum lewat. Pilih jam yang sudah terjadi." });
    }
    const money = foreign
      ? { amount: typeByHand ? mainTyped! : (converted ?? value), original_amount: value, original_currency: cur, amount_edited: typeByHand }
      : { amount: value, original_amount: null, original_currency: null };
    const parsed = transactionInput.safeParse({ type, category_id: categoryId, ...money, description: note, ...when });
    if (!parsed.success) return setError({ field: "other", message: firstError(parsed.error) });
    setBusy(true);
    setError(null);
    setRequestError(null);
    try {
      await mutate((s) => (edit ? s.updateTransaction(edit.id, parsed.data) : s.addTransaction(parsed.data)));
      rememberCategory(categoryId);
      if (foreign) rememberCurrency(cur);
      if (edit) {
        const before = {
          type: edit.type,
          category_id: edit.category_id,
          amount: edit.amount,
          original_amount: edit.original_amount ?? null,
          original_currency: isCurrency(edit.original_currency) ? edit.original_currency : null,
          amount_edited: true,
          description: edit.description ?? "",
          transaction_date: edit.transaction_date,
          transaction_time: edit.transaction_time ?? null,
        };
        toast.success("Perubahan tersimpan.", {
          label: "Urungkan",
          run: () => {
            mutate((s) => s.updateTransaction(edit.id, before))
              .then(() => toast.success("Perubahan dibatalkan."))
              .catch((e) => toast.error(toAppError(e).message));
          },
        });
        onDone();
      } else if (again) {
        toast.success(`Tersimpan: ${formatMoney(value, cur)}. Lanjut catat yang berikutnya.`);
        setAmount("");
        setNote("");
        setCategoryId(null);
        setWhenSet(false);
        onDirty(false);
      } else {
        toast.success("Transaksi tersimpan.");
        onDone();
      }
    } catch (e) {
      const err = toAppError(e);
      if (err.kind === "rejected") setError({ field: "other", message: err.message });
      else if (err.kind !== "session") setRequestError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {!edit && onScan && (
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="chip scan-shortcut" onClick={() => onScan("camera")}>
            <Camera size={16} aria-hidden="true" /> Scan struk
          </button>
          <button type="button" className="chip scan-shortcut" onClick={() => onScan("upload")}>
            <FileUp size={16} aria-hidden="true" /> Unggah file
          </button>
        </div>
      )}

      <Segmented
        label="Jenis transaksi"
        value={type}
        onChange={switchType}
        options={[
          { value: "expense", label: "Pengeluaran" },
          { value: "income", label: "Pemasukan" },
        ]}
      />

      <div className="col" style={{ alignItems: "center", gap: 2, padding: "2px 0" }}>
        <div className="row" style={{ gap: 8, justifyContent: "center" }}>
          <label className="s mut" htmlFor="tx-amount">
            Jumlah
          </label>
          <button type="button" className="chip cur-chip" aria-haspopup="dialog" aria-label={`Mata uang: ${CURRENCIES[cur].name}. Ganti`} onClick={() => setPickCurrency(true)}>
            {cur}
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </div>
        <input
          id="tx-amount"
          className="big num tx-amount"
          inputMode="none"
          autoComplete="off"
          aria-invalid={error?.field === "amount"}
          aria-describedby={`tx-amount-hint${error?.field === "amount" ? " tx-error" : ""}`}
          value={formatMoney(value, cur)}
          onChange={(e) => {
            // typing, pasting and deleting all edit the formatted text; keep only the digits
            setError(null);
            touch();
            setFresh(false);
            // "RM 67,40" or "$12" typed or pasted switches the currency
            const hint = detectCurrency(e.target.value.replace(CURRENCIES[cur].symbol, ""));
            if (hint && hint !== cur) switchCurrency(hint);
            const digits = e.target.value.replace(/\D/g, "").replace(/^0+/, "");
            if (!digits || Number(digits) <= MAX_AMOUNT) setAmount(digits);
          }}
          style={{ color: value ? "var(--ink)" : "var(--mut)" }}
        />
        <span id="tx-amount-hint" className="sr-only">
          Ketik dengan papan angka di bawah.
        </span>
        {edit && !foreign && !editForeign && value !== edit.amount && <p className="s mut num">Sebelumnya {formatMoney(edit.amount)}</p>}
        {foreign && value > 0 && (
          <FxLine
            cur={cur}
            main={main}
            converted={converted}
            rate={rate ?? null}
            rateDate={keepsSaved ? null : (rateQ.data?.date ?? null)}
            stale={!keepsSaved && Boolean(rateQ.data?.stale)}
            loading={!keepsSaved && rateQ.isPending}
            failed={!keepsSaved && rateQ.isError}
            byHand={typeByHand}
            typed={mainTyped}
            onTyped={(v) => {
              setMainTyped(v);
              setError(null);
              touch();
            }}
            onByHand={(on) => {
              setManual(on);
              if (on && mainTyped === null && converted) setMainTyped(converted);
              touch();
            }}
          />
        )}
      </div>

      <CurrencyPicker
        open={pickCurrency}
        onOpenChange={setPickCurrency}
        value={cur}
        main={main}
        recent={recentCur}
        onPick={(c) => {
          switchCurrency(c);
          setPickCurrency(false);
        }}
      />

      <div className="col" style={{ gap: 8 }}>
        <p className="sec" id="tx-cat-label">
          Kategori
        </p>
        <div className="wrap" role="group" aria-labelledby="tx-cat-label" aria-describedby={error?.field === "category" ? "tx-error" : undefined}>
          {shown.map((c) => {
            const on = categoryId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                className={`chip${on ? " on" : ""}`}
                aria-pressed={on}
                onClick={() => {
                  setCategoryId(c.id);
                  setError(null);
                  touch();
                }}
              >
                {on ? <Check size={16} aria-hidden="true" /> : <CategoryIcon icon={c.icon} size={16} />}
                {c.name}
              </button>
            );
          })}
          {categories.length > QUICK && (
            <button type="button" className="chip" aria-haspopup="dialog" onClick={() => setPickCategory(true)}>
              <LayoutGrid size={16} aria-hidden="true" />
              Kategori lain
            </button>
          )}
        </div>
      </div>

      <WhenField
        date={whenSet ? date : now.date}
        time={whenSet ? time : now.time}
        live={!whenSet}
        today={today}
        onChange={(d, t) => {
          setDate(d);
          setTime(t);
          setWhenSet(true);
          setError(null);
          touch();
        }}
      />

      <CategorySheet
        open={pickCategory}
        onOpenChange={setPickCategory}
        type={type}
        categories={categories}
        value={categoryId}
        onPick={(id) => {
          setCategoryId(id);
          setError(null);
          touch();
          setPickCategory(false);
        }}
      />

      <input
        className="inp"
        type="text"
        aria-label="Catatan (opsional)"
        placeholder="Catatan (opsional), misalnya: makan siang"
        maxLength={120}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          touch();
        }}
        style={{ height: 46 }}
      />

      <div className="g3" role="group" aria-label="Papan angka">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0"].map((k) => (
          <button key={k} type="button" className="key" onClick={() => press(k)}>
            {k}
          </button>
        ))}
        <button type="button" className="key" aria-label="Hapus angka" onClick={() => press("del")}>
          <Delete size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="sheet-foot">
        <div id="tx-error">
          <ErrorNote message={error?.message ?? null} />
        </div>
        <InlineError message={requestError} onRetry={requestError ? () => void submit() : undefined} />
        {!online && <p className="s mut" style={{ textAlign: "center" }}>Kamu sedang offline. Isianmu tetap di sini; simpan setelah online lagi.</p>}
        <button className="btn" type="submit" disabled={busy || !online}>
          {busy ? <Spinner label="Menyimpan" /> : edit ? "Simpan perubahan" : value ? `Simpan ${formatMoney(value, cur)}` : "Simpan"}
        </button>
        {!edit && (
          <button className="lnk sheet-foot-link" type="button" disabled={busy || !online} onClick={() => void submit(true)}>
            Simpan & tambah lagi
          </button>
        )}
      </div>
    </form>
  );
}

const shortDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

/** What a foreign amount comes to in the main currency, with a way to type it by hand. */
function FxLine(p: {
  cur: CurrencyCode;
  main: CurrencyCode;
  converted: number | null;
  rate: number | null;
  rateDate: string | null;
  stale: boolean;
  loading: boolean;
  failed: boolean;
  byHand: boolean;
  typed: number | null;
  onTyped: (v: number | null) => void;
  onByHand: (on: boolean) => void;
}) {
  const mainName = CURRENCIES[p.main].name;
  if (p.byHand) {
    return (
      <div className="col fx-line" style={{ gap: 6, width: "100%", maxWidth: 320 }}>
        <label className="s mut" htmlFor="tx-main-amount">
          {p.failed ? `Kurs belum bisa diambil. Isi jumlahnya dalam ${mainName}, sesuai tagihanmu.` : `Jumlah dalam ${mainName}, sesuai tagihan bank`}
        </label>
        <AmountInput id="tx-main-amount" currency={p.main} value={p.typed} onValueChange={p.onTyped} placeholder="0" />
        {!p.failed && (
          <button type="button" className="lnk s" onClick={() => p.onByHand(false)}>
            Pakai kurs otomatis
          </button>
        )}
      </div>
    );
  }
  if (p.loading) return <p className="s mut fx-line" role="status">Mengambil kurs…</p>;
  if (p.converted === null || p.rate === null) return null;
  return (
    <p className="s mut num fx-line" role="status">
      <span>
        ≈ <span className="b" style={{ color: "var(--ink)" }}>{formatMoney(p.converted, p.main)}</span>
      </span>
      <span>
        {rateText(p.rate, p.cur, p.main)}
        {p.rateDate ? ` (${p.stale ? "kurs terakhir " : ""}${shortDate(p.rateDate)})` : ""}
      </span>
      <button type="button" className="lnk s" onClick={() => p.onByHand(true)}>
        Ubah hasil
      </button>
    </p>
  );
}

/** The current date and minute in Jakarta, refreshed while shown. */
function useNow(active: boolean) {
  const read = () => ({ date: todayJakarta(), time: timeJakarta() });
  const [now, setNow] = useState(read);
  useEffect(() => {
    if (!active) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- catch up when it becomes live again
    setNow(read());
    const t = window.setInterval(() => setNow(read()), 15_000);
    return () => window.clearInterval(t);
  }, [active]);
  return now;
}

/**
 * When it happened: defaults to now; one tap opens the phone's date and time
 * picker (the native input sits over the row, so the tap reaches it directly).
 */
function WhenField({ date, time, live, today, onChange }: { date: string; time: string | null; live: boolean; today: string; onChange: (date: string, time: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const label = `${relativeDayLabel(date, today)}${time ? `, ${time}` : ""}`;
  return (
    <div className="when-field">
      <span className="icb" aria-hidden="true">
        <Clock size={20} />
      </span>
      <span className="col sp" style={{ gap: 0 }} aria-hidden="true">
        <span className="s mut">{live ? "Waktu · sekarang" : "Waktu"}</span>
        <span className="t b num">{label}</span>
      </span>
      <span className="lnk" aria-hidden="true">
        Ubah
      </span>
      <input
        ref={input}
        type="datetime-local"
        className="when-input"
        aria-label={`Waktu transaksi: ${label}. Ketuk untuk mengubah.`}
        value={`${date}T${time ?? "12:00"}`}
        max={`${todayJakarta()}T23:59`}
        onClick={() => {
          try {
            input.current?.showPicker?.();
          } catch {
            /* the native tap already opens it */
          }
        }}
        onChange={(e) => {
          const [d, t] = e.target.value.split("T");
          if (d) onChange(d > todayJakarta() ? todayJakarta() : d, t ? t.slice(0, 5) : null);
        }}
      />
    </div>
  );
}

/** Every category of this type, in a grid, for picks outside the top four. */
export function CategorySheet({
  open,
  onOpenChange,
  type,
  categories,
  value,
  onPick,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  type: TxType;
  categories: Category[];
  value: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Pilih kategori" subtitle={type === "expense" ? "Pengeluaran" : "Pemasukan"}>
      <div className="cat-grid" role="group" aria-label="Semua kategori">
        {categories.map((c) => {
          const on = value === c.id;
          return (
            <button key={c.id} type="button" className={`cat-tile${on ? " on" : ""}`} aria-pressed={on} onClick={() => onPick(c.id)}>
              <span className={`icb${on ? " g" : ""}`} aria-hidden="true">
                {on ? <Check size={20} /> : <CategoryIcon icon={c.icon} size={20} />}
              </span>
              <span className="t b">{c.name}</span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}


"use client";

import { Check, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { CURRENCIES, CURRENCY_CODES, type CurrencyCode } from "@/lib/currency";
import { Sheet } from "./ui/sheet";

/** Bottom sheet listing currencies: the main one and recent picks first, then the rest. */
export function CurrencyPicker({
  open,
  onOpenChange,
  value,
  main,
  recent,
  onPick,
  title = "Mata uang",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  value: CurrencyCode;
  main: CurrencyCode;
  recent: CurrencyCode[];
  onPick: (c: CurrencyCode) => void;
  title?: string;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const first = [main, ...recent.filter((c) => c !== main)];
    const ordered = [...first, ...CURRENCY_CODES.filter((c) => !first.includes(c))];
    const s = q.trim().toLowerCase();
    return s ? ordered.filter((c) => c.toLowerCase().includes(s) || CURRENCIES[c].name.toLowerCase().includes(s) || CURRENCIES[c].symbol.toLowerCase() === s) : ordered;
  }, [q, main, recent]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title}>
      <div className="col" style={{ gap: 10 }}>
        <label className="search-field">
          <Search size={18} aria-hidden="true" />
          <input className="inp" type="search" placeholder="Cari, misalnya ringgit atau MYR" aria-label="Cari mata uang" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <ul className="cur-list" aria-label="Daftar mata uang">
          {list.map((c) => {
            const on = c === value;
            return (
              <li key={c}>
                <button type="button" className={`cur-row${on ? " on" : ""}`} aria-pressed={on} onClick={() => onPick(c)}>
                  <span className="cur-sym num" aria-hidden="true">
                    {CURRENCIES[c].symbol}
                  </span>
                  <span className="col sp" style={{ gap: 0 }}>
                    <span className="t b">{CURRENCIES[c].name}</span>
                    <span className="s mut">
                      {c}
                      {c === main ? " · mata uang utama" : ""}
                    </span>
                  </span>
                  {on && <Check size={20} aria-hidden="true" style={{ color: "var(--pri)" }} />}
                </button>
              </li>
            );
          })}
          {list.length === 0 && <li className="s mut" style={{ padding: "12px 4px" }}>Belum ada mata uang yang cocok.</li>}
        </ul>
      </div>
    </Sheet>
  );
}

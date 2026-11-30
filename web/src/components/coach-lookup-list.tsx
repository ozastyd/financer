"use client";

import type { LookupItem, LookupTotal } from "@/lib/coach-lookup";
import { formatDayMonth } from "@/lib/date";

/** The transactions the Coach read for one lookup, shown when that step is opened. */
export function LookupList({ items, total }: { items: LookupItem[]; total?: LookupTotal }) {
  if (!items.length) return null;
  return (
    <div className="lookup-list">
      <ul aria-label="Transaksi yang dibaca Coach">
        {items.map((t, i) => (
          <li key={`${t.date}-${i}`}>
            <span className="lookup-main">
              <span className="lookup-desc">{t.description || t.category}</span>
              <span className="lookup-meta">
                {formatDayMonth(t.date)}
                {t.time ? `, ${t.time}` : ""}
                {t.description ? ` · ${t.category}` : ""}
              </span>
            </span>
            <span className={`lookup-amt num${t.income ? " pos" : ""}`}>
              {t.income ? "+" : "−"}
              {t.amount}
            </span>
          </li>
        ))}
      </ul>
      {total && (total.expense || total.income || total.more > 0) ? (
        <p className="lookup-total">
          {[total.expense && `Total keluar ${total.expense}`, total.income && `masuk ${total.income}`].filter(Boolean).join(" · ")}
          {total.more > 0 ? `${total.expense || total.income ? ". " : ""}${total.more} lainnya ikut dihitung, tidak ditampilkan.` : ""}
        </p>
      ) : null}
    </div>
  );
}

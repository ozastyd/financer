"use client";

import { ArrowRight, Clock, Info, Plus, RotateCcw, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/app-provider";
import { Spinner } from "@/components/ui/controls";
import { fallbackReply, suggestQuestions, summaryFromDashboard } from "@/lib/coach";
import AICitations from "@/components/kokonutui/ai-citations";
import AIToolCalls, { type ToolCallItem } from "@/components/kokonutui/ai-tool-calls";
import { LookupList } from "@/components/coach-lookup-list";
import {
  type CoachSource,
  type CoachStep,
  type SendContext,
  cancel,
  citationParts,
  clearLimit,
  send as sendMessage,
  setInput,
  takePendingAsk,
  takeUnanswered,
  useCoachChat,
} from "@/lib/coach-chat";
import { MESSAGES, isOffline } from "@/lib/errors";
import { FollowUps } from "@/components/coach-follow-ups";
import { useCoachSuggestions, useDashboard } from "@/lib/queries";


const STEP_LABELS = {
  web_search: { running: "Mencari di internet", done: "Cari di internet" },
  cari_transaksi: { running: "Membaca catatanmu", done: "Baca catatanmu" },
} as const;

/** The Coach's steps (web searches, looks in the records) as rows for the tool-call list. */
const toCalls = (steps: CoachStep[]): ToolCallItem[] =>
  steps.map(({ items, total, ...s }) => ({
    ...s,
    ...STEP_LABELS[s.tool],
    // A records lookup opens to show which transactions the Coach read.
    ...(items && items.length > 0 ? { details: <LookupList items={items} total={total} />, detailsLabel: "Lihat transaksinya" } : {}),
  }));

/** Sources saved before they were numbered get their list position. */
const numbered = (sources: CoachSource[]) => sources.map((s, i) => ({ ...s, id: s.id ?? String(i + 1) }));

/** Wall-clock time, read only from event handlers and timers. */
function currentTime(): number {
  return Date.now();
}

/**
 * The AI Coach conversation, shown in the sheet that slides up from the
 * "Tanya Coach" button. The conversation itself lives in lib/coach-chat, so
 * closing the sheet mid-answer doesn't stop it.
 */
export function CoachPanel({ onAddTx }: { onAddTx: () => void }) {
  const { data, today, notifySessionExpired } = useApp();
  const dashQuery = useDashboard("month", today);
  const { messages, input, loading, status, steps, streaming, error, limitedUntil, limitText } = useCoachChat();
  const stepsRunning = steps.some((s) => s.state === "input-available");
  const [now, setNow] = useState(() => currentTime());
  const limited = limitedUntil !== null && limitedUntil > now;
  const noRecords = dashQuery.data ? dashQuery.data.allTimeCount === 0 : false;
  const last = messages[messages.length - 1];
  const unanswered = !loading && last?.role === "user";
  const endRef = useRef<HTMLDivElement>(null);
  // Questions written by the AI from the user's own figures; if that fails, picked from the same figures here.
  const suggestQuery = useCoachSuggestions(messages.length === 0);
  const suggestions =
    suggestQuery.data ?? (suggestQuery.isError && dashQuery.data ? suggestQuestions(summaryFromDashboard(data, dashQuery.data, today)) : null);

  useEffect(() => {
    if (limitedUntil === null) return;
    const t = window.setInterval(() => {
      const n = currentTime();
      setNow(n);
      if (n >= limitedUntil) clearLimit();
    }, 30_000);
    return () => window.clearInterval(t);
  }, [limitedUntil]);

  useEffect(() => {
    const end = endRef.current;
    if (!end) return;
    // The typing bar floats over the bottom of the sheet; stop above it.
    const dock = end.parentElement?.querySelector<HTMLElement>(".coach-dock");
    end.style.scrollMarginBottom = `${(dock?.offsetHeight ?? 0) + 12}px`;
    end.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading, streaming, status]);

  const ctx: SendContext = {
    notifySessionExpired,
    fallback: (q) => {
      const dash = dashQuery.data;
      if (!dash) return null;
      return {
        role: "assistant",
        content: fallbackReply(q, summaryFromDashboard(data, dash, today)),
        source: "fallback",
        notice: "Tidak ada koneksi, jadi ini jawaban otomatis dari angkamu.",
      };
    },
    offlineMessage: () => (isOffline() ? MESSAGES.offline : "Tidak ada koneksi. Coba lagi."),
  };
  const send = (text: string) => {
    setNow(currentTime());
    void sendMessage(text, ctx);
  };

  // A question handed over from another screen ("Tanya AI Coach cara menghematnya") is asked right away.
  useEffect(() => {
    const q = takePendingAsk();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sends the handed-over question once, when the sheet opens
    if (q) send(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the sheet opens
  }, []);

  return (
    <>
      {messages.length === 0 && (
        <div className="bubble-ai">
          <p className="t">
            {noRecords
              ? "Halo! Tanya apa saja soal uangmu. Sekarang aku jawab dari jawaban onboarding-mu; begitu kamu mulai mencatat, jawabanku pakai angka aslimu."
              : "Halo! Tanya apa saja soal uangmu. Aku jawab pakai angka dari catatanmu sendiri, dan bisa cek harga barang di internet."}
          </p>
        </div>
      )}

      <div className="col" style={{ gap: 12 }} role="log" aria-live="polite" aria-label="Percakapan dengan AI Coach">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="bubble-me">
              <p className="t">{m.content}</p>
            </div>
          ) : (
            <div key={i} className="col" style={{ gap: 6, alignItems: "flex-start" }}>
              {m.steps && m.steps.length > 0 && <AIToolCalls calls={toCalls(m.steps)} />}
              <div className="bubble-ai">
                {m.sources && m.sources.length > 0 ? (
                  <AICitations parts={citationParts(m.content)} sources={numbered(m.sources)} sourcesLabel="sumber dari internet" />
                ) : (
                  <p className="t">{m.content}</p>
                )}
              </div>
              {i === messages.length - 1 && noRecords && (
                <button className="chip" type="button" onClick={onAddTx}>
                  <Plus size={16} aria-hidden="true" />
                  Catat transaksi pertama
                </button>
              )}
              {m.source === "fallback" && (
                <p className="s mut row" style={{ gap: 6, alignItems: "flex-start" }}>
                  <Info size={14} aria-hidden="true" style={{ marginTop: 3, flex: "none" }} />
                  {m.notice ?? "Jawaban otomatis dari angkamu."}
                </p>
              )}
              {i === messages.length - 1 && !loading && m.followUps && m.followUps.length > 0 && (
                <FollowUps questions={m.followUps} onAsk={(q) => send(q)} disabled={limited} />
              )}
            </div>
          ),
        )}
      </div>
      <div className="col" style={{ gap: 12 }} aria-busy={loading}>
        {loading && steps.length > 0 && <AIToolCalls calls={toCalls(steps)} />}
        {loading && streaming && (
          <div className="col" style={{ gap: 6, alignItems: "flex-start" }}>
            <div className="bubble-ai">
              <p className="t">{streaming}</p>
            </div>
          </div>
        )}
        {loading && !streaming && !stepsRunning && (
          <div className="bubble-ai row" style={{ gap: 8 }}>
            <Spinner label="AI Coach sedang menjawab" />
            <span className="s mut">{status || "Lagi mikir…"}</span>
          </div>
        )}
      </div>

      {unanswered && (
        <div className="bubble-ai col" style={{ gap: 8 }} role="status">
          <p className="s">Jawabannya terputus sebelum selesai.</p>
          <button
            className="chip"
            type="button"
            style={{ alignSelf: "flex-start" }}
            onClick={() => {
              const q = takeUnanswered();
              if (q) send(q);
            }}
          >
            <RotateCcw size={16} aria-hidden="true" />
            Tanya lagi
          </button>
        </div>
      )}

      {messages.length === 0 && (
        <div className="wrap" role="group" aria-label="Contoh pertanyaan" aria-busy={!suggestions}>
          {suggestions
            ? suggestions.map((s) => (
                <button key={s} className="chip suggest-in" type="button" onClick={() => send(s)}>
                  {s}
                </button>
              ))
            : [72, 58, 66].map((w) => <span key={w} className="chip chip-skel" style={{ width: `${w}%` }} aria-hidden="true" />)}
        </div>
      )}

      {limited && limitedUntil && (
        <div className="card note-amb" role="status" style={{ gap: 8 }}>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <span className="icb" style={{ background: "var(--sf)", color: "var(--amb)" }}>
              <Clock size={20} aria-hidden="true" />
            </span>
            <div className="col sp" style={{ gap: 2 }}>
              <p className="t b">Kuota pertanyaan sudah habis</p>
              <p className="s">
                {limitText} Bisa bertanya lagi sekitar pukul{" "}
                {new Date(limitedUntil).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB.
              </p>
            </div>
          </div>
        </div>
      )}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <div ref={endRef} />
      {/* Pushes the typing bar to the bottom while the conversation is short. */}
      <div className="sp" />
      {/* Stays at the bottom of the sheet while the conversation scrolls. */}
      <div className="coach-dock">
        <form
          className="row"
          style={{ gap: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <input
            className="inp"
            type="text"
            enterKeyHint="send"
            aria-label="Tulis pertanyaan"
            placeholder="Tanya soal uangmu…"
            value={input}
            maxLength={2000}
            onChange={(e) => setInput(e.target.value)}
          />
          {loading ? (
            // Separate elements (keys): if React reused the node, the tap that stops
            // the answer would also submit the restored question again.
            <button
              key="stop"
              className="ibtn coach-send stop"
              type="button"
              aria-label="Berhenti menjawab"
              onClick={(e) => {
                e.preventDefault();
                cancel();
              }}
            >
              <Square size={18} fill="currentColor" aria-hidden="true" />
            </button>
          ) : (
            <button key="send" className="ibtn coach-send" type="submit" aria-label="Kirim" disabled={limited || !input.trim()}>
              <ArrowRight size={20} aria-hidden="true" />
            </button>
          )}
        </form>
        <p className="s mut" style={{ textAlign: "center" }}>
          Edukasi finansial, bukan nasihat keuangan berlisensi.
        </p>
      </div>
    </>
  );
}

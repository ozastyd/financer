"use client";

/**
 * @author: @ruixenui
 * @description: Gradient Chat Input
 * @website: https://ruixen.com
 *
 * Adapted for Financer's AI Coach: controlled by the Coach chat (the
 * conversation already shows the messages, so the floating bubble stack and
 * the canned auto-reply are gone), app colours for the glow, Indonesian text,
 * a stop button while an answer is being written, 44px touch targets and
 * 16px text so iOS doesn't zoom. Sounds stay: a soft blip on send and when
 * an answer lands, synthesized inline.
 */

import { ArrowUp, Square } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useRef } from "react";
import { useReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

export interface GradientChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSend: (text: string) => void;
  /** An answer is being written: the send button becomes a stop button. */
  loading?: boolean;
  onStop?: () => void;
  /** Sending is paused (e.g. the daily limit). */
  disabled?: boolean;
  /** The conversation has started: the glow rises behind the card. */
  active?: boolean;
  /** Count of answers received; each increase plays the receive blip. */
  replies?: number;
  placeholder?: string;
  maxLength?: number;
  sound?: boolean;
  /** Glow spectrum, top → bottom. Defaults to the app's chart colours. */
  gradientColors?: string[];
  className?: string;
}

const DEFAULT_GRADIENT = ["var(--c2)", "var(--c1)", "var(--c4)", "var(--c3)", "var(--pris)"];

type Note = { freq: number; at: number };
const SEND_NOTES: Note[] = [
  { freq: 523.25, at: 0 },
  { freq: 783.99, at: 0.06 },
];
const RECEIVE_NOTES: Note[] = [
  { freq: 392.0, at: 0 },
  { freq: 587.33, at: 0.08 },
];

export default function GradientChatInput({
  value,
  onChange,
  onSend,
  loading = false,
  onStop,
  disabled = false,
  active = false,
  replies = 0,
  placeholder = "Tanya soal uangmu…",
  maxLength = 2000,
  sound = true,
  gradientColors = DEFAULT_GRADIENT,
  className,
}: GradientChatInputProps) {
  const reduced = useReducedMotion();
  const audioRef = useRef<AudioContext | null>(null);

  // Created on the first send (a user gesture), never on load.
  const chime = useCallback(
    (notes: Note[]) => {
      if (!sound || typeof window === "undefined") return;
      if (!audioRef.current) {
        const Ctx = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        audioRef.current = new Ctx();
      }
      const ctx = audioRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      for (const { freq, at } of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + at;
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.05, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.2);
      }
    },
    [sound],
  );

  // Only answers that arrive while the sheet is open chime (not the history on open).
  const seenReplies = useRef(replies);
  useEffect(() => {
    if (replies > seenReplies.current && audioRef.current) chime(RECEIVE_NOTES);
    seenReplies.current = replies;
  }, [replies, chime]);

  useEffect(() => () => void audioRef.current?.close(), []);

  const text = value.trim();
  const canSend = text.length > 0 && !disabled;

  const submit = () => {
    if (!canSend || loading) return;
    chime(SEND_NOTES);
    onSend(text);
  };

  return (
    <div className={cn("relative isolate w-full", className)}>
      <form
        className="gci-card relative z-[2] flex items-center gap-2 rounded-[22px] border border-[var(--line)] bg-[var(--sf)] p-1.5 pl-4 shadow-[0_10px_20px_-6px_rgba(0,0,0,0.12)] transition-[border-color,box-shadow] duration-200 focus-within:border-[color-mix(in_srgb,var(--pri)_45%,var(--line))]"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          className="gci-input min-w-0 flex-1 bg-transparent py-2 text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--mut)]"
          type="text"
          enterKeyHint="send"
          aria-label="Tulis pertanyaan"
          placeholder={placeholder}
          value={value}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
        />
        {loading ? (
          // Separate elements (keys): if React reused the node, the tap that stops
          // the answer would also submit the restored question again.
          <button
            key="stop"
            type="button"
            aria-label="Berhenti menjawab"
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-2xl border border-[var(--line)] bg-[var(--sf2)] text-[var(--ink)] transition-transform duration-150 active:scale-95"
            onClick={(e) => {
              e.preventDefault();
              onStop?.();
            }}
          >
            <Square size={16} fill="currentColor" aria-hidden="true" />
          </button>
        ) : (
          <button
            key="send"
            type="submit"
            aria-label="Kirim"
            disabled={!canSend}
            // Keeps the keyboard up on phones after sending.
            onMouseDown={(e) => e.preventDefault()}
            className={cn(
              "grid size-11 shrink-0 cursor-pointer place-items-center rounded-2xl transition-[background-color,color,transform] duration-200 active:scale-95 disabled:cursor-default",
              canSend ? "bg-[var(--pri)] text-[var(--onpri)]" : "bg-[var(--sf2)] text-[var(--mut)]",
            )}
          >
            <ArrowUp size={20} strokeWidth={2.25} aria-hidden="true" />
          </button>
        )}
      </form>

      {/* Spectrum glow: rises from below once the conversation starts. */}
      <motion.div
        aria-hidden
        initial={false}
        animate={active ? { opacity: 0.5, y: 0 } : { opacity: 0, y: "30%" }}
        transition={reduced ? { duration: 0 } : { duration: 0.8, ease: "easeOut" }}
        className="pointer-events-none absolute top-0 left-1/2 -z-[1] flex h-[640px] w-[calc(100%+40px)] [mask-image:linear-gradient(to_bottom,transparent,black_32px)] -translate-x-1/2"
      >
        {[0, 1, 2].map((col) => (
          <div key={col} className={cn("flex h-full w-full flex-col items-stretch -space-y-3", col === 1 && "-translate-y-20")}>
            {gradientColors.map((color, i) => (
              <div key={i} className="w-full flex-1 blur-xl" style={{ backgroundColor: color }} />
            ))}
          </div>
        ))}
      </motion.div>
    </div>
  );
}

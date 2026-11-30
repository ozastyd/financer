"use client";

/**
 * @author: @kokonutui
 * @description: AI Tool Calls
 * @version: 1.1.0
 * @date: 2026-10-31
 * @license: MIT
 * @website: https://kokonutui.com
 * @github: https://github.com/kokonut-labs/kokonutui
 *
 * Adapted for Financer: app colours, Indonesian text, 44px header, and
 * durations that come with each call (so a saved reply still shows them).
 */

import { ChevronRight, Globe, ReceiptText, Wrench } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { IOS_EXIT, IOS_FADE, IOS_SMOOTH, IOS_SNAPPY } from "@/lib/motion";
import { type ReactNode, useEffect, useId, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * The states an AI SDK tool part goes through. `output-available`,
 * `output-error` and `output-denied` end a call; the rest show it running.
 */
export type ToolCallState =
  | "input-streaming"
  | "input-available"
  | "approval-requested"
  | "approval-responded"
  | "output-available"
  | "output-error"
  | "output-denied";

export interface ToolCallItem {
  /** Stable across renders. */
  id: string;
  /** The tool's name, such as `web_search`. Picks the icon and colour. */
  tool: string;
  /** While it runs, e.g. "Mencari di internet". Defaults to the tool's name. */
  running?: string;
  /** Once done, e.g. "Cari di internet". Defaults to `running`. */
  done?: string;
  /** The main argument: a query, keywords. */
  detail?: string;
  /** A short result, e.g. "4 hasil". */
  result?: string;
  state: ToolCallState;
  /** Shown in place of the result when the call fails. */
  error?: string;
  /** How long the call took, once it ended. */
  ms?: number;
  /** When it started (Date.now()), for the live timer while it runs. */
  startedAt?: number;
  icon?: ReactNode;
  /** Extra detail (e.g. the records read) shown when a finished call is opened. */
  details?: ReactNode;
  /** Label for opening the details, e.g. "Lihat transaksinya". */
  detailsLabel?: string;
}

export interface AIToolCallsProps {
  /** The calls in this reply, oldest first. */
  calls: ToolCallItem[];
  /** The reply under the calls, shown once every call has ended. */
  answer?: ReactNode;
  className?: string;
}

const FOLD_DELAY = 650;
const SEARCH_TOOL = /search|internet|web/;
const RECORDS_TOOL = /transaksi|catatan|record/;
const SEPARATORS = /[_-]+/g;

function ToolIcon({ tool, className }: { tool: string; className?: string }) {
  if (SEARCH_TOOL.test(tool)) return <Globe aria-hidden="true" className={className} />;
  if (RECORDS_TOOL.test(tool)) return <ReceiptText aria-hidden="true" className={className} />;
  return <Wrench aria-hidden="true" className={className} />;
}

/** A tint per kind of tool, so the folded stack reads at a glance. */
const tintFor = (tool: string) => {
  if (SEARCH_TOOL.test(tool)) return "bg-[var(--blus)] text-[var(--blu)]";
  if (RECORDS_TOOL.test(tool)) return "bg-[var(--pris)] text-[var(--onpris)]";
  return "bg-[var(--sf2)] text-[var(--mut)]";
};

/** The same tints as text only, for the icons in the open list. */
const inkFor = (tool: string) => {
  if (SEARCH_TOOL.test(tool)) return "text-[var(--blu)]";
  if (RECORDS_TOOL.test(tool)) return "text-[var(--pri)]";
  return "text-[var(--ctl)]";
};

const seconds = (ms: number) => `${(ms / 1000).toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} dtk`;

const ended = (state: ToolCallState) => state === "output-available" || state === "output-error" || state === "output-denied";

const failed = (state: ToolCallState) => state === "output-error" || state === "output-denied";

const runningLabel = (call: ToolCallItem) => call.running ?? call.tool.replace(SEPARATORS, " ");

/** Ticks while a call runs, so its timer counts up. */
function useNow(active: boolean) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    const tick = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(tick);
  }, [active]);
  return now;
}

function elapsedOf(call: ToolCallItem, now: number) {
  if (ended(call.state)) return call.ms;
  if (call.startedAt === undefined || now < call.startedAt) return;
  return now - call.startedAt;
}

/** What the header and the screen reader line say about the calls. */
function summarize(calls: ToolCallItem[]) {
  const finished = calls.length > 0 && calls.every((call) => ended(call.state));
  const failures = calls.filter((call) => failed(call.state)).length;
  const timed = calls.length > 0 && calls.every((call) => call.ms !== undefined);
  return {
    finished,
    summary: `Sudah cek ${calls.length} kali${failures > 0 ? `, ${failures} gagal` : ""}`,
    total: timed ? calls.reduce((sum, call) => sum + (call.ms ?? 0), 0) : undefined,
    active: calls.find((call) => !ended(call.state)),
  };
}

/**
 * Folds the list away a beat after the last call ends, then shows the
 * answer. A reply that was already done when it mounted starts folded.
 */
function useFold(finished: boolean) {
  const [doneAtMount] = useState(finished);
  const [open, setOpen] = useState(!doneAtMount);
  const [folded, setFolded] = useState(doneAtMount);

  useEffect(() => {
    if (!finished || folded) return;
    const fold = setTimeout(() => {
      setOpen(false);
      setFolded(true);
    }, FOLD_DELAY);
    return () => clearTimeout(fold);
  }, [finished, folded]);

  return { doneAtMount, open, setOpen, answered: finished && folded };
}

export default function AIToolCalls({ calls, answer, className }: AIToolCallsProps) {
  const listId = useId();
  const { finished, summary, total, active } = summarize(calls);
  const now = useNow(!finished);
  const { doneAtMount, open, setOpen, answered } = useFold(finished);

  return (
    <MotionConfig reducedMotion="user">
      <div className={cn("flex w-full flex-col gap-3", className)} data-state={finished ? "done" : "running"}>
        <div>
          <button
            aria-controls={listId}
            aria-expanded={open}
            className="group -ml-1 flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-1 text-[14px] disabled:cursor-default"
            disabled={!finished}
            onClick={() => setOpen((o) => !o)}
            type="button"
          >
            <AnimatePresence initial={false} mode="popLayout">
              {finished ? (
                <motion.span animate={{ opacity: 1 }} className="flex items-center" initial={{ opacity: 0 }} key="stack" transition={IOS_FADE}>
                  <IconStack calls={calls} still={doneAtMount} />
                </motion.span>
              ) : (
                <motion.span className="flex size-6 items-center justify-center" exit={{ opacity: 0, scale: 0.6, transition: IOS_EXIT }} key="spin">
                  <Spinner />
                </motion.span>
              )}
            </AnimatePresence>
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                className={cn(
                  "font-medium transition-colors duration-150",
                  finished ? "text-[var(--mut)] group-hover:text-[var(--ink)]" : "text-[var(--ink)]",
                )}
                exit={{ opacity: 0, y: -4, filter: "blur(2px)" }}
                initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
                key={finished ? "used" : "working"}
                transition={{ ...IOS_SMOOTH, opacity: IOS_FADE }}
              >
                {finished ? summary : "Sedang mengecek…"}
              </motion.span>
            </AnimatePresence>
            {total === undefined ? null : <span className="text-[13px] text-[var(--ctl)] tabular-nums">{seconds(total)}</span>}
            {finished && (
              <ChevronRight
                aria-hidden="true"
                className={cn("size-4 text-[var(--ctl)] transition-transform duration-[450ms] ease-[var(--ease-ios)]", open && "rotate-90")}
              />
            )}
          </button>

          <AnimatePresence initial={false}>
            {open && calls.length > 0 && (
              <motion.div
                animate={{ height: "auto", opacity: 1 }}
                className="overflow-hidden"
                exit={{ height: 0, opacity: 0, transition: { ...IOS_SMOOTH, duration: 0.32, opacity: IOS_EXIT } }}
                id={listId}
                initial={{ height: 0, opacity: 0 }}
                transition={{ ...IOS_SMOOTH, opacity: IOS_FADE }}
              >
                <ol className="ml-[11px] border-[var(--line)] border-l pl-[16px]">
                  <AnimatePresence initial={false}>
                    {calls.map((call) => (
                      <CallRow call={call} elapsed={elapsedOf(call, now)} key={call.id} />
                    ))}
                  </AnimatePresence>
                </ol>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {answered && answer ? (
            <motion.div
              animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
              initial={doneAtMount ? false : { opacity: 0, filter: "blur(4px)", y: 8 }}
              transition={{ ...IOS_SMOOTH, duration: 0.55, delay: 0.08, opacity: { ...IOS_FADE, delay: 0.08 }, filter: { ...IOS_FADE, delay: 0.08 } }}
            >
              {answer}
            </motion.div>
          ) : null}
        </AnimatePresence>
        <p aria-live="polite" className="sr-only">
          {finished ? summary : active && runningLabel(active)}
        </p>
      </div>
    </MotionConfig>
  );
}

function IconStack({ calls, still }: { calls: ToolCallItem[]; still: boolean }) {
  return calls.map((call, i) => {
    return (
      <motion.span
        animate={{ x: 0, opacity: 1, scale: 1 }}
        className={cn(
          "-ml-1.5 flex size-6 items-center justify-center rounded-full ring-2 ring-[var(--sf)] first:ml-0",
          failed(call.state) ? "bg-[var(--reds)] text-[var(--red)]" : tintFor(call.tool),
        )}
        initial={still ? false : { x: -6 * i, opacity: 0, scale: 0.5 }}
        key={call.id}
        style={{ zIndex: calls.length - i }}
        transition={{ ...IOS_SNAPPY, delay: i * 0.04, opacity: { ...IOS_FADE, delay: i * 0.04 } }}
      >
        {call.icon ?? <ToolIcon className="size-3.5" tool={call.tool} />}
      </motion.span>
    );
  });
}

function CallRow({ call, elapsed }: { call: ToolCallItem; elapsed?: number }) {
  const running = !ended(call.state);
  const error = failed(call.state);
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const expandable = !running && !error && Boolean(call.details);
  let trailing: ReactNode = call.result;
  if (running) trailing = elapsed === undefined ? null : seconds(elapsed);
  else if (error) trailing = call.error ?? call.result ?? (call.state === "output-denied" ? "Ditolak" : "Gagal");
  return (
    <motion.li
      animate={{ height: "auto", opacity: 1, filter: "blur(0px)" }}
      className="list-none"
      data-state={running ? "running" : call.state}
      initial={{ height: 0, opacity: 0, filter: "blur(3px)" }}
      transition={{ ...IOS_SMOOTH, opacity: IOS_FADE, filter: IOS_FADE }}
    >
      <CallHead
        aria-controls={expandable ? detailsId : undefined}
        aria-expanded={expandable ? open : undefined}
        aria-label={expandable ? `${call.done ?? runningLabel(call)}, ${call.result ?? ""}. ${open ? "Tutup" : (call.detailsLabel ?? "Lihat detail")}` : undefined}
        className={cn("flex w-full items-start gap-2 py-1.5 text-left text-[14px]", expandable && "-mx-2 min-h-11 rounded-xl px-2 transition-colors hover:bg-[var(--sf2)]")}
        expandable={expandable}
        onClick={() => setOpen((o) => !o)}
      >
        <ToolIcon className={cn("mt-[3px] size-4 shrink-0", error ? "text-[var(--red)]" : inkFor(call.tool))} tool={call.tool} />
        <div className="min-w-0 flex-1">
          <p className={running ? "text-[var(--ink)]" : "text-[var(--mut)]"}>{running ? runningLabel(call) : (call.done ?? runningLabel(call))}</p>
          {call.detail ? <p className="break-words text-[13px] text-[var(--ctl)]">&ldquo;{call.detail}&rdquo;</p> : null}
        </div>
        <span className="shrink-0 pl-2 text-[13px] tabular-nums">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              className={cn("block", running && "text-[var(--ctl)]", !running && error && "text-[var(--red)]", !(running || error) && "text-[var(--ink)]")}
              exit={{ opacity: 0, y: -4, filter: "blur(2px)" }}
              initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
              key={running ? "time" : "result"}
              transition={{ ...IOS_SNAPPY, opacity: IOS_FADE, filter: IOS_FADE }}
            >
              {trailing}
            </motion.span>
          </AnimatePresence>
        </span>
        {expandable ? (
          <ChevronRight
            aria-hidden="true"
            className={cn("mt-[3px] size-4 shrink-0 text-[var(--ctl)] transition-transform duration-[450ms] ease-[var(--ease-ios)]", open && "rotate-90")}
          />
        ) : null}
      </CallHead>
      <AnimatePresence initial={false}>
        {expandable && open ? (
          <motion.div
            animate={{ height: "auto", opacity: 1 }}
            className="overflow-hidden"
            exit={{ height: 0, opacity: 0, transition: { ...IOS_SMOOTH, duration: 0.3, opacity: IOS_EXIT } }}
            id={detailsId}
            initial={{ height: 0, opacity: 0 }}
            transition={{ ...IOS_SMOOTH, opacity: IOS_FADE }}
          >
            {call.details}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.li>
  );
}

/** The row header: a button when the call has details to open, plain otherwise. */
function CallHead({ expandable, children, ...rest }: { expandable: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  if (!expandable) return <div className={rest.className}>{children}</div>;
  return (
    <button type="button" {...rest}>
      {children}
    </button>
  );
}

function Spinner() {
  return (
    <motion.svg
      animate={{ rotate: 360 }}
      aria-hidden="true"
      className="size-4 text-[var(--pri)]"
      fill="none"
      transition={{ duration: 0.6, ease: "linear", repeat: Number.POSITIVE_INFINITY }}
      viewBox="0 0 16 16"
    >
      <circle cx="8" cy="8" opacity="0.2" r="6.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
    </motion.svg>
  );
}

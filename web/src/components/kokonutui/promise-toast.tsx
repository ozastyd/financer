"use client";

/**
 * @author: @kokonutui
 * @description: Promise Toast
 * @version: 1.1.0
 * @date: 2026-11-08
 * @license: MIT
 * @website: https://kokonutui.com
 * @github: https://github.com/kokonut-labs/kokonutui
 *
 * Adapted for Financer: app colours and Indonesian text; no close button,
 * a swipe left or right removes a toast; plain notices (`notify`) next to
 * the promise ones; an "info" state; titles up to two lines, with the stack
 * fanning out by each toast's real height; Retry only where the work can be
 * run again; the demo is gone.
 */

import { AnimatePresence, MotionConfig, animate, motion, useMotionValue, useTransform } from "motion/react";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Status = "loading" | "success" | "info" | "error";

/** A title, or a title and a second line. */
export type ToastLines = string | [string, string];

export interface ToastUndo {
  /** Button text. Default "Urungkan". */
  label?: string;
  run: () => Promise<unknown>;
  /** While it runs. Default "Membatalkan…". */
  loading?: ToastLines;
  /** Once it's done. Default "Dibatalkan.". */
  success?: ToastLines;
  /** If it fails. Default: the toast's own error text. */
  error?: ToastLines;
}

export interface ToastOptions<T> {
  /** The title while it works. */
  loading: string;
  /** A second line while it works. */
  waiting?: string;
  /** What it says when the task resolves, from what it resolved with. */
  success: ToastLines | ((value: T) => ToastLines);
  /** What it says when the task (or its Undo) throws. */
  error: ToastLines | ((error: unknown) => ToastLines);
  /** Offer "Coba lagi" when the task fails (runs it again). Default true. */
  retry?: boolean;
  /** Offers Undo once it lands, running this. */
  undo?: ToastUndo;
}

export type ToastTask<T> = () => Promise<T>;

interface ToastState {
  id: number;
  status: Status;
  title: string;
  body: string;
  /** Undo was pressed: no second Undo, and a failed undo can't retry the task. */
  undone?: boolean;
  task: ToastTask<unknown>;
  options: ToastOptions<unknown>;
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const STACK = { type: "spring", stiffness: 380, damping: 34 } as const;
const GAP = 8;
const VISIBLE = 3;
/** How long a settled toast stays: longer when it offers Undo. */
const STAY_MS = 4500;
const STAY_UNDO_MS = 7000;
const STAY_ERROR_MS = 8000;
/** A swipe this far, or a flick this fast, removes the toast. */
const SWIPE_PX = 90;
const SWIPE_V = 400;

const split = (lines: ToastLines): [string, string] => (typeof lines === "string" ? [lines, ""] : lines);

function linesFor<V>(lines: ToastLines | ((value: V) => ToastLines), value: V): [string, string] {
  return split(typeof lines === "function" ? lines(value) : lines);
}

const NOTHING: ToastTask<unknown> = () => Promise.resolve();

/**
 * The toasts and what to do with them. `show` takes the work as a function,
 * so "Coba lagi" can run it again, and returns the toast's id.
 */
export function usePromiseToast() {
  const [toasts, setToasts] = useState<ToastState[]>([]);
  const nextId = useRef(1);

  const update = useCallback(
    (id: number, patch: Partial<ToastState>) => setToasts((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t))),
    [],
  );

  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const clear = useCallback(() => setToasts([]), []);

  const settle = useCallback(
    (id: number, task: ToastTask<unknown>, options: ToastOptions<unknown>) => {
      task().then(
        (value) => {
          const [title, body] = linesFor(options.success, value);
          update(id, { status: "success", title, body });
        },
        (error: unknown) => {
          const [title, body] = linesFor(options.error, error);
          update(id, { status: "error", title, body });
        },
      );
    },
    [update],
  );

  const add = useCallback((state: Omit<ToastState, "id">) => {
    const id = nextId.current++;
    setToasts((all) => {
      // The same notice twice in a row is one toast.
      const last = all[all.length - 1];
      if (last && state.status !== "loading" && last.status === state.status && last.title === state.title && last.body === state.body) return all;
      return [...all, { ...state, id }];
    });
    return id;
  }, []);

  const show = useCallback(
    <T,>(task: ToastTask<T>, options: ToastOptions<T>) => {
      const id = add({
        status: "loading",
        title: options.loading,
        body: options.waiting ?? "",
        task: task as ToastTask<unknown>,
        options: options as ToastOptions<unknown>,
      });
      settle(id, task as ToastTask<unknown>, options as ToastOptions<unknown>);
      return id;
    },
    [add, settle],
  );

  /** A notice for something that already happened (no work to wait on). */
  const notify = useCallback(
    (status: "success" | "info" | "error", lines: ToastLines, undo?: ToastUndo, undoError?: (e: unknown) => ToastLines) => {
      const [title, body] = split(lines);
      return add({ status, title, body, task: NOTHING, options: { loading: "", success: lines, error: undoError ?? lines, retry: false, undo } });
    },
    [add],
  );

  const retry = useCallback(
    (toast: ToastState) => {
      update(toast.id, { status: "loading", title: "Mencoba lagi…", body: toast.options.waiting ?? "" });
      settle(toast.id, toast.task, toast.options);
    },
    [settle, update],
  );

  const undo = useCallback(
    (toast: ToastState) => {
      const back = toast.options.undo;
      if (!back) return;
      const [title, body] = split(back.loading ?? "Membatalkan…");
      update(toast.id, { status: "loading", title, body, undone: true });
      back.run().then(
        () => {
          const [doneTitle, doneBody] = split(back.success ?? "Dibatalkan.");
          update(toast.id, { status: "success", title: doneTitle, body: doneBody });
        },
        (error: unknown) => {
          const [failTitle, failBody] = back.error ? split(back.error) : linesFor(toast.options.error, error);
          update(toast.id, { status: "error", title: failTitle, body: failBody });
        },
      );
    },
    [update],
  );

  return { toasts, show, notify, dismiss, clear, retry, undo };
}

export type PromiseToaster = ReturnType<typeof usePromiseToast>;

/**
 * Where the toasts land: stacked when idle, fanned out while the pointer or
 * focus is on it. Put it once, near the bottom of your layout.
 */
export function Toaster({ toaster, className }: { toaster: PromiseToaster; className?: string }) {
  const { toasts, dismiss, retry, undo } = toaster;
  const [expanded, setExpanded] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const [heights, setHeights] = useState<Record<number, number>>({});

  useEffect(() => {
    // Timers stop while the tab is in the background, so nothing is missed.
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const measure = useCallback((id: number, h: number) => setHeights((all) => (all[id] === h ? all : { ...all, [id]: h })), []);

  // Newest first, so index 0 sits in front.
  const ordered = [...toasts].reverse();
  const lifts: number[] = [];
  ordered.forEach((_, i) => lifts.push(i === 0 ? 0 : lifts[i - 1] + (heights[ordered[i - 1].id] ?? 64) + GAP));

  return (
    <MotionConfig reducedMotion="user">
      <section
        aria-label="Notifikasi"
        className={cn("pointer-events-none", className)}
        data-state={toasts.some((t) => t.status === "loading") ? "busy" : "idle"}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false);
        }}
        onFocus={() => setExpanded(true)}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setExpanded(true);
        }}
        onPointerLeave={() => setExpanded(false)}
      >
        <ol className="relative">
          <AnimatePresence initial={false}>
            {ordered.map((toast, index) => (
              <ToastItem
                expanded={expanded && toasts.length > 1}
                index={index}
                key={toast.id}
                lift={lifts[index]}
                onDismiss={() => dismiss(toast.id)}
                onMeasure={(h) => measure(toast.id, h)}
                onRetry={() => retry(toast)}
                onUndo={() => undo(toast)}
                paused={expanded || tabHidden}
                toast={toast}
              />
            ))}
          </AnimatePresence>
        </ol>
      </section>
    </MotionConfig>
  );
}

function ToastItem({
  toast,
  index,
  lift,
  expanded,
  paused,
  onDismiss,
  onMeasure,
  onRetry,
  onUndo,
}: {
  toast: ToastState;
  index: number;
  lift: number;
  expanded: boolean;
  paused: boolean;
  onDismiss: () => void;
  onMeasure: (height: number) => void;
  onRetry: () => void;
  onUndo: () => void;
}) {
  const [swipedTo, setSwipedTo] = useState<0 | 1 | -1>(0);
  const [dragging, setDragging] = useState(false);
  const life = useMotionValue(1);
  const x = useMotionValue(0);
  // The further it's swiped, either way, the more it fades.
  const fade = useTransform(x, [-160, 0, 160], [0, 1, 0]);
  const canUndo = Boolean(toast.options.undo) && !toast.undone;
  const canRetry = toast.status === "error" && toast.options.retry !== false && !toast.undone;
  // An error with "Coba lagi" waits for the person; other settled toasts drain and leave.
  const lasts = toast.status !== "loading" && !canRetry;
  const stay = toast.status === "error" ? STAY_ERROR_MS : canUndo ? STAY_UNDO_MS : STAY_MS;
  const dismissRef = useRef(onDismiss);
  const measureRef = useRef(onMeasure);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dismissRef.current = onDismiss;
    measureRef.current = onMeasure;
  });

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    measureRef.current(el.offsetHeight);
    const ro = new ResizeObserver(() => measureRef.current(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A settled toast drains, then leaves. Hovering, dragging or hiding the tab pauses it.
  useEffect(() => {
    if (!lasts) {
      life.set(1);
      return;
    }
    const controls = animate(life, 0, {
      duration: (life.get() * stay) / 1000,
      ease: "linear",
      onComplete: () => dismissRef.current(),
    });
    if (paused || dragging) controls.pause();
    return () => controls.stop();
  }, [lasts, stay, paused, dragging, life]);

  const front = index === 0;
  const hidden = index >= VISIBLE;
  const y = expanded ? -lift : -index * 10;
  const scale = expanded ? 1 : 1 - index * 0.05;

  return (
    <motion.li
      animate={{ y, scale, opacity: hidden ? 0 : 1 }}
      className="absolute inset-x-0 bottom-0 origin-top cursor-grab touch-pan-y active:cursor-grabbing"
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.9}
      exit={
        swipedTo
          ? { x: `${swipedTo * 110}%`, opacity: 0, transition: { duration: 0.2 } }
          : { y: y + 10, opacity: 0, scale: scale * 0.97, transition: { duration: 0.15, ease: EASE_OUT } }
      }
      initial={{ y: 64, opacity: 0, scale: 1 }}
      onDragStart={() => setDragging(true)}
      onDragEnd={(_, info) => {
        setDragging(false);
        // A quick flick is enough; a slow drag has to go most of the way.
        if (Math.abs(info.offset.x) > SWIPE_PX || Math.abs(info.velocity.x) > SWIPE_V) {
          setSwipedTo(info.offset.x + info.velocity.x * 0.1 < 0 ? -1 : 1);
          onDismiss();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onDismiss();
      }}
      role={toast.status === "error" ? "alert" : "status"}
      style={{ x, zIndex: 100 - index, pointerEvents: hidden ? "none" : "auto" }}
      transition={STACK}
    >
      <motion.div
        ref={cardRef}
        className="relative flex min-h-16 items-center gap-3 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--sf)] py-2.5 pr-2.5 pl-3 text-[var(--ink)] shadow-[0_10px_28px_rgba(16,27,23,0.14)] select-none"
        style={{ opacity: fade }}
      >
        {/* Toasts behind the front one stay quiet until the stack fans out. */}
        <motion.div
          animate={{ opacity: front || expanded ? 1 : 0 }}
          className="flex min-w-0 flex-1 items-center gap-3"
          initial={false}
          transition={{ duration: 0.2 }}
        >
          <StatusIcon status={toast.status} />
          <div className="relative min-w-0 flex-1">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.div
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -6, filter: "blur(2px)" }}
                initial={{ opacity: 0, y: 6, filter: "blur(2px)" }}
                key={toast.title + toast.body}
                transition={{ duration: 0.22, ease: EASE_OUT }}
              >
                <p className="line-clamp-2 text-[14px] leading-[1.35] font-semibold">{toast.title}</p>
                {toast.body && <p className="line-clamp-2 text-[12.5px] leading-[1.35] text-[var(--mut)] tabular-nums">{toast.body}</p>}
              </motion.div>
            </AnimatePresence>
          </div>

          <AnimatePresence initial={false} mode="popLayout">
            {canRetry && (
              <ActionButton key="retry" onClick={onRetry}>
                Coba lagi
              </ActionButton>
            )}
            {toast.status === "success" && canUndo && (
              <ActionButton key="undo" onClick={onUndo}>
                <svg aria-hidden="true" className="-ml-0.5 size-4 -rotate-90" viewBox="0 0 16 16">
                  <circle className="fill-none stroke-[var(--line)]" cx={8} cy={8} r={6} strokeWidth={2} />
                  <motion.circle
                    className="fill-none stroke-[var(--ink)]"
                    cx={8}
                    cy={8}
                    r={6}
                    strokeLinecap="round"
                    strokeWidth={2}
                    style={{ pathLength: life }}
                  />
                </svg>
                {toast.options.undo?.label ?? "Urungkan"}
              </ActionButton>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.div>
    </motion.li>
  );
}

function ActionButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <motion.button
      animate={{ opacity: 1, filter: "blur(0px)" }}
      className="flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--sf2)] px-4 text-[13.5px] font-bold text-[var(--ink)] transition-colors duration-150 active:bg-[var(--line)] [@media(hover:hover)]:hover:bg-[var(--line)]"
      exit={{ opacity: 0, filter: "blur(2px)", transition: { duration: 0.12 } }}
      initial={{ opacity: 0, filter: "blur(2px)" }}
      onClick={onClick}
      // A tap on the button isn't the start of a swipe.
      onPointerDownCapture={(e) => e.stopPropagation()}
      transition={{ duration: 0.2, delay: 0.1, ease: EASE_OUT }}
      type="button"
    >
      {children}
    </motion.button>
  );
}

const ICON_TONE: Record<Status, string> = {
  loading: "text-[var(--ctl)]",
  success: "text-[var(--pri)]",
  info: "text-[var(--blu)]",
  error: "text-[var(--red)]",
};

const MARK: Record<Exclude<Status, "loading">, string> = {
  success: "M10.5 16.5l3.6 3.5 7.4-7.6",
  error: "M16 10v7.5M16 21.6v.1",
  info: "M16 14.5V22M16 10.4v.1",
};

/** One ring: it spins while working, closes when done, then draws the mark. */
function StatusIcon({ status }: { status: Status }) {
  const working = status === "loading";
  return (
    <span className={cn("relative flex size-8 shrink-0 items-center justify-center transition-colors duration-300", ICON_TONE[status])}>
      <motion.svg
        animate={working ? { rotate: 360 } : { rotate: 0 }}
        aria-hidden="true"
        className="size-8"
        fill="none"
        transition={working ? { duration: 0.9, ease: "linear", repeat: Number.POSITIVE_INFINITY } : { duration: 0 }}
        viewBox="0 0 32 32"
      >
        <motion.circle
          animate={{ pathLength: working ? 0.3 : 1 }}
          cx={16}
          cy={16}
          initial={false}
          r={13}
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth={2.5}
          style={{ rotate: -90, transformOrigin: "16px 16px" }}
          transition={{ duration: 0.35, ease: EASE_OUT }}
        />
      </motion.svg>
      <svg aria-hidden="true" className="absolute inset-0 size-8" fill="none" viewBox="0 0 32 32">
        <AnimatePresence initial={false}>
          {!working && (
            <motion.path
              animate={{ pathLength: 1 }}
              d={MARK[status]}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              initial={{ pathLength: 0 }}
              key={status}
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2.5}
              transition={{ duration: 0.25, delay: 0.2, ease: EASE_OUT }}
            />
          )}
        </AnimatePresence>
      </svg>
    </span>
  );
}

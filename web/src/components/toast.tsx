"use client";

import { CircleAlert } from "lucide-react";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { Toaster, type ToastLines, type ToastOptions, type ToastTask, type ToastUndo, usePromiseToast } from "@/components/kokonutui/promise-toast";
import { toAppError } from "@/lib/errors";

// Result-of-an-action notifications (catalogue surface "Toast"), drawn by the
// Kokonut promise toast. Toasts stack; success and info leave by themselves;
// an error leaves after a while unless it offers "Coba lagi". Any toast can be
// swiped away. Undo runs inside the same toast ("Membatalkan…" → done).
// Toasts never take focus.

export type { ToastLines, ToastUndo };

interface ToastApi {
  success: (message: ToastLines, undo?: ToastUndo) => void;
  info: (message: ToastLines, undo?: ToastUndo) => void;
  error: (message: ToastLines) => void;
  /**
   * Work the person waits on: "loading" while `task` runs, then `success` or
   * `error` (with "Coba lagi", which runs `task` again).
   */
  promise: <T>(task: ToastTask<T>, options: ToastOptions<T>) => void;
  /** Removes every toast. */
  dismiss: () => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}

/** An Undo that fails says why, in the app's words. */
const undoFailed = (e: unknown): ToastLines => toAppError(e).message;

export function ToastProvider({ children }: { children: ReactNode }) {
  const toaster = usePromiseToast();
  const { notify, show, clear } = toaster;

  const api = useMemo<ToastApi>(
    () => ({
      success: (m, undo) => void notify("success", m, undo, undoFailed),
      info: (m, undo) => void notify("info", m, undo, undoFailed),
      error: (m) => void notify("error", m),
      promise: (task, options) => void show(task, options),
      dismiss: clear,
    }),
    [notify, show, clear],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Toaster toaster={toaster} className="toasts" />
    </ToastContext.Provider>
  );
}

/** Error shown inside a sheet or form, styled like the error toast so it reads the same. */
export function InlineError({ message, onRetry }: { message: string | null; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div className="toast err inline" role="alert">
      <CircleAlert size={20} aria-hidden="true" />
      <span className="sp">{message}</span>
      {onRetry && (
        <button type="button" className="act" onClick={onRetry}>
          Coba lagi
        </button>
      )}
    </div>
  );
}

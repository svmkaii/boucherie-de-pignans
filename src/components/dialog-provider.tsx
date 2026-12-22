"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

type AlertOptions = {
  title: string;
  message?: string;
  closeLabel?: string;
  tone?: "info" | "error";
};

type DialogState =
  | { kind: "confirm"; opts: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: "alert"; opts: AlertOptions; resolve: () => void }
  | null;

type DialogApi = {
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  alert: (opts: AlertOptions) => Promise<void>;
};

const DialogContext = createContext<DialogApi | null>(null);

export function useDialog(): DialogApi {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error("useDialog doit être utilisé dans un <DialogProvider>");
  return ctx;
}

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<DialogState>(null);

  const api: DialogApi = {
    confirm: (opts) => new Promise<boolean>((resolve) => setState({ kind: "confirm", opts, resolve })),
    alert: (opts) => new Promise<void>((resolve) => setState({ kind: "alert", opts, resolve })),
  };

  const close = useCallback(
    (value: boolean) => {
      if (!state) return;
      if (state.kind === "confirm") state.resolve(value);
      else state.resolve();
      setState(null);
    },
    [state]
  );

  return (
    <DialogContext.Provider value={api}>
      {children}
      {state && <DialogView state={state} onClose={close} />}
    </DialogContext.Provider>
  );
}

function DialogView({ state, onClose }: { state: NonNullable<DialogState>; onClose: (v: boolean) => void }) {
  const confirmBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirmBtn.current?.focus({ preventScroll: true });
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose(false);
      if (e.key === "Enter") onClose(true);
    }
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const isConfirm = state.kind === "confirm";
  const opts = state.opts;
  const destructive = isConfirm && (opts as ConfirmOptions).destructive;
  const errorTone = !isConfirm && (opts as AlertOptions).tone === "error";

  const confirmLabel = isConfirm
    ? (opts as ConfirmOptions).confirmLabel ?? "Confirmer"
    : (opts as AlertOptions).closeLabel ?? "OK";
  const cancelLabel = isConfirm ? (opts as ConfirmOptions).cancelLabel ?? "Annuler" : null;

  const primaryBg = destructive || errorTone ? "var(--color-oxblood)" : "var(--color-ink)";
  const primaryShadow = destructive || errorTone
    ? "0 10px 24px -8px rgba(150,43,48,0.45), inset 0 0.5px 0 rgba(255,255,255,0.18)"
    : "0 10px 24px -8px rgba(28,22,18,0.45), inset 0 0.5px 0 rgba(255,255,255,0.18)";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-6 dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose(false);
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="dialog-card w-[300px] overflow-hidden">
        <div className="px-6 pt-6 pb-5 text-center">
          <h2
            className="font-display"
            style={{ fontSize: 18, fontWeight: 600, color: "var(--color-ink)", letterSpacing: "-0.012em" }}
          >
            {opts.title}
          </h2>
          {opts.message && (
            <p
              className="mt-2 whitespace-pre-line"
              style={{ fontSize: 13.5, lineHeight: 1.45, color: "var(--color-stone-warm)" }}
            >
              {opts.message}
            </p>
          )}
        </div>

        <div className="px-4 pb-4 space-y-2">
          <button
            ref={confirmBtn}
            type="button"
            onClick={() => onClose(true)}
            className="dialog-btn-primary"
            style={{ background: primaryBg, color: "var(--color-bone-2)", boxShadow: primaryShadow }}
          >
            {confirmLabel}
          </button>
          {cancelLabel && (
            <button
              type="button"
              onClick={() => onClose(false)}
              className="dialog-btn-secondary"
              style={{ color: "var(--color-ink)" }}
            >
              {cancelLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

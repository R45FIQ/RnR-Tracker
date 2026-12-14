"use client";

import React, { useEffect, useRef } from "react";

export function fmtScore(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "-";
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "");
}

export async function apiJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const resp = await fetch(url, { ...options, headers });
  const contentType = resp.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await resp.json();
    if (!resp.ok) {
      const err = new Error(data.error || `HTTP ${resp.status}`) as Error & {
        status?: number;
        code?: string;
        payload?: unknown;
      };
      err.status = resp.status;
      err.code = data.code;
      err.payload = data;
      throw err;
    }
    return data as T;
  }
  if (!resp.ok) {
    throw new Error(`Permintaan gagal (${resp.status}).`);
  }
  return resp as unknown as T;
}

export function Badge({
  children,
  variant = "neutral",
}: {
  children: React.ReactNode;
  variant?: "green" | "amber" | "red" | "blue" | "neutral";
}) {
  return <span className={`badge badge-${variant}`}>{children}</span>;
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const s = String(status || "").toUpperCase();
  if (
    [
      "ELIGIBLE",
      "APPROVED",
      "CALCULATED",
      "CONFIGURED",
      "READY_TO_CONFIRM",
      "FINALIZED",
      "MANUAL",
    ].includes(s)
  ) {
    return <Badge variant="green">{status}</Badge>;
  }
  if (
    [
      "NEEDS_CONFIGURATION",
      "PENDING",
      "UNDER REVIEW",
      "RECOMMENDED",
      "WARNING",
      "INCOMPLETE_DATA",
      "PENDING_EXCLUSION_CONFIRMATION",
    ].includes(s)
  ) {
    return <Badge variant="amber">{status}</Badge>;
  }
  if (["EXCLUDED", "REJECTED", "HAS_CRITICAL", "CRITICAL", "INVALID"].includes(s)) {
    return <Badge variant="red">{status}</Badge>;
  }
  if (["NOMINATED", "DRAFT", "INFO"].includes(s)) {
    return <Badge variant="blue">{status}</Badge>;
  }
  return <Badge variant="neutral">{status || "-"}</Badge>;
}

export function LoadingPanel({ label = "Memuat data..." }: { label?: string }) {
  return (
    <div className="panel p-8 flex items-center gap-3 text-sm text-ink-secondary" role="status">
      <span
        className="inline-block w-4 h-4 rounded-full border-2 border-accent border-t-transparent animate-spin"
        aria-hidden="true"
      />
      <span>{label}</span>
    </div>
  );
}

export function EmptyPanel({
  title,
  reason,
  actions,
}: {
  title: string;
  reason: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="panel p-8 text-left space-y-3">
      <h2 className="font-display font-bold text-base text-ink-primary">{title}</h2>
      <p className="text-sm text-ink-secondary max-w-2xl">{reason}</p>
      {actions ? <div className="pt-1 flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function ErrorPanel({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="border border-[#FECACA] bg-[#FEF2F2] rounded-lg p-6 space-y-3" role="alert">
      <h2 className="font-display font-bold text-base text-[#991B1B]">{title}</h2>
      <p className="text-sm text-[#991B1B]">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn-secondary btn-sm">
          Coba Muat Ulang
        </button>
      ) : null}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      openerRef.current = document.activeElement as HTMLElement | null;
      if (!dlg.open) dlg.showModal();
    } else {
      if (dlg.open) dlg.close();
      openerRef.current?.focus?.();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="rounded-lg border border-border-subtle bg-surface text-ink-primary p-0 w-[94vw] max-w-2xl shadow-xl backdrop:bg-black/50"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-border-subtle">
        <h2 className="font-display font-bold text-base text-ink-primary">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-md text-ink-secondary hover:bg-well"
          aria-label="Tutup dialog"
        >
          <svg
            className="w-5 h-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div className="p-5 max-h-[75vh] overflow-y-auto text-sm">{children}</div>
    </dialog>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { apiJson, Modal } from "@/components/ui/Primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { useEvaluationContext } from "./EvaluationContext";

const NAV_GROUPS = [
  {
    label: "Evaluasi Utama",
    items: [
      { href: "/", label: "Dashboard" },
      { href: "/evaluation", label: "Quarterly Evaluation" },
      { href: "/ranking", label: "Ranking & Nomination" },
    ],
  },
  {
    label: "Master & Tata Kelola",
    items: [
      { href: "/data", label: "Data Management" },
      { href: "/exclusions", label: "Exclusion Management" },
    ],
  },
  {
    label: "Arsip & Sistem",
    items: [
      { href: "/history", label: "R&R History" },
      { href: "/exports", label: "Export Reports" },
      { href: "/settings", label: "Settings" },
    ],
  },
];

const MONTH_PREVIEWS: Record<string, (year: number) => string> = {
  Q1: (y) => `Februari, Maret, April ${y}`,
  Q2: (y) => `Mei, Juni, Juli ${y}`,
  Q3: (y) => `Agustus, September, Oktober ${y}`,
  Q4: (y) => `November, Desember ${y}, Januari ${y + 1}`,
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    health,
    evaluations,
    activeEvaluationId,
    setActiveEvaluationId,
    refreshWorkspace,
    setupError,
    toast,
    showToast,
    dismissToast,
    createModalOpen,
    setCreateModalOpen,
  } = useEvaluationContext();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [termYear, setTermYear] = useState(2026);
  const [quarter, setQuarter] = useState<"Q1" | "Q2" | "Q3" | "Q4">("Q2");
  const [evalTitle, setEvalTitle] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mobileOpen) {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const currentLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.href === pathname)?.label ||
    "Dashboard";

  const handleSignOut = async () => {
    if (!isSupabaseConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  const handleCreateEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await apiJson<{ id: string; title: string }>("/api/evaluations", {
        method: "POST",
        body: JSON.stringify({
          term_year: termYear,
          quarter,
          title: evalTitle.trim() || undefined,
        }),
      });
      setCreateModalOpen(false);
      setEvalTitle("");
      await refreshWorkspace();
      setActiveEvaluationId(created.id);
      showToast(`Evaluasi '${created.title}' berhasil dibuat.`, "green");
      router.push("/evaluation");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal membuat evaluasi.", "red");
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      {/* Mobile Sticky Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-navy text-white border-b border-navy-soft px-4 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded bg-steel flex items-center justify-center font-display font-bold text-xs tracking-tight text-white shrink-0"
            aria-hidden="true"
          >
            R&amp;R
          </div>
          <div className="min-w-0">
            <p className="font-display font-bold text-sm truncate">Quarterly R&amp;R System</p>
            <p className="text-xs text-navy-muted truncate">
              {health?.organizationName || "AIESEC in UMM"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-md bg-navy-soft text-white border border-steel text-sm font-semibold"
          aria-label="Buka menu navigasi"
          aria-expanded={mobileOpen}
        >
          <svg
            className="w-5 h-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span>Menu</span>
        </button>
      </header>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <div className="flex min-h-screen">
        {/* Sidebar Shell */}
        <aside
          className={`sidebar-shell fixed lg:sticky top-0 left-0 z-40 h-screen bg-navy text-white flex flex-col justify-between shrink-0 transition-all border-r border-navy-soft ${
            collapsed ? "lg:w-[72px]" : "lg:w-[256px]"
          } w-[256px] ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
          aria-label="Navigasi utama"
        >
          <div className="flex flex-col min-h-0 flex-1">
            <div className="px-4 py-4 border-b border-navy-soft flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-9 h-9 rounded-md bg-steel flex items-center justify-center font-display font-bold text-xs text-white shrink-0"
                  aria-hidden="true"
                >
                  R&amp;R
                </div>
                {!collapsed ? (
                  <div className="min-w-0">
                    <p className="font-display font-bold text-sm leading-tight truncate">
                      Quarterly R&amp;R
                    </p>
                    <p className="text-xs text-navy-muted truncate">
                      {health?.organizationName || "AIESEC in UMM"}
                    </p>
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setCollapsed((v) => !v)}
                className="hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-md text-navy-muted hover:text-white hover:bg-navy-soft"
                aria-label="Ciutkan atau perluas sidebar"
                aria-expanded={!collapsed}
                title={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
              >
                <svg
                  className={`w-4 h-4 transition-transform ${collapsed ? "rotate-180" : ""}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden="true"
                >
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="lg:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-md text-navy-muted hover:text-white hover:bg-navy-soft"
                aria-label="Tutup menu navigasi"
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

            <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-5" aria-label="Menu Modul">
              {NAV_GROUPS.map((group) => (
                <div key={group.label}>
                  {!collapsed ? (
                    <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-navy-muted">
                      {group.label}
                    </p>
                  ) : null}
                  <ul className="space-y-1">
                    {group.items.map((item) => {
                      const active = pathname === item.href;
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setMobileOpen(false)}
                            aria-current={active ? "page" : undefined}
                            title={item.label}
                            className={`flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                              active
                                ? "bg-navy-soft text-white border-l-[3px] border-l-[#7DD3FC]"
                                : "text-navy-muted hover:text-white hover:bg-navy-soft"
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full bg-current shrink-0"
                              aria-hidden="true"
                            />
                            {!collapsed ? <span>{item.label}</span> : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
          </div>

          <div className="p-3 border-t border-navy-soft space-y-2">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-full bg-steel text-white flex items-center justify-center text-xs font-bold shrink-0"
                aria-hidden="true"
              >
                TM
              </div>
              {!collapsed ? (
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">
                    {health?.activeActor || "Evaluator"}
                  </p>
                  <p className="text-[11px] text-navy-muted truncate">Supabase Auth</p>
                </div>
              ) : null}
            </div>
            {!collapsed && health?.authenticated ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-md bg-navy-soft text-xs font-semibold text-navy-muted hover:text-white border border-steel"
              >
                Keluar Sesi
              </button>
            ) : null}
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="bg-surface border-b border-border-subtle px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium text-ink-secondary">
              Talent Management / {currentLabel}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="global-eval-select"
                  className="text-xs font-semibold text-ink-secondary"
                >
                  Evaluasi Aktif:
                </label>
                <select
                  id="global-eval-select"
                  value={activeEvaluationId || ""}
                  onChange={(e) => setActiveEvaluationId(e.target.value || null)}
                  className="min-h-[38px] px-3 py-1.5 rounded-md bg-white border border-border-control text-sm font-medium text-ink-primary"
                >
                  {evaluations.length === 0 ? (
                    <option value="">Belum ada evaluasi</option>
                  ) : (
                    evaluations.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.period_label})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="btn-primary btn-sm min-h-[38px]"
              >
                + Buat Evaluasi Baru
              </button>
            </div>
          </div>

          {setupError ? (
            <div className="px-4 sm:px-6 lg:px-8 pt-4">
              <div
                className="border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] rounded-md px-4 py-3 text-sm"
                role="alert"
              >
                <p className="font-semibold">Konfigurasi Supabase Diperlukan</p>
                <p className="mt-0.5 text-xs">{setupError}</p>
              </div>
            </div>
          ) : null}

          {toast ? (
            <div className="px-4 sm:px-6 lg:px-8 pt-4">
              <div
                className={`border rounded-md px-4 py-3 flex items-center justify-between gap-3 text-sm font-medium ${
                  toast.variant === "red"
                    ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
                    : toast.variant === "green"
                      ? "bg-[#ECFDF3] border-[#A7F3D0] text-[#065F46]"
                      : toast.variant === "amber"
                        ? "bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]"
                        : "bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]"
                }`}
                role="status"
              >
                <span>{toast.message}</span>
                <button
                  type="button"
                  onClick={dismissToast}
                  className="btn-sm hover:underline shrink-0"
                >
                  Tutup
                </button>
              </div>
            </div>
          ) : null}

          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto"
          >
            {children}
          </main>
        </div>
      </div>

      {/* Create Evaluation Modal */}
      <Modal
        open={createModalOpen}
        title="Buat Evaluasi Quarterly R&R Baru"
        onClose={() => setCreateModalOpen(false)}
      >
        <form onSubmit={handleCreateEvaluation} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ce-year"
                className="block text-xs font-semibold text-ink-secondary mb-1"
              >
                Tahun Term
              </label>
              <input
                id="ce-year"
                type="number"
                min={2020}
                max={2100}
                className="input-control"
                value={termYear}
                onChange={(e) => setTermYear(Number(e.target.value) || 2026)}
                required
              />
            </div>
            <div>
              <label
                htmlFor="ce-quarter"
                className="block text-xs font-semibold text-ink-secondary mb-1"
              >
                Quarter
              </label>
              <select
                id="ce-quarter"
                className="input-control"
                value={quarter}
                onChange={(e) => setQuarter(e.target.value as "Q1" | "Q2" | "Q3" | "Q4")}
              >
                <option value="Q1">Q1 (Feb - Apr)</option>
                <option value="Q2">Q2 (Mei - Jul)</option>
                <option value="Q3">Q3 (Agu - Okt)</option>
                <option value="Q4">Q4 (Nov - Jan)</option>
              </select>
            </div>
          </div>

          <div className="bg-well rounded-md p-3 text-xs">
            <p className="font-semibold text-ink-primary">Tiga Bulan Wajib Diunggah:</p>
            <p className="text-ink-secondary mt-0.5">{MONTH_PREVIEWS[quarter](termYear)}</p>
          </div>

          <div>
            <label
              htmlFor="ce-title"
              className="block text-xs font-semibold text-ink-secondary mb-1"
            >
              Judul Evaluasi (Opsional)
            </label>
            <input
              id="ce-title"
              type="text"
              className="input-control"
              value={evalTitle}
              onChange={(e) => setEvalTitle(e.target.value)}
              placeholder={`Otomatis: ${quarter} Quarterly R&R ${termYear}`}
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateModalOpen(false)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button type="submit" disabled={creating} className="btn-primary">
              {creating ? "Menyimpan..." : "Buat Evaluasi & Lanjut Upload"}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}

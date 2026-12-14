"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnalyticsCharts, type AnalyticsChartsData } from "@/components/charts/AnalyticsCharts";
import { useEvaluationContext } from "@/components/layout/EvaluationContext";
import {
  apiJson,
  Badge,
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  StatusBadge,
} from "@/components/ui/Primitives";

interface DashboardPayload {
  has_evaluation: boolean;
  organization_name: string;
  active_actor: string;
  exclusion_policy: { mode: string; isConfirmed: boolean; categories: string[] };
  active_evaluation?: {
    id: string;
    title: string;
    term_year: number;
    quarter: string;
    period_label: string;
    status: string;
    current_step: number;
    is_demo: boolean;
  };
  kpis: {
    members_processed: number;
    departments_processed: number;
    functionals_processed: number;
    uploaded_reports: number;
    confirmed_reports: number;
    total_categories: number;
    eligible_candidates: number;
    excluded_members: number;
    process_status: string;
  };
  category_readiness: Array<{
    category_code: string;
    category_name: string;
    group_name: string;
    entity_scope: string;
    required_unconfigured: number;
    total_candidates: number;
    eligible_candidates: number;
    excluded_candidates: number;
    has_ties: boolean;
    highest_eligible_display: string;
  }>;
}

export default function DashboardPage() {
  const {
    health,
    activeEvaluationId,
    refreshWorkspace,
    loadingBootstrap,
    setupError,
    showToast,
    setCreateModalOpen,
  } = useEvaluationContext();

  const [dash, setDash] = useState<DashboardPayload | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsChartsData | null>(null);
  const [selectedCategory, setSelectedCategory] = useState("best_vp_mb");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const loadData = useCallback(async () => {
    if (loadingBootstrap) return;
    if (setupError || !health?.authenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const q = activeEvaluationId ? `?evaluation_id=${encodeURIComponent(activeEvaluationId)}` : "";
      const dashData = await apiJson<DashboardPayload>(`/api/dashboard${q}`);
      setDash(dashData);
      if (dashData.has_evaluation && dashData.active_evaluation) {
        const anData = await apiJson<AnalyticsChartsData>(
          `/api/evaluations/${dashData.active_evaluation.id}/analytics?category_code=${encodeURIComponent(
            selectedCategory
          )}`
        );
        setAnalytics(anData);
      } else {
        setAnalytics(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat dashboard.");
    } finally {
      setLoading(false);
    }
  }, [activeEvaluationId, health?.authenticated, loadingBootstrap, selectedCategory, setupError]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    try {
      await apiJson("/api/demo", { method: "POST" });
      showToast("Workspace simulasi [DEMO] Q2 2026 berhasil dimuat.", "blue");
      await refreshWorkspace();
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal memuat simulasi [DEMO].", "red");
    } finally {
      setLoadingDemo(false);
    }
  };

  if (loadingBootstrap || loading) {
    return <LoadingPanel label="Memuat ringkasan evaluasi dan analitik..." />;
  }

  if (setupError) {
    return (
      <div className="space-y-4">
        <h1 className="font-display font-bold text-2xl text-ink-primary">
          Dashboard Quarterly R&amp;R
        </h1>
        <EmptyPanel
          title="Menunggu Konfigurasi Supabase"
          reason={setupError}
          actions={
            <Link href="/login" className="btn-secondary">
              Buka Halaman Login
            </Link>
          }
        />
      </div>
    );
  }

  if (error) {
    return <ErrorPanel title="Gagal memuat Dashboard" message={error} onRetry={loadData} />;
  }

  if (!dash || !dash.has_evaluation || !dash.active_evaluation) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display font-bold text-2xl text-ink-primary">
            Dashboard Quarterly R&amp;R
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Pusat pengolahan nilai, validasi, ranking, dan nominasi Reward &amp; Recognition{" "}
            {dash?.organization_name || "AIESEC in UMM"}.
          </p>
        </div>
        <EmptyPanel
          title="Belum ada evaluasi quarterly yang dibuat"
          reason="Database PostgreSQL dimulai dalam kondisi bersih tanpa data simulasi tersembunyi. Buat evaluasi quarter pertama Anda untuk mengunggah tiga Monthly R&R Tracker, atau muat workspace [DEMO] untuk menguji alur sistem."
          actions={
            <>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="btn-primary"
              >
                + Buat Evaluasi Baru
              </button>
              <button
                type="button"
                onClick={handleLoadDemo}
                disabled={loadingDemo}
                className="btn-secondary"
              >
                {loadingDemo ? "Memuat [DEMO]..." : "Muat Simulasi [DEMO] Q2 2026"}
              </button>
            </>
          }
        />
      </div>
    );
  }

  const ev = dash.active_evaluation;
  const kpis = dash.kpis;
  const pipelineSteps = health?.pipelineSteps || [];
  const currentStep = Number(ev.current_step || 1);

  return (
    <div className="space-y-6">
      <section className="panel p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-l-4 border-l-navy">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display font-bold text-xl sm:text-2xl text-ink-primary">
              {ev.title}
            </h1>
            <StatusBadge status={kpis.process_status} />
            {ev.is_demo ? <Badge variant="amber">DATA SIMULASI [DEMO]</Badge> : null}
          </div>
          <p className="text-sm text-ink-secondary">
            Periode: <strong className="text-ink-primary">{ev.period_label}</strong> ({ev.quarter}{" "}
            Term {ev.term_year}) | Evaluator aktif:{" "}
            <strong className="text-ink-primary">{dash.active_actor}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/evaluation" className="btn-primary">
            Lanjutkan Pengolahan Data
          </Link>
          <Link href="/exports" className="btn-secondary">
            Preview &amp; Export Laporan
          </Link>
        </div>
      </section>

      {!dash.exclusion_policy.isConfirmed ? (
        <div
          className="border border-[#FDE68A] bg-[#FFFBEB] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          role="region"
          aria-label="Konfirmasi aturan exclusion"
        >
          <p className="text-sm text-[#92400E]">
            <strong>Perhatian Aturan Exclusion:</strong> Cakupan pengecualian (Semua Kategori atau
            Kategori Tertentu) belum dikonfirmasi oleh evaluator.
          </p>
          <Link href="/exclusions" className="btn-secondary btn-sm shrink-0">
            Konfirmasi Cakupan Sekarang
          </Link>
        </div>
      ) : null}

      <section className="panel overflow-hidden" aria-label="Ringkasan Metrik Evaluasi">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 divide-y sm:divide-y-0 sm:divide-x divide-border-subtle">
          <div className="p-4">
            <p className="text-xs font-medium text-ink-secondary">Member Diproses</p>
            <p className="mt-1 font-display font-bold text-xl tabular-nums text-ink-primary">
              {kpis.members_processed}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-ink-secondary">Department</p>
            <p className="mt-1 font-display font-bold text-xl tabular-nums text-ink-primary">
              {kpis.departments_processed}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-ink-secondary">Functional</p>
            <p className="mt-1 font-display font-bold text-xl tabular-nums text-ink-primary">
              {kpis.functionals_processed}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-ink-secondary">File Diunggah</p>
            <p className="mt-1 font-display font-bold text-xl tabular-nums text-ink-primary">
              {kpis.confirmed_reports} / 3
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-ink-secondary">Kategori R&amp;R</p>
            <p className="mt-1 font-display font-bold text-xl tabular-nums text-ink-primary">
              {kpis.total_categories}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-ink-secondary">Kandidat Eligible</p>
            <p className="mt-1 font-display font-bold text-xl tabular-nums text-ink-primary">
              {kpis.eligible_candidates}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-ink-secondary">Exclusion Aktif</p>
            <p className="mt-1 font-display font-bold text-xl tabular-nums text-ink-primary">
              {kpis.excluded_members}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-ink-secondary">Tahap Saat Ini</p>
            <p className="mt-1 font-display font-bold text-sm text-ink-primary">
              Step {currentStep} / {pipelineSteps.length || 11}
            </p>
          </div>
        </div>
      </section>

      <section className="panel p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-ink-primary">
            Alur Proses Evaluasi Quarterly R&amp;R
          </h2>
          <span className="text-xs text-ink-secondary">
            Step {currentStep} dari {pipelineSteps.length || 11}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {pipelineSteps.map((st) => {
            const done = st.step < currentStep;
            const active = st.step === currentStep;
            const cls = active
              ? "border-accent bg-[#EFF6FF] text-[#1E40AF]"
              : done
                ? "border-[#A7F3D0] bg-[#ECFDF3] text-[#065F46]"
                : "border-border-subtle bg-canvas text-ink-secondary";
            return (
              <div key={st.key} className={`border rounded px-2.5 py-2 text-xs ${cls}`}>
                <span className="font-mono font-semibold">
                  {st.step < 10 ? `0${st.step}` : st.step}
                </span>
                <p className="font-medium mt-0.5 leading-snug">{st.label}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel overflow-hidden">
        <div className="px-5 py-4 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-ink-primary">
              Kesiapan 7 Kategori Quarterly R&amp;R
            </h2>
            <p className="text-xs text-ink-secondary">
              Status konfigurasi formula, kandidat eligible, dan skor tertinggi sementara per kategori.
            </p>
          </div>
          <Link href="/ranking" className="btn-secondary btn-sm">
            Lihat Ranking Lengkap
          </Link>
        </div>
        <div className="table-scroll">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-well text-xs font-semibold text-ink-secondary uppercase">
              <tr>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3">Grup</th>
                <th className="px-4 py-3">Entitas</th>
                <th className="px-4 py-3">Konfigurasi</th>
                <th className="px-4 py-3 text-right">Kandidat</th>
                <th className="px-4 py-3 text-right">Eligible</th>
                <th className="px-4 py-3 text-right">Excluded</th>
                <th className="px-4 py-3">Highest (Eligible)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {dash.category_readiness.map((c) => (
                <tr key={c.category_code} className="hover:bg-canvas">
                  <td className="px-4 py-3 font-semibold text-ink-primary">{c.category_name}</td>
                  <td className="px-4 py-3 text-xs text-ink-secondary">{c.group_name}</td>
                  <td className="px-4 py-3">
                    <Badge variant="neutral">{c.entity_scope.toUpperCase()}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    {c.required_unconfigured > 0 ? (
                      <Badge variant="amber">{c.required_unconfigured} NEEDS CONFIG</Badge>
                    ) : (
                      <Badge variant="green">SIAP</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{c.total_candidates}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{c.eligible_candidates}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{c.excluded_candidates}</td>
                  <td className="px-4 py-3 text-xs font-medium text-ink-primary">
                    <span className="mr-2">{c.highest_eligible_display || "-"}</span>
                    {c.has_ties ? <Badge variant="amber">TIE</Badge> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {analytics ? (
        <section className="panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base text-ink-primary">
                Analitik Performa &amp; Distribusi Skor
              </h2>
              <p className="text-xs text-ink-secondary">
                Pilih kategori untuk membandingkan ranking, distribusi skor, serta tren lintas quarter.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="analytics-category-select"
                className="text-xs font-semibold text-ink-secondary"
              >
                Kategori Analitik:
              </label>
              <select
                id="analytics-category-select"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-md border border-border-control bg-white text-sm"
              >
                {(health?.categories || []).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.entityScope})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <AnalyticsCharts data={analytics} />
        </section>
      ) : null}
    </div>
  );
}

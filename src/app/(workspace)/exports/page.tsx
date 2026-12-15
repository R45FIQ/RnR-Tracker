"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useEvaluationContext } from "@/components/layout/EvaluationContext";
import { IndicatorTotalsPanel } from "@/components/reports/IndicatorTotalsPanel";
import {
  apiJson,
  Badge,
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  StatusBadge,
} from "@/components/ui/Primitives";
import type {
  CategoryCalculationOutput,
  IndicatorTotalsReport,
  NominationRecord,
} from "@/types/rnr";

interface ExportPreviewPayload {
  readiness: {
    has_calculated_scores: boolean;
    required_unconfigured_count: number;
    exclusion_policy_confirmed: boolean;
    exclusion_mode: string;
    unresolved_ties: string[];
    nominations_count: number;
  };
  rankings: { categories: CategoryCalculationOutput[] };
  nominations: NominationRecord[];
  indicatorReport?: IndicatorTotalsReport;
}

export default function ExportsPage() {
  const { activeEvaluationId } = useEvaluationContext();
  const [preview, setPreview] = useState<ExportPreviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!activeEvaluationId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiJson<ExportPreviewPayload>(
        `/api/evaluations/${activeEvaluationId}/export/preview`
      );
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat preview ekspor.");
    } finally {
      setLoading(false);
    }
  }, [activeEvaluationId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!activeEvaluationId) {
    return (
      <div className="space-y-6">
        <h1 className="font-display font-bold text-2xl text-ink-primary">Export Reports</h1>
        <EmptyPanel
          title="Belum ada evaluasi aktif"
          reason="Pilih atau buat evaluasi quarterly terlebih dahulu untuk melihat preview laporan dan mengekspor Excel/PDF."
        />
      </div>
    );
  }

  if (loading) return <LoadingPanel label="Menyiapkan preview laporan Quarterly R&R..." />;
  if (error || !preview) {
    return (
      <ErrorPanel
        title="Gagal memuat Export Reports"
        message={error || "Data ekspor tidak tersedia."}
        onRetry={loadData}
      />
    );
  }

  const r = preview.readiness;
  const categories = preview.rankings.categories || [];
  const nominations = preview.nominations || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl text-ink-primary">Export Reports</h1>
          <p className="text-sm text-ink-secondary">
            Preview struktur output Quarterly R&amp;R Tracker sebelum mengunduh workbook Excel
            (.xlsx) dan Executive Summary PDF.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/evaluations/${activeEvaluationId}/export/excel`}
            className="btn-primary"
            download
          >
            Download Excel (.xlsx)
          </a>
          <a
            href={`/api/evaluations/${activeEvaluationId}/export/pdf`}
            className="btn-secondary"
            download
          >
            Download Ringkasan PDF
          </a>
        </div>
      </div>

      <section className="panel p-5 space-y-3">
        <h2 className="font-display font-bold text-base text-ink-primary">
          Checklist Kesiapan Ekspor
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="border border-border-subtle rounded p-3">
            <p className="text-ink-secondary">Skor Kalkulasi Tersimpan</p>
            <p className="mt-1 font-bold">
              {r.has_calculated_scores ? (
                <Badge variant="green">TERSEDIA</Badge>
              ) : (
                <Badge variant="amber">BELUM DIHITUNG</Badge>
              )}
            </p>
          </div>
          <div className="border border-border-subtle rounded p-3">
            <p className="text-ink-secondary">Indikator Wajib Unconfigured</p>
            <p className="mt-1 font-bold">
              {r.required_unconfigured_count === 0 ? (
                <Badge variant="green">0 BLOCKER</Badge>
              ) : (
                <Badge variant="red">{r.required_unconfigured_count} NEEDS CONFIG</Badge>
              )}
            </p>
          </div>
          <div className="border border-border-subtle rounded p-3">
            <p className="text-ink-secondary">Kebijakan Exclusion</p>
            <p className="mt-1 font-bold">
              {r.exclusion_policy_confirmed ? (
                <Badge variant="green">{r.exclusion_mode}</Badge>
              ) : (
                <Badge variant="amber">UNCONFIRMED</Badge>
              )}
            </p>
          </div>
          <div className="border border-border-subtle rounded p-3">
            <p className="text-ink-secondary">Skor Seri (TIE) Belum Diputuskan</p>
            <p className="mt-1 font-bold">
              {r.unresolved_ties.length === 0 ? (
                <Badge variant="green">TIDAK ADA</Badge>
              ) : (
                <Badge variant="amber">{r.unresolved_ties.length} KATEGORI</Badge>
              )}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="panel overflow-hidden">
          <div className="px-5 py-3 bg-navy text-white font-display font-bold text-sm">
            Preview: Highest &amp; All Scores (Sheet 1)
          </div>
          <div className="divide-y divide-border-subtle">
            {categories.map((c) => (
              <div key={c.categoryCode} className="px-5 py-3 text-xs space-y-1">
                <p className="font-bold text-ink-primary">
                  {c.categoryName} ({c.rows.length} entitas)
                </p>
                <p className="text-ink-secondary">
                  Highest Eligible:{" "}
                  <strong className="text-ink-primary">
                    {c.summary.highestEligibleDisplay || "-"}
                  </strong>
                </p>
                <p className="text-ink-secondary">
                  All Scores: {c.summary.highestAllDisplay || "-"}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="panel overflow-hidden">
          <div className="px-5 py-3 bg-steel text-white font-display font-bold text-sm">
            Preview: Daftar Nominasi Final ({nominations.length})
          </div>
          {nominations.length === 0 ? (
            <p className="p-5 text-xs text-ink-secondary">Belum ada nominasi tercatat.</p>
          ) : (
            <div className="table-scroll">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-well text-ink-secondary uppercase">
                  <tr>
                    <th className="px-3 py-2">Kategori</th>
                    <th className="px-3 py-2">Kandidat</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {nominations.map((n) => (
                    <tr key={n.id}>
                      <td className="px-3 py-2 font-semibold">{n.category_name}</td>
                      <td className="px-3 py-2">{n.candidate_name}</td>
                      <td className="px-3 py-2">
                        <StatusBadge status={n.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <IndicatorTotalsPanel
        report={preview.indicatorReport}
        title="Preview: Laporan Total Nilai per Indikator & Jumlah Bulan (Sheet 5)"
        subtitle="Ringkasan total akumulasi dan jumlah bulan tercatat untuk setiap indikator yang ikut diekspor ke Excel (Sheet 5) dan PDF."
      />
    </div>
  );
}

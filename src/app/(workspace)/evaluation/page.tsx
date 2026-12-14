"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useEvaluationContext } from "@/components/layout/EvaluationContext";
import {
  apiJson,
  Badge,
  EmptyPanel,
  ErrorPanel,
  fmtScore,
  LoadingPanel,
  Modal,
  StatusBadge,
} from "@/components/ui/Primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  CategoryCalculationOutput,
  CellTrace,
  IndicatorMappingRecord,
  MatchingDiagnostics,
  ParsedSpreadsheetPayload,
  QuarterMonthSlot,
  ValidationResult,
} from "@/types/rnr";

interface EvaluationDetail {
  evaluation: {
    id: string;
    title: string;
    term_year: number;
    quarter: string;
    period_label: string;
    status: string;
    is_demo: boolean;
    month_slots: QuarterMonthSlot[];
  };
  reports: Array<{
    id: string;
    month_slot: number;
    month_name: string;
    calendar_year: number;
    original_filename: string;
    file_format: string;
    validation_status: string;
    validation_summary: ValidationResult;
    parsed_payload: ParsedSpreadsheetPayload;
    is_confirmed: boolean;
  }>;
  mappings: IndicatorMappingRecord[];
}

export default function EvaluationPage() {
  const { activeEvaluationId, showToast, setCreateModalOpen } = useEvaluationContext();
  const [activeTab, setActiveTab] = useState<"upload" | "matching" | "mapping" | "calculate">(
    "upload"
  );
  const [detail, setDetail] = useState<EvaluationDetail | null>(null);
  const [matching, setMatching] = useState<MatchingDiagnostics | null>(null);
  const [availMonthly, setAvailMonthly] = useState<
    Array<{ entity_type: string; monthly_category: string; indicator_name: string }>
  >([]);
  const [mappingDrafts, setMappingDrafts] = useState<IndicatorMappingRecord[]>([]);
  const [manualCount, setManualCount] = useState(0);
  const [calcPreview, setCalcPreview] = useState<{
    canCommit: boolean;
    blockingIndicators: Array<{ quarterlyCategoryName: string; quarterlyIndicator: string }>;
    categories: CategoryCalculationOutput[];
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [matchFilter, setMatchFilter] = useState<"all" | "partial" | "new" | "matched3">("all");

  // Modals state
  const [previewModalRep, setPreviewModalRep] = useState<EvaluationDetail["reports"][0] | null>(
    null
  );
  const [fixModal, setFixModal] = useState<{
    reportId: string;
    blockIndex: number;
    rowIndex: number;
    cellIndex: number;
    entityName: string;
    indicatorName: string;
    rawValue: string;
  } | null>(null);
  const [fixNewValue, setFixNewValue] = useState("");
  const [traceModal, setTraceModal] = useState<{
    entityName: string;
    indicator: string;
    trace: CellTrace;
  } | null>(null);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualCatalog, setManualCatalog] = useState<{
    members: Array<{ id: string; full_name: string }>;
    departments: Array<{ id: string; name: string }>;
    functionals: Array<{ id: string; name: string }>;
  }>({ members: [], departments: [], functionals: [] });
  const [manualForm, setManualForm] = useState({
    mappingKey: "",
    entityId: "",
    value: "",
    notes: "",
  });

  const loadEvaluation = useCallback(async () => {
    if (!activeEvaluationId) {
      setDetail(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [det, mapRes, manRes] = await Promise.all([
        apiJson<EvaluationDetail>(`/api/evaluations/${activeEvaluationId}`),
        apiJson<{
          mappings: IndicatorMappingRecord[];
          available_monthly_indicators: Array<{
            entity_type: string;
            monthly_category: string;
            indicator_name: string;
          }>;
        }>(`/api/evaluations/${activeEvaluationId}/mappings`),
        apiJson<{ manual_scores: unknown[] }>(`/api/evaluations/${activeEvaluationId}/manual-scores`),
      ]);
      setDetail(det);
      setMappingDrafts(mapRes.mappings || []);
      setAvailMonthly(mapRes.available_monthly_indicators || []);
      setManualCount((manRes.manual_scores || []).length);

      if (activeTab === "matching") {
        const m = await apiJson<MatchingDiagnostics>(
          `/api/evaluations/${activeEvaluationId}/matching`
        );
        setMatching(m);
      } else if (activeTab === "calculate") {
        const c = await apiJson<NonNullable<typeof calcPreview>>(
          `/api/evaluations/${activeEvaluationId}/calculate/preview`,
          { method: "POST", body: "{}" }
        );
        setCalcPreview(c);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat evaluasi.");
    } finally {
      setLoading(false);
    }
  }, [activeEvaluationId, activeTab]);

  useEffect(() => {
    loadEvaluation();
  }, [loadEvaluation]);

  const handleDirectUpload = async (
    e: React.FormEvent<HTMLFormElement>,
    slot: number
  ) => {
    e.preventDefault();
    if (!activeEvaluationId) return;
    const form = e.currentTarget;
    const fileInput = form.elements.namedItem("file") as HTMLInputElement;
    const scopeSelect = form.elements.namedItem("report_scope") as HTMLSelectElement;
    const file = fileInput?.files?.[0];
    if (!file) {
      showToast("Pilih file .xlsx, .xls, atau .csv terlebih dahulu.", "amber");
      return;
    }

    setUploadingSlot(slot);
    try {
      // Step 1: Request signed direct-to-Supabase Storage upload URL
      const { storagePath, token } = await apiJson<{
        bucket: string;
        storagePath: string;
        signedUrl: string;
        token: string;
      }>(`/api/evaluations/${activeEvaluationId}/reports/upload-url`, {
        method: "POST",
        body: JSON.stringify({ filename: file.name, month_slot: slot }),
      });

      // Step 2: Upload file directly from browser to private Supabase Storage
      const supabase = createSupabaseBrowserClient();
      const { error: upErr } = await supabase.storage
        .from("rnr-uploads")
        .uploadToSignedUrl(storagePath, token, file);
      if (upErr) throw new Error(upErr.message);

      // Step 3: Trigger serverless parser & validator on the stored object
      const res = await apiJson<{ validation: ValidationResult }>(
        `/api/evaluations/${activeEvaluationId}/reports/process`,
        {
          method: "POST",
          body: JSON.stringify({
            month_slot: slot,
            report_scope: scopeSelect?.value || "AUTO",
            original_filename: file.name,
            storage_path: storagePath,
            file_size_bytes: file.size,
          }),
        }
      );

      showToast(
        `File berhasil dibaca (${res.validation.stats.totalRows} baris). Critical: ${res.validation.criticalCount}, Warning: ${res.validation.warningCount}.`,
        res.validation.criticalCount > 0 ? "amber" : "green"
      );
      form.reset();
      await loadEvaluation();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Upload gagal.", "red");
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleConfirmReport = async (reportId: string) => {
    if (!activeEvaluationId) return;
    try {
      const res = await apiJson<{ cells_inserted: number }>(
        `/api/evaluations/${activeEvaluationId}/reports/${reportId}/confirm`,
        { method: "POST", body: "{}" }
      );
      showToast(
        `Berhasil menyimpan ${res.cells_inserted} sel indikator ke PostgreSQL dan menjalankan matching.`,
        "green"
      );
      await loadEvaluation();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Konfirmasi gagal.", "red");
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!activeEvaluationId) return;
    try {
      await apiJson(`/api/evaluations/${activeEvaluationId}/reports/${reportId}`, {
        method: "DELETE",
      });
      showToast("Laporan dihapus.", "blue");
      await loadEvaluation();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus laporan.", "red");
    }
  };

  const handleFixCellSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvaluationId || !fixModal) return;
    try {
      await apiJson(
        `/api/evaluations/${activeEvaluationId}/reports/${fixModal.reportId}/fix-cell`,
        {
          method: "POST",
          body: JSON.stringify({
            block_index: fixModal.blockIndex,
            row_index: fixModal.rowIndex,
            cell_index: fixModal.cellIndex,
            new_value: fixNewValue,
          }),
        }
      );
      setFixModal(null);
      setFixNewValue("");
      showToast("Nilai sel diperbarui dan divalidasi ulang.", "green");
      await loadEvaluation();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal memperbaiki sel.", "red");
    }
  };

  const handleSaveMappings = async () => {
    if (!activeEvaluationId) return;
    try {
      await apiJson(`/api/evaluations/${activeEvaluationId}/mappings`, {
        method: "PUT",
        body: JSON.stringify({ mappings: mappingDrafts }),
      });
      showToast("Konfigurasi mapping & formula berhasil disimpan.", "green");
      await loadEvaluation();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan mapping.", "red");
    }
  };

  const handleCommitCalculation = async () => {
    if (!activeEvaluationId) return;
    try {
      await apiJson(`/api/evaluations/${activeEvaluationId}/calculate/commit`, {
        method: "POST",
        body: "{}",
      });
      showToast("Hasil kalkulasi dan ranking berhasil disimpan ke PostgreSQL.", "green");
      await loadEvaluation();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Kalkulasi final gagal.", "red");
    }
  };

  const openManualScoreModal = async () => {
    const [mRes, dRes, fRes] = await Promise.all([
      apiJson<{ members: Array<{ id: string; full_name: string }> }>("/api/members"),
      apiJson<{ departments: Array<{ id: string; name: string }> }>("/api/departments"),
      apiJson<{ functionals: Array<{ id: string; name: string }> }>("/api/functionals"),
    ]);
    const manualMaps = mappingDrafts.filter(
      (m) => m.formula === "MANUAL" || m.source_type === "MANUAL"
    );
    const list = manualMaps.length > 0 ? manualMaps : mappingDrafts;
    const first = list[0];
    const firstKey = first
      ? `${first.quarterly_category_code}|||${first.quarterly_indicator}|||${first.entity_scope}`
      : "";
    setManualCatalog({
      members: mRes.members || [],
      departments: dRes.departments || [],
      functionals: fRes.functionals || [],
    });
    const defaultEnt =
      first?.entity_scope === "department"
        ? dRes.departments?.[0]?.id || ""
        : first?.entity_scope === "functional"
          ? fRes.functionals?.[0]?.id || ""
          : mRes.members?.[0]?.id || "";
    setManualForm({ mappingKey: firstKey, entityId: defaultEnt, value: "", notes: "" });
    setManualModalOpen(true);
  };

  if (!activeEvaluationId) {
    return (
      <div className="space-y-6">
        <h1 className="font-display font-bold text-2xl text-ink-primary">Quarterly Evaluation</h1>
        <EmptyPanel
          title="Belum ada evaluasi aktif"
          reason="Buat evaluasi Quarterly R&R terlebih dahulu untuk menentukan tahun term, quarter, dan mengunggah tiga file Monthly R&R Tracker."
          actions={
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="btn-primary"
            >
              + Buat Evaluasi Baru
            </button>
          }
        />
      </div>
    );
  }

  if (loading) return <LoadingPanel label="Memuat workspace evaluasi quarterly..." />;
  if (error || !detail) {
    return (
      <ErrorPanel
        title="Gagal memuat evaluasi"
        message={error || "Data evaluasi tidak tersedia."}
        onRetry={loadEvaluation}
      />
    );
  }

  const ev = detail.evaluation;
  const reports = detail.reports || [];
  const availPairs = availMonthly.map((a) => `${a.monthly_category}|||${a.indicator_name}`);

  const groupedMappings = mappingDrafts.reduce<Record<string, IndicatorMappingRecord[]>>(
    (acc, m) => {
      if (!acc[m.quarterly_category_code]) acc[m.quarterly_category_code] = [];
      acc[m.quarterly_category_code].push(m);
      return acc;
    },
    {}
  );

  const manualModalScope = manualForm.mappingKey.split("|||")[2] || "individual";
  const manualEntityOptions =
    manualModalScope === "department"
      ? manualCatalog.departments.map((d) => ({ id: d.id, name: d.name }))
      : manualModalScope === "functional"
        ? manualCatalog.functionals.map((f) => ({ id: f.id, name: f.name }))
        : manualCatalog.members.map((m) => ({ id: m.id, name: m.full_name }));

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display font-bold text-2xl text-ink-primary">{ev.title}</h1>
          <StatusBadge status={ev.status} />
          {ev.is_demo ? <Badge variant="amber">[DEMO]</Badge> : null}
        </div>
        <p className="text-sm text-ink-secondary">
          Periode: {ev.period_label} | Quarter {ev.quarter} Term {ev.term_year}
        </p>
      </div>

      {/* ARIA Tablist */}
      <div
        role="tablist"
        aria-label="Tahapan Evaluasi Quarterly"
        className="flex flex-wrap gap-2 border-b border-border-subtle pb-3"
      >
        {(
          [
            { id: "upload", label: "1. Upload & Validasi" },
            { id: "matching", label: "2. Member & Dept Matching" },
            { id: "mapping", label: "3. Mapping Formula & Input Manual" },
            { id: "calculate", label: "4. Kalkulasi & Audit Trace" },
          ] as const
        ).map((t) => {
          const selected = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[44px] px-4 py-2 rounded-md text-sm font-semibold border ${
                selected
                  ? "bg-navy text-white border-navy"
                  : "bg-white text-ink-primary border-border-subtle hover:bg-well"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: UPLOAD & VALIDATION */}
      {activeTab === "upload" ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {ev.month_slots.map((slot) => {
              const slotReports = reports.filter((r) => r.month_slot === slot.slot);
              const isConfirmed = slotReports.some((r) => r.is_confirmed);
              return (
                <form
                  key={slot.slot}
                  onSubmit={(e) => handleDirectUpload(e, slot.slot)}
                  className="panel p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase text-ink-secondary">
                        Bulan {slot.slot}
                      </p>
                      <h2 className="font-display font-bold text-base text-ink-primary">
                        {slot.label}
                      </h2>
                    </div>
                    {isConfirmed ? (
                      <Badge variant="green">TERKONFIRMASI</Badge>
                    ) : slotReports.length > 0 ? (
                      <Badge variant="amber">MENUNGGU KONFIRMASI</Badge>
                    ) : (
                      <Badge variant="neutral">BELUM DIUNGGAH</Badge>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor={`scope-slot-${slot.slot}`}
                      className="block text-xs font-semibold text-ink-secondary mb-1"
                    >
                      Cakupan File
                    </label>
                    <select
                      id={`scope-slot-${slot.slot}`}
                      name="report_scope"
                      className="input-control min-h-[40px] py-1.5"
                    >
                      <option value="AUTO">Deteksi Otomatis (Individual / Dept / Functional)</option>
                      <option value="individual">Individual Monthly R&amp;R</option>
                      <option value="department">Department Data</option>
                      <option value="functional">Functional Data</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor={`file-slot-${slot.slot}`}
                      className="block text-xs font-semibold text-ink-secondary mb-1"
                    >
                      File Tracker (.xlsx, .xls, .csv)
                    </label>
                    <input
                      id={`file-slot-${slot.slot}`}
                      name="file"
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      required
                      className="block w-full text-xs text-ink-secondary file:mr-3 file:py-2 file:px-3 file:rounded-md file:border file:border-border-control file:text-xs file:font-semibold file:bg-well file:text-ink-primary"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={uploadingSlot === slot.slot}
                    className="btn-primary w-full"
                  >
                    {uploadingSlot === slot.slot
                      ? "Mengunggah ke Supabase Storage..."
                      : `Unggah & Validasi Bulan ${slot.slot}`}
                  </button>
                </form>
              );
            })}
          </div>

          <section className="space-y-4">
            <h2 className="font-display font-bold text-lg text-ink-primary">
              Daftar File Diunggah &amp; Hasil Validasi
            </h2>
            {reports.length === 0 ? (
              <EmptyPanel
                title="Belum ada file Monthly R&R yang diunggah"
                reason="Unggah file Monthly R&R untuk ketiga bulan pada form di atas. File disimpan aman di Supabase Storage privat, lalu sistem memvalidasi struktur tabel sebelum data masuk ke database."
              />
            ) : (
              reports.map((rep) => {
                const val = rep.validation_summary;
                const issues = val?.issues || [];
                const blocks = rep.parsed_payload?.blocks || [];
                return (
                  <article key={rep.id} className="panel p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display font-bold text-base text-ink-primary">
                            {rep.original_filename}
                          </h3>
                          <StatusBadge status={rep.validation_status} />
                          {rep.is_confirmed ? (
                            <Badge variant="green">TERSIMPAN KE POSTGRESQL</Badge>
                          ) : (
                            <Badge variant="blue">PREVIEW STAGED</Badge>
                          )}
                        </div>
                        <p className="text-xs text-ink-secondary mt-1">
                          Slot: Bulan {rep.month_slot} ({rep.month_name} {rep.calendar_year}) |
                          Format: {rep.file_format} | Blok: {blocks.length} | Baris:{" "}
                          {val?.stats?.totalRows || 0} | Kosong: {val?.stats?.emptyCells || 0} |
                          Nilai 0 Eksplisit: {val?.stats?.zeroCells || 0}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {!rep.is_confirmed ? (
                          <button
                            type="button"
                            disabled={!val?.canConfirm}
                            onClick={() => handleConfirmReport(rep.id)}
                            className="btn-primary btn-sm"
                          >
                            Konfirmasi &amp; Simpan Skor
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setPreviewModalRep(rep)}
                          className="btn-secondary btn-sm"
                        >
                          Lihat Preview Data
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteReport(rep.id)}
                          className="btn-danger btn-sm"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>

                    {issues.length > 0 ? (
                      <div className="space-y-2">
                        {issues.map((iss, iIdx) => {
                          const d = iss.details || {};
                          const canFix = iss.code === "INVALID_VALUE_FORMAT" && !rep.is_confirmed;
                          const boxCls =
                            iss.severity === "CRITICAL"
                              ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                              : iss.severity === "WARNING"
                                ? "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
                                : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]";
                          return (
                            <div
                              key={iIdx}
                              className={`border rounded-md px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${boxCls}`}
                            >
                              <span>
                                <strong>[{iss.severity}]</strong> {iss.message}
                              </span>
                              {canFix ? (
                                <button
                                  type="button"
                                  className="btn-secondary btn-sm"
                                  onClick={() => {
                                    setFixNewValue("");
                                    setFixModal({
                                      reportId: rep.id,
                                      blockIndex: Number(d.blockIndex || 0),
                                      rowIndex: Number(d.rowIndex || 0),
                                      cellIndex: Number(d.cellIndex || 0),
                                      entityName: String(d.entityName || ""),
                                      indicatorName: String(d.indicatorName || ""),
                                      rawValue: String(d.rawValue || ""),
                                    });
                                  }}
                                >
                                  Perbaiki Nilai
                                </button>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </article>
                );
              })
            )}
          </section>
        </div>
      ) : null}

      {/* TAB 2: MATCHING */}
      {activeTab === "matching" && matching ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="panel p-4">
              <p className="text-xs text-ink-secondary">Total Entitas</p>
              <p className="font-display font-bold text-xl tabular-nums">
                {matching.summary.totalEntities}
              </p>
            </div>
            <div className="panel p-4">
              <p className="text-xs text-ink-secondary">Cocok 3 Bulan</p>
              <p className="font-display font-bold text-xl tabular-nums text-[#065F46]">
                {matching.summary.matchedAllThreeCount}
              </p>
            </div>
            <div className="panel p-4">
              <p className="text-xs text-ink-secondary">Parsial (1-2 Bulan)</p>
              <p className="font-display font-bold text-xl tabular-nums text-[#92400E]">
                {matching.summary.partialPresenceCount}
              </p>
            </div>
            <div className="panel p-4">
              <p className="text-xs text-ink-secondary">Member Baru</p>
              <p className="font-display font-bold text-xl tabular-nums text-[#1E40AF]">
                {matching.summary.newMembersCount}
              </p>
            </div>
            <div className="panel p-4">
              <p className="text-xs text-ink-secondary">Kandidat Ambigu</p>
              <p className="font-display font-bold text-xl tabular-nums text-[#991B1B]">
                {matching.summary.ambiguousCount}
              </p>
            </div>
            <div className="panel p-4">
              <p className="text-xs text-ink-secondary">Dept / Functional</p>
              <p className="font-display font-bold text-xl tabular-nums">
                {matching.summary.departmentCount} / {matching.summary.functionalCount}
              </p>
            </div>
          </div>

          <section className="panel p-5 space-y-3">
            <div>
              <h2 className="font-display font-bold text-base text-ink-primary">
                Kandidat Nama Ambigu (Manual Matching)
              </h2>
              <p className="text-xs text-ink-secondary">
                Sistem tidak pernah menggabungkan dua nama secara otomatis hanya karena kemiripan.
              </p>
            </div>
            {matching.ambiguousCandidates.length === 0 ? (
              <p className="text-sm text-ink-secondary">
                Tidak ada nama ambigu yang belum diselesaikan.
              </p>
            ) : (
              matching.ambiguousCandidates.map((pair, idx) => (
                <div
                  key={idx}
                  className="border border-border-subtle rounded-md p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-canvas"
                >
                  <div className="text-sm space-y-1">
                    <p>
                      <strong>{pair.entityA.name}</strong> (Bulan{" "}
                      {pair.entityA.slotsPresent.join(", ")}) vs{" "}
                      <strong>{pair.entityB.name}</strong> (Bulan{" "}
                      {pair.entityB.slotsPresent.join(", ")})
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {pair.reason} | Kemiripan: {(pair.similarity * 100).toFixed(0)}%
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      onClick={async () => {
                        await apiJson(`/api/evaluations/${ev.id}/matching/merge`, {
                          method: "POST",
                          body: JSON.stringify({
                            keep_member_id: pair.entityB.id,
                            merge_member_id: pair.entityA.id,
                          }),
                        });
                        showToast("Member digabungkan sebagai alias.", "green");
                        await loadEvaluation();
                      }}
                    >
                      Gabungkan ke &quot;{pair.entityB.name}&quot;
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={async () => {
                        await apiJson(`/api/evaluations/${ev.id}/matching/merge`, {
                          method: "POST",
                          body: JSON.stringify({
                            keep_member_id: pair.entityA.id,
                            merge_member_id: pair.entityB.id,
                          }),
                        });
                        showToast("Member digabungkan sebagai alias.", "green");
                        await loadEvaluation();
                      }}
                    >
                      Gabungkan ke &quot;{pair.entityA.name}&quot;
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={async () => {
                        await apiJson(`/api/evaluations/${ev.id}/matching/distinct`, {
                          method: "POST",
                          body: JSON.stringify({
                            member_id_a: pair.entityA.id,
                            member_id_b: pair.entityB.id,
                          }),
                        });
                        showToast("Pasangan ditandai sebagai dua orang berbeda.", "blue");
                        await loadEvaluation();
                      }}
                    >
                      Tandai 2 Orang Berbeda
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>

          <section className="panel overflow-hidden">
            <div className="px-5 py-4 border-b border-border-subtle flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display font-bold text-base text-ink-primary">
                Daftar Kecocokan Entitas Antarbulan
              </h2>
              <select
                aria-label="Filter kehadiran entitas"
                value={matchFilter}
                onChange={(e) => setMatchFilter(e.target.value as typeof matchFilter)}
                className="min-h-[38px] px-3 py-1 rounded border border-border-control text-sm bg-white"
              >
                <option value="all">Semua Entitas</option>
                <option value="partial">Parsial / Hilang di Bulan Tertentu</option>
                <option value="new">Member Baru (Tidak Ada di Bulan 1)</option>
                <option value="matched3">Lengkap 3 Bulan</option>
              </select>
            </div>
            <div className="table-scroll">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="bg-well text-xs font-semibold text-ink-secondary uppercase">
                  <tr>
                    <th className="px-4 py-3">Nama</th>
                    <th className="px-4 py-3">Tipe</th>
                    <th className="px-4 py-3">Cohort / Role</th>
                    <th className="px-4 py-3">Hadir di Bulan</th>
                    <th className="px-4 py-3">Tidak Tercatat di Bulan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {(matchFilter === "matched3"
                    ? matching.matchedAllThree
                    : matchFilter === "partial"
                      ? matching.missingInMonths
                      : matchFilter === "new"
                        ? matching.newMembers
                        : [...matching.matchedAllThree, ...matching.partialPresence]
                  ).map((ent) => (
                    <tr key={`${ent.entityType}:${ent.entityId}`} className="hover:bg-canvas">
                      <td className="px-4 py-2.5 font-semibold text-ink-primary">{ent.name}</td>
                      <td className="px-4 py-2.5">
                        <Badge variant="neutral">{ent.entityType.toUpperCase()}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-xs">{ent.roleGroup || "-"}</td>
                      <td className="px-4 py-2.5 text-xs tabular-nums">
                        {ent.slotsPresent.map((s) => `Bulan ${s}`).join(", ")}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {ent.missingSlots.length > 0 ? (
                          <Badge variant="amber">
                            {ent.missingSlots.map((s) => `Bulan ${s}`).join(", ")}
                          </Badge>
                        ) : (
                          <Badge variant="green">Lengkap</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 3: MAPPING & MANUAL SCORES */}
      {activeTab === "mapping" ? (
        <div className="space-y-6">
          <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base text-ink-primary">
                Konfigurasi Formula &amp; Mapping Indikator
              </h2>
              <p className="text-xs text-ink-secondary">
                Tentukan formula tiap indikator (SUM, AVERAGE, MAX, MIN, LATEST, atau MANUAL).
                Indikator wajib yang berstatus NEEDS_CONFIGURATION memblokir penyimpanan hasil final.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={openManualScoreModal} className="btn-secondary">
                Input Nilai Manual ({manualCount})
              </button>
              <button type="button" onClick={handleSaveMappings} className="btn-primary">
                Simpan Konfigurasi Mapping
              </button>
            </div>
          </div>

          {Object.entries(groupedMappings).map(([catCode, rows]) => (
            <section key={catCode} className="panel overflow-hidden">
              <div className="px-5 py-3 bg-navy text-white flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-sm">
                    {rows[0].quarterly_category_name}
                  </h3>
                  <span className="text-xs text-navy-muted">
                    ({rows[0].entity_scope.toUpperCase()} | Cohort: {rows[0].cohort_filter})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor={`cohort-${catCode}`} className="text-xs text-navy-muted">
                    Filter Cohort:
                  </label>
                  <select
                    id={`cohort-${catCode}`}
                    value={rows[0].cohort_filter}
                    onChange={(e) => {
                      const nextCohort = e.target.value;
                      setMappingDrafts((prev) =>
                        prev.map((m) =>
                          m.quarterly_category_code === catCode
                            ? { ...m, cohort_filter: nextCohort }
                            : m
                        )
                      );
                    }}
                    className="px-2 py-1 rounded text-xs bg-white text-ink-primary"
                  >
                    <option value="ALL">ALL</option>
                    <option value="VP_MB">VP &amp; MB</option>
                    <option value="GB">GB</option>
                    <option value="ALL_DEPARTMENTS">ALL DEPARTMENTS</option>
                    <option value="ALL_FUNCTIONALS">ALL FUNCTIONALS</option>
                  </select>
                </div>
              </div>
              <div className="table-scroll">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-well text-ink-secondary uppercase">
                    <tr>
                      <th className="px-3 py-2.5">Indikator Quarterly</th>
                      <th className="px-3 py-2.5">Wajib</th>
                      <th className="px-3 py-2.5">Tipe Sumber</th>
                      <th className="px-3 py-2.5">Sumber Monthly</th>
                      <th className="px-3 py-2.5">Formula</th>
                      <th className="px-3 py-2.5">Bobot</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {rows.map((m) => {
                      const curPair =
                        m.source_monthly_category && m.source_monthly_indicator
                          ? `${m.source_monthly_category}|||${m.source_monthly_indicator}`
                          : "";
                      const options = Array.from(
                        new Set([curPair, ...availPairs].filter(Boolean))
                      );
                      const updateRow = (patch: Partial<IndicatorMappingRecord>) => {
                        setMappingDrafts((prev) =>
                          prev.map((x) => (x.id === m.id ? { ...x, ...patch } : x))
                        );
                      };
                      return (
                        <tr key={m.id}>
                          <td className="px-3 py-2.5 font-semibold text-ink-primary">
                            {m.quarterly_indicator}
                            {m.notes ? (
                              <p className="text-[11px] font-normal text-ink-secondary mt-0.5">
                                {m.notes}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="checkbox"
                              checked={m.is_required}
                              onChange={(e) => updateRow({ is_required: e.target.checked })}
                              aria-label={`Wajib ${m.quarterly_indicator}`}
                              className="w-4 h-4"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              value={m.source_type}
                              onChange={(e) =>
                                updateRow({
                                  source_type: e.target.value as IndicatorMappingRecord["source_type"],
                                })
                              }
                              aria-label={`Tipe sumber ${m.quarterly_indicator}`}
                              className="min-h-[36px] px-2 py-1 border border-border-control rounded bg-white"
                            >
                              <option value="MONTHLY_INDICATOR">MONTHLY_INDICATOR</option>
                              <option value="MANUAL">MANUAL</option>
                              <option value="NOT_AVAILABLE">NOT_AVAILABLE</option>
                            </select>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              value={curPair}
                              onChange={(e) => {
                                const val = e.target.value;
                                const [c, ind] = val ? val.split("|||") : [null, null];
                                updateRow({
                                  source_monthly_category: c,
                                  source_monthly_indicator: ind,
                                });
                              }}
                              aria-label={`Sumber bulanan ${m.quarterly_indicator}`}
                              className="min-h-[36px] px-2 py-1 border border-border-control rounded bg-white max-w-[260px]"
                            >
                              <option value="">-- Pilih Indikator Bulanan --</option>
                              {options.map((p) => {
                                const [c, ind] = p.split("|||");
                                return (
                                  <option key={p} value={p}>
                                    {c} | {ind}
                                  </option>
                                );
                              })}
                            </select>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              value={m.formula}
                              onChange={(e) =>
                                updateRow({
                                  formula: e.target.value as IndicatorMappingRecord["formula"],
                                })
                              }
                              aria-label={`Formula ${m.quarterly_indicator}`}
                              className="min-h-[36px] px-2 py-1 border border-border-control rounded bg-white"
                            >
                              {["NEEDS_CONFIG", "SUM", "AVERAGE", "MAX", "MIN", "LATEST", "MANUAL"].map(
                                (f) => (
                                  <option key={f} value={f}>
                                    {f}
                                  </option>
                                )
                              )}
                            </select>
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              step="0.1"
                              value={m.weight}
                              onChange={(e) => updateRow({ weight: Number(e.target.value || 1) })}
                              aria-label={`Bobot ${m.quarterly_indicator}`}
                              className="min-h-[36px] w-16 px-2 py-1 border border-border-control rounded bg-white tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusBadge status={m.status} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      ) : null}

      {/* TAB 4: CALCULATION PREVIEW & AUDIT TRACE */}
      {activeTab === "calculate" && calcPreview ? (
        <div className="space-y-5">
          <div className="panel p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display font-bold text-base text-ink-primary">
                Preview Kalkulasi &amp; Penyimpanan Hasil Final
              </h2>
              <p className="text-xs text-ink-secondary">
                Klik angka indikator pada tabel untuk melihat sumber file dan nilai bulan 1, 2, 3.
              </p>
            </div>
            <button
              type="button"
              disabled={!calcPreview.canCommit}
              onClick={handleCommitCalculation}
              className="btn-primary"
            >
              Simpan Hasil Kalkulasi Final
            </button>
          </div>

          {calcPreview.blockingIndicators.length > 0 ? (
            <div className="border border-[#FECACA] bg-[#FEF2F2] rounded-lg p-4 space-y-2" role="alert">
              <p className="text-sm font-bold text-[#991B1B]">
                Penyimpanan final diblokir: {calcPreview.blockingIndicators.length} indikator wajib
                masih berstatus NEEDS_CONFIGURATION.
              </p>
              <ul className="list-disc pl-5 text-xs text-[#991B1B] space-y-0.5">
                {calcPreview.blockingIndicators.map((b, i) => (
                  <li key={i}>
                    {b.quarterlyCategoryName} -&gt; {b.quarterlyIndicator}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {calcPreview.categories.map((cat) => (
            <section key={cat.categoryCode} className="panel overflow-hidden">
              <div className="px-5 py-3 bg-well border-b border-border-subtle flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-sm text-ink-primary">
                    {cat.categoryName}
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    Scope: {cat.entityScope.toUpperCase()} | Cohort: {cat.cohortFilter} | Baris:{" "}
                    {cat.rows.length}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {cat.summary.hasTies ? <Badge variant="amber">TERDAPAT SKOR SERI (TIE)</Badge> : null}
                  <Badge variant="green">Eligible: {cat.summary.eligibleCandidates}</Badge>
                  {cat.summary.excludedCandidates > 0 ? (
                    <Badge variant="red">Excluded: {cat.summary.excludedCandidates}</Badge>
                  ) : null}
                </div>
              </div>
              {cat.rows.length === 0 ? (
                <p className="p-4 text-xs text-ink-secondary">
                  Belum ada entitas dengan data sumber untuk kategori ini.
                </p>
              ) : (
                <div className="table-scroll">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-canvas text-ink-secondary uppercase border-b border-border-subtle">
                      <tr>
                        <th className="px-3 py-2.5">Rank</th>
                        <th className="px-3 py-2.5">Nama</th>
                        {cat.indicators.map((ind) => (
                          <th key={ind} className="px-3 py-2.5 text-right">
                            {ind}
                          </th>
                        ))}
                        <th className="px-3 py-2.5 text-right">Result</th>
                        <th className="px-3 py-2.5">Eligibility</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {cat.rows.map((r) => (
                        <tr
                          key={r.entityId}
                          className={
                            r.eligibilityStatus === "EXCLUDED" ? "bg-[#FEF2F2]" : "hover:bg-canvas"
                          }
                        >
                          <td className="px-3 py-2 tabular-nums font-semibold">
                            {r.originalRank ?? "-"}{" "}
                            {r.isTie ? <Badge variant="amber">TIE</Badge> : null}
                          </td>
                          <td className="px-3 py-2 font-semibold text-ink-primary">
                            {r.entityName}
                          </td>
                          {cat.indicators.map((ind) => {
                            const cell = r.indicators[ind];
                            const valText =
                              cell && cell.calculatedValue !== null
                                ? fmtScore(cell.calculatedValue)
                                : cell?.valueStatus === "NEEDS_CONFIGURATION"
                                  ? "NEEDS CONFIG"
                                  : "(kosong)";
                            return (
                              <td key={ind} className="px-3 py-2 text-right tabular-nums">
                                {cell ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setTraceModal({
                                        entityName: r.entityName,
                                        indicator: ind,
                                        trace: cell.trace,
                                      })
                                    }
                                    className="underline decoration-dotted text-accent hover:text-ink-primary"
                                  >
                                    {valText}
                                  </button>
                                ) : (
                                  "-"
                                )}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-ink-primary">
                            {fmtScore(r.totalResult)}
                          </td>
                          <td className="px-3 py-2">
                            <StatusBadge status={r.eligibilityStatus} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      ) : null}

      {/* Modal: Preview Uploaded Data */}
      <Modal
        open={Boolean(previewModalRep)}
        title={`Preview Data: ${previewModalRep?.original_filename || ""}`}
        onClose={() => setPreviewModalRep(null)}
      >
        <div className="space-y-4">
          {(previewModalRep?.parsed_payload?.blocks || []).map((b) => (
            <div key={b.blockIndex} className="space-y-2">
              <h3 className="font-display font-bold text-sm text-ink-primary">
                {b.monthlyCategory} ({b.entityScope} | {b.rows.length} baris)
              </h3>
              <div className="table-scroll border border-border-subtle rounded">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-well">
                    <tr>
                      <th className="px-2 py-1.5">No</th>
                      <th className="px-2 py-1.5">Name</th>
                      {b.indicators.map((ind) => (
                        <th key={ind} className="px-2 py-1.5">
                          {ind}
                        </th>
                      ))}
                      <th className="px-2 py-1.5">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {b.rows.slice(0, 25).map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="px-2 py-1 tabular-nums">{r.rawNo}</td>
                        <td className="px-2 py-1 font-medium">{r.entityName}</td>
                        {r.cells.map((c, idx) => (
                          <td
                            key={idx}
                            className={`px-2 py-1 tabular-nums ${
                              c.valueStatus === "INVALID"
                                ? "bg-[#FEF2F2] text-[#991B1B] font-bold"
                                : c.valueStatus === "EMPTY"
                                  ? "text-ink-secondary"
                                  : ""
                            }`}
                          >
                            {c.valueStatus === "EMPTY" ? "(kosong)" : c.rawValue}
                          </td>
                        ))}
                        <td className="px-2 py-1 tabular-nums font-semibold">
                          {r.rawResultStr || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {b.rows.length > 25 ? (
                <p className="text-xs text-ink-secondary">
                  Menampilkan 25 dari {b.rows.length} baris.
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </Modal>

      {/* Modal: Inline Fix Cell */}
      <Modal
        open={Boolean(fixModal)}
        title="Perbaiki Nilai Sel Tidak Valid"
        onClose={() => setFixModal(null)}
      >
        {fixModal ? (
          <form onSubmit={handleFixCellSubmit} className="space-y-4">
            <p className="text-sm text-ink-secondary">
              Entitas: <strong className="text-ink-primary">{fixModal.entityName}</strong>
              <br />
              Indikator: <strong className="text-ink-primary">{fixModal.indicatorName}</strong>
              <br />
              Nilai saat ini:{" "}
              <code className="font-mono bg-well px-1.5 py-0.5 rounded">{fixModal.rawValue}</code>
            </p>
            <div>
              <label
                htmlFor="fix-new-value"
                className="block text-xs font-semibold text-ink-secondary mb-1"
              >
                Nilai Baru (angka atau kosongkan jika sel memang kosong)
              </label>
              <input
                id="fix-new-value"
                type="text"
                className="input-control"
                value={fixNewValue}
                onChange={(e) => setFixNewValue(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFixModal(null)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button type="submit" className="btn-primary">
                Simpan &amp; Validasi Ulang
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Modal: Manual Score Entry */}
      <Modal
        open={manualModalOpen}
        title="Input Skor Manual Indikator"
        onClose={() => setManualModalOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const [catCode, indName, scope] = manualForm.mappingKey.split("|||");
            await apiJson(`/api/evaluations/${ev.id}/manual-scores`, {
              method: "PUT",
              body: JSON.stringify({
                entries: [
                  {
                    quarterly_category_code: catCode,
                    quarterly_indicator: indName,
                    entity_type: scope,
                    entity_id: manualForm.entityId,
                    value: manualForm.value === "" ? null : Number(manualForm.value),
                    notes: manualForm.notes,
                  },
                ],
              }),
            });
            setManualModalOpen(false);
            showToast("Nilai manual indikator tersimpan.", "green");
            await loadEvaluation();
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="ms-mapping"
              className="block text-xs font-semibold text-ink-secondary mb-1"
            >
              Kategori &amp; Indikator
            </label>
            <select
              id="ms-mapping"
              className="input-control"
              value={manualForm.mappingKey}
              onChange={(e) => {
                const key = e.target.value;
                const sc = key.split("|||")[2];
                const firstEnt =
                  sc === "department"
                    ? manualCatalog.departments[0]?.id || ""
                    : sc === "functional"
                      ? manualCatalog.functionals[0]?.id || ""
                      : manualCatalog.members[0]?.id || "";
                setManualForm((prev) => ({ ...prev, mappingKey: key, entityId: firstEnt }));
              }}
            >
              {mappingDrafts.map((m) => {
                const k = `${m.quarterly_category_code}|||${m.quarterly_indicator}|||${m.entity_scope}`;
                return (
                  <option key={m.id} value={k}>
                    {m.quarterly_category_name} - {m.quarterly_indicator} ({m.entity_scope})
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label
              htmlFor="ms-entity"
              className="block text-xs font-semibold text-ink-secondary mb-1"
            >
              Entitas
            </label>
            <select
              id="ms-entity"
              className="input-control"
              value={manualForm.entityId}
              onChange={(e) => setManualForm((p) => ({ ...p, entityId: e.target.value }))}
              required
            >
              {manualEntityOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="ms-value"
              className="block text-xs font-semibold text-ink-secondary mb-1"
            >
              Nilai Skor
            </label>
            <input
              id="ms-value"
              type="number"
              step="0.01"
              className="input-control"
              value={manualForm.value}
              onChange={(e) => setManualForm((p) => ({ ...p, value: e.target.value }))}
              required
            />
          </div>
          <div>
            <label
              htmlFor="ms-notes"
              className="block text-xs font-semibold text-ink-secondary mb-1"
            >
              Catatan Evaluator
            </label>
            <input
              id="ms-notes"
              type="text"
              className="input-control"
              value={manualForm.notes}
              onChange={(e) => setManualForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Sumber atau alasan nilai manual"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setManualModalOpen(false)}
              className="btn-secondary"
            >
              Tutup
            </button>
            <button type="submit" className="btn-primary">
              Simpan Nilai Manual
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Cell Audit Trace */}
      <Modal
        open={Boolean(traceModal)}
        title={`Audit Trace: ${traceModal?.entityName || ""} (${traceModal?.indicator || ""})`}
        onClose={() => setTraceModal(null)}
      >
        {traceModal ? (
          <div className="space-y-4">
            <div className="bg-well rounded-md p-3 text-xs space-y-1">
              <p>
                <strong>Formula:</strong>{" "}
                <code className="font-mono">{traceModal.trace.formula}</code> (Bobot:{" "}
                {traceModal.trace.weight})
              </p>
              <p>
                <strong>Ekspresi:</strong> {traceModal.trace.expression}
              </p>
              <p>
                <strong>Hasil Terhitung:</strong>{" "}
                <strong className="tabular-nums">
                  {fmtScore(traceModal.trace.calculatedValue)}
                </strong>{" "}
                ({traceModal.trace.valueStatus})
              </p>
              <p>
                <strong>Sumber Bulanan:</strong>{" "}
                {traceModal.trace.sourceMonthlyCategory || "-"} |{" "}
                {traceModal.trace.sourceMonthlyIndicator || "-"}
              </p>
            </div>
            <div className="table-scroll border border-border-subtle rounded">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-well">
                  <tr>
                    <th className="px-3 py-2">Slot</th>
                    <th className="px-3 py-2">File Sumber</th>
                    <th className="px-3 py-2">Baris</th>
                    <th className="px-3 py-2">Nilai Mentah</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {([1, 2, 3] as const).map((s) => {
                    const slotData = traceModal.trace.months[`slot_${s}`];
                    return (
                      <tr key={s}>
                        <td className="px-3 py-2 font-semibold">Bulan {s}</td>
                        <td className="px-3 py-2">{slotData ? slotData.filename : "-"}</td>
                        <td className="px-3 py-2 tabular-nums">
                          {slotData ? slotData.rowNumber : "-"}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {slotData
                            ? slotData.valueStatus === "EMPTY"
                              ? "(kosong)"
                              : slotData.rawValue
                            : "Tidak tercatat"}
                        </td>
                        <td className="px-3 py-2">
                          <StatusBadge
                            status={slotData ? slotData.valueStatus : "NOT_RECORDED"}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

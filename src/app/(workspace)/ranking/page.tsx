"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useEvaluationContext } from "@/components/layout/EvaluationContext";
import { IndicatorTotalsPanel } from "@/components/reports/IndicatorTotalsPanel";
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
import { getCellMonthCoverage } from "@/lib/engines/indicatorReportEngine";
import type {
  CategoryCalculationOutput,
  IndicatorTotalsReport,
  NominationRecord,
  NominationStatus,
} from "@/types/rnr";

export default function RankingNominationPage() {
  const { activeEvaluationId, health, showToast } = useEvaluationContext();
  const [categories, setCategories] = useState<CategoryCalculationOutput[]>([]);
  const [indicatorReport, setIndicatorReport] = useState<IndicatorTotalsReport | null>(null);
  const [nominations, setNominations] = useState<NominationRecord[]>([]);
  const [selectedCatCode, setSelectedCatCode] = useState("best_vp_mb");
  const [nomStatusFilter, setNomStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tieBreakOpen, setTieBreakOpen] = useState(false);
  const [tieBreakRanks, setTieBreakRanks] = useState<Record<string, number>>({});
  const [tieBreakNote, setTieBreakNote] = useState("");

  const [manualNomOpen, setManualNomOpen] = useState(false);
  const [manualNomForm, setManualNomForm] = useState({
    categoryKey: "best_vp_mb",
    candidateName: "",
    candidateScore: "",
    nominatorName: "",
    status: "Nominated" as NominationStatus,
    reason: "",
  });

  const [reviewNom, setReviewNom] = useState<NominationRecord | null>(null);
  const [reviewStatus, setReviewStatus] = useState<NominationStatus>("Under Review");
  const [reviewNote, setReviewNote] = useState("");

  const loadData = useCallback(async () => {
    if (!activeEvaluationId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [rankRes, nomRes] = await Promise.all([
        apiJson<{
          categories: CategoryCalculationOutput[];
          indicatorReport?: IndicatorTotalsReport;
        }>(`/api/evaluations/${activeEvaluationId}/rankings`),
        apiJson<{ nominations: NominationRecord[] }>(
          `/api/evaluations/${activeEvaluationId}/nominations`
        ),
      ]);
      setCategories(rankRes.categories || []);
      setIndicatorReport(rankRes.indicatorReport || null);
      setNominations(nomRes.nominations || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat ranking & nominasi.");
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
        <h1 className="font-display font-bold text-2xl text-ink-primary">
          Ranking &amp; Nomination
        </h1>
        <EmptyPanel
          title="Belum ada evaluasi aktif"
          reason="Buat evaluasi quarterly dan simpan hasil kalkulasi untuk melihat ranking per kategori serta mengelola nominasi."
        />
      </div>
    );
  }

  if (loading) return <LoadingPanel label="Memuat ranking terpisah dan daftar nominasi..." />;
  if (error) {
    return (
      <ErrorPanel title="Gagal memuat Ranking & Nomination" message={error} onRetry={loadData} />
    );
  }

  const activeCat =
    categories.find((c) => c.categoryCode === selectedCatCode) || categories[0];
  const monthNamesTuple: [string, string, string] = [
    indicatorReport?.monthSlots?.[0]?.monthName || "Bulan 1",
    indicatorReport?.monthSlots?.[1]?.monthName || "Bulan 2",
    indicatorReport?.monthSlots?.[2]?.monthName || "Bulan 3",
  ];

  const nomCategoryOptions = [
    ...categories.map((c) => ({
      key: c.categoryCode,
      label: `${c.categoryName} (${c.entityScope})`,
      name: c.categoryName,
      code: c.categoryCode,
      scope: c.entityScope,
    })),
    ...(health?.specialRecognitions || []).map((s) => ({
      key: s.code,
      label: `${s.name} [Special Recognition - ${s.entityScope}]`,
      name: s.name,
      code: s.code,
      scope: s.entityScope,
    })),
  ];

  const filteredNoms = nominations.filter(
    (n) => nomStatusFilter === "ALL" || n.status === nomStatusFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl text-ink-primary">
            Ranking &amp; Nomination
          </h1>
          <p className="text-sm text-ink-secondary">
            Ranking individu, department, dan functional dipisahkan secara ketat. Kandidat yang
            masuk exclusion list tetap tampil skor dan peringkat aslinya.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              const res = await apiJson<{ created_count: number }>(
                `/api/evaluations/${activeEvaluationId}/nominations/recommend`,
                { method: "POST", body: "{}" }
              );
              showToast(`${res.created_count} rekomendasi nominasi eligible ditambahkan.`, "green");
              await loadData();
            }}
            className="btn-secondary"
          >
            Buat Rekomendasi Otomatis
          </button>
          <button
            type="button"
            onClick={() => setManualNomOpen(true)}
            className="btn-primary"
          >
            + Tambah Nominasi Manual
          </button>
        </div>
      </div>

      {/* Category Ranking Panel */}
      {activeCat ? (
        <section className="panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="ranking-cat-select" className="text-sm font-semibold text-ink-primary">
                Kategori Ranking:
              </label>
              <select
                id="ranking-cat-select"
                value={activeCat.categoryCode}
                onChange={(e) => setSelectedCatCode(e.target.value)}
                className="min-h-[42px] px-3 py-1.5 rounded-md border border-border-control bg-white text-sm font-medium"
              >
                {categories.map((c) => (
                  <option key={c.categoryCode} value={c.categoryCode}>
                    {c.categoryName} [{c.entityScope.toUpperCase()}]
                  </option>
                ))}
              </select>
            </div>
            {activeCat.summary.hasTies ? (
              <button
                type="button"
                onClick={() => {
                  const initRanks: Record<string, number> = {};
                  activeCat.rows
                    .filter((r) => r.isTie)
                    .forEach((r, idx) => {
                      initRanks[r.entityId] = r.manualTieBreakRank || idx + 1;
                    });
                  setTieBreakRanks(initRanks);
                  setTieBreakNote("");
                  setTieBreakOpen(true);
                }}
                className="btn-secondary btn-sm"
              >
                Keputusan Tie-Break Manual
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="border border-border-subtle rounded-md p-3 bg-canvas">
              <p className="text-xs font-semibold uppercase text-ink-secondary">
                {activeCat.summary.highestLabel} (Eligible)
              </p>
              <p className="font-display font-bold text-sm text-ink-primary mt-1">
                {activeCat.summary.highestEligibleDisplay || "Belum ada kandidat eligible"}
              </p>
            </div>
            <div className="border border-border-subtle rounded-md p-3 bg-canvas">
              <p className="text-xs font-semibold uppercase text-ink-secondary">
                All Scores (Termasuk Excluded)
              </p>
              <p className="font-display font-bold text-sm text-ink-primary mt-1">
                {activeCat.summary.highestAllDisplay || "-"}
              </p>
            </div>
          </div>

          {activeCat.rows.length === 0 ? (
            <EmptyPanel
              title={`Belum ada skor tersimpan untuk ${activeCat.categoryName}`}
              reason="Buka Quarterly Evaluation -> tab 4. Kalkulasi & Audit Trace lalu klik Simpan Hasil Kalkulasi Final."
              actions={
                <Link href="/evaluation" className="btn-secondary btn-sm">
                  Buka Quarterly Evaluation
                </Link>
              }
            />
          ) : (
            <div className="table-scroll border border-border-subtle rounded-md">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-well text-ink-secondary uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Rank Asli</th>
                    <th className="px-3 py-2.5">Rank Eligible</th>
                    <th className="px-3 py-2.5">Nama ({activeCat.entityScope})</th>
                    {activeCat.indicators.map((ind) => (
                      <th key={ind} className="px-3 py-2.5 text-right">
                        {ind}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 text-right">Result</th>
                    <th className="px-3 py-2.5">Eligibility &amp; Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {activeCat.rows.map((r) => (
                    <tr
                      key={r.entityId}
                      className={
                        r.eligibilityStatus === "EXCLUDED"
                          ? "bg-[#FEF2F2]"
                          : r.isTie
                            ? "bg-[#FFFBEB]"
                            : "hover:bg-canvas"
                      }
                    >
                      <td className="px-3 py-2.5 tabular-nums font-bold">
                        {r.originalRank ?? "-"}{" "}
                        {r.isTie ? <Badge variant="amber">TIE</Badge> : null}
                        {r.manualTieBreakRank ? (
                          <span className="block text-[11px] font-normal text-ink-secondary">
                            Tie-Break #{r.manualTieBreakRank}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums font-semibold">
                        {r.eligibleRank ?? "-"}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-ink-primary">{r.entityName}</td>
                      {activeCat.indicators.map((ind) => {
                        const cell = r.indicators[ind];
                        const cov = getCellMonthCoverage(cell, monthNamesTuple);
                        return (
                          <td
                            key={ind}
                            title={cov.tooltipText}
                            className="px-3 py-2.5 text-right tabular-nums"
                          >
                            <div>
                              {cell && cell.calculatedValue !== null
                                ? fmtScore(cell.calculatedValue)
                                : "-"}
                            </div>
                            <span className="block text-[11px] font-normal text-ink-secondary">
                              {cov.shortLabel}
                            </span>
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold text-ink-primary">
                        {fmtScore(r.totalResult)}
                      </td>
                      <td className="px-3 py-2.5 space-y-1">
                        <div>
                          <StatusBadge status={r.eligibilityStatus} />
                        </div>
                        {r.exclusionReason ? (
                          <p className="text-[11px] text-[#991B1B]">{r.exclusionReason}</p>
                        ) : null}
                        {r.tieBreakNote ? (
                          <p className="text-[11px] text-[#92400E]">Tie-Break: {r.tieBreakNote}</p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {activeCat ? (
        <IndicatorTotalsPanel
          report={indicatorReport}
          lockedCategoryCode={activeCat.categoryCode}
        />
      ) : null}

      {/* Nominations Review Table */}
      <section className="panel overflow-hidden">
        <div className="px-5 py-4 border-b border-border-subtle flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-ink-primary">
              Daftar Nominasi &amp; Review Evaluator ({nominations.length})
            </h2>
            <p className="text-xs text-ink-secondary">
              Highest tidak otomatis menjadi pemenang final tanpa konfirmasi dan persetujuan evaluator.
            </p>
          </div>
          <select
            aria-label="Filter status nominasi"
            value={nomStatusFilter}
            onChange={(e) => setNomStatusFilter(e.target.value)}
            className="min-h-[38px] px-3 py-1 rounded border border-border-control text-sm bg-white"
          >
            <option value="ALL">Semua Status</option>
            {["Recommended", "Nominated", "Under Review", "Approved", "Rejected", "Excluded"].map(
              (s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              )
            )}
          </select>
        </div>
        <div className="table-scroll">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-well text-xs font-semibold text-ink-secondary uppercase">
              <tr>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3">Kandidat</th>
                <th className="px-4 py-3 text-right">Skor</th>
                <th className="px-4 py-3">Pemberi Nominasi &amp; Alasan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {filteredNoms.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-sm text-ink-secondary">
                    Belum ada nominasi pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredNoms.map((n) => (
                  <tr key={n.id} className="hover:bg-canvas align-top">
                    <td className="px-4 py-3 font-semibold text-ink-primary">
                      {n.category_name}
                      <span className="block text-[11px] font-normal text-ink-secondary">
                        {n.entity_scope.toUpperCase()} | {n.nomination_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold">{n.candidate_name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {fmtScore(n.candidate_score)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold text-ink-primary">{n.nominator_name}</p>
                      <p className="text-ink-secondary mt-0.5">{n.reason}</p>
                      {n.evaluator_notes ? (
                        <p className="text-ink-primary mt-1 bg-well px-2 py-1 rounded">
                          Catatan: {n.evaluator_notes}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={n.status} />
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => {
                          setReviewNom(n);
                          setReviewStatus(n.status);
                          setReviewNote(n.evaluator_notes || "");
                        }}
                        className="btn-secondary btn-sm"
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal: Tie-Break */}
      <Modal
        open={tieBreakOpen}
        title={`Keputusan Tie-Break Manual: ${activeCat?.categoryName || ""}`}
        onClose={() => setTieBreakOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!activeCat) return;
            const decisions = Object.entries(tieBreakRanks).map(([entityId, manualRank]) => ({
              entity_id: entityId,
              manual_rank: manualRank,
            }));
            await apiJson(`/api/evaluations/${activeEvaluationId}/rankings/tie-break`, {
              method: "POST",
              body: JSON.stringify({
                category_code: activeCat.categoryCode,
                decisions,
                note: tieBreakNote,
              }),
            });
            setTieBreakOpen(false);
            showToast("Keputusan tie-break manual tersimpan.", "green");
            await loadData();
          }}
          className="space-y-4"
        >
          <p className="text-xs text-ink-secondary">
            Sistem tidak memilih pemenang secara acak saat skor seri. Tentukan urutan prioritas
            manual dan sertakan catatan audit.
          </p>
          <div className="space-y-2">
            {(activeCat?.rows || [])
              .filter((r) => r.isTie)
              .map((r) => (
                <div
                  key={r.entityId}
                  className="flex items-center justify-between gap-3 border border-border-subtle rounded p-2.5"
                >
                  <div>
                    <p className="font-semibold text-sm">{r.entityName}</p>
                    <p className="text-xs text-ink-secondary">
                      Skor Total: {fmtScore(r.totalResult)} | {r.eligibilityStatus}
                    </p>
                  </div>
                  <label className="text-xs font-semibold">
                    Urutan Manual:
                    <input
                      type="number"
                      min={1}
                      value={tieBreakRanks[r.entityId] ?? 1}
                      onChange={(e) =>
                        setTieBreakRanks((prev) => ({
                          ...prev,
                          [r.entityId]: Number(e.target.value || 1),
                        }))
                      }
                      className="ml-2 w-16 px-2 py-1 border border-border-control rounded"
                      required
                    />
                  </label>
                </div>
              ))}
          </div>
          <div>
            <label htmlFor="tb-note" className="block text-xs font-semibold text-ink-secondary mb-1">
              Alasan / Catatan Keputusan Evaluator (Wajib)
            </label>
            <textarea
              id="tb-note"
              rows={2}
              className="input-control"
              value={tieBreakNote}
              onChange={(e) => setTieBreakNote(e.target.value)}
              required
              placeholder="Contoh: Konsistensi High Role dan tidak ada finding"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTieBreakOpen(false)} className="btn-secondary">
              Batal
            </button>
            <button type="submit" className="btn-primary">
              Simpan Keputusan Tie-Break
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Manual Nomination */}
      <Modal
        open={manualNomOpen}
        title="Tambah Nominasi Manual"
        onClose={() => setManualNomOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const chosen = nomCategoryOptions.find((o) => o.key === manualNomForm.categoryKey);
            try {
              await apiJson(`/api/evaluations/${activeEvaluationId}/nominations`, {
                method: "POST",
                body: JSON.stringify({
                  category_name: chosen?.name,
                  category_code: chosen?.code,
                  entity_scope: chosen?.scope,
                  candidate_name: manualNomForm.candidateName,
                  candidate_score:
                    manualNomForm.candidateScore === ""
                      ? null
                      : Number(manualNomForm.candidateScore),
                  nominator_name: manualNomForm.nominatorName,
                  status: manualNomForm.status,
                  reason: manualNomForm.reason,
                }),
              });
              setManualNomOpen(false);
              setManualNomForm({
                categoryKey: "best_vp_mb",
                candidateName: "",
                candidateScore: "",
                nominatorName: "",
                status: "Nominated",
                reason: "",
              });
              showToast("Nominasi manual ditambahkan.", "green");
              await loadData();
            } catch (err) {
              showToast(err instanceof Error ? err.message : "Gagal menyimpan nominasi.", "red");
            }
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="mn-cat" className="block text-xs font-semibold text-ink-secondary mb-1">
              Kategori / Special Recognition
            </label>
            <select
              id="mn-cat"
              className="input-control"
              value={manualNomForm.categoryKey}
              onChange={(e) => setManualNomForm({ ...manualNomForm, categoryKey: e.target.value })}
            >
              {nomCategoryOptions.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="mn-cand" className="block text-xs font-semibold text-ink-secondary mb-1">
                Nama Kandidat
              </label>
              <input
                id="mn-cand"
                type="text"
                className="input-control"
                value={manualNomForm.candidateName}
                onChange={(e) =>
                  setManualNomForm({ ...manualNomForm, candidateName: e.target.value })
                }
                required
              />
            </div>
            <div>
              <label htmlFor="mn-score" className="block text-xs font-semibold text-ink-secondary mb-1">
                Skor (Opsional)
              </label>
              <input
                id="mn-score"
                type="number"
                step="0.01"
                className="input-control"
                value={manualNomForm.candidateScore}
                onChange={(e) =>
                  setManualNomForm({ ...manualNomForm, candidateScore: e.target.value })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="mn-nom" className="block text-xs font-semibold text-ink-secondary mb-1">
                Nama Pemberi Nominasi
              </label>
              <input
                id="mn-nom"
                type="text"
                className="input-control"
                value={manualNomForm.nominatorName}
                onChange={(e) =>
                  setManualNomForm({ ...manualNomForm, nominatorName: e.target.value })
                }
                required
              />
            </div>
            <div>
              <label htmlFor="mn-status" className="block text-xs font-semibold text-ink-secondary mb-1">
                Status Awal
              </label>
              <select
                id="mn-status"
                className="input-control"
                value={manualNomForm.status}
                onChange={(e) =>
                  setManualNomForm({
                    ...manualNomForm,
                    status: e.target.value as NominationStatus,
                  })
                }
              >
                <option value="Nominated">Nominated</option>
                <option value="Under Review">Under Review</option>
                <option value="Approved">Approved</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="mn-reason" className="block text-xs font-semibold text-ink-secondary mb-1">
              Alasan Nominasi
            </label>
            <textarea
              id="mn-reason"
              rows={2}
              className="input-control"
              value={manualNomForm.reason}
              onChange={(e) => setManualNomForm({ ...manualNomForm, reason: e.target.value })}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setManualNomOpen(false)} className="btn-secondary">
              Batal
            </button>
            <button type="submit" className="btn-primary">
              Simpan Nominasi
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Review Nomination */}
      <Modal
        open={Boolean(reviewNom)}
        title={`Review Nominasi: ${reviewNom?.candidate_name || ""}`}
        onClose={() => setReviewNom(null)}
      >
        {reviewNom ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiJson(
                  `/api/evaluations/${activeEvaluationId}/nominations/${reviewNom.id}`,
                  {
                    method: "PATCH",
                    body: JSON.stringify({ status: reviewStatus, note: reviewNote }),
                  }
                );
                setReviewNom(null);
                showToast("Status nominasi diperbarui.", "green");
                await loadData();
              } catch (err) {
                showToast(err instanceof Error ? err.message : "Gagal review nominasi.", "red");
              }
            }}
            className="space-y-4"
          >
            <p className="text-xs text-ink-secondary">
              Kategori: <strong className="text-ink-primary">{reviewNom.category_name}</strong> |
              Nominator: {reviewNom.nominator_name}
            </p>
            <div>
              <label htmlFor="rn-status" className="block text-xs font-semibold text-ink-secondary mb-1">
                Status Keputusan
              </label>
              <select
                id="rn-status"
                className="input-control"
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value as NominationStatus)}
              >
                {["Recommended", "Nominated", "Under Review", "Approved", "Rejected", "Excluded"].map(
                  (st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label htmlFor="rn-note" className="block text-xs font-semibold text-ink-secondary mb-1">
                Catatan Evaluator
              </label>
              <textarea
                id="rn-note"
                rows={2}
                className="input-control"
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                required
              />
            </div>
            {(reviewNom.history_notes || []).length > 0 ? (
              <div className="space-y-1.5 pt-2 border-t border-border-subtle">
                <p className="text-xs font-semibold">Riwayat Review:</p>
                {reviewNom.history_notes!.map((hn) => (
                  <div key={hn.id} className="text-xs border-l-2 border-steel pl-2.5 py-1">
                    <p className="font-semibold">
                      {hn.new_status} oleh {hn.author}
                    </p>
                    <p className="text-ink-secondary">
                      {hn.note} ({hn.created_at})
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewNom(null)} className="btn-secondary">
                Batal
              </button>
              <button type="submit" className="btn-primary">
                Simpan Status Review
              </button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

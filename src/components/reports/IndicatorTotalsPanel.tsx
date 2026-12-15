"use client";

import React, { useMemo, useState } from "react";
import { Badge, fmtScore } from "@/components/ui/Primitives";
import type { IndicatorEntityBreakdown, IndicatorTotalsReport } from "@/types/rnr";

interface IndicatorTotalsPanelProps {
  report: IndicatorTotalsReport | null | undefined;
  lockedCategoryCode?: string;
  title?: string;
  subtitle?: string;
}

function renderCoverageBadge(ent: IndicatorEntityBreakdown) {
  if (ent.isManual) {
    return <Badge variant="blue">Manual</Badge>;
  }
  if (ent.validMonthCount === 3) {
    return <Badge variant="green">3/3 bulan</Badge>;
  }
  if (ent.validMonthCount === 2) {
    return <Badge variant="amber">2/3 bulan</Badge>;
  }
  if (ent.validMonthCount === 1) {
    return <Badge variant="amber">1/3 bulan</Badge>;
  }
  return <Badge variant="neutral">0/3 bulan</Badge>;
}

function renderSlotCell(val: number | null, status: string) {
  if (val !== null && status === "VALID") {
    return fmtScore(val);
  }
  if (status === "EMPTY") {
    return <span className="text-ink-secondary">Kosong</span>;
  }
  return <span className="text-ink-secondary">-</span>;
}

export function IndicatorTotalsPanel({
  report,
  lockedCategoryCode,
  title = "Laporan Total Nilai per Indikator & Jumlah Bulan",
  subtitle = "Menampilkan total akumulasi nilai tiap indikator (misalnya PDP SCORE) beserta jumlah dan daftar bulan yang terhitung.",
}: IndicatorTotalsPanelProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState<string>("");

  const effectiveCategory = lockedCategoryCode || categoryFilter;

  const categoryOptions = useMemo(() => {
    if (!report) return [];
    const seen = new Map<string, string>();
    for (const item of report.indicators) {
      if (!seen.has(item.categoryCode)) {
        seen.set(item.categoryCode, item.categoryName);
      }
    }
    return Array.from(seen.entries()).map(([code, name]) => ({ code, name }));
  }, [report]);

  const visibleIndicators = useMemo(() => {
    if (!report) return [];
    return report.indicators.filter((item) => {
      if (effectiveCategory !== "ALL" && item.categoryCode !== effectiveCategory) {
        return false;
      }
      return true;
    });
  }, [effectiveCategory, report]);

  const activeIndicator = useMemo(() => {
    if (visibleIndicators.length === 0) return null;
    const found = visibleIndicators.find(
      (i) => `${i.categoryCode}::${i.indicatorName}` === selectedKey
    );
    if (found) return found;
    return (
      visibleIndicators.find((i) => i.totalEntities > 0) || visibleIndicators[0]
    );
  }, [selectedKey, visibleIndicators]);

  const filteredEntities = useMemo(() => {
    if (!activeIndicator) return [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return activeIndicator.entities;
    return activeIndicator.entities.filter((e) =>
      e.entityName.toLowerCase().includes(q)
    );
  }, [activeIndicator, searchTerm]);

  if (!report || report.indicators.length === 0) {
    return null;
  }

  const m1 = report.monthSlots[0]?.monthName || "Bulan 1";
  const m2 = report.monthSlots[1]?.monthName || "Bulan 2";
  const m3 = report.monthSlots[2]?.monthName || "Bulan 3";

  return (
    <section className="panel p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-base text-ink-primary">{title}</h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            {subtitle} ({report.quarter} {report.termYear} | {report.periodLabel})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!lockedCategoryCode ? (
            <div className="flex items-center gap-2">
              <label
                htmlFor="ind-report-cat-filter"
                className="text-xs font-semibold text-ink-secondary"
              >
                Kategori:
              </label>
              <select
                id="ind-report-cat-filter"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setSelectedKey("");
                }}
                className="min-h-[38px] px-3 py-1 rounded border border-border-control bg-white text-xs font-medium"
              >
                <option value="ALL">Semua Kategori</option>
                {categoryOptions.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <label
              htmlFor="ind-report-ind-select"
              className="text-xs font-semibold text-ink-secondary"
            >
              Rincian Indikator:
            </label>
            <select
              id="ind-report-ind-select"
              value={
                activeIndicator
                  ? `${activeIndicator.categoryCode}::${activeIndicator.indicatorName}`
                  : ""
              }
              onChange={(e) => setSelectedKey(e.target.value)}
              className="min-h-[38px] px-3 py-1 rounded border border-border-control bg-white text-xs font-medium"
            >
              {visibleIndicators.map((ind) => {
                const k = `${ind.categoryCode}::${ind.indicatorName}`;
                const prefix = lockedCategoryCode ? "" : `${ind.categoryName} | `;
                return (
                  <option key={k} value={k}>
                    {prefix}
                    {ind.indicatorName}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </div>

      {/* Table 1: Summary Across Indicators */}
      <div className="table-scroll border border-border-subtle rounded-md">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="bg-well text-ink-secondary uppercase">
            <tr>
              {!lockedCategoryCode ? <th className="px-3 py-2.5">Kategori</th> : null}
              <th className="px-3 py-2.5">Indikator</th>
              <th className="px-3 py-2.5">Formula</th>
              <th className="px-3 py-2.5 text-right">Total {m1}</th>
              <th className="px-3 py-2.5 text-right">Total {m2}</th>
              <th className="px-3 py-2.5 text-right">Total {m3}</th>
              <th className="px-3 py-2.5 text-right">Total Akumulasi</th>
              <th className="px-3 py-2.5">Bulan Aktif</th>
              <th className="px-3 py-2.5">Kelengkapan Entitas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {visibleIndicators.map((ind) => {
              const rowKey = `${ind.categoryCode}::${ind.indicatorName}`;
              const isSelected =
                activeIndicator !== null &&
                `${activeIndicator.categoryCode}::${activeIndicator.indicatorName}` === rowKey;
              const cov = ind.coverageDistribution;

              return (
                <tr
                  key={rowKey}
                  className={isSelected ? "bg-[#EFF6FF]" : "hover:bg-canvas"}
                >
                  {!lockedCategoryCode ? (
                    <td className="px-3 py-2 font-medium text-ink-secondary">
                      {ind.categoryName}
                    </td>
                  ) : null}
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setSelectedKey(rowKey)}
                      className="text-left font-semibold text-accent hover:underline"
                    >
                      {ind.indicatorName}
                    </button>
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant="neutral">{ind.formulaUsed}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {fmtScore(ind.monthTotals[0]?.sum)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {fmtScore(ind.monthTotals[1]?.sum)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {fmtScore(ind.monthTotals[2]?.sum)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-bold text-ink-primary">
                    {fmtScore(ind.totalRawSumAllEntities)}
                  </td>
                  <td className="px-3 py-2">
                    <span className="font-semibold text-ink-primary">
                      {ind.activeMonthsCount}/3 bulan
                    </span>
                    <span className="block text-[11px] text-ink-secondary">
                      {ind.activeMonthNames.length > 0
                        ? ind.activeMonthNames.join(", ")
                        : "Belum ada data"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-[11px] text-ink-secondary tabular-nums">
                    3 bln: {cov.threeMonths} | 2 bln: {cov.twoMonths} | 1 bln:{" "}
                    {cov.oneMonth} | Kosong: {cov.zeroMonths}
                    {cov.manualCount > 0 ? ` | Manual: ${cov.manualCount}` : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Table 2: Per-Entity Drill-Down for Selected Indicator */}
      {activeIndicator ? (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="border border-border-subtle rounded-md p-3 bg-canvas">
              <p className="text-[11px] font-semibold uppercase text-ink-secondary">
                Total Akumulasi ({activeIndicator.indicatorName})
              </p>
              <p className="font-display font-bold text-lg text-ink-primary tabular-nums mt-0.5">
                {fmtScore(activeIndicator.totalRawSumAllEntities)}
              </p>
              <p className="text-[11px] text-ink-secondary">
                Dari {activeIndicator.scoredEntities} / {activeIndicator.totalEntities} entitas
                tercatat (Total formula: {fmtScore(activeIndicator.totalCalculatedAllEntities)})
              </p>
            </div>

            <div className="border border-border-subtle rounded-md p-3 bg-canvas">
              <p className="text-[11px] font-semibold uppercase text-ink-secondary">
                Cakupan Bulan Aktif
              </p>
              <p className="font-display font-bold text-lg text-ink-primary tabular-nums mt-0.5">
                {activeIndicator.activeMonthsCount}/3 bulan
              </p>
              <p className="text-[11px] text-ink-secondary">
                {activeIndicator.activeMonthNames.length > 0
                  ? activeIndicator.activeMonthNames.join(", ")
                  : "Belum ada bulan tercatat"}
              </p>
            </div>

            <div className="border border-border-subtle rounded-md p-3 bg-canvas">
              <p className="text-[11px] font-semibold uppercase text-ink-secondary">
                Total per Bulan
              </p>
              <div className="mt-1 space-y-0.5 text-xs text-ink-primary tabular-nums">
                {activeIndicator.monthTotals.map((mt) => (
                  <p key={mt.slot}>
                    {mt.monthName}: <strong>{fmtScore(mt.sum)}</strong>{" "}
                    <span className="text-ink-secondary">
                      ({mt.validEntityCount} entitas)
                    </span>
                  </p>
                ))}
              </div>
            </div>

            <div className="border border-border-subtle rounded-md p-3 bg-canvas">
              <p className="text-[11px] font-semibold uppercase text-ink-secondary">
                Statistik Nilai Formula ({activeIndicator.formulaUsed})
              </p>
              <p className="text-xs text-ink-primary tabular-nums mt-1">
                Rata-rata: <strong>{fmtScore(activeIndicator.averageCalculated)}</strong>
              </p>
              <p className="text-xs text-ink-primary tabular-nums">
                Tertinggi: <strong>{fmtScore(activeIndicator.maxCalculated)}</strong> | Terendah:{" "}
                <strong>{fmtScore(activeIndicator.minCalculated)}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-semibold text-ink-primary">
              Rincian per {activeIndicator.entityScope === "individual" ? "Member" : activeIndicator.entityScope === "department" ? "Department" : "Functional"}: {activeIndicator.indicatorName} ({filteredEntities.length})
            </p>
            <div className="flex items-center gap-2 w-full sm:w-72">
              <label htmlFor="ind-report-search" className="sr-only">
                Cari nama entitas pada rincian indikator
              </label>
              <input
                id="ind-report-search"
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama member / department..."
                className="input-control min-h-[38px] text-xs"
              />
            </div>
          </div>

          {filteredEntities.length === 0 ? (
            <p className="text-xs text-ink-secondary border border-border-subtle rounded p-4 bg-canvas">
              Belum ada data entitas yang cocok untuk indikator ini.
            </p>
          ) : (
            <div className="table-scroll border border-border-subtle rounded-md">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-well text-ink-secondary uppercase">
                  <tr>
                    <th className="px-3 py-2">No</th>
                    <th className="px-3 py-2">Nama</th>
                    <th className="px-3 py-2 text-right">{m1}</th>
                    <th className="px-3 py-2 text-right">{m2}</th>
                    <th className="px-3 py-2 text-right">{m3}</th>
                    <th className="px-3 py-2 text-right">Total Akumulasi</th>
                    <th className="px-3 py-2">Dari Berapa Bulan</th>
                    <th className="px-3 py-2 text-right">
                      Nilai Formula ({activeIndicator.formulaUsed})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {filteredEntities.map((ent, idx) => (
                    <tr key={ent.entityId} className="hover:bg-canvas">
                      <td className="px-3 py-2 tabular-nums text-ink-secondary">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 font-semibold text-ink-primary">
                        {ent.entityName}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {renderSlotCell(ent.month1Value, ent.month1Status)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {renderSlotCell(ent.month2Value, ent.month2Status)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {renderSlotCell(ent.month3Value, ent.month3Status)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold text-ink-primary">
                        {fmtScore(ent.rawTotalAcrossMonths)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {renderCoverageBadge(ent)}
                          {!ent.isManual && ent.validMonthNames.length > 0 ? (
                            <span className="text-[11px] text-ink-secondary">
                              {ent.validMonthNames.join(", ")}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">
                        {fmtScore(ent.calculatedValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

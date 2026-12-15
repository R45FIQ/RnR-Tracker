import ExcelJS from "exceljs";
import { CATEGORY_BY_CODE, SPECIAL_RECOGNITIONS } from "@/lib/constants";
import type { CategoryCalculationOutput, NominationRecord } from "@/types/rnr";
import { buildIndicatorTotalsReport } from "./indicatorReportEngine";

function fmtNum(val: number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const f = Number(val);
  if (!Number.isFinite(f)) return null;
  return Number.isInteger(f) ? f : Math.round(f * 100) / 100;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFD6DCE5" } },
  left: { style: "thin", color: { argb: "FFD6DCE5" } },
  bottom: { style: "thin", color: { argb: "FFD6DCE5" } },
  right: { style: "thin", color: { argb: "FFD6DCE5" } },
};

function autoFitSheet(ws: ExcelJS.Worksheet, minWidth = 10, maxWidth = 42): void {
  ws.columns.forEach((col) => {
    let maxLen = minWidth;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const txt = String(cell.value ?? "");
      const longestLine = txt.split("\n").reduce((m, line) => Math.max(m, line.length), 0);
      if (longestLine + 3 > maxLen) maxLen = longestLine + 3;
    });
    col.width = Math.min(maxWidth, maxLen);
  });
}

export async function buildQuarterlyExcelBuffer(params: {
  orgName: string;
  evaluation: {
    title: string;
    term_year: number;
    quarter: string;
    period_label: string;
    is_demo: boolean;
  };
  categories: CategoryCalculationOutput[];
  nominations: NominationRecord[];
  traceRows: Array<{
    quarterly_category_code: string;
    entity_type: string;
    entity_name: string;
    quarterly_indicator: string;
    formula_used: string;
    source_month_1: string | null;
    source_month_2: string | null;
    source_month_3: string | null;
    calculated_value: number | null;
    value_status: string;
    expression: string;
    calculated_by: string;
    calculated_at: string;
  }>;
}): Promise<{ buffer: Buffer; filename: string }> {
  const { orgName, evaluation, categories, nominations, traceRows } = params;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Quarterly R&R Management System - AIESEC in UMM";
  wb.created = new Date();

  // =========================================================================
  // SHEET 1: Quarterly R&R Tracker (Q2 Reference Structure Preserved)
  // =========================================================================
  const ws1 = wb.addWorksheet("Quarterly R&R Tracker");
  const demoTag = evaluation.is_demo ? " [DEMO]" : "";

  ws1.getCell("A1").value = `Reward & Recognition${demoTag}`;
  ws1.getCell("A1").font = { name: "Calibri", size: 14, bold: true, color: { argb: "FF0B2545" } };
  ws1.getCell("A2").value = `${orgName} ${evaluation.term_year}`;
  ws1.getCell("A2").font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF274C77" } };
  ws1.getCell("A3").value = `Evaluation: ${evaluation.title} (${evaluation.quarter} - ${evaluation.period_label})`;
  ws1.getCell("A3").font = { name: "Calibri", size: 10, color: { argb: "FF0F1B2D" } };

  let rowCursor = 5;
  let printedSeladaBanner = false;

  for (const cat of categories) {
    if (cat.groupName === "SELADA" && !printedSeladaBanner) {
      const grpCell = ws1.getCell(rowCursor, 1);
      grpCell.value = "SELADA";
      grpCell.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF0B2545" } };
      rowCursor += 2;
      printedSeladaBanner = true;
    }

    const totalCols = 2 + cat.indicators.length + 3;
    const catHeaderCell = ws1.getCell(rowCursor, 1);
    catHeaderCell.value = cat.categoryName;
    for (let c = 1; c <= totalCols; c++) {
      const cell = ws1.getCell(rowCursor, c);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B2545" } };
      cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    }
    rowCursor += 1;

    const headers = ["No", "Name", ...cat.indicators, "Result", "Rank", "Eligibility Status"];
    headers.forEach((h, idx) => {
      const cell = ws1.getCell(rowCursor, idx + 1);
      cell.value = h;
      cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1B2D" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF1F6" } };
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: idx === 1 ? "left" : "center", vertical: "middle" };
    });
    rowCursor += 1;

    if (cat.rows.length === 0) {
      ws1.getCell(rowCursor, 1).value = "-";
      ws1.getCell(rowCursor, 2).value = "Belum ada data kalkulasi untuk kategori ini.";
      rowCursor += 2;
      continue;
    }

    cat.rows.forEach((r, idx) => {
      const isExcluded = r.eligibilityStatus === "EXCLUDED";
      const fillColor = isExcluded ? "FFFEF2F2" : r.isTie ? "FFFFFBEB" : null;

      const vals: Array<string | number | null> = [idx + 1, r.entityName];
      for (const indName of cat.indicators) {
        const indData = r.indicators[indName];
        vals.push(indData ? fmtNum(indData.calculatedValue) : null);
      }
      vals.push(fmtNum(r.totalResult));
      vals.push(
        r.originalRank !== null && r.isTie
          ? `${r.originalRank} (TIE)`
          : r.originalRank
      );
      vals.push(
        isExcluded && r.exclusionReason
          ? `EXCLUDED (${r.exclusionReason})`
          : r.eligibilityStatus
      );

      vals.forEach((v, cIdx) => {
        const cell = ws1.getCell(rowCursor, cIdx + 1);
        cell.value = v;
        cell.font = {
          name: "Calibri",
          size: 10,
          bold: cIdx === cat.indicators.length + 2,
          color: { argb: "FF0F1B2D" },
        };
        cell.border = THIN_BORDER;
        if (fillColor) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillColor } };
        }
        if (cIdx !== 1 && cIdx !== vals.length - 1) {
          cell.alignment = { horizontal: "center" };
        }
      });
      rowCursor += 1;
    });

    rowCursor += 2;
  }

  // Bottom Summary Block (Highest + All Scores on Left; Special Recognitions & Nominations on Right)
  const summaryStart = rowCursor + 1;
  let leftRow = summaryStart;
  for (const cat of categories) {
    const hdr = ws1.getCell(leftRow, 1);
    hdr.value = cat.summary.highestLabel;
    hdr.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1B2D" } };
    hdr.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF1F6" } };
    leftRow += 1;

    const topCell = ws1.getCell(leftRow, 1);
    topCell.value = cat.summary.highestEligibleDisplay || "(Belum ada kandidat eligible)";
    topCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1B2D" } };
    leftRow += 1;

    const allLbl = ws1.getCell(leftRow, 1);
    allLbl.value = "All Scores";
    allLbl.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1B2D" } };
    leftRow += 1;

    ws1.getCell(leftRow, 1).value = cat.summary.highestAllDisplay || "-";
    leftRow += 2;
  }

  let rightRow = summaryStart;
  ["Category / Special Recognition", "Candidate (Status)", "Nominator & Reason"].forEach((h, i) => {
    const cell = ws1.getCell(rightRow, 6 + i);
    cell.value = h;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1B2D" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF1F6" } };
    cell.border = THIN_BORDER;
  });
  rightRow += 1;

  const nomsByCat = new Map<string, NominationRecord[]>();
  for (const n of nominations) {
    const k = n.category_name.toUpperCase();
    const list = nomsByCat.get(k) || [];
    list.push(n);
    nomsByCat.set(k, list);
  }

  const spNames = new Set(SPECIAL_RECOGNITIONS.map((s) => s.name.toUpperCase()));
  for (const sp of SPECIAL_RECOGNITIONS) {
    const spNoms = nomsByCat.get(sp.name.toUpperCase()) || [];
    if (spNoms.length > 0) {
      for (const n of spNoms) {
        ws1.getCell(rightRow, 6).value = sp.name;
        ws1.getCell(rightRow, 7).value = `${n.candidate_name} [${n.status}]`;
        ws1.getCell(rightRow, 8).value = `${n.nominator_name}: ${n.reason}`;
        [6, 7, 8].forEach((c) => (ws1.getCell(rightRow, c).border = THIN_BORDER));
        rightRow += 1;
      }
    } else {
      ws1.getCell(rightRow, 6).value = sp.name;
      ws1.getCell(rightRow, 7).value = "(Belum ada nominasi)";
      ws1.getCell(rightRow, 8).value = "";
      [6, 7, 8].forEach((c) => (ws1.getCell(rightRow, c).border = THIN_BORDER));
      rightRow += 1;
    }
  }

  for (const n of nominations) {
    if (spNames.has(n.category_name.toUpperCase())) continue;
    ws1.getCell(rightRow, 6).value = n.category_name;
    ws1.getCell(rightRow, 7).value = `${n.candidate_name} [${n.status}]`;
    ws1.getCell(rightRow, 8).value = `${n.nominator_name}: ${n.reason}`;
    [6, 7, 8].forEach((c) => (ws1.getCell(rightRow, c).border = THIN_BORDER));
    rightRow += 1;
  }

  autoFitSheet(ws1);

  // =========================================================================
  // SHEET 2: Ranking & Eligibility
  // =========================================================================
  const ws2 = wb.addWorksheet("Ranking & Eligibility");
  const hdr2 = ws2.addRow([
    "Category",
    "Scope",
    "Original Rank",
    "Eligible Rank",
    "Manual Tie-Break Rank",
    "Name",
    "Total Result",
    "Tie Flag",
    "Eligibility Status",
    "Exclusion Reason",
    "Tie-Break Note",
  ]);
  hdr2.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B2545" } };
  });

  for (const cat of categories) {
    for (const r of cat.rows) {
      ws2.addRow([
        cat.categoryName,
        cat.entityScope.toUpperCase(),
        r.originalRank,
        r.eligibleRank,
        r.manualTieBreakRank,
        r.entityName,
        fmtNum(r.totalResult),
        r.isTie ? `TIE (${r.tieGroupSize})` : "NO",
        r.eligibilityStatus,
        r.exclusionReason || "",
        r.tieBreakNote || "",
      ]);
    }
  }
  autoFitSheet(ws2);

  // =========================================================================
  // SHEET 3: Final Nominations
  // =========================================================================
  const ws3 = wb.addWorksheet("Final Nominations");
  const hdr3 = ws3.addRow([
    "Category",
    "Scope",
    "Candidate",
    "Score",
    "Type",
    "Nominator",
    "Reason",
    "Status",
    "Evaluator Notes",
    "Updated At",
  ]);
  hdr3.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF274C77" } };
  });

  for (const n of nominations) {
    ws3.addRow([
      n.category_name,
      n.entity_scope.toUpperCase(),
      n.candidate_name,
      fmtNum(n.candidate_score),
      n.nomination_type,
      n.nominator_name,
      n.reason,
      n.status,
      n.evaluator_notes || "",
      n.updated_at,
    ]);
  }
  autoFitSheet(ws3);

  // =========================================================================
  // SHEET 4: Audit & Traceability
  // =========================================================================
  const ws4 = wb.addWorksheet("Audit & Traceability");
  const hdr4 = ws4.addRow([
    "Category",
    "Scope",
    "Entity",
    "Indicator",
    "Formula",
    "Month 1 Raw",
    "Month 2 Raw",
    "Month 3 Raw",
    "Calculated Value",
    "Value Status",
    "Expression",
    "Calculated By",
    "Calculated At",
  ]);
  hdr4.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B2545" } };
  });

  for (const tr of traceRows) {
    const catName = CATEGORY_BY_CODE[tr.quarterly_category_code]?.name || tr.quarterly_category_code;
    ws4.addRow([
      catName,
      tr.entity_type.toUpperCase(),
      tr.entity_name,
      tr.quarterly_indicator,
      tr.formula_used,
      tr.source_month_1 ?? "",
      tr.source_month_2 ?? "",
      tr.source_month_3 ?? "",
      fmtNum(tr.calculated_value),
      tr.value_status,
      tr.expression || "",
      tr.calculated_by,
      tr.calculated_at,
    ]);
  }
  autoFitSheet(ws4);

  // =========================================================================
  // SHEET 5: Rekap Total Indikator (Total Nilai & Cakupan Bulan)
  // =========================================================================
  const indicatorReport = buildIndicatorTotalsReport({ evaluation, categories });
  const m1 = indicatorReport.monthSlots[0]?.monthName || "Bulan 1";
  const m2 = indicatorReport.monthSlots[1]?.monthName || "Bulan 2";
  const m3 = indicatorReport.monthSlots[2]?.monthName || "Bulan 3";

  const ws5 = wb.addWorksheet("Rekap Total Indikator");
  ws5.getCell("A1").value = `Laporan Total Nilai per Indikator & Cakupan Bulan (${evaluation.quarter} ${evaluation.term_year} - ${evaluation.period_label})`;
  ws5.getCell("A1").font = { name: "Calibri", size: 13, bold: true, color: { argb: "FF0B2545" } };

  let row5 = 3;
  const summaryTitleCell = ws5.getCell(row5, 1);
  summaryTitleCell.value = "1. Ringkasan Total per Indikator & Jumlah Bulan Aktif";
  summaryTitleCell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF274C77" } };
  row5 += 1;

  const sumHeaders = [
    "Kategori",
    "Scope",
    "Indikator",
    "Formula",
    `Total ${m1}`,
    `Total ${m2}`,
    `Total ${m3}`,
    "Total Akumulasi",
    "Total Formula",
    "Bulan Aktif (dari 3)",
    "Daftar Bulan Aktif",
    "Entitas 3 Bln",
    "Entitas 2 Bln",
    "Entitas 1 Bln",
    "Entitas Kosong",
    "Input Manual",
  ];
  sumHeaders.forEach((h, idx) => {
    const cell = ws5.getCell(row5, idx + 1);
    cell.value = h;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B2545" } };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: idx <= 3 || idx === 10 ? "left" : "center", vertical: "middle" };
  });
  row5 += 1;

  for (const ind of indicatorReport.indicators) {
    const mt1 = ind.monthTotals[0]?.sum ?? null;
    const mt2 = ind.monthTotals[1]?.sum ?? null;
    const mt3 = ind.monthTotals[2]?.sum ?? null;
    const vals: Array<string | number | null> = [
      ind.categoryName,
      ind.entityScope.toUpperCase(),
      ind.indicatorName,
      ind.formulaUsed,
      fmtNum(mt1),
      fmtNum(mt2),
      fmtNum(mt3),
      fmtNum(ind.totalRawSumAllEntities),
      fmtNum(ind.totalCalculatedAllEntities),
      `${ind.activeMonthsCount}/3 bulan`,
      ind.activeMonthNames.length > 0 ? ind.activeMonthNames.join(", ") : "-",
      ind.coverageDistribution.threeMonths,
      ind.coverageDistribution.twoMonths,
      ind.coverageDistribution.oneMonth,
      ind.coverageDistribution.zeroMonths,
      ind.coverageDistribution.manualCount,
    ];
    vals.forEach((v, cIdx) => {
      const cell = ws5.getCell(row5, cIdx + 1);
      cell.value = v;
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: cIdx === 7,
        color: { argb: "FF0F1B2D" },
      };
      cell.border = THIN_BORDER;
      if (cIdx > 3 && cIdx !== 10) {
        cell.alignment = { horizontal: "center" };
      }
    });
    row5 += 1;
  }

  row5 += 2;
  const detailTitleCell = ws5.getCell(row5, 1);
  detailTitleCell.value = "2. Rincian Total Nilai per Entitas & Dari Berapa Bulan";
  detailTitleCell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF274C77" } };
  row5 += 1;

  const detHeaders = [
    "Kategori",
    "Scope",
    "Indikator",
    "Nama",
    m1,
    m2,
    m3,
    "Total Akumulasi",
    "Dari Berapa Bulan",
    "Bulan Tercatat",
    "Nilai Formula",
    "Formula",
    "Status",
  ];
  detHeaders.forEach((h, idx) => {
    const cell = ws5.getCell(row5, idx + 1);
    cell.value = h;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF274C77" } };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: idx <= 3 || idx === 9 ? "left" : "center", vertical: "middle" };
  });
  row5 += 1;

  for (const ind of indicatorReport.indicators) {
    for (const ent of ind.entities) {
      const monthCoverageLabel = ent.isManual
        ? "Manual"
        : `${ent.validMonthCount}/3 bulan`;
      const monthNamesLabel = ent.isManual
        ? "Input manual evaluator"
        : ent.validMonthNames.length > 0
          ? ent.validMonthNames.join(", ")
          : "-";

      const vals: Array<string | number | null> = [
        ind.categoryName,
        ind.entityScope.toUpperCase(),
        ind.indicatorName,
        ent.entityName,
        fmtNum(ent.month1Value),
        fmtNum(ent.month2Value),
        fmtNum(ent.month3Value),
        fmtNum(ent.rawTotalAcrossMonths),
        monthCoverageLabel,
        monthNamesLabel,
        fmtNum(ent.calculatedValue),
        ent.formulaUsed,
        ent.valueStatus,
      ];
      vals.forEach((v, cIdx) => {
        const cell = ws5.getCell(row5, cIdx + 1);
        cell.value = v;
        cell.font = {
          name: "Calibri",
          size: 10,
          bold: cIdx === 7,
          color: { argb: "FF0F1B2D" },
        };
        cell.border = THIN_BORDER;
        if (cIdx >= 4 && cIdx <= 8) {
          cell.alignment = { horizontal: "center" };
        }
      });
      row5 += 1;
    }
  }

  autoFitSheet(ws5);

  const arrayBuffer = await wb.xlsx.writeBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const filename = `Quarterly_RnR_${evaluation.term_year}_${evaluation.quarter}.xlsx`;
  return { buffer, filename };
}

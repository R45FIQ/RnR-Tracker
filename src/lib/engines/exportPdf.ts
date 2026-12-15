import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type {
  CategoryCalculationOutput,
  ExclusionPolicy,
  ExclusionRecord,
  NominationRecord,
} from "@/types/rnr";
import { buildIndicatorTotalsReport } from "./indicatorReportEngine";

function safeAscii(text: string): string {
  return (text || "").replace(/[^\x20-\x7E]/g, " ");
}

function wrapText(text: string, maxChars: number): string[] {
  const words = safeAscii(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ["-"];
}

export async function buildQuarterlyPdfBytes(params: {
  orgName: string;
  evaluation: {
    title: string;
    term_year: number;
    quarter: string;
    period_label: string;
    status: string;
    is_demo: boolean;
  };
  policy: ExclusionPolicy;
  exclusions: ExclusionRecord[];
  categories: CategoryCalculationOutput[];
  nominations: NominationRecord[];
}): Promise<{ bytes: Uint8Array; filename: string }> {
  const { orgName, evaluation, policy, exclusions, categories, nominations } = params;

  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(0.043, 0.145, 0.271);
  const steel = rgb(0.153, 0.298, 0.467);
  const ink = rgb(0.059, 0.106, 0.176);
  const muted = rgb(0.278, 0.333, 0.412);
  const borderGray = rgb(0.839, 0.863, 0.898);

  const pageWidth = 595.28; // A4 pt
  const pageHeight = 841.89;
  const margin = 42;
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin + 20) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const drawTextLine = (
    text: string,
    opts: { x?: number; size?: number; bold?: boolean; color?: ReturnType<typeof rgb> } = {}
  ) => {
    const size = opts.size ?? 10;
    ensureSpace(size + 6);
    page.drawText(safeAscii(text), {
      x: opts.x ?? margin,
      y,
      size,
      font: opts.bold ? fontBold : fontRegular,
      color: opts.color ?? ink,
    });
    y -= size + 5;
  };

  const demoTag = evaluation.is_demo ? " [DEMO]" : "";
  drawTextLine(`Quarterly Reward & Recognition Executive Summary${demoTag}`, {
    size: 16,
    bold: true,
    color: navy,
  });
  drawTextLine(
    `Organisasi: ${orgName} | Evaluasi: ${evaluation.title} | Periode: ${evaluation.quarter} ${evaluation.term_year} (${evaluation.period_label})`,
    { size: 9, color: muted }
  );
  drawTextLine(
    `Status: ${evaluation.status} | Kebijakan Exclusion: ${policy.mode} | Exclusion Aktif: ${exclusions.filter((e) => e.is_active).length}`,
    { size: 9, color: muted }
  );
  y -= 8;

  // Section 1: Category Summary
  drawTextLine("1. Ringkasan 7 Kategori Quarterly R&R", { size: 12, bold: true, color: steel });
  page.drawLine({
    start: { x: margin, y: y + 2 },
    end: { x: pageWidth - margin, y: y + 2 },
    thickness: 1,
    color: borderGray,
  });
  y -= 6;

  for (const cat of categories) {
    ensureSpace(44);
    const s = cat.summary;
    drawTextLine(
      `${cat.categoryName} [${cat.entityScope.toUpperCase()}] - Kandidat: ${s.totalCandidates} | Eligible: ${s.eligibleCandidates} | Excluded: ${s.excludedCandidates}`,
      { size: 9.5, bold: true, color: ink }
    );
    for (const line of wrapText(`Highest Eligible: ${s.highestEligibleDisplay || "-"}`, 95)) {
      drawTextLine(line, { x: margin + 10, size: 8.5, color: muted });
    }
    for (const line of wrapText(`All Scores: ${s.highestAllDisplay || "-"}`, 95)) {
      drawTextLine(line, { x: margin + 10, size: 8.5, color: muted });
    }
    y -= 3;
  }

  // Section 2: Indicator Totals & Month Coverage
  const indicatorReport = buildIndicatorTotalsReport({ evaluation, categories });
  const scoredIndicators = indicatorReport.indicators.filter((i) => i.totalEntities > 0);
  y -= 6;
  drawTextLine("2. Laporan Total Nilai per Indikator & Cakupan Bulan", {
    size: 12,
    bold: true,
    color: steel,
  });
  page.drawLine({
    start: { x: margin, y: y + 2 },
    end: { x: pageWidth - margin, y: y + 2 },
    thickness: 1,
    color: borderGray,
  });
  y -= 6;

  if (scoredIndicators.length === 0) {
    drawTextLine("Belum ada data indikator terhitung untuk diringkas.", { size: 9, color: muted });
  } else {
    const fmtVal = (v: number | null) =>
      v === null || v === undefined ? "-" : String(Math.round(v * 100) / 100);

    for (const ind of scoredIndicators) {
      ensureSpace(34);
      const monthParts = ind.monthTotals
        .map((mt) => `${mt.monthName}: ${fmtVal(mt.sum)}`)
        .join(" | ");
      const cov = ind.coverageDistribution;
      drawTextLine(
        `${ind.categoryName} | ${ind.indicatorName} (${ind.formulaUsed}) - Total Akumulasi: ${fmtVal(
          ind.totalRawSumAllEntities
        )} | Aktif: ${ind.activeMonthsCount}/3 bulan`,
        { size: 9, bold: true, color: ink }
      );
      for (const line of wrapText(
        `Per Bulan: ${monthParts} | Cakupan entitas: 3 bln=${cov.threeMonths}, 2 bln=${cov.twoMonths}, 1 bln=${cov.oneMonth}, kosong=${cov.zeroMonths}${
          cov.manualCount > 0 ? `, manual=${cov.manualCount}` : ""
        }`,
        95
      )) {
        drawTextLine(line, { x: margin + 10, size: 8.5, color: muted });
      }
      y -= 2;
    }
  }

  // Section 3: Nominations
  y -= 6;
  drawTextLine("3. Daftar Nominasi & Status Review", { size: 12, bold: true, color: steel });
  page.drawLine({
    start: { x: margin, y: y + 2 },
    end: { x: pageWidth - margin, y: y + 2 },
    thickness: 1,
    color: borderGray,
  });
  y -= 6;

  if (nominations.length === 0) {
    drawTextLine("Belum ada nominasi tercatat untuk evaluasi ini.", { size: 9, color: muted });
  } else {
    for (const n of nominations) {
      ensureSpace(34);
      const scoreTxt = n.candidate_score !== null && n.candidate_score !== undefined ? String(n.candidate_score) : "-";
      drawTextLine(
        `${n.category_name}: ${n.candidate_name} [${n.status}] (Skor: ${scoreTxt})`,
        { size: 9.5, bold: true, color: ink }
      );
      for (const line of wrapText(`Nominator: ${n.nominator_name} | Alasan: ${n.reason}`, 95)) {
        drawTextLine(line, { x: margin + 10, size: 8.5, color: muted });
      }
      y -= 2;
    }
  }

  // Section 4: Active Exclusions
  y -= 6;
  drawTextLine("4. Ringkasan Exclusion List Aktif", { size: 12, bold: true, color: steel });
  page.drawLine({
    start: { x: margin, y: y + 2 },
    end: { x: pageWidth - margin, y: y + 2 },
    thickness: 1,
    color: borderGray,
  });
  y -= 6;

  const activeEx = exclusions.filter((e) => e.is_active);
  if (activeEx.length === 0) {
    drawTextLine("Tidak ada data pengecualian aktif.", { size: 9, color: muted });
  } else {
    for (const ex of activeEx) {
      ensureSpace(24);
      drawTextLine(
        `${ex.entity_name} (${ex.entity_type.toUpperCase()}) - ${ex.previous_quarter} ${ex.previous_term_year} [${ex.awarded_category}]`,
        { size: 9, bold: true, color: ink }
      );
      for (const line of wrapText(`Alasan: ${ex.reason}`, 95)) {
        drawTextLine(line, { x: margin + 10, size: 8.5, color: muted });
      }
    }
  }

  const bytes = await pdfDoc.save();
  const filename = `Quarterly_RnR_Summary_${evaluation.term_year}_${evaluation.quarter}.pdf`;
  return { bytes, filename };
}

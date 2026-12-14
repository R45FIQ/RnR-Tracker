import { MONTH_ALIASES, MONTH_NAMES_ID } from "@/lib/constants";
import type { ParsedSpreadsheetPayload, ValidationIssue, ValidationResult } from "@/types/rnr";
import { normalizeEntityName } from "./normalizer";

export function detectPeriodHints(
  filename: string,
  titleHints: string[]
): { months: number[]; years: number[] } {
  let haystack = [filename, ...(titleHints || [])].join(" ").toLowerCase();
  haystack = haystack.replace(/[_\-./]+/g, " ");

  const detectedMonths = new Set<number>();
  for (const [token, monthNum] of Object.entries(MONTH_ALIASES)) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(haystack)) {
      detectedMonths.add(monthNum);
    }
  }

  const detectedYears = new Set<number>();
  const yearMatches = haystack.match(/\b(20\d{2})\b/g) || [];
  for (const y of yearMatches) {
    detectedYears.add(Number(y));
  }

  return {
    months: Array.from(detectedMonths).sort((a, b) => a - b),
    years: Array.from(detectedYears).sort((a, b) => a - b),
  };
}

export function validateParsedReport(
  parsedPayload: ParsedSpreadsheetPayload,
  targetMonthNumber: number,
  targetCalendarYear: number
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const blocks = parsedPayload.blocks || [];

  if (blocks.length === 0) {
    issues.push({
      severity: "CRITICAL",
      code: "NO_DATA_BLOCKS",
      message: "Tidak ditemukan tabel kategori R&R dengan kolom Name/Nama yang valid di file ini.",
      details: {},
    });
  }

  const hints = detectPeriodHints(parsedPayload.filename || "", parsedPayload.titleHints || []);
  if (hints.months.length > 0 && !hints.months.includes(targetMonthNumber)) {
    const detectedLabels = hints.months.map((m) => MONTH_NAMES_ID[m] || String(m)).join(", ");
    const targetLabel = MONTH_NAMES_ID[targetMonthNumber] || String(targetMonthNumber);
    issues.push({
      severity: "WARNING",
      code: "PERIOD_MISMATCH",
      message: `Nama file/judul menyebut bulan (${detectedLabels}), sedangkan slot target adalah ${targetLabel} ${targetCalendarYear}. Pastikan file sudah benar sebelum konfirmasi.`,
      details: { detectedMonths: hints.months, targetMonth: targetMonthNumber },
    });
  }

  if (hints.years.length > 0 && !hints.years.includes(targetCalendarYear)) {
    issues.push({
      severity: "WARNING",
      code: "PERIOD_YEAR_MISMATCH",
      message: `Tahun pada file/judul (${hints.years.join(", ")}) berbeda dengan tahun slot target (${targetCalendarYear}).`,
      details: { detectedYears: hints.years, targetYear: targetCalendarYear },
    });
  }

  let totalRows = 0;
  let emptyCellsCount = 0;
  let zeroCellsCount = 0;
  let invalidCellsCount = 0;

  for (const block of blocks) {
    const bIdx = block.blockIndex;
    const catName = block.monthlyCategory;
    const sheetName = block.sheetName;
    const indicators = block.indicators || [];
    const rows = block.rows || [];
    const blankRows = block.blankNameRows || [];

    if (indicators.length === 0) {
      issues.push({
        severity: "WARNING",
        code: "MISSING_REQUIRED_COLUMNS",
        message: `Kategori '${catName}' (sheet ${sheetName}) tidak memiliki kolom indikator di sebelah kiri Result.`,
        details: { blockIndex: bIdx, category: catName },
      });
    }

    if (blankRows.length > 0) {
      const rowNums = blankRows.slice(0, 10).map((r) => String(r.rowNumber));
      const suffix = blankRows.length > 10 ? "..." : "";
      issues.push({
        severity: "WARNING",
        code: "BLANK_NAME_ROW",
        message: `Kategori '${catName}' memiliki ${blankRows.length} baris tanpa nama (baris ${rowNums.join(", ")}${suffix}) yang dilewati.`,
        details: { blockIndex: bIdx, count: blankRows.length, rows: blankRows },
      });
    }

    const seenKeys = new Map<string, number[]>();
    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx];
      totalRows += 1;
      const normKey =
        (row.rawMemberCode || "").trim().toLowerCase() || normalizeEntityName(row.entityName);
      if (normKey) {
        const list = seenKeys.get(normKey) || [];
        list.push(row.rowNumber);
        seenKeys.set(normKey, list);
      }

      let rowNumericSum = 0;
      let hasNumericCell = false;
      for (let cIdx = 0; cIdx < (row.cells || []).length; cIdx++) {
        const cell = row.cells[cIdx];
        if (cell.valueStatus === "EMPTY") {
          emptyCellsCount += 1;
        } else if (cell.valueStatus === "VALID" && cell.numericValue !== null) {
          hasNumericCell = true;
          rowNumericSum += cell.numericValue;
          if (cell.numericValue === 0) zeroCellsCount += 1;
        } else if (cell.valueStatus === "INVALID") {
          invalidCellsCount += 1;
          issues.push({
            severity: "CRITICAL",
            code: "INVALID_VALUE_FORMAT",
            message: `Nilai tidak valid '${cell.rawValue}' pada ${catName} baris ${row.rowNumber} (${row.entityName}), kolom '${cell.indicatorName}'.`,
            details: {
              blockIndex: bIdx,
              rowIndex: rIdx,
              cellIndex: cIdx,
              rowNumber: row.rowNumber,
              sheetName,
              category: catName,
              entityName: row.entityName,
              indicatorName: cell.indicatorName,
              rawValue: cell.rawValue,
            },
          });
        }
      }

      if (row.rawResultValue !== null && row.rawResultValue !== undefined && hasNumericCell) {
        if (Math.abs(rowNumericSum - row.rawResultValue) > 1e-6) {
          issues.push({
            severity: "WARNING",
            code: "RESULT_SUM_MISMATCH",
            message: `Pada ${catName} baris ${row.rowNumber} (${row.entityName}), jumlah indikator (${rowNumericSum}) berbeda dengan kolom Result (${row.rawResultValue}).`,
            details: {
              blockIndex: bIdx,
              rowNumber: row.rowNumber,
              entityName: row.entityName,
              indicatorSum: rowNumericSum,
              rawResult: row.rawResultValue,
            },
          });
        }
      }
    }

    for (const [normKey, rowNumbers] of seenKeys.entries()) {
      if (rowNumbers.length > 1) {
        issues.push({
          severity: "CRITICAL",
          code: "DUPLICATE_MEMBER_IN_CATEGORY",
          message: `Duplikasi entitas '${normKey}' dalam kategori '${catName}' pada baris ${rowNumbers.join(", ")}.`,
          details: {
            blockIndex: bIdx,
            category: catName,
            normalizedKey: normKey,
            rowNumbers,
          },
        });
      }
    }
  }

  if (emptyCellsCount > 0 || zeroCellsCount > 0) {
    issues.push({
      severity: "INFO",
      code: "EMPTY_CELLS_SUMMARY",
      message: `Terdeteksi ${emptyCellsCount} sel kosong (dipertahankan sebagai EMPTY, bukan 0) dan ${zeroCellsCount} nilai 0 eksplisit.`,
      details: { emptyCells: emptyCellsCount, zeroCells: zeroCellsCount },
    });
  }

  const criticalCount = issues.filter((i) => i.severity === "CRITICAL").length;
  const warningCount = issues.filter((i) => i.severity === "WARNING").length;
  const infoCount = issues.filter((i) => i.severity === "INFO").length;

  return {
    validationStatus: criticalCount > 0 ? "HAS_CRITICAL" : "READY_TO_CONFIRM",
    canConfirm: criticalCount === 0,
    criticalCount,
    warningCount,
    infoCount,
    stats: {
      blocksCount: blocks.length,
      totalRows,
      emptyCells: emptyCellsCount,
      zeroCells: zeroCellsCount,
      invalidCells: invalidCellsCount,
    },
    issues,
  };
}

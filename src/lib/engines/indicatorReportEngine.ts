import { getQuarterMonths } from "@/lib/constants";
import type {
  CalculatedIndicatorResult,
  CategoryCalculationOutput,
  FormulaType,
  IndicatorEntityBreakdown,
  IndicatorMonthTotal,
  IndicatorSummaryRow,
  IndicatorTotalsReport,
  QuarterCode,
  ValueStatus,
} from "@/types/rnr";

export interface CellMonthCoverage {
  slotValues: Record<1 | 2 | 3, number | null>;
  slotStatuses: Record<1 | 2 | 3, ValueStatus>;
  validMonthSlots: Array<1 | 2 | 3>;
  validMonthCount: number;
  validMonthNames: string[];
  rawTotalAcrossMonths: number | null;
  isManual: boolean;
  shortLabel: string;
  tooltipText: string;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function formatCompactScore(n: number | null): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "-";
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

function parseRawSlotFallback(raw: string | null | undefined): {
  value: number | null;
  status: ValueStatus;
} {
  if (raw === null || raw === undefined) {
    return { value: null, status: "NOT_RECORDED" };
  }
  const trimmed = String(raw).trim();
  if (!trimmed) {
    return { value: null, status: "EMPTY" };
  }
  const upper = trimmed.toUpperCase();
  if (upper === "EMPTY") {
    return { value: null, status: "EMPTY" };
  }
  if (upper === "N/A" || upper === "NA") {
    return { value: null, status: "NOT_AVAILABLE" };
  }
  const normalizedNum = trimmed.replace(",", ".");
  const parsed = Number(normalizedNum);
  if (Number.isFinite(parsed) && /^[-+]?\d+(?:[.,]\d+)?$/.test(trimmed)) {
    return { value: parsed, status: "VALID" };
  }
  return { value: null, status: "INVALID" };
}

export function getCellMonthCoverage(
  cell: CalculatedIndicatorResult | null | undefined,
  monthNames: [string, string, string] = ["Bulan 1", "Bulan 2", "Bulan 3"]
): CellMonthCoverage {
  const isManual = Boolean(
    cell && (cell.valueStatus === "MANUAL" || cell.formulaUsed === "MANUAL")
  );

  const slotValues: Record<1 | 2 | 3, number | null> = { 1: null, 2: null, 3: null };
  const slotStatuses: Record<1 | 2 | 3, ValueStatus> = {
    1: "NOT_RECORDED",
    2: "NOT_RECORDED",
    3: "NOT_RECORDED",
  };

  const traceMonths = cell?.trace?.months;
  const rawSources: Record<1 | 2 | 3, string | null | undefined> = {
    1: cell?.sourceMonth1,
    2: cell?.sourceMonth2,
    3: cell?.sourceMonth3,
  };

  const validMonthSlots: Array<1 | 2 | 3> = [];
  const validMonthNames: string[] = [];

  for (const slot of [1, 2, 3] as const) {
    const slotKey = `slot_${slot}` as "slot_1" | "slot_2" | "slot_3";
    const traceSlot = traceMonths ? traceMonths[slotKey] : null;

    if (traceSlot) {
      slotStatuses[slot] = traceSlot.valueStatus;
      if (
        traceSlot.valueStatus === "VALID" &&
        traceSlot.numericValue !== null &&
        Number.isFinite(Number(traceSlot.numericValue))
      ) {
        const val = Number(traceSlot.numericValue);
        slotValues[slot] = val;
        validMonthSlots.push(slot);
        validMonthNames.push(monthNames[slot - 1]);
      }
    } else if (!traceMonths) {
      const fb = parseRawSlotFallback(rawSources[slot]);
      slotStatuses[slot] = fb.status;
      if (fb.status === "VALID" && fb.value !== null) {
        slotValues[slot] = fb.value;
        validMonthSlots.push(slot);
        validMonthNames.push(monthNames[slot - 1]);
      }
    }
  }

  const validMonthCount = validMonthSlots.length;
  let rawTotalAcrossMonths: number | null = null;
  if (isManual) {
    rawTotalAcrossMonths =
      cell?.calculatedValue !== null &&
      cell?.calculatedValue !== undefined &&
      Number.isFinite(Number(cell.calculatedValue))
        ? round4(Number(cell.calculatedValue))
        : null;
  } else if (validMonthCount > 0) {
    const sum = validMonthSlots.reduce((acc, slot) => acc + (slotValues[slot] ?? 0), 0);
    rawTotalAcrossMonths = round4(sum);
  }

  let shortLabel = "Kosong";
  if (isManual) {
    shortLabel = "Manual";
  } else if (validMonthCount > 0) {
    shortLabel = `${validMonthCount}/3 bln`;
  }

  let tooltipText: string;
  if (isManual) {
    tooltipText = `Input manual: ${formatCompactScore(rawTotalAcrossMonths)}`;
  } else {
    const parts = ([1, 2, 3] as const).map(
      (s) => `${monthNames[s - 1]}: ${formatCompactScore(slotValues[s])}`
    );
    tooltipText = `${parts.join(", ")} | Total: ${formatCompactScore(
      rawTotalAcrossMonths
    )} dari ${validMonthCount} bulan`;
  }

  return {
    slotValues,
    slotStatuses,
    validMonthSlots,
    validMonthCount,
    validMonthNames,
    rawTotalAcrossMonths,
    isManual,
    shortLabel,
    tooltipText,
  };
}

export function buildIndicatorTotalsReport(params: {
  evaluation: {
    term_year: number;
    quarter: string;
    period_label: string;
  };
  categories: CategoryCalculationOutput[];
}): IndicatorTotalsReport {
  const { evaluation, categories } = params;
  const qNorm = String(evaluation.quarter || "Q2").trim().toUpperCase();
  const quarter: QuarterCode =
    qNorm === "Q1" || qNorm === "Q2" || qNorm === "Q3" || qNorm === "Q4"
      ? qNorm
      : "Q2";

  const quarterSlots = getQuarterMonths(evaluation.term_year, quarter);
  const monthSlots = quarterSlots.map((s) => ({
    slot: s.slot,
    monthName: s.monthNameId,
    calendarYear: s.calendarYear,
  }));
  const monthNames: [string, string, string] = [
    monthSlots[0].monthName,
    monthSlots[1].monthName,
    monthSlots[2].monthName,
  ];

  const indicators: IndicatorSummaryRow[] = [];

  for (const cat of categories) {
    for (const indicatorName of cat.indicators) {
      let formulaUsed: FormulaType = "NEEDS_CONFIG";
      const entities: IndicatorEntityBreakdown[] = [];

      const slotSums: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
      const slotValidCounts: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };

      let threeMonths = 0;
      let twoMonths = 0;
      let oneMonth = 0;
      let zeroMonths = 0;
      let manualCount = 0;

      let rawSumAll = 0;
      let hasAnyRawTotal = false;

      const calcValues: number[] = [];

      for (const row of cat.rows) {
        const cell = row.indicators[indicatorName] || null;
        if (cell && formulaUsed === "NEEDS_CONFIG") {
          formulaUsed = cell.formulaUsed;
        }

        const cov = getCellMonthCoverage(cell, monthNames);
        const calcVal =
          cell?.calculatedValue !== null &&
          cell?.calculatedValue !== undefined &&
          Number.isFinite(Number(cell.calculatedValue))
            ? round4(Number(cell.calculatedValue))
            : null;

        if (calcVal !== null) {
          calcValues.push(calcVal);
        }

        if (cov.rawTotalAcrossMonths !== null) {
          rawSumAll += cov.rawTotalAcrossMonths;
          hasAnyRawTotal = true;
        }

        for (const s of [1, 2, 3] as const) {
          const val = cov.slotValues[s];
          if (cov.slotStatuses[s] === "VALID" && val !== null) {
            slotSums[s] += val;
            slotValidCounts[s] += 1;
          }
        }

        if (cov.isManual) {
          manualCount += 1;
        } else if (cov.validMonthCount === 3) {
          threeMonths += 1;
        } else if (cov.validMonthCount === 2) {
          twoMonths += 1;
        } else if (cov.validMonthCount === 1) {
          oneMonth += 1;
        } else {
          zeroMonths += 1;
        }

        entities.push({
          entityId: row.entityId,
          entityName: row.entityName,
          entityType: row.entityType,
          eligibilityStatus: row.eligibilityStatus,
          month1Value: cov.slotValues[1],
          month1Status: cov.slotStatuses[1],
          month2Value: cov.slotValues[2],
          month2Status: cov.slotStatuses[2],
          month3Value: cov.slotValues[3],
          month3Status: cov.slotStatuses[3],
          validMonthSlots: cov.validMonthSlots,
          validMonthCount: cov.validMonthCount,
          validMonthNames: cov.validMonthNames,
          rawTotalAcrossMonths: cov.rawTotalAcrossMonths,
          calculatedValue: calcVal,
          formulaUsed: cell?.formulaUsed || formulaUsed,
          valueStatus: cell?.valueStatus || "MISSING_DATA",
          isManual: cov.isManual,
        });
      }

      entities.sort((a, b) => {
        const aRaw = a.rawTotalAcrossMonths;
        const bRaw = b.rawTotalAcrossMonths;
        if (aRaw === null && bRaw !== null) return 1;
        if (aRaw !== null && bRaw === null) return -1;
        if (aRaw !== null && bRaw !== null && aRaw !== bRaw) return bRaw - aRaw;

        const aCalc = a.calculatedValue;
        const bCalc = b.calculatedValue;
        if (aCalc === null && bCalc !== null) return 1;
        if (aCalc !== null && bCalc === null) return -1;
        if (aCalc !== null && bCalc !== null && aCalc !== bCalc) return bCalc - aCalc;

        return a.entityName.localeCompare(b.entityName);
      });

      const totalEntities = entities.length;
      const monthTotals: IndicatorMonthTotal[] = monthSlots.map((ms) => {
        const validCount = slotValidCounts[ms.slot];
        return {
          slot: ms.slot,
          monthName: ms.monthName,
          calendarYear: ms.calendarYear,
          sum: validCount > 0 ? round4(slotSums[ms.slot]) : null,
          validEntityCount: validCount,
          emptyEntityCount: totalEntities - validCount,
        };
      });

      const activeMonthSlots = monthTotals
        .filter((mt) => mt.validEntityCount > 0)
        .map((mt) => mt.slot);
      const activeMonthNames = monthTotals
        .filter((mt) => mt.validEntityCount > 0)
        .map((mt) => mt.monthName);

      const scoredEntities = calcValues.length;
      const totalCalculatedAllEntities =
        scoredEntities > 0
          ? round4(calcValues.reduce((acc, v) => acc + v, 0))
          : null;

      indicators.push({
        categoryCode: cat.categoryCode,
        categoryName: cat.categoryName,
        groupName: cat.groupName,
        entityScope: cat.entityScope,
        indicatorName,
        formulaUsed,
        totalEntities,
        scoredEntities,
        totalRawSumAllEntities: hasAnyRawTotal ? round4(rawSumAll) : null,
        totalCalculatedAllEntities,
        averageCalculated:
          scoredEntities > 0 && totalCalculatedAllEntities !== null
            ? round4(totalCalculatedAllEntities / scoredEntities)
            : null,
        maxCalculated: scoredEntities > 0 ? round4(Math.max(...calcValues)) : null,
        minCalculated: scoredEntities > 0 ? round4(Math.min(...calcValues)) : null,
        activeMonthSlots,
        activeMonthsCount: activeMonthSlots.length,
        activeMonthNames,
        monthTotals,
        coverageDistribution: {
          threeMonths,
          twoMonths,
          oneMonth,
          zeroMonths,
          manualCount,
        },
        entities,
      });
    }
  }

  return {
    termYear: evaluation.term_year,
    quarter,
    periodLabel: evaluation.period_label,
    monthSlots,
    indicators,
  };
}

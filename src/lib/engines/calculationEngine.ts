import { QUARTERLY_CATEGORIES } from "@/lib/constants";
import type {
  CalculatedIndicatorResult,
  CalculatedValueStatus,
  CategoryCalculationOutput,
  CellTraceSlot,
  EntityScope,
  ExclusionPolicy,
  ExclusionRecord,
  FormulaType,
  IndicatorMappingRecord,
  RankedEntityRow,
  SourceType,
} from "@/types/rnr";
import { evaluateEntityEligibility } from "./exclusionEngine";
import { computeCategoryRankings } from "./rankingEngine";

export interface MonthlyScoreInputRow {
  monthly_report_id: string;
  month_slot: number;
  entity_type: EntityScope;
  entity_id: string;
  monthly_category: string;
  indicator_name: string;
  raw_value: string;
  numeric_value: number | null;
  value_status: "VALID" | "EMPTY" | "NOT_AVAILABLE" | "NOT_RECORDED" | "INVALID";
  row_number: number | null;
  sheet_name: string | null;
}

export interface ManualValueInputRow {
  quarterly_category_code: string;
  quarterly_indicator: string;
  entity_type: EntityScope;
  entity_id: string;
  value: number | null;
  notes: string;
  updated_by: string;
}

export interface EntityCatalogItem {
  id: string;
  name: string;
  roleGroup: string;
}

export interface BlockingIndicatorInfo {
  id: string;
  quarterlyCategoryCode: string;
  quarterlyCategoryName: string;
  quarterlyIndicator: string;
  entityScope: EntityScope;
}

export class BlockingConfigurationError extends Error {
  blockers: BlockingIndicatorInfo[];
  constructor(blockers: BlockingIndicatorInfo[]) {
    const names = blockers
      .slice(0, 5)
      .map((b) => `${b.quarterlyCategoryName} -> ${b.quarterlyIndicator}`)
      .join(", ");
    const suffix = blockers.length > 5 ? ` (+${blockers.length - 5} lainnya)` : "";
    super(`Terdapat ${blockers.length} indikator wajib berstatus NEEDS CONFIGURATION: ${names}${suffix}`);
    this.blockers = blockers;
  }
}

export function aggregateMonthlyValues(params: {
  formula: FormulaType;
  sourceType: SourceType;
  slotCells: Partial<Record<1 | 2 | 3, CellTraceSlot>>;
  manualEntry: { value: number | null; notes: string; updated_by: string } | null;
}): {
  calculatedValue: number | null;
  valueStatus: CalculatedValueStatus;
  expression: string;
} {
  const { formula, sourceType, slotCells, manualEntry } = params;

  if (formula === "NEEDS_CONFIG") {
    return {
      calculatedValue: null,
      valueStatus: "NEEDS_CONFIGURATION",
      expression: "Menunggu konfigurasi formula",
    };
  }

  if (sourceType === "NOT_AVAILABLE") {
    return {
      calculatedValue: null,
      valueStatus: "MISSING_DATA",
      expression: "Ditandai tidak tersedia di sumber bulanan",
    };
  }

  if (formula === "MANUAL" || sourceType === "MANUAL") {
    if (manualEntry && manualEntry.value !== null && manualEntry.value !== undefined) {
      const val = Number(manualEntry.value);
      return {
        calculatedValue: val,
        valueStatus: "MANUAL",
        expression: `Input manual evaluator = ${val}`,
      };
    }
    return {
      calculatedValue: null,
      valueStatus: "EMPTY",
      expression: "Input manual belum diisi",
    };
  }

  const validPairs: Array<{ slot: 1 | 2 | 3; value: number }> = [];
  for (const slot of [1, 2, 3] as const) {
    const cell = slotCells[slot];
    if (cell && cell.valueStatus === "VALID" && cell.numericValue !== null) {
      validPairs.push({ slot, value: Number(cell.numericValue) });
    }
  }

  if (validPairs.length === 0) {
    const hasAnyRow = [1, 2, 3].some((s) => Boolean(slotCells[s as 1 | 2 | 3]));
    if (hasAnyRow) {
      return {
        calculatedValue: null,
        valueStatus: "EMPTY",
        expression: "Sel kosong pada semua bulan yang tersedia (bukan 0)",
      };
    }
    return {
      calculatedValue: null,
      valueStatus: "MISSING_DATA",
      expression: "Entitas atau indikator tidak tercatat pada bulan 1..3",
    };
  }

  const vals = validPairs.map((p) => p.value);
  const round4 = (n: number) => Math.round(n * 10000) / 10000;

  if (formula === "SUM") {
    const res = round4(vals.reduce((a, b) => a + b, 0));
    return {
      calculatedValue: res,
      valueStatus: "CALCULATED",
      expression: `SUM(${validPairs.map((p) => `B${p.slot}=${p.value}`).join(", ")}) = ${res}`,
    };
  }

  if (formula === "AVERAGE") {
    const res = round4(vals.reduce((a, b) => a + b, 0) / vals.length);
    return {
      calculatedValue: res,
      valueStatus: "CALCULATED",
      expression: `AVERAGE((${vals.join(" + ")}) / ${vals.length}) = ${res}`,
    };
  }

  if (formula === "MAX") {
    const res = round4(Math.max(...vals));
    return {
      calculatedValue: res,
      valueStatus: "CALCULATED",
      expression: `MAX(${vals.join(", ")}) = ${res}`,
    };
  }

  if (formula === "MIN") {
    const res = round4(Math.min(...vals));
    return {
      calculatedValue: res,
      valueStatus: "CALCULATED",
      expression: `MIN(${vals.join(", ")}) = ${res}`,
    };
  }

  if (formula === "LATEST") {
    const latest = validPairs[validPairs.length - 1];
    const res = round4(latest.value);
    return {
      calculatedValue: res,
      valueStatus: "CALCULATED",
      expression: `LATEST(Bulan ${latest.slot}) = ${res}`,
    };
  }

  throw new Error(`Formula tidak dikenali: ${formula}`);
}

export function computeEvaluationScores(params: {
  evaluationId: string;
  isDemo: boolean;
  actor: string;
  mappings: IndicatorMappingRecord[];
  monthlyScores: MonthlyScoreInputRow[];
  reportFilenames: Record<string, string>;
  manualValues: ManualValueInputRow[];
  entitiesByScope: {
    individual: EntityCatalogItem[];
    department: EntityCatalogItem[];
    functional: EntityCatalogItem[];
  };
  exclusionPolicy: ExclusionPolicy;
  activeExclusions: ExclusionRecord[];
  targetCategories?: string[];
}): {
  evaluationId: string;
  canCommit: boolean;
  blockingIndicators: BlockingIndicatorInfo[];
  exclusionPolicy: ExclusionPolicy;
  categories: CategoryCalculationOutput[];
  calculatedAt: string;
} {
  const {
    evaluationId,
    isDemo,
    actor,
    mappings,
    monthlyScores,
    reportFilenames,
    manualValues,
    entitiesByScope,
    exclusionPolicy,
    activeExclusions,
    targetCategories,
  } = params;

  const activeMappings =
    targetCategories && targetCategories.length > 0
      ? mappings.filter((m) => targetCategories.includes(m.quarterly_category_code))
      : mappings;

  const blockingIndicators: BlockingIndicatorInfo[] = activeMappings
    .filter((m) => m.is_required && (m.status === "NEEDS_CONFIGURATION" || m.formula === "NEEDS_CONFIG"))
    .map((m) => ({
      id: m.id,
      quarterlyCategoryCode: m.quarterly_category_code,
      quarterlyCategoryName: m.quarterly_category_name,
      quarterlyIndicator: m.quarterly_indicator,
      entityScope: m.entity_scope,
    }));

  // Index monthly scores
  const scoreIndex = new Map<string, CellTraceSlot>();
  const scoreIndexAnyCat = new Map<string, CellTraceSlot>();
  for (const s of monthlyScores) {
    if (!s.entity_id) continue;
    const catL = (s.monthly_category || "").trim().toLowerCase();
    const indL = (s.indicator_name || "").trim().toLowerCase();
    const slotRec: CellTraceSlot = {
      rawValue: s.raw_value || "",
      numericValue: s.numeric_value,
      valueStatus: s.value_status,
      rowNumber: s.row_number,
      sheetName: s.sheet_name,
      monthlyCategory: s.monthly_category,
      reportId: s.monthly_report_id,
      filename: reportFilenames[s.monthly_report_id] || "",
    };
    scoreIndex.set(`${s.entity_type}|${s.entity_id}|${catL}|${indL}|${s.month_slot}`, slotRec);
    const anyKey = `${s.entity_type}|${s.entity_id}|${indL}|${s.month_slot}`;
    if (!scoreIndexAnyCat.has(anyKey)) {
      scoreIndexAnyCat.set(anyKey, slotRec);
    }
  }

  const manualIndex = new Map<string, { value: number | null; notes: string; updated_by: string }>();
  for (const mv of manualValues) {
    manualIndex.set(
      `${mv.quarterly_category_code}|${mv.quarterly_indicator}|${mv.entity_type}|${mv.entity_id}`,
      { value: mv.value, notes: mv.notes, updated_by: mv.updated_by }
    );
  }

  const mappingsByCat = new Map<string, IndicatorMappingRecord[]>();
  for (const m of activeMappings) {
    const arr = mappingsByCat.get(m.quarterly_category_code) || [];
    arr.push(m);
    mappingsByCat.set(m.quarterly_category_code, arr);
  }

  const calculatedAt = new Date().toISOString();
  const categoriesOutput: CategoryCalculationOutput[] = [];

  for (const catMeta of QUARTERLY_CATEGORIES) {
    const catMappings = mappingsByCat.get(catMeta.code);
    if (!catMappings) continue;

    const entityScope = catMeta.entityScope;
    const cohortFilter = catMappings[0]?.cohort_filter || catMeta.defaultCohort;
    let entities = entitiesByScope[entityScope] || [];
    if (entityScope === "individual") {
      const cf = cohortFilter.toUpperCase();
      if (cf === "VP_MB" || cf === "GB") {
        entities = entities.filter((e) => (e.roleGroup || "").toUpperCase() === cf);
      }
    }

    const entityRows: RankedEntityRow[] = entities.map((ent) => {
      const indResults: Record<string, CalculatedIndicatorResult | null> = {};
      let weightedTotal = 0;
      let hasAnyValidIndicator = false;

      for (const m of catMappings) {
        const srcCatL = (m.source_monthly_category || "").trim().toLowerCase();
        const srcIndL = (m.source_monthly_indicator || "").trim().toLowerCase();
        const slotCells: Partial<Record<1 | 2 | 3, CellTraceSlot>> = {};

        if (m.source_type === "MONTHLY_INDICATOR" && srcIndL) {
          for (const slot of [1, 2, 3] as const) {
            let cell = srcCatL
              ? scoreIndex.get(`${entityScope}|${ent.id}|${srcCatL}|${srcIndL}|${slot}`)
              : undefined;
            if (!cell) {
              cell = scoreIndexAnyCat.get(`${entityScope}|${ent.id}|${srcIndL}|${slot}`);
            }
            if (cell) {
              slotCells[slot] = cell;
            }
          }
        }

        const manualEntry =
          manualIndex.get(`${catMeta.code}|${m.quarterly_indicator}|${entityScope}|${ent.id}`) || null;

        const { calculatedValue, valueStatus, expression } = aggregateMonthlyValues({
          formula: m.formula,
          sourceType: m.source_type,
          slotCells,
          manualEntry,
        });

        if (calculatedValue !== null) {
          hasAnyValidIndicator = true;
          weightedTotal += calculatedValue * Number(m.weight || 1);
        }

        const slotStr = (s: 1 | 2 | 3): string | null => {
          const c = slotCells[s];
          if (!c) return null;
          return c.valueStatus === "EMPTY" ? "EMPTY" : c.rawValue;
        };

        indResults[m.quarterly_indicator] = {
          calculatedValue,
          valueStatus,
          formulaUsed: m.formula,
          expression,
          sourceMonth1: slotStr(1),
          sourceMonth2: slotStr(2),
          sourceMonth3: slotStr(3),
          trace: {
            categoryCode: catMeta.code,
            indicator: m.quarterly_indicator,
            formula: m.formula,
            weight: Number(m.weight || 1),
            sourceType: m.source_type,
            sourceMonthlyCategory: m.source_monthly_category,
            sourceMonthlyIndicator: m.source_monthly_indicator,
            expression,
            months: {
              slot_1: slotCells[1] || null,
              slot_2: slotCells[2] || null,
              slot_3: slotCells[3] || null,
            },
            manualEntry,
            calculatedValue,
            valueStatus,
            calculatedBy: actor,
            calculatedAt,
          },
        };
      }

      const totalResult = hasAnyValidIndicator ? Math.round(weightedTotal * 10000) / 10000 : null;
      const resultStatus = hasAnyValidIndicator ? "CALCULATED" : "INCOMPLETE_DATA";

      const elig = evaluateEntityEligibility({
        categoryCode: catMeta.code,
        entityType: entityScope,
        entityId: ent.id,
        entityName: ent.name,
        isDemo,
        policy: exclusionPolicy,
        activeExclusions,
      });

      return {
        entityType: entityScope,
        entityId: ent.id,
        entityName: ent.name,
        roleGroup: ent.roleGroup,
        indicators: indResults,
        totalResult,
        resultStatus,
        originalRank: null,
        eligibleRank: null,
        isTie: false,
        tieGroupSize: 1,
        manualTieBreakRank: null,
        tieBreakNote: null,
        eligibilityStatus: elig.eligibilityStatus,
        exclusionRecordId: elig.exclusionRecordId,
        exclusionReason: elig.exclusionReason,
      };
    });

    const { rows: rankedRows, summary } = computeCategoryRankings(entityRows, catMeta);

    categoriesOutput.push({
      categoryCode: catMeta.code,
      categoryName: catMeta.name,
      groupName: catMeta.groupName,
      entityScope,
      cohortFilter,
      indicators: catMappings.map((m) => m.quarterly_indicator),
      rows: rankedRows,
      summary,
    });
  }

  return {
    evaluationId,
    canCommit: blockingIndicators.length === 0,
    blockingIndicators,
    exclusionPolicy,
    categories: categoriesOutput,
    calculatedAt,
  };
}

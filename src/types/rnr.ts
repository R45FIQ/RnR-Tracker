export type EntityScope = "individual" | "department" | "functional";
export type QuarterCode = "Q1" | "Q2" | "Q3" | "Q4";
export type RoleGroup = "VP_MB" | "GB" | "UNASSIGNED";
export type FormulaType = "SUM" | "AVERAGE" | "MAX" | "MIN" | "LATEST" | "MANUAL" | "NEEDS_CONFIG";
export type SourceType = "MONTHLY_INDICATOR" | "DERIVED" | "MANUAL" | "NOT_AVAILABLE";
export type ValueStatus = "VALID" | "EMPTY" | "NOT_AVAILABLE" | "NOT_RECORDED" | "INVALID";
export type CalculatedValueStatus =
  | "CALCULATED"
  | "EMPTY"
  | "MISSING_DATA"
  | "MANUAL"
  | "NEEDS_CONFIGURATION";
export type ExclusionPolicyMode = "UNCONFIRMED" | "ALL_CATEGORIES" | "SPECIFIC_CATEGORIES";
export type EligibilityStatus =
  | "ELIGIBLE"
  | "EXCLUDED"
  | "PENDING_EXCLUSION_CONFIRMATION";
export type NominationStatus =
  | "Recommended"
  | "Nominated"
  | "Under Review"
  | "Approved"
  | "Rejected"
  | "Excluded";

export interface QuarterMonthSlot {
  slot: 1 | 2 | 3;
  monthNumber: number;
  calendarYear: number;
  monthNameId: string;
  monthNameEn: string;
  label: string;
}

export interface QuarterlyIndicatorMeta {
  name: string;
  isRequired: boolean;
  hintCategory: string | null;
  hintIndicator: string | null;
}

export interface QuarterlyCategoryMeta {
  code: string;
  name: string;
  groupName: "Individual Recognition" | "SELADA";
  entityScope: EntityScope;
  defaultCohort: string;
  sortOrder: number;
  highestLabel: string;
  indicators: QuarterlyIndicatorMeta[];
}

export interface SpecialRecognitionMeta {
  code: string;
  name: string;
  entityScope: EntityScope;
  sortOrder: number;
}

export interface ParsedCell {
  indicatorName: string;
  rawValue: string;
  numericValue: number | null;
  valueStatus: ValueStatus;
}

export interface ParsedRow {
  rowNumber: number;
  rawNo: string;
  rawMemberCode: string;
  entityName: string;
  cells: ParsedCell[];
  rawResultStr: string;
  rawResultValue: number | null;
}

export interface BlankNameRow {
  rowNumber: number;
  rawNo: string;
  rawResult: string;
}

export interface ParsedBlock {
  blockIndex: number;
  sheetName: string;
  rawCategoryTitle: string;
  monthlyCategory: string;
  entityScope: EntityScope;
  headerRowNumber: number;
  titleRowNumber: number | null;
  indicators: string[];
  hasResultColumn: boolean;
  rows: ParsedRow[];
  blankNameRows: BlankNameRow[];
  sideHeaders: string[];
  sideMetadata: Array<{ rowNumber: number; values: string[] }>;
}

export interface ParsedSpreadsheetPayload {
  filename: string;
  fileFormat: string;
  sheets: string[];
  titleHints: string[];
  blocks: ParsedBlock[];
}

export interface ValidationIssue {
  severity: "CRITICAL" | "WARNING" | "INFO";
  code: string;
  message: string;
  details: Record<string, unknown>;
}

export interface ValidationResult {
  validationStatus: "HAS_CRITICAL" | "READY_TO_CONFIRM";
  canConfirm: boolean;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  stats: {
    blocksCount: number;
    totalRows: number;
    emptyCells: number;
    zeroCells: number;
    invalidCells: number;
  };
  issues: ValidationIssue[];
}

export interface MatchingEntitySummary {
  entityType: EntityScope;
  entityId: string;
  name: string;
  memberCode: string;
  roleGroup: string;
  slotsPresent: number[];
  missingSlots: number[];
  rawVariants: string[];
}

export interface AmbiguousCandidatePair {
  entityA: {
    id: string;
    name: string;
    slotsPresent: number[];
    roleGroup: string;
  };
  entityB: {
    id: string;
    name: string;
    slotsPresent: number[];
    roleGroup: string;
  };
  similarity: number;
  reason: string;
}

export interface MatchingDiagnostics {
  evaluationId: string;
  uploadedSlots: number[];
  summary: {
    totalEntities: number;
    individualCount: number;
    departmentCount: number;
    functionalCount: number;
    matchedAllThreeCount: number;
    partialPresenceCount: number;
    newMembersCount: number;
    ambiguousCount: number;
  };
  matchedAllThree: MatchingEntitySummary[];
  partialPresence: MatchingEntitySummary[];
  newMembers: MatchingEntitySummary[];
  missingInMonths: MatchingEntitySummary[];
  ambiguousCandidates: AmbiguousCandidatePair[];
}

export interface IndicatorMappingRecord {
  id: string;
  evaluation_id: string | null;
  quarterly_category_code: string;
  quarterly_category_name: string;
  entity_scope: EntityScope;
  quarterly_indicator: string;
  source_type: SourceType;
  source_monthly_category: string | null;
  source_monthly_indicator: string | null;
  formula: FormulaType;
  weight: number;
  is_required: boolean;
  status: "NEEDS_CONFIGURATION" | "CONFIGURED";
  cohort_filter: string;
  notes: string;
  updated_by: string | null;
  updated_at: string;
}

export interface ExclusionPolicy {
  mode: ExclusionPolicyMode;
  isConfirmed: boolean;
  categories: string[];
}

export interface ExclusionRecord {
  id: string;
  entity_type: EntityScope;
  member_id: string | null;
  department_id: string | null;
  functional_id: string | null;
  member_code: string | null;
  entity_name: string;
  normalized_name: string;
  previous_term_year: number;
  previous_quarter: string;
  awarded_category: string;
  scope_type: "USE_SYSTEM_POLICY" | "ALL_CATEGORIES" | "SPECIFIC_CATEGORIES";
  specific_categories: string[];
  reason: string;
  notes: string;
  is_active: boolean;
  is_demo: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface CellTraceSlot {
  rawValue: string;
  numericValue: number | null;
  valueStatus: ValueStatus;
  rowNumber: number | null;
  sheetName: string | null;
  monthlyCategory: string;
  reportId: string;
  filename: string;
}

export interface CellTrace {
  categoryCode: string;
  indicator: string;
  formula: FormulaType;
  weight: number;
  sourceType: SourceType;
  sourceMonthlyCategory: string | null;
  sourceMonthlyIndicator: string | null;
  expression: string;
  months: {
    slot_1: CellTraceSlot | null;
    slot_2: CellTraceSlot | null;
    slot_3: CellTraceSlot | null;
  };
  manualEntry: { value: number | null; notes: string; updated_by: string } | null;
  calculatedValue: number | null;
  valueStatus: CalculatedValueStatus;
  calculatedBy: string;
  calculatedAt: string;
}

export interface CalculatedIndicatorResult {
  calculatedValue: number | null;
  valueStatus: CalculatedValueStatus;
  formulaUsed: FormulaType;
  expression: string;
  sourceMonth1: string | null;
  sourceMonth2: string | null;
  sourceMonth3: string | null;
  trace: CellTrace;
}

export interface RankedEntityRow {
  entityType: EntityScope;
  entityId: string;
  entityName: string;
  roleGroup: string;
  indicators: Record<string, CalculatedIndicatorResult | null>;
  totalResult: number | null;
  resultStatus: "CALCULATED" | "INCOMPLETE_DATA";
  originalRank: number | null;
  eligibleRank: number | null;
  isTie: boolean;
  tieGroupSize: number;
  manualTieBreakRank: number | null;
  tieBreakNote: string | null;
  eligibilityStatus: EligibilityStatus;
  exclusionRecordId: string | null;
  exclusionReason: string | null;
}

export interface CategoryRankingSummary {
  totalCandidates: number;
  scoredCandidates: number;
  eligibleCandidates: number;
  excludedCandidates: number;
  incompleteCandidates: number;
  maxAllScore: number | null;
  highestAllNames: string[];
  highestAllDisplay: string;
  maxEligibleScore: number | null;
  highestEligibleNames: string[];
  highestEligibleDisplay: string;
  hasTies: boolean;
  tieGroups: Array<{ score: number; count: number; entities: string[] }>;
  highestLabel: string;
}

export interface CategoryCalculationOutput {
  categoryCode: string;
  categoryName: string;
  groupName: "Individual Recognition" | "SELADA";
  entityScope: EntityScope;
  cohortFilter: string;
  winnerLimit?: number | null;
  indicators: string[];
  rows: RankedEntityRow[];
  summary: CategoryRankingSummary;
}

export interface NominationRecord {
  id: string;
  evaluation_id: string;
  category_name: string;
  category_code: string | null;
  entity_scope: EntityScope;
  entity_id: string | null;
  candidate_name: string;
  nominator_name: string;
  reason: string;
  candidate_score: number | null;
  nomination_type: "RECOMMENDED" | "MANUAL";
  status: NominationStatus;
  evaluator_notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  history_notes?: Array<{
    id: string;
    previous_status: string | null;
    new_status: string;
    note: string;
    author: string;
    created_at: string;
  }>;
}

export interface IndicatorMonthTotal {
  slot: 1 | 2 | 3;
  monthName: string;
  calendarYear: number;
  sum: number | null;
  validEntityCount: number;
  emptyEntityCount: number;
}

export interface IndicatorEntityBreakdown {
  entityId: string;
  entityName: string;
  entityType: EntityScope;
  eligibilityStatus: EligibilityStatus;
  month1Value: number | null;
  month1Status: ValueStatus;
  month2Value: number | null;
  month2Status: ValueStatus;
  month3Value: number | null;
  month3Status: ValueStatus;
  validMonthSlots: Array<1 | 2 | 3>;
  validMonthCount: number;
  validMonthNames: string[];
  rawTotalAcrossMonths: number | null;
  calculatedValue: number | null;
  formulaUsed: FormulaType;
  valueStatus: CalculatedValueStatus;
  isManual: boolean;
}

export interface IndicatorSummaryRow {
  categoryCode: string;
  categoryName: string;
  groupName: string;
  entityScope: EntityScope;
  indicatorName: string;
  formulaUsed: FormulaType;
  totalEntities: number;
  scoredEntities: number;
  totalRawSumAllEntities: number | null;
  totalCalculatedAllEntities: number | null;
  averageCalculated: number | null;
  maxCalculated: number | null;
  minCalculated: number | null;
  activeMonthSlots: Array<1 | 2 | 3>;
  activeMonthsCount: number;
  activeMonthNames: string[];
  monthTotals: IndicatorMonthTotal[];
  coverageDistribution: {
    threeMonths: number;
    twoMonths: number;
    oneMonth: number;
    zeroMonths: number;
    manualCount: number;
  };
  entities: IndicatorEntityBreakdown[];
}

export interface IndicatorTotalsReport {
  termYear: number;
  quarter: QuarterCode;
  periodLabel: string;
  monthSlots: Array<{ slot: 1 | 2 | 3; monthName: string; calendarYear: number }>;
  indicators: IndicatorSummaryRow[];
}

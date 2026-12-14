import type {
  EntityScope,
  FormulaType,
  NominationStatus,
  QuarterMonthSlot,
  QuarterlyCategoryMeta,
  SpecialRecognitionMeta,
} from "@/types/rnr";

export const STORAGE_BUCKET = "rnr-uploads";

export const MONTH_NAMES_ID: Record<number, string> = {
  1: "Januari",
  2: "Februari",
  3: "Maret",
  4: "April",
  5: "Mei",
  6: "Juni",
  7: "Juli",
  8: "Agustus",
  9: "September",
  10: "Oktober",
  11: "November",
  12: "Desember",
};

export const MONTH_NAMES_EN: Record<number, string> = {
  1: "January",
  2: "February",
  3: "March",
  4: "April",
  5: "May",
  6: "June",
  7: "July",
  8: "August",
  9: "September",
  10: "October",
  11: "November",
  12: "December",
};

export const MONTH_ALIASES: Record<string, number> = {
  januari: 1, january: 1, jan: 1,
  februari: 2, february: 2, feb: 2,
  maret: 3, march: 3, mar: 3,
  april: 4, apr: 4,
  mei: 5, may: 5,
  juni: 6, june: 6, jun: 6,
  juli: 7, july: 7, jul: 7,
  agustus: 8, august: 8, aug: 8, agt: 8,
  september: 9, sep: 9, sept: 9,
  oktober: 10, october: 10, oct: 10, okt: 10,
  november: 11, nop: 11,
  desember: 12, december: 12, des: 12,
};

export const QUARTER_MONTH_NUMBERS: Record<string, [number, number, number]> = {
  Q1: [2, 3, 4],
  Q2: [5, 6, 7],
  Q3: [8, 9, 10],
  Q4: [11, 12, 1],
};

export function getQuarterMonths(termYear: number, quarter: string): QuarterMonthSlot[] {
  const qUpper = String(quarter || "").trim().toUpperCase();
  const months = QUARTER_MONTH_NUMBERS[qUpper];
  if (!months) {
    throw new Error(`Quarter tidak valid: ${quarter}. Gunakan Q1, Q2, Q3, atau Q4.`);
  }
  return months.map((monthNumber, idx) => {
    const calendarYear = termYear + (qUpper === "Q4" && monthNumber === 1 ? 1 : 0);
    const monthNameId = MONTH_NAMES_ID[monthNumber];
    return {
      slot: (idx + 1) as 1 | 2 | 3,
      monthNumber,
      calendarYear,
      monthNameId,
      monthNameEn: MONTH_NAMES_EN[monthNumber],
      label: `${monthNameId} ${calendarYear}`,
    };
  });
}

export const QUARTERLY_CATEGORIES: QuarterlyCategoryMeta[] = [
  {
    code: "best_vp_mb",
    name: "BEST VP & MB",
    groupName: "Individual Recognition",
    entityScope: "individual",
    defaultCohort: "VP_MB",
    sortOrder: 1,
    highestLabel: "Highest In BEST VP & MB",
    indicators: [
      { name: "PDP SCORE", isRequired: true, hintCategory: "The Rising Star", hintIndicator: "PDP Score" },
      { name: "MX NPS", isRequired: true, hintCategory: "The Rising Star", hintIndicator: "MX Implementation NPS" },
      { name: "MX IMPLEMENTATION", isRequired: true, hintCategory: "The Rising Star", hintIndicator: "MX Implementation NPS" },
      { name: "FUNCTIONAL ACTIVITIES", isRequired: false, hintCategory: null, hintIndicator: null },
      { name: "RESPECT", isRequired: true, hintCategory: "The Rising Star", hintIndicator: "Respect" },
    ],
  },
  {
    code: "best_gb",
    name: "BEST GB",
    groupName: "Individual Recognition",
    entityScope: "individual",
    defaultCohort: "GB",
    sortOrder: 2,
    highestLabel: "Highest In GB",
    indicators: [
      { name: "PDP SCORE", isRequired: true, hintCategory: "Most Outstanding Player", hintIndicator: "PDP Score" },
      { name: "HIGH ROLE", isRequired: true, hintCategory: "Most Outstanding Player", hintIndicator: "High Role" },
      { name: "RESPECT", isRequired: true, hintCategory: "Most Outstanding Player", hintIndicator: "Respect" },
      { name: "LOCAL CONFERENCE ATTENDED", isRequired: false, hintCategory: "Most Valuable Player", hintIndicator: "Local Conference Attended" },
    ],
  },
  {
    code: "striving_for_excellence",
    name: "Striving for Excellence",
    groupName: "SELADA",
    entityScope: "individual",
    defaultCohort: "ALL",
    sortOrder: 3,
    highestLabel: "Highest in Striving for Excellence",
    indicators: [
      { name: "PDP SCORE", isRequired: true, hintCategory: "Most Valuable Player", hintIndicator: "PDP Score" },
      { name: "HIGH ROLE", isRequired: true, hintCategory: "Most Valuable Player", hintIndicator: "High Role" },
      { name: "CTA", isRequired: false, hintCategory: null, hintIndicator: null },
    ],
  },
  {
    code: "demonstrating_integrity",
    name: "Demonstrating Integrity & Acting sustainability",
    groupName: "SELADA",
    entityScope: "department",
    defaultCohort: "ALL_DEPARTMENTS",
    sortOrder: 4,
    highestLabel: "Highest in Demonstrating Integrity & Acting Sustainability",
    indicators: [
      { name: "FINDING TRACKER", isRequired: false, hintCategory: "Demonstrating Integrity & Acting sustainability", hintIndicator: "FINDING TRACKER" },
      { name: "DEPARTMENT ACTIVITIES", isRequired: false, hintCategory: "Demonstrating Integrity & Acting sustainability", hintIndicator: "DEPARTMENT ACTIVITIES" },
      { name: "FEEDBACK", isRequired: false, hintCategory: "Demonstrating Integrity & Acting sustainability", hintIndicator: "FEEDBACK" },
      { name: "MX NPS", isRequired: false, hintCategory: "Demonstrating Integrity & Acting sustainability", hintIndicator: "MX NPS" },
      { name: "MX IMPLEMENTATION", isRequired: false, hintCategory: "Demonstrating Integrity & Acting sustainability", hintIndicator: "MX IMPLEMENTATION" },
      { name: "ACTIVE MEMBER", isRequired: false, hintCategory: "Demonstrating Integrity & Acting sustainability", hintIndicator: "ACTIVE MEMBER" },
    ],
  },
  {
    code: "activating_leadership",
    name: "Activiting Leadership",
    groupName: "SELADA",
    entityScope: "individual",
    defaultCohort: "VP_MB",
    sortOrder: 5,
    highestLabel: "Highest in Activiting Leadership",
    indicators: [
      { name: "PDP SCORE", isRequired: true, hintCategory: "The Rising Star", hintIndicator: "PDP Score" },
      { name: "MX NPS", isRequired: true, hintCategory: "The Rising Star", hintIndicator: "MX Implementation NPS" },
      { name: "MX IMPLEMENTATION", isRequired: false, hintCategory: "The Rising Star", hintIndicator: "MX Implementation NPS" },
      { name: "O2O", isRequired: false, hintCategory: null, hintIndicator: null },
      { name: "ACTIVE MEMBER", isRequired: false, hintCategory: null, hintIndicator: null },
      { name: "LEADER", isRequired: false, hintCategory: null, hintIndicator: null },
    ],
  },
  {
    code: "enjoying_participation",
    name: "Enjoying Partisipation",
    groupName: "SELADA",
    entityScope: "individual",
    defaultCohort: "GB",
    sortOrder: 6,
    highestLabel: "Highest in Enjoying Partisipation",
    indicators: [
      { name: "ACTIVE JOIN LC ACTIVITY", isRequired: false, hintCategory: "Most Valuable Player", hintIndicator: "Work Activity" },
      { name: "HIGH ROLE", isRequired: true, hintCategory: "Most Outstanding Player", hintIndicator: "High Role" },
      { name: "POP UP", isRequired: false, hintCategory: "Most Valuable Player", hintIndicator: "Pop Up" },
      { name: "FINDING TRACKER", isRequired: false, hintCategory: "Most Valuable Player", hintIndicator: "HR Tools Fulfill Before Deadline or No Finding" },
    ],
  },
  {
    code: "living_diversity",
    name: "Living Diversity",
    groupName: "SELADA",
    entityScope: "functional",
    defaultCohort: "ALL_FUNCTIONALS",
    sortOrder: 7,
    highestLabel: "Highest in Living Diversity",
    indicators: [
      { name: "FINDING TRACKER", isRequired: false, hintCategory: "Living Diversity", hintIndicator: "FINDING TRACKER" },
      { name: "ACTIVE MEMBER", isRequired: false, hintCategory: "Living Diversity", hintIndicator: "ACTIVE MEMBER" },
      { name: "MEMBER & LEADERSHIP RELATIONSHIP", isRequired: false, hintCategory: "Living Diversity", hintIndicator: "MEMBER & LEADERSHIP RELATIONSHIP" },
      { name: "RESPECT", isRequired: false, hintCategory: "Living Diversity", hintIndicator: "RESPECT" },
    ],
  },
];

export const CATEGORY_BY_CODE: Record<string, QuarterlyCategoryMeta> = Object.fromEntries(
  QUARTERLY_CATEGORIES.map((c) => [c.code, c])
);

export const SPECIAL_RECOGNITIONS: SpecialRecognitionMeta[] = [
  { code: "best_vp", name: "BEST VP", entityScope: "individual", sortOrder: 1 },
  { code: "best_gb", name: "BEST GB", entityScope: "individual", sortOrder: 2 },
  { code: "best_mb", name: "BEST MB", entityScope: "individual", sortOrder: 3 },
  { code: "best_depart", name: "BEST DEPART", entityScope: "department", sortOrder: 4 },
  { code: "best_functional", name: "BEST FUNCTIONAL", entityScope: "functional", sortOrder: 5 },
];

export const MONTHLY_CATEGORY_ALIASES: Record<string, { canonical: string; scope: EntityScope }> = {
  "most valuable player": { canonical: "Most Valuable Player", scope: "individual" },
  "most outstanding player": { canonical: "Most Outstanding Player", scope: "individual" },
  "most oustanding player": { canonical: "Most Outstanding Player", scope: "individual" },
  "the rising star": { canonical: "The Rising Star", scope: "individual" },
  "rising star": { canonical: "The Rising Star", scope: "individual" },
  "demonstrating integrity & acting sustainability": {
    canonical: "Demonstrating Integrity & Acting sustainability",
    scope: "department",
  },
  "department score": { canonical: "Department Score", scope: "department" },
  "department evaluation": { canonical: "Department Evaluation", scope: "department" },
  "living diversity": { canonical: "Living Diversity", scope: "functional" },
  "functional score": { canonical: "Functional Score", scope: "functional" },
  "functional evaluation": { canonical: "Functional Evaluation", scope: "functional" },
};

export const ALLOWED_FORMULAS: FormulaType[] = [
  "SUM",
  "AVERAGE",
  "MAX",
  "MIN",
  "LATEST",
  "MANUAL",
  "NEEDS_CONFIG",
];

export const ALLOWED_NOMINATION_STATUSES: NominationStatus[] = [
  "Recommended",
  "Nominated",
  "Under Review",
  "Approved",
  "Rejected",
  "Excluded",
];

export const PIPELINE_STEPS = [
  { step: 1, key: "create_evaluation", label: "Create Evaluation" },
  { step: 2, key: "upload_reports", label: "Upload Monthly Reports" },
  { step: 3, key: "validate_data", label: "Validate Data" },
  { step: 4, key: "member_matching", label: "Entity Matching" },
  { step: 5, key: "configure_formulas", label: "Configure Formulas" },
  { step: 6, key: "exclusion_check", label: "Confirm Exclusions" },
  { step: 7, key: "calculate_scores", label: "Calculate Scores" },
  { step: 8, key: "generate_ranking", label: "Generate Ranking" },
  { step: 9, key: "nominations", label: "Nominations" },
  { step: 10, key: "human_review", label: "Human Review" },
  { step: 11, key: "export_report", label: "Export Tracker" },
];

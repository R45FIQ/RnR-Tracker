import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { CATEGORY_BY_CODE, QUARTERLY_CATEGORIES, getQuarterMonths } from "@/lib/constants";
import { computeEvaluationScores, aggregateMonthlyValues } from "@/lib/engines/calculationEngine";
import { evaluateEntityEligibility } from "@/lib/engines/exclusionEngine";
import { buildQuarterlyExcelBuffer } from "@/lib/engines/exportExcel";
import { buildQuarterlyPdfBytes } from "@/lib/engines/exportPdf";
import { buildIndicatorTotalsReport } from "@/lib/engines/indicatorReportEngine";
import { buildMatchingDiagnostics } from "@/lib/engines/matcher";
import { computeCategoryRankings } from "@/lib/engines/rankingEngine";
import { parseSpreadsheetBuffer } from "@/lib/engines/spreadsheetParser";
import { validateParsedReport } from "@/lib/engines/validator";
import type { ExclusionPolicy, IndicatorMappingRecord, RankedEntityRow } from "@/types/rnr";

const REF_DIR = path.resolve(process.cwd(), "reference_samples");

describe("Quarter calendar & reference CSV parsing", () => {
  it("computes Q1-Q4 months on Feb-Jan term accurately", () => {
    const q2 = getQuarterMonths(2026, "Q2");
    expect(q2.map((m) => m.monthNameId)).toEqual(["Mei", "Juni", "Juli"]);
    const q4 = getQuarterMonths(2026, "Q4");
    expect(q4.map((m) => `${m.monthNameId} ${m.calendarYear}`)).toEqual([
      "November 2026",
      "Desember 2026",
      "Januari 2027",
    ]);
  });

  it("parses real September Monthly R&R CSV accurately", async () => {
    const buf = fs.readFileSync(path.join(REF_DIR, "monthly_september_reference.csv"));
    const parsed = await parseSpreadsheetBuffer(buf, "monthly_september_reference.csv");
    expect(parsed.blocks.map((b) => b.monthlyCategory)).toEqual([
      "Most Valuable Player",
      "Most Outstanding Player",
      "The Rising Star",
    ]);

    const [mvp, mop] = parsed.blocks;
    expect(mop.indicators).toEqual(["PDP Score", "High Role", "Performance", "Respect"]);
    expect(mop.indicators).not.toContain("Result");
    expect(mop.indicators).not.toContain("Highest In Most Valuable");

    const camelia = mvp.rows.find((r) => r.entityName === "Camelia Najwa");
    expect(camelia).toBeDefined();
    const natCell = camelia!.cells.find((c) => c.indicatorName === "National Conference Attended");
    expect(natCell?.valueStatus).toBe("EMPTY");
    expect(natCell?.numericValue).toBeNull();
    expect(mvp.blankNameRows.length).toBeGreaterThanOrEqual(7);

    const val = validateParsedReport(parsed, 5, 2026);
    const codes = new Set(val.issues.map((i) => i.code));
    expect(codes.has("PERIOD_MISMATCH")).toBe(true);
    expect(codes.has("RESULT_SUM_MISMATCH")).toBe(true);
    expect(codes.has("BLANK_NAME_ROW")).toBe(true);
  });

  it("parses real Q2 Quarterly CSV and catches invalid backtick cell", async () => {
    const buf = fs.readFileSync(path.join(REF_DIR, "quarterly_q2_reference.csv"));
    const parsed = await parseSpreadsheetBuffer(buf, "quarterly_q2_reference.csv");
    expect(parsed.blocks.length).toBe(7);
    expect(parsed.blocks.map((b) => b.monthlyCategory)).toContain("Living Diversity");

    const val = validateParsedReport(parsed, 5, 2026);
    expect(val.canConfirm).toBe(false);
    expect(val.issues.some((i) => i.code === "INVALID_VALUE_FORMAT")).toBe(true);
  });

  it("parses XLSX and detects duplicate members", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Mei 2026");
    ws.addRow(["Most Valuable Player"]);
    ws.addRow(["No", "Name", "PDP Score", "Result"]);
    ws.addRow([1, "Camelia Najwa", 2, 2]);
    ws.addRow([2, "camelia  najwa", 1, 1]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    const parsed = await parseSpreadsheetBuffer(buf, "mei_2026.xlsx");
    const val = validateParsedReport(parsed, 5, 2026);
    expect(val.canConfirm).toBe(false);
    expect(val.issues.some((i) => i.code === "DUPLICATE_MEMBER_IN_CATEGORY")).toBe(true);
  });
});

describe("Matching, Calculation Engine, Exclusions, Ranking & Exports", () => {
  it("never auto-merges Salwa and Salwa Qadasa", () => {
    const diag = buildMatchingDiagnostics({
      evaluationId: "eval-1",
      uploadedSlots: [1, 2, 3],
      distinctPairs: [],
      scoreRows: [
        { entityType: "individual", entityId: "m1", monthSlot: 1, rawEntityName: "Camelia Najwa", rawMemberCode: "", masterName: "Camelia Najwa", roleGroup: "VP_MB" },
        { entityType: "individual", entityId: "m1", monthSlot: 2, rawEntityName: "camelia najwa", rawMemberCode: "", masterName: "Camelia Najwa", roleGroup: "VP_MB" },
        { entityType: "individual", entityId: "m1", monthSlot: 3, rawEntityName: "Camelia Najwa", rawMemberCode: "", masterName: "Camelia Najwa", roleGroup: "VP_MB" },
        { entityType: "individual", entityId: "m2", monthSlot: 1, rawEntityName: "Salwa", rawMemberCode: "", masterName: "Salwa", roleGroup: "VP_MB" },
        { entityType: "individual", entityId: "m3", monthSlot: 1, rawEntityName: "Salwa Qadasa", rawMemberCode: "", masterName: "Salwa Qadasa", roleGroup: "GB" },
      ],
    });
    expect(diag.summary.matchedAllThreeCount).toBe(1);
    expect(diag.summary.ambiguousCount).toBe(1);
    const pairNames = [diag.ambiguousCandidates[0].entityA.name, diag.ambiguousCandidates[0].entityB.name].sort();
    expect(pairNames).toEqual(["Salwa", "Salwa Qadasa"]);
  });

  it("distinguishes 0 vs EMPTY and supports all aggregation formulas", () => {
    const avg = aggregateMonthlyValues({
      formula: "AVERAGE",
      sourceType: "MONTHLY_INDICATOR",
      slotCells: {
        1: { rawValue: "2", numericValue: 2, valueStatus: "VALID", rowNumber: 1, sheetName: "CSV", monthlyCategory: "The Rising Star", reportId: "r1", filename: "m1.csv" },
        2: { rawValue: "1", numericValue: 1, valueStatus: "VALID", rowNumber: 1, sheetName: "CSV", monthlyCategory: "The Rising Star", reportId: "r2", filename: "m2.csv" },
        3: { rawValue: "3", numericValue: 3, valueStatus: "VALID", rowNumber: 1, sheetName: "CSV", monthlyCategory: "The Rising Star", reportId: "r3", filename: "m3.csv" },
      },
      manualEntry: null,
    });
    expect(avg.calculatedValue).toBe(2);

    const emptyRes = aggregateMonthlyValues({
      formula: "SUM",
      sourceType: "MONTHLY_INDICATOR",
      slotCells: {
        1: { rawValue: "", numericValue: null, valueStatus: "EMPTY", rowNumber: 1, sheetName: "CSV", monthlyCategory: "The Rising Star", reportId: "r1", filename: "m1.csv" },
      },
      manualEntry: null,
    });
    expect(emptyRes.calculatedValue).toBeNull();
    expect(emptyRes.valueStatus).toBe("EMPTY");

    const zeroRes = aggregateMonthlyValues({
      formula: "SUM",
      sourceType: "MONTHLY_INDICATOR",
      slotCells: {
        1: { rawValue: "0", numericValue: 0, valueStatus: "VALID", rowNumber: 1, sheetName: "CSV", monthlyCategory: "The Rising Star", reportId: "r1", filename: "m1.csv" },
      },
      manualEntry: null,
    });
    expect(zeroRes.calculatedValue).toBe(0);
    expect(zeroRes.valueStatus).toBe("CALCULATED");
  });

  it("preserves excluded member scores & original rank while flagging TIEs and exporting Excel + PDF", async () => {
    const policy: ExclusionPolicy = { mode: "ALL_CATEGORIES", isConfirmed: true, categories: [] };
    const eligExcluded = evaluateEntityEligibility({
      categoryCode: "best_vp_mb",
      entityType: "individual",
      entityId: "m-tiara",
      entityName: "Tiara",
      isDemo: false,
      policy,
      activeExclusions: [
        {
          id: "ex-1",
          entity_type: "individual",
          member_id: "m-tiara",
          department_id: null,
          functional_id: null,
          member_code: null,
          entity_name: "Tiara",
          normalized_name: "tiara",
          previous_term_year: 2026,
          previous_quarter: "Q1",
          awarded_category: "BEST VP & MB",
          scope_type: "USE_SYSTEM_POLICY",
          specific_categories: [],
          reason: "Winner Q1",
          notes: "",
          is_active: true,
          is_demo: false,
          created_by: "tester",
          created_at: "",
          updated_at: "",
        },
      ],
    });
    expect(eligExcluded.eligibilityStatus).toBe("EXCLUDED");

    const rows: RankedEntityRow[] = [
      { entityType: "individual", entityId: "m-tiara", entityName: "Tiara", roleGroup: "VP_MB", indicators: {}, totalResult: 16, resultStatus: "CALCULATED", originalRank: null, eligibleRank: null, isTie: false, tieGroupSize: 1, manualTieBreakRank: null, tieBreakNote: null, eligibilityStatus: "EXCLUDED", exclusionRecordId: "ex-1", exclusionReason: "Winner Q1" },
      { entityType: "individual", entityId: "m-cam", entityName: "Camelia", roleGroup: "VP_MB", indicators: {}, totalResult: 15, resultStatus: "CALCULATED", originalRank: null, eligibleRank: null, isTie: false, tieGroupSize: 1, manualTieBreakRank: null, tieBreakNote: null, eligibilityStatus: "ELIGIBLE", exclusionRecordId: null, exclusionReason: null },
      { entityType: "individual", entityId: "m-faris", entityName: "Faris", roleGroup: "VP_MB", indicators: {}, totalResult: 15, resultStatus: "CALCULATED", originalRank: null, eligibleRank: null, isTie: false, tieGroupSize: 1, manualTieBreakRank: null, tieBreakNote: null, eligibilityStatus: "ELIGIBLE", exclusionRecordId: null, exclusionReason: null },
    ];
    const { rows: ranked, summary } = computeCategoryRankings(rows, CATEGORY_BY_CODE["best_vp_mb"]);
    expect(ranked[0].originalRank).toBe(1);
    expect(ranked[0].eligibleRank).toBeNull();
    expect(ranked[1].originalRank).toBe(2);
    expect(ranked[1].eligibleRank).toBe(1);
    expect(ranked[1].isTie).toBe(true);
    expect(summary.highestAllNames).toEqual(["Tiara"]);
    expect(summary.highestEligibleNames).toEqual(["Camelia", "Faris"]);

    // Full calculation check with NEEDS_CONFIGURATION blocking guard
    const defaultMappings: IndicatorMappingRecord[] = QUARTERLY_CATEGORIES[0].indicators.map((ind, idx) => ({
      id: `map-${idx}`,
      evaluation_id: "eval-1",
      quarterly_category_code: "best_vp_mb",
      quarterly_category_name: "BEST VP & MB",
      entity_scope: "individual",
      quarterly_indicator: ind.name,
      source_type: ind.hintIndicator ? "MONTHLY_INDICATOR" : "MANUAL",
      source_monthly_category: ind.hintCategory,
      source_monthly_indicator: ind.hintIndicator,
      formula: "NEEDS_CONFIG",
      weight: 1,
      is_required: ind.isRequired,
      status: "NEEDS_CONFIGURATION",
      cohort_filter: "VP_MB",
      notes: "",
      updated_by: "system",
      updated_at: "",
    }));

    const blockedCalc = computeEvaluationScores({
      evaluationId: "eval-1",
      isDemo: false,
      actor: "tester",
      mappings: defaultMappings,
      monthlyScores: [],
      reportFilenames: {},
      manualValues: [],
      entitiesByScope: { individual: [], department: [], functional: [] },
      exclusionPolicy: policy,
      activeExclusions: [],
    });
    expect(blockedCalc.canCommit).toBe(false);
    expect(blockedCalc.blockingIndicators.length).toBeGreaterThan(0);

    // ExcelJS & pdf-lib export tests
    const { buffer } = await buildQuarterlyExcelBuffer({
      orgName: "AIESEC in UMM",
      evaluation: { title: "Q2 Quarterly R&R 2026", term_year: 2026, quarter: "Q2", period_label: "Mei - Juli 2026", is_demo: false },
      categories: [{ categoryCode: "best_vp_mb", categoryName: "BEST VP & MB", groupName: "Individual Recognition", entityScope: "individual", cohortFilter: "VP_MB", indicators: ["PDP SCORE"], rows: ranked, summary }],
      nominations: [],
      traceRows: [],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Quarterly R&R Tracker",
      "Ranking & Eligibility",
      "Final Nominations",
      "Audit & Traceability",
      "Rekap Total Indikator",
    ]);

    const { bytes } = await buildQuarterlyPdfBytes({
      orgName: "AIESEC in UMM",
      evaluation: { title: "Q2 Quarterly R&R 2026", term_year: 2026, quarter: "Q2", period_label: "Mei - Juli 2026", status: "CALCULATED", is_demo: false },
      policy,
      exclusions: [],
      categories: [{ categoryCode: "best_vp_mb", categoryName: "BEST VP & MB", groupName: "Individual Recognition", entityScope: "individual", cohortFilter: "VP_MB", indicators: ["PDP SCORE"], rows: ranked, summary }],
      nominations: [],
    });
    expect(Buffer.from(bytes.slice(0, 4)).toString("utf8")).toBe("%PDF");
  });

  it("builds indicator totals and month-coverage report accurately (distinguishing 0 vs EMPTY and MANUAL)", async () => {
    const mkCell = (
      ind: string,
      formula: "SUM" | "MANUAL",
      calcVal: number | null,
      valStatus: "CALCULATED" | "MANUAL" | "EMPTY",
      slots: Partial<Record<1 | 2 | 3, { raw: string; num: number | null; st: "VALID" | "EMPTY" | "NOT_RECORDED" }>>
    ) => ({
      calculatedValue: calcVal,
      valueStatus: valStatus,
      formulaUsed: formula,
      expression: "",
      sourceMonth1: slots[1]?.raw ?? null,
      sourceMonth2: slots[2]?.raw ?? null,
      sourceMonth3: slots[3]?.raw ?? null,
      trace: {
        categoryCode: "striving_for_excellence",
        indicator: ind,
        formula,
        weight: 1,
        sourceType: formula === "MANUAL" ? ("MANUAL" as const) : ("MONTHLY_INDICATOR" as const),
        sourceMonthlyCategory: null,
        sourceMonthlyIndicator: null,
        expression: "",
        months: {
          slot_1: slots[1]
            ? { rawValue: slots[1].raw, numericValue: slots[1].num, valueStatus: slots[1].st, rowNumber: 1, sheetName: "CSV", monthlyCategory: "Most Valuable Player", reportId: "r1", filename: "m1.csv" }
            : null,
          slot_2: slots[2]
            ? { rawValue: slots[2].raw, numericValue: slots[2].num, valueStatus: slots[2].st, rowNumber: 1, sheetName: "CSV", monthlyCategory: "Most Valuable Player", reportId: "r2", filename: "m2.csv" }
            : null,
          slot_3: slots[3]
            ? { rawValue: slots[3].raw, numericValue: slots[3].num, valueStatus: slots[3].st, rowNumber: 1, sheetName: "CSV", monthlyCategory: "Most Valuable Player", reportId: "r3", filename: "m3.csv" }
            : null,
        },
        manualEntry: formula === "MANUAL" && calcVal !== null ? { value: calcVal, notes: "Manual", updated_by: "tester" } : null,
        calculatedValue: calcVal,
        valueStatus: valStatus,
        calculatedBy: "tester",
        calculatedAt: "",
      },
    });

    const catRows: RankedEntityRow[] = [
      {
        entityType: "individual",
        entityId: "m-a",
        entityName: "Member A",
        roleGroup: "VP_MB",
        indicators: {
          "PDP SCORE": mkCell("PDP SCORE", "SUM", 6, "CALCULATED", {
            1: { raw: "2", num: 2, st: "VALID" },
            2: { raw: "2", num: 2, st: "VALID" },
            3: { raw: "2", num: 2, st: "VALID" },
          }),
          CTA: mkCell("CTA", "MANUAL", 5, "MANUAL", {}),
        },
        totalResult: 11,
        resultStatus: "CALCULATED",
        originalRank: 1,
        eligibleRank: 1,
        isTie: false,
        tieGroupSize: 1,
        manualTieBreakRank: null,
        tieBreakNote: null,
        eligibilityStatus: "ELIGIBLE",
        exclusionRecordId: null,
        exclusionReason: null,
      },
      {
        entityType: "individual",
        entityId: "m-b",
        entityName: "Member B",
        roleGroup: "VP_MB",
        indicators: {
          "PDP SCORE": mkCell("PDP SCORE", "SUM", 3, "CALCULATED", {
            1: { raw: "2", num: 2, st: "VALID" },
            2: { raw: "", num: null, st: "EMPTY" },
            3: { raw: "1", num: 1, st: "VALID" },
          }),
          CTA: mkCell("CTA", "MANUAL", null, "EMPTY", {}),
        },
        totalResult: 3,
        resultStatus: "CALCULATED",
        originalRank: 2,
        eligibleRank: 2,
        isTie: false,
        tieGroupSize: 1,
        manualTieBreakRank: null,
        tieBreakNote: null,
        eligibilityStatus: "ELIGIBLE",
        exclusionRecordId: null,
        exclusionReason: null,
      },
      {
        entityType: "individual",
        entityId: "m-c",
        entityName: "Member C",
        roleGroup: "VP_MB",
        indicators: {
          "PDP SCORE": mkCell("PDP SCORE", "SUM", 0, "CALCULATED", {
            1: { raw: "0", num: 0, st: "VALID" },
            2: { raw: "", num: null, st: "EMPTY" },
            3: { raw: "", num: null, st: "EMPTY" },
          }),
          CTA: mkCell("CTA", "MANUAL", null, "EMPTY", {}),
        },
        totalResult: 0,
        resultStatus: "CALCULATED",
        originalRank: 3,
        eligibleRank: 3,
        isTie: false,
        tieGroupSize: 1,
        manualTieBreakRank: null,
        tieBreakNote: null,
        eligibilityStatus: "ELIGIBLE",
        exclusionRecordId: null,
        exclusionReason: null,
      },
    ];

    const categoryOutput = {
      categoryCode: "striving_for_excellence",
      categoryName: "Striving for Excellence",
      groupName: "SELADA" as const,
      entityScope: "individual" as const,
      cohortFilter: "ALL",
      indicators: ["PDP SCORE", "CTA"],
      rows: catRows,
      summary: {
        totalCandidates: 3,
        scoredCandidates: 3,
        eligibleCandidates: 3,
        excludedCandidates: 0,
        incompleteCandidates: 0,
        maxAllScore: 11,
        highestAllNames: ["Member A"],
        highestAllDisplay: "Member A (11)",
        maxEligibleScore: 11,
        highestEligibleNames: ["Member A"],
        highestEligibleDisplay: "Member A (11)",
        hasTies: false,
        tieGroups: [],
        highestLabel: "Highest in Striving for Excellence",
      },
    };

    const report = buildIndicatorTotalsReport({
      evaluation: { term_year: 2026, quarter: "Q2", period_label: "Mei - Juli 2026" },
      categories: [categoryOutput],
    });

    const pdp = report.indicators.find((i) => i.indicatorName === "PDP SCORE")!;
    expect(pdp.totalRawSumAllEntities).toBe(9);
    expect(pdp.activeMonthsCount).toBe(3);
    expect(pdp.activeMonthNames).toEqual(["Mei", "Juni", "Juli"]);
    expect(pdp.monthTotals.map((m) => m.sum)).toEqual([4, 2, 3]);
    expect(pdp.coverageDistribution).toEqual({
      threeMonths: 1,
      twoMonths: 1,
      oneMonth: 1,
      zeroMonths: 0,
      manualCount: 0,
    });

    const entA = pdp.entities.find((e) => e.entityId === "m-a")!;
    const entB = pdp.entities.find((e) => e.entityId === "m-b")!;
    const entC = pdp.entities.find((e) => e.entityId === "m-c")!;
    expect(entA.rawTotalAcrossMonths).toBe(6);
    expect(entA.validMonthCount).toBe(3);
    expect(entB.rawTotalAcrossMonths).toBe(3);
    expect(entB.validMonthCount).toBe(2);
    expect(entB.validMonthNames).toEqual(["Mei", "Juli"]);
    expect(entC.rawTotalAcrossMonths).toBe(0);
    expect(entC.validMonthCount).toBe(1);
    expect(entC.validMonthNames).toEqual(["Mei"]);

    const cta = report.indicators.find((i) => i.indicatorName === "CTA")!;
    const ctaA = cta.entities.find((e) => e.entityId === "m-a")!;
    expect(ctaA.isManual).toBe(true);
    expect(ctaA.rawTotalAcrossMonths).toBe(5);

    const { buffer } = await buildQuarterlyExcelBuffer({
      orgName: "AIESEC in UMM",
      evaluation: { title: "Q2 Quarterly R&R 2026", term_year: 2026, quarter: "Q2", period_label: "Mei - Juli 2026", is_demo: false },
      categories: [categoryOutput],
      nominations: [],
      traceRows: [],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);
    const sheet5 = wb.getWorksheet("Rekap Total Indikator");
    expect(sheet5).toBeDefined();
    const cellTexts: string[] = [];
    sheet5!.eachRow((r) => {
      r.eachCell((c) => {
        if (c.value !== null && c.value !== undefined) cellTexts.push(String(c.value));
      });
    });
    expect(cellTexts).toContain("PDP SCORE");
    expect(cellTexts).toContain("2/3 bulan");
  });
});

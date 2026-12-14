import { ALLOWED_FORMULAS, QUARTERLY_CATEGORIES } from "@/lib/constants";
import {
  BlockingConfigurationError,
  computeEvaluationScores,
  type EntityCatalogItem,
} from "@/lib/engines/calculationEngine";
import { computeCategoryRankings } from "@/lib/engines/rankingEngine";
import type {
  CalculatedIndicatorResult,
  CategoryCalculationOutput,
  EntityScope,
  ExclusionRecord,
  IndicatorMappingRecord,
  RankedEntityRow,
} from "@/types/rnr";
import {
  cloneMappingsForEvaluation,
  getExclusionPolicy,
  getSystemSetting,
  logAuditEvent,
  type SupaClient,
} from "./helpers";

export async function getEvaluationMappings(
  supabase: SupaClient,
  evaluationId: string
): Promise<IndicatorMappingRecord[]> {
  await cloneMappingsForEvaluation(supabase, evaluationId, "system");
  const { data, error } = await supabase
    .from("indicator_mappings")
    .select("*")
    .eq("evaluation_id", evaluationId)
    .order("id");
  if (error) throw new Error(error.message);
  return (data || []) as IndicatorMappingRecord[];
}

export async function updateIndicatorMappings(
  supabase: SupaClient,
  evaluationId: string,
  updates: Array<Record<string, unknown>>,
  actor: string
): Promise<IndicatorMappingRecord[]> {
  await cloneMappingsForEvaluation(supabase, evaluationId, actor);
  const current = await getEvaluationMappings(supabase, evaluationId);
  const byId = new Map(current.map((m) => [m.id, m]));
  const now = new Date().toISOString();

  for (const item of updates) {
    const id = String(item.id || "");
    const existing = byId.get(id);
    if (!existing) continue;

    const formula = String(item.formula ?? existing.formula).trim().toUpperCase();
    if (!ALLOWED_FORMULAS.includes(formula as IndicatorMappingRecord["formula"])) {
      throw new Error(`Formula tidak valid: ${formula}`);
    }

    let sourceType = String(item.source_type ?? existing.source_type).trim().toUpperCase();
    const sourceCat =
      item.source_monthly_category !== undefined
        ? (item.source_monthly_category as string | null)
        : existing.source_monthly_category;
    const sourceInd =
      item.source_monthly_indicator !== undefined
        ? (item.source_monthly_indicator as string | null)
        : existing.source_monthly_indicator;
    const weight = Number(item.weight ?? existing.weight);
    const isRequired = Boolean(item.is_required ?? existing.is_required);
    const cohortFilter = String(item.cohort_filter ?? existing.cohort_filter).trim() || "ALL";
    const notes = String(item.notes ?? existing.notes ?? "").trim();

    let status: "NEEDS_CONFIGURATION" | "CONFIGURED" = "CONFIGURED";
    if (formula === "NEEDS_CONFIG") {
      status = "NEEDS_CONFIGURATION";
    } else if (formula === "MANUAL") {
      sourceType = "MANUAL";
      status = "CONFIGURED";
    } else if (sourceType === "NOT_AVAILABLE") {
      status = "CONFIGURED";
    } else if (!sourceInd) {
      throw new Error(
        `Indikator '${existing.quarterly_indicator}' (${existing.quarterly_category_name}) membutuhkan sumber indikator bulanan atau ubah ke MANUAL/NOT_AVAILABLE.`
      );
    }

    const { error } = await supabase
      .from("indicator_mappings")
      .update({
        source_type: sourceType,
        source_monthly_category: sourceCat,
        source_monthly_indicator: sourceInd,
        formula,
        weight,
        is_required: isRequired,
        status,
        cohort_filter: cohortFilter,
        notes,
        updated_by: actor,
        updated_at: now,
      })
      .eq("id", id)
      .eq("evaluation_id", evaluationId);
    if (error) throw new Error(error.message);
  }

  await logAuditEvent(supabase, {
    evaluationId,
    actionType: "INDICATOR_MAPPINGS_UPDATED",
    summary: `Memperbarui konfigurasi ${updates.length} mapping indikator.`,
    performedBy: actor,
    details: { updatedCount: updates.length },
  });

  return getEvaluationMappings(supabase, evaluationId);
}

export async function runCalculation(
  supabase: SupaClient,
  params: {
    evaluationId: string;
    commit: boolean;
    actor: string;
    targetCategories?: string[];
  }
) {
  const { evaluationId, commit, actor, targetCategories } = params;

  const { data: ev, error: evErr } = await supabase
    .from("quarterly_evaluations")
    .select("*")
    .eq("id", evaluationId)
    .single();
  if (evErr || !ev) throw new Error("Evaluasi quarterly tidak ditemukan.");

  const [
    mappings,
    reportsRes,
    scoresRes,
    manualRes,
    membersRes,
    deptsRes,
    funcsRes,
    exclusionsRes,
    policy,
  ] = await Promise.all([
    getEvaluationMappings(supabase, evaluationId),
    supabase.from("monthly_reports").select("id, original_filename").eq("evaluation_id", evaluationId),
    supabase.from("monthly_scores").select("*").eq("evaluation_id", evaluationId).not("entity_id", "is", null),
    supabase.from("manual_indicator_values").select("*").eq("evaluation_id", evaluationId),
    supabase.from("members").select("id, full_name, role_group").eq("is_active", true).eq("is_demo", Boolean(ev.is_demo)),
    supabase.from("departments").select("id, name").eq("is_active", true),
    supabase.from("functionals").select("id, name").eq("is_active", true),
    supabase.from("exclusion_records").select("*").eq("is_active", true).eq("is_demo", Boolean(ev.is_demo)),
    getExclusionPolicy(supabase),
  ]);

  const reportFilenames: Record<string, string> = {};
  for (const r of reportsRes.data || []) {
    reportFilenames[r.id] = r.original_filename;
  }

  const monthlyScores = scoresRes.data || [];
  const manualValues = manualRes.data || [];

  const seenIndiv = new Set<string>();
  const seenDept = new Set<string>();
  const seenFunc = new Set<string>();
  for (const s of monthlyScores) {
    if (s.entity_type === "individual" && s.entity_id) seenIndiv.add(s.entity_id);
    if (s.entity_type === "department" && s.entity_id) seenDept.add(s.entity_id);
    if (s.entity_type === "functional" && s.entity_id) seenFunc.add(s.entity_id);
  }
  for (const mv of manualValues) {
    if (mv.entity_type === "individual") seenIndiv.add(mv.entity_id);
    if (mv.entity_type === "department") seenDept.add(mv.entity_id);
    if (mv.entity_type === "functional") seenFunc.add(mv.entity_id);
  }

  const entitiesByScope: {
    individual: EntityCatalogItem[];
    department: EntityCatalogItem[];
    functional: EntityCatalogItem[];
  } = {
    individual: (membersRes.data || [])
      .filter((m) => seenIndiv.has(m.id))
      .map((m) => ({ id: m.id, name: m.full_name, roleGroup: m.role_group }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    department: (deptsRes.data || [])
      .filter((d) => seenDept.has(d.id))
      .map((d) => ({ id: d.id, name: d.name, roleGroup: "ALL" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    functional: (funcsRes.data || [])
      .filter((f) => seenFunc.has(f.id))
      .map((f) => ({ id: f.id, name: f.name, roleGroup: "ALL" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };

  const result = computeEvaluationScores({
    evaluationId,
    isDemo: Boolean(ev.is_demo),
    actor,
    mappings,
    monthlyScores,
    reportFilenames,
    manualValues,
    entitiesByScope,
    exclusionPolicy: policy,
    activeExclusions: (exclusionsRes.data || []) as ExclusionRecord[],
    targetCategories,
  });

  if (commit) {
    if (!result.canCommit) {
      throw new BlockingConfigurationError(result.blockingIndicators);
    }

    if (targetCategories && targetCategories.length > 0) {
      await supabase
        .from("quarterly_scores")
        .delete()
        .eq("evaluation_id", evaluationId)
        .in("quarterly_category_code", targetCategories);
      await supabase
        .from("quarterly_results")
        .delete()
        .eq("evaluation_id", evaluationId)
        .in("quarterly_category_code", targetCategories);
    } else {
      await supabase.from("quarterly_scores").delete().eq("evaluation_id", evaluationId);
      await supabase.from("quarterly_results").delete().eq("evaluation_id", evaluationId);
    }

    const qScoreRows: Array<Record<string, unknown>> = [];
    const qResultRows: Array<Record<string, unknown>> = [];

    for (const cat of result.categories) {
      for (const row of cat.rows) {
        for (const indName of cat.indicators) {
          const ind = row.indicators[indName];
          if (!ind) continue;
          qScoreRows.push({
            evaluation_id: evaluationId,
            quarterly_category_code: cat.categoryCode,
            quarterly_indicator: indName,
            entity_type: cat.entityScope,
            entity_id: row.entityId,
            calculated_value: ind.calculatedValue,
            value_status: ind.valueStatus,
            formula_used: ind.formulaUsed,
            source_month_1: ind.sourceMonth1,
            source_month_2: ind.sourceMonth2,
            source_month_3: ind.sourceMonth3,
            trace: ind.trace,
            calculated_by: actor,
            calculated_at: result.calculatedAt,
          });
        }

        qResultRows.push({
          evaluation_id: evaluationId,
          quarterly_category_code: cat.categoryCode,
          entity_type: cat.entityScope,
          entity_id: row.entityId,
          entity_name: row.entityName,
          total_result: row.totalResult,
          result_status: row.resultStatus,
          original_rank: row.originalRank,
          eligible_rank: row.eligibleRank,
          is_tie: row.isTie,
          tie_group_size: row.tieGroupSize,
          manual_tie_break_rank: null,
          tie_break_note: null,
          eligibility_status: row.eligibilityStatus,
          exclusion_record_id: row.exclusionRecordId,
          exclusion_reason: row.exclusionReason,
          calculated_at: result.calculatedAt,
        });
      }
    }

    if (qScoreRows.length > 0) {
      const { error: qsErr } = await supabase.from("quarterly_scores").insert(qScoreRows);
      if (qsErr) throw new Error(qsErr.message);
    }
    if (qResultRows.length > 0) {
      const { error: qrErr } = await supabase.from("quarterly_results").insert(qResultRows);
      if (qrErr) throw new Error(qrErr.message);
    }

    const nextStep = Math.max(Number(ev.current_step || 1), 8);
    const nextStatus = ev.status === "FINALIZED" ? "FINALIZED" : "CALCULATED";
    await supabase
      .from("quarterly_evaluations")
      .update({ status: nextStatus, current_step: nextStep, updated_at: result.calculatedAt })
      .eq("id", evaluationId);

    await logAuditEvent(supabase, {
      evaluationId,
      actionType: "QUARTERLY_CALCULATION_COMMITTED",
      summary: `Menyimpan hasil kalkulasi ${result.categories.length} kategori (${qResultRows.length} baris hasil).`,
      performedBy: actor,
      details: { categories: result.categories.map((c) => c.categoryCode) },
    });
  }

  return { ...result, committed: commit };
}

export async function getPersistedRankings(
  supabase: SupaClient,
  evaluationId: string
): Promise<{ evaluationId: string; categories: CategoryCalculationOutput[] }> {
  const [winnerLimitsRaw, resultsRes, scoresRes, mappingsRes] = await Promise.all([
    getSystemSetting(supabase, "winner_limits_json", "{}"),
    supabase
      .from("quarterly_results")
      .select("*")
      .eq("evaluation_id", evaluationId)
      .order("original_rank", { ascending: true, nullsFirst: false })
      .order("manual_tie_break_rank", { ascending: true, nullsFirst: false })
      .order("entity_name", { ascending: true }),
    supabase.from("quarterly_scores").select("*").eq("evaluation_id", evaluationId),
    supabase
      .from("indicator_mappings")
      .select("quarterly_category_code, quarterly_indicator, cohort_filter")
      .eq("evaluation_id", evaluationId)
      .order("id"),
  ]);

  let winnerLimits: Record<string, number> = {};
  try {
    winnerLimits = JSON.parse(winnerLimitsRaw);
  } catch {
    winnerLimits = {};
  }

  const scoreLookup = new Map<string, CalculatedIndicatorResult>();
  for (const s of scoresRes.data || []) {
    scoreLookup.set(
      `${s.quarterly_category_code}|${s.entity_type}|${s.entity_id}|${s.quarterly_indicator}`,
      {
        calculatedValue: s.calculated_value,
        valueStatus: s.value_status,
        formulaUsed: s.formula_used,
        expression: s.trace?.expression || "",
        sourceMonth1: s.source_month_1,
        sourceMonth2: s.source_month_2,
        sourceMonth3: s.source_month_3,
        trace: s.trace,
      }
    );
  }

  const catIndicators = new Map<string, string[]>();
  const catCohorts = new Map<string, string>();
  for (const m of mappingsRes.data || []) {
    const arr = catIndicators.get(m.quarterly_category_code) || [];
    arr.push(m.quarterly_indicator);
    catIndicators.set(m.quarterly_category_code, arr);
    if (!catCohorts.has(m.quarterly_category_code)) {
      catCohorts.set(m.quarterly_category_code, m.cohort_filter);
    }
  }

  const rowsByCat = new Map<string, RankedEntityRow[]>();
  for (const r of resultsRes.data || []) {
    const inds: Record<string, CalculatedIndicatorResult | null> = {};
    for (const indName of catIndicators.get(r.quarterly_category_code) || []) {
      inds[indName] =
        scoreLookup.get(
          `${r.quarterly_category_code}|${r.entity_type}|${r.entity_id}|${indName}`
        ) || null;
    }
    const rowObj: RankedEntityRow = {
      entityType: r.entity_type,
      entityId: r.entity_id,
      entityName: r.entity_name,
      roleGroup: "",
      indicators: inds,
      totalResult: r.total_result,
      resultStatus: r.result_status,
      originalRank: r.original_rank,
      eligibleRank: r.eligible_rank,
      isTie: Boolean(r.is_tie),
      tieGroupSize: Number(r.tie_group_size || 1),
      manualTieBreakRank: r.manual_tie_break_rank,
      tieBreakNote: r.tie_break_note,
      eligibilityStatus: r.eligibility_status,
      exclusionRecordId: r.exclusion_record_id,
      exclusionReason: r.exclusion_reason,
    };
    const arr = rowsByCat.get(r.quarterly_category_code) || [];
    arr.push(rowObj);
    rowsByCat.set(r.quarterly_category_code, arr);
  }

  const categories: CategoryCalculationOutput[] = QUARTERLY_CATEGORIES.map((catMeta) => {
    const rawRows = rowsByCat.get(catMeta.code) || [];
    const { summary } = computeCategoryRankings(rawRows, catMeta);
    return {
      categoryCode: catMeta.code,
      categoryName: catMeta.name,
      groupName: catMeta.groupName,
      entityScope: catMeta.entityScope,
      cohortFilter: catCohorts.get(catMeta.code) || catMeta.defaultCohort,
      winnerLimit: winnerLimits[catMeta.code] ?? null,
      indicators: catIndicators.get(catMeta.code) || catMeta.indicators.map((i) => i.name),
      rows: rawRows,
      summary,
    };
  });

  return { evaluationId, categories };
}

export async function saveManualTieBreak(
  supabase: SupaClient,
  params: {
    evaluationId: string;
    categoryCode: string;
    decisions: Array<{ entityId: string; manualRank: number }>;
    note: string;
    actor: string;
  }
) {
  const { evaluationId, categoryCode, decisions, note, actor } = params;
  if (!note.trim()) {
    throw new Error("Catatan keputusan manual tie-break wajib diisi untuk audit trail.");
  }

  for (const d of decisions) {
    const { error } = await supabase
      .from("quarterly_results")
      .update({ manual_tie_break_rank: d.manualRank, tie_break_note: note.trim() })
      .eq("evaluation_id", evaluationId)
      .eq("quarterly_category_code", categoryCode)
      .eq("entity_id", d.entityId);
    if (error) throw new Error(error.message);
  }

  await logAuditEvent(supabase, {
    evaluationId,
    actionType: "MANUAL_TIE_BREAK",
    summary: `Keputusan tie-break manual pada kategori ${categoryCode}: ${note.trim()}`,
    performedBy: actor,
    details: { categoryCode, decisions, note: note.trim() },
  });
}

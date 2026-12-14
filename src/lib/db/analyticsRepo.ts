import { CATEGORY_BY_CODE, QUARTERLY_CATEGORIES } from "@/lib/constants";
import { getEvaluationMappings, getPersistedRankings } from "./calculationRepo";
import { getExclusionPolicy, getSystemSetting, type SupaClient } from "./helpers";

export async function getCrossQuarterComparison(
  supabase: SupaClient,
  categoryCode?: string
) {
  const { data: evals } = await supabase
    .from("quarterly_evaluations")
    .select("id, title, term_year, quarter, is_demo")
    .order("term_year", { ascending: true })
    .order("quarter", { ascending: true });

  const { data: results } = categoryCode
    ? await supabase
        .from("quarterly_results")
        .select("evaluation_id, total_result")
        .eq("quarterly_category_code", categoryCode)
        .not("total_result", "is", null)
    : await supabase
        .from("quarterly_results")
        .select("evaluation_id, total_result")
        .not("total_result", "is", null);

  const valsByEval = new Map<string, number[]>();
  for (const r of results || []) {
    const arr = valsByEval.get(r.evaluation_id) || [];
    arr.push(Number(r.total_result));
    valsByEval.set(r.evaluation_id, arr);
  }

  return (evals || []).map((ev) => {
    const vals = valsByEval.get(ev.id) || [];
    return {
      evaluation_id: ev.id,
      label: `${ev.quarter} ${ev.term_year}${ev.is_demo ? " [DEMO]" : ""}`,
      is_demo: Boolean(ev.is_demo),
      candidate_count: vals.length,
      average_score:
        vals.length > 0
          ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100
          : null,
      max_score: vals.length > 0 ? Math.max(...vals) : null,
    };
  });
}

export async function getDashboardSummary(
  supabase: SupaClient,
  evaluationId?: string | null,
  activeActor = "TL Talent Analytics"
) {
  const [{ data: evals }, policy, orgName] = await Promise.all([
    supabase
      .from("quarterly_evaluations")
      .select("*")
      .order("is_demo", { ascending: true })
      .order("term_year", { ascending: false })
      .order("quarter", { ascending: false })
      .order("created_at", { ascending: false }),
    getExclusionPolicy(supabase),
    getSystemSetting(supabase, "organization_name", "AIESEC in UMM"),
  ]);

  const evalList = evals || [];
  const activeEval = evaluationId
    ? evalList.find((e) => e.id === evaluationId) || evalList[0] || null
    : evalList[0] || null;

  if (!activeEval) {
    return {
      has_evaluation: false,
      organization_name: orgName,
      active_actor: activeActor,
      exclusion_policy: policy,
      evaluations: [],
      kpis: {
        members_processed: 0,
        departments_processed: 0,
        functionals_processed: 0,
        uploaded_reports: 0,
        confirmed_reports: 0,
        total_categories: QUARTERLY_CATEGORIES.length,
        eligible_candidates: 0,
        excluded_members: 0,
        process_status: "BELUM ADA EVALUASI",
      },
      category_readiness: [],
    };
  }

  const eid = activeEval.id;
  const isDemo = Boolean(activeEval.is_demo);

  const [reportsRes, scoresRes, resultsRes, excCountRes, mappings, rankings] =
    await Promise.all([
      supabase
        .from("monthly_reports")
        .select("id, month_slot, month_name, original_filename, validation_status, is_confirmed")
        .eq("evaluation_id", eid)
        .order("month_slot"),
      supabase
        .from("monthly_scores")
        .select("entity_type, entity_id")
        .eq("evaluation_id", eid)
        .not("entity_id", "is", null),
      supabase
        .from("quarterly_results")
        .select("entity_id, eligibility_status, total_result")
        .eq("evaluation_id", eid),
      supabase
        .from("exclusion_records")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true)
        .eq("is_demo", isDemo),
      getEvaluationMappings(supabase, eid),
      getPersistedRankings(supabase, eid),
    ]);

  const membersSet = new Set<string>();
  const deptsSet = new Set<string>();
  const funcsSet = new Set<string>();
  for (const s of scoresRes.data || []) {
    if (s.entity_type === "individual") membersSet.add(s.entity_id);
    if (s.entity_type === "department") deptsSet.add(s.entity_id);
    if (s.entity_type === "functional") funcsSet.add(s.entity_id);
  }

  const eligSet = new Set<string>();
  for (const r of resultsRes.data || []) {
    if (r.eligibility_status === "ELIGIBLE" && r.total_result !== null) {
      eligSet.add(r.entity_id);
    }
  }

  const catSummaryMap = new Map(rankings.categories.map((c) => [c.categoryCode, c.summary]));
  const categoryReadiness = QUARTERLY_CATEGORIES.map((cat) => {
    const cMaps = mappings.filter((m) => m.quarterly_category_code === cat.code);
    const reqMissing = cMaps.filter(
      (m) => m.is_required && m.status === "NEEDS_CONFIGURATION"
    ).length;
    const cs = catSummaryMap.get(cat.code);
    return {
      category_code: cat.code,
      category_name: cat.name,
      group_name: cat.groupName,
      entity_scope: cat.entityScope,
      required_unconfigured: reqMissing,
      total_candidates: cs?.totalCandidates || 0,
      eligible_candidates: cs?.eligibleCandidates || 0,
      excluded_candidates: cs?.excludedCandidates || 0,
      has_ties: cs?.hasTies || false,
      highest_eligible_display: cs?.highestEligibleDisplay || "",
    };
  });

  const reports = reportsRes.data || [];
  return {
    has_evaluation: true,
    organization_name: orgName,
    active_actor: activeActor,
    exclusion_policy: policy,
    active_evaluation: activeEval,
    evaluations: evalList,
    reports,
    kpis: {
      members_processed: membersSet.size,
      departments_processed: deptsSet.size,
      functionals_processed: funcsSet.size,
      uploaded_reports: reports.length,
      confirmed_reports: reports.filter((r) => r.is_confirmed).length,
      total_categories: QUARTERLY_CATEGORIES.length,
      eligible_candidates: eligSet.size,
      excluded_members: excCountRes.count || 0,
      process_status: activeEval.status,
    },
    category_readiness: categoryReadiness,
  };
}

export async function getEvaluationAnalytics(
  supabase: SupaClient,
  evaluationId: string,
  categoryCode = "best_vp_mb"
) {
  const [rankedData, crossQuarter, evRes] = await Promise.all([
    getPersistedRankings(supabase, evaluationId),
    getCrossQuarterComparison(supabase, categoryCode),
    supabase.from("quarterly_evaluations").select("is_demo").eq("id", evaluationId).maybeSingle(),
  ]);

  const catObj =
    rankedData.categories.find((c) => c.categoryCode === categoryCode) ||
    rankedData.categories[0];

  const rankingChart: Array<{
    name: string;
    score: number;
    eligibility_status: string;
    original_rank: number | null;
  }> = [];
  const scoreValues: number[] = [];

  if (catObj) {
    for (const r of catObj.rows) {
      if (r.totalResult !== null) {
        const val = Number(r.totalResult);
        scoreValues.push(val);
        rankingChart.push({
          name: r.entityName,
          score: val,
          eligibility_status: r.eligibilityStatus,
          original_rank: r.originalRank,
        });
      }
    }
  }

  const distribution: Array<{ bucket: string; count: number }> = [];
  if (scoreValues.length > 0) {
    const minV = Math.floor(Math.min(...scoreValues));
    const maxV = Math.ceil(Math.max(...scoreValues));
    const step = Math.max(1, Math.floor((maxV - minV + 4) / 5));
    let start = minV;
    while (start <= maxV) {
      const end = start + step - 1;
      const cnt = scoreValues.filter((v) => v >= start && v <= end + 0.9999).length;
      distribution.push({
        bucket: start === end ? `${start}` : `${start} - ${end}`,
        count: cnt,
      });
      start += step;
    }
  }

  const categoryCounts = rankedData.categories.map((c) => ({
    category_code: c.categoryCode,
    category_name: c.categoryName,
    entity_scope: c.entityScope,
    eligible: c.summary.eligibleCandidates,
    excluded: c.summary.excludedCandidates,
    incomplete: c.summary.incompleteCandidates,
    total: c.summary.totalCandidates,
  }));

  const deptCat = rankedData.categories.find(
    (c) => c.categoryCode === "demonstrating_integrity"
  );
  const funcCat = rankedData.categories.find((c) => c.categoryCode === "living_diversity");

  const departmentComparison = (deptCat?.rows || [])
    .filter((r) => r.totalResult !== null)
    .map((r) => ({ name: r.entityName, score: r.totalResult }));

  const functionalComparison = (funcCat?.rows || [])
    .filter((r) => r.totalResult !== null)
    .map((r) => ({ name: r.entityName, score: r.totalResult }));

  const isDemoVal = Boolean(evRes.data?.is_demo);
  const { data: activeExclusions } = await supabase
    .from("exclusion_records")
    .select("*")
    .eq("is_active", true)
    .eq("is_demo", isDemoVal)
    .order("created_at", { ascending: false });

  return {
    evaluation_id: evaluationId,
    selected_category: catObj?.categoryCode || categoryCode,
    selected_category_name: catObj?.categoryName || "",
    indicators: catObj?.indicators || [],
    ranking_chart: rankingChart.slice(0, 15),
    score_distribution: distribution,
    category_counts: categoryCounts,
    department_comparison: departmentComparison,
    functional_comparison: functionalComparison,
    cross_quarter_comparison: crossQuarter,
    active_exclusions: activeExclusions || [],
  };
}

export async function getEntityHistory(
  supabase: SupaClient,
  entityType: string,
  entityId: string
) {
  const [{ data: results }, { data: noms }] = await Promise.all([
    supabase
      .from("quarterly_results")
      .select("*, quarterly_evaluations(title, term_year, quarter, is_demo)")
      .eq("entity_type", entityType)
      .eq("entity_id", entityId)
      .order("calculated_at", { ascending: false }),
    supabase
      .from("nominations")
      .select("*, quarterly_evaluations(title, term_year, quarter)")
      .eq("entity_scope", entityType)
      .eq("entity_id", entityId)
      .order("created_at", { ascending: false }),
  ]);

  return {
    entity_type: entityType,
    entity_id: entityId,
    results: (results || []).map((r) => {
      const ev = r.quarterly_evaluations as {
        title?: string;
        term_year?: number;
        quarter?: string;
        is_demo?: boolean;
      } | null;
      return {
        ...r,
        evaluation_title: ev?.title || "",
        term_year: ev?.term_year || 0,
        quarter: ev?.quarter || "",
        is_demo: Boolean(ev?.is_demo),
        category_name:
          CATEGORY_BY_CODE[r.quarterly_category_code]?.name || r.quarterly_category_code,
      };
    }),
    nominations: noms || [],
  };
}

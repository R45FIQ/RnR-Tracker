import { getQuarterMonths } from "@/lib/constants";
import { buildMatchingDiagnostics, inferRoleGroup, type RawScorePresenceRow } from "@/lib/engines/matcher";
import { normalizeEntityName } from "@/lib/engines/normalizer";
import type { EntityScope, MatchingDiagnostics, RoleGroup } from "@/types/rnr";
import { cloneMappingsForEvaluation, logAuditEvent, type SupaClient } from "./helpers";

function makeCode(prefix: string, name: string, existingCodes: Set<string>): string {
  const tokens = name.toLowerCase().match(/[a-z0-9]+/g) || [];
  const base = tokens.length > 0 ? tokens.slice(0, 4).join("_") : prefix.toLowerCase();
  const root = `${prefix}_${base}`.toUpperCase().slice(0, 32);
  let candidate = root;
  let idx = 2;
  while (existingCodes.has(candidate)) {
    candidate = `${root.slice(0, 28)}_${idx}`;
    idx++;
  }
  existingCodes.add(candidate);
  return candidate;
}

export async function listEvaluations(supabase: SupaClient) {
  const { data, error } = await supabase
    .from("quarterly_evaluations")
    .select("*")
    .order("is_demo", { ascending: true })
    .order("term_year", { ascending: false })
    .order("quarter", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data || []).map((ev) => ({
    ...ev,
    month_slots: getQuarterMonths(ev.term_year, ev.quarter),
  }));
}

export async function createEvaluation(
  supabase: SupaClient,
  params: { termYear: number; quarter: string; title?: string },
  actor: string
) {
  const slots = getQuarterMonths(params.termYear, params.quarter);
  const periodLabel = `${slots[0].monthNameId} - ${slots[2].monthNameId} ${slots[2].calendarYear}`;
  const title = (params.title || "").trim() || `${params.quarter.toUpperCase()} Quarterly R&R ${params.termYear}`;

  const { data: existing } = await supabase
    .from("quarterly_evaluations")
    .select("id")
    .eq("term_year", params.termYear)
    .eq("quarter", params.quarter.toUpperCase())
    .eq("is_demo", false)
    .maybeSingle();

  if (existing) {
    throw new Error(`Evaluasi ${params.quarter.toUpperCase()} ${params.termYear} sudah ada.`);
  }

  const { data: created, error } = await supabase
    .from("quarterly_evaluations")
    .insert({
      title,
      term_year: params.termYear,
      quarter: params.quarter.toUpperCase(),
      period_label: periodLabel,
      status: "DRAFT",
      current_step: 2,
      is_demo: false,
      created_by: actor,
    })
    .select("*")
    .single();

  if (error || !created) throw new Error(error?.message || "Gagal membuat evaluasi.");

  await cloneMappingsForEvaluation(supabase, created.id, actor);
  await logAuditEvent(supabase, {
    evaluationId: created.id,
    actionType: "EVALUATION_CREATED",
    summary: `Membuat evaluasi baru: ${title} (${periodLabel}).`,
    performedBy: actor,
  });

  return {
    ...created,
    month_slots: slots,
  };
}

export async function resolveOrCreateEntity(
  supabase: SupaClient,
  params: {
    entityType: EntityScope;
    rawName: string;
    rawCode?: string;
    suggestedRoleGroup?: RoleGroup;
    isDemo?: boolean;
  }
): Promise<string> {
  const norm = normalizeEntityName(params.rawName);
  const display = (params.rawName || "").trim().replace(/\s+/g, " ");
  const code = (params.rawCode || "").trim();

  if (params.entityType === "individual") {
    if (code) {
      const { data: byCode } = await supabase
        .from("members")
        .select("id")
        .ilike("member_code", code)
        .maybeSingle();
      if (byCode) return byCode.id;
    }

    const { data: byName } = await supabase
      .from("members")
      .select("id, role_group")
      .eq("normalized_name", norm)
      .maybeSingle();
    if (byName) {
      if (
        byName.role_group === "UNASSIGNED" &&
        params.suggestedRoleGroup &&
        params.suggestedRoleGroup !== "UNASSIGNED"
      ) {
        await supabase
          .from("members")
          .update({ role_group: params.suggestedRoleGroup, updated_at: new Date().toISOString() })
          .eq("id", byName.id);
      }
      return byName.id;
    }

    const { data: byAlias } = await supabase
      .from("member_aliases")
      .select("member_id")
      .eq("normalized_alias", norm)
      .maybeSingle();
    if (byAlias) return byAlias.member_id;

    const { data: inserted, error } = await supabase
      .from("members")
      .insert({
        member_code: code || null,
        full_name: display,
        normalized_name: norm,
        role_group: params.suggestedRoleGroup || "UNASSIGNED",
        is_active: true,
        is_demo: Boolean(params.isDemo),
      })
      .select("id")
      .single();
    if (error || !inserted) throw new Error(error?.message || "Gagal menyimpan master member.");
    return inserted.id;
  }

  if (params.entityType === "department") {
    const { data: byNorm } = await supabase
      .from("departments")
      .select("id")
      .eq("normalized_name", norm)
      .maybeSingle();
    if (byNorm) return byNorm.id;

    const { data: byCode } = await supabase
      .from("departments")
      .select("id")
      .ilike("code", norm)
      .maybeSingle();
    if (byCode) return byCode.id;

    const { data: allCodes } = await supabase.from("departments").select("code");
    const codeSet = new Set((allCodes || []).map((r) => String(r.code)));
    let deptCode =
      display.length <= 10 && !display.includes(" ")
        ? display.toUpperCase()
        : makeCode("DEPT", display, codeSet);
    if (codeSet.has(deptCode)) {
      deptCode = makeCode("DEPT", display, codeSet);
    }

    const { data: inserted, error } = await supabase
      .from("departments")
      .insert({ code: deptCode, name: display, normalized_name: norm, is_active: true })
      .select("id")
      .single();
    if (error || !inserted) throw new Error(error?.message || "Gagal menyimpan department.");
    return inserted.id;
  }

  // functional
  const { data: byFuncNorm } = await supabase
    .from("functionals")
    .select("id")
    .eq("normalized_name", norm)
    .maybeSingle();
  if (byFuncNorm) return byFuncNorm.id;

  const { data: byFuncCode } = await supabase
    .from("functionals")
    .select("id")
    .ilike("code", norm)
    .maybeSingle();
  if (byFuncCode) return byFuncCode.id;

  const { data: allCodes } = await supabase.from("functionals").select("code");
  const codeSet = new Set((allCodes || []).map((r) => String(r.code)));
  const funcCode = makeCode("FUNC", display, codeSet);
  const { data: inserted, error } = await supabase
    .from("functionals")
    .insert({ code: funcCode, name: display, normalized_name: norm, is_active: true })
    .select("id")
    .single();
  if (error || !inserted) throw new Error(error?.message || "Gagal menyimpan functional.");
  return inserted.id;
}

export async function matchEvaluationEntities(
  supabase: SupaClient,
  evaluationId: string,
  isDemo: boolean
): Promise<MatchingDiagnostics> {
  const { data: scoreRows, error } = await supabase
    .from("monthly_scores")
    .select("id, month_slot, entity_type, entity_id, raw_entity_name, raw_member_code, monthly_category")
    .eq("evaluation_id", evaluationId)
    .order("month_slot");
  if (error) throw new Error(error.message);

  const grouped = new Map<
    string,
    {
      entityType: EntityScope;
      rawName: string;
      rawCode: string;
      categories: Set<string>;
      scoreIds: string[];
    }
  >();

  for (const r of scoreRows || []) {
    const norm = normalizeEntityName(r.raw_entity_name);
    const code = (r.raw_member_code || "").trim();
    const key = `${r.entity_type}|${code ? `code:${code.toLowerCase()}` : `name:${norm}`}`;
    let bucket = grouped.get(key);
    if (!bucket) {
      bucket = {
        entityType: r.entity_type as EntityScope,
        rawName: r.raw_entity_name,
        rawCode: code,
        categories: new Set<string>(),
        scoreIds: [],
      };
      grouped.set(key, bucket);
    }
    bucket.categories.add(r.monthly_category);
    bucket.scoreIds.push(r.id);
  }

  for (const bucket of grouped.values()) {
    const suggestedRole =
      bucket.entityType === "individual" ? inferRoleGroup(bucket.categories) : "UNASSIGNED";
    const entityId = await resolveOrCreateEntity(supabase, {
      entityType: bucket.entityType,
      rawName: bucket.rawName,
      rawCode: bucket.rawCode,
      suggestedRoleGroup: suggestedRole,
      isDemo,
    });
    if (bucket.scoreIds.length > 0) {
      await supabase
        .from("monthly_scores")
        .update({ entity_id: entityId })
        .in("id", bucket.scoreIds);
    }
  }

  return fetchMatchingDiagnostics(supabase, evaluationId);
}

export async function fetchMatchingDiagnostics(
  supabase: SupaClient,
  evaluationId: string
): Promise<MatchingDiagnostics> {
  const [reportsRes, scoresRes, membersRes, deptsRes, funcsRes, distinctRes] = await Promise.all([
    supabase
      .from("monthly_reports")
      .select("month_slot")
      .eq("evaluation_id", evaluationId)
      .eq("is_confirmed", true),
    supabase
      .from("monthly_scores")
      .select("entity_type, entity_id, month_slot, raw_entity_name, raw_member_code")
      .eq("evaluation_id", evaluationId),
    supabase.from("members").select("id, full_name, role_group, member_code"),
    supabase.from("departments").select("id, name"),
    supabase.from("functionals").select("id, name"),
    supabase.from("distinct_name_pairs").select("normalized_name_a, normalized_name_b"),
  ]);

  const uploadedSlots = Array.from(
    new Set((reportsRes.data || []).map((r) => Number(r.month_slot)))
  ).sort((a, b) => a - b);

  const memberMap = new Map((membersRes.data || []).map((m) => [m.id, m]));
  const deptMap = new Map((deptsRes.data || []).map((d) => [d.id, d]));
  const funcMap = new Map((funcsRes.data || []).map((f) => [f.id, f]));

  const rows: RawScorePresenceRow[] = (scoresRes.data || [])
    .filter((s) => Boolean(s.entity_id))
    .map((s) => {
      const etype = s.entity_type as EntityScope;
      const m = etype === "individual" ? memberMap.get(s.entity_id) : undefined;
      const d = etype === "department" ? deptMap.get(s.entity_id) : undefined;
      const f = etype === "functional" ? funcMap.get(s.entity_id) : undefined;
      return {
        entityType: etype,
        entityId: s.entity_id,
        monthSlot: Number(s.month_slot),
        rawEntityName: s.raw_entity_name,
        rawMemberCode: m?.member_code || s.raw_member_code || "",
        masterName: m?.full_name || d?.name || f?.name || s.raw_entity_name,
        roleGroup: m?.role_group || "",
      };
    });

  return buildMatchingDiagnostics({
    evaluationId,
    uploadedSlots,
    scoreRows: rows,
    distinctPairs: (distinctRes.data || []).map((p) => ({
      a: p.normalized_name_a,
      b: p.normalized_name_b,
    })),
  });
}

export async function mergeMembersManually(
  supabase: SupaClient,
  params: { evaluationId: string | null; keepMemberId: string; mergeMemberId: string; actor: string }
) {
  const { evaluationId, keepMemberId, mergeMemberId, actor } = params;
  if (keepMemberId === mergeMemberId) {
    throw new Error("Member sumber dan target tidak boleh sama.");
  }

  const [{ data: keep }, { data: merge }] = await Promise.all([
    supabase.from("members").select("*").eq("id", keepMemberId).single(),
    supabase.from("members").select("*").eq("id", mergeMemberId).single(),
  ]);
  if (!keep || !merge) throw new Error("Salah satu member tidak ditemukan.");

  await supabase.from("member_aliases").upsert(
    {
      member_id: keepMemberId,
      alias_name: merge.full_name,
      normalized_alias: merge.normalized_name,
      created_by: actor,
    },
    { onConflict: "normalized_alias" }
  );

  await supabase.from("member_aliases").update({ member_id: keepMemberId }).eq("member_id", mergeMemberId);
  await supabase
    .from("monthly_scores")
    .update({ entity_id: keepMemberId })
    .eq("entity_type", "individual")
    .eq("entity_id", mergeMemberId);
  await supabase.from("exclusion_records").update({ member_id: keepMemberId }).eq("member_id", mergeMemberId);
  await supabase
    .from("nominations")
    .update({ entity_id: keepMemberId })
    .eq("entity_scope", "individual")
    .eq("entity_id", mergeMemberId);

  await supabase
    .from("quarterly_scores")
    .delete()
    .eq("entity_type", "individual")
    .eq("entity_id", mergeMemberId);
  await supabase
    .from("quarterly_results")
    .delete()
    .eq("entity_type", "individual")
    .eq("entity_id", mergeMemberId);
  await supabase.from("members").delete().eq("id", mergeMemberId);

  await logAuditEvent(supabase, {
    evaluationId,
    actionType: "MEMBER_MANUAL_MERGE",
    entityType: "individual",
    entityId: keepMemberId,
    summary: `Menggabungkan '${merge.full_name}' ke master member '${keep.full_name}'.`,
    performedBy: actor,
    details: { keepMemberId, mergeMemberId, mergedName: merge.full_name },
  });

  return { keepMemberId, keepName: keep.full_name, mergedName: merge.full_name };
}

export async function markMembersDistinct(
  supabase: SupaClient,
  params: { evaluationId: string | null; memberIdA: string; memberIdB: string; actor: string }
) {
  const [{ data: rowA }, { data: rowB }] = await Promise.all([
    supabase.from("members").select("full_name, normalized_name").eq("id", params.memberIdA).single(),
    supabase.from("members").select("full_name, normalized_name").eq("id", params.memberIdB).single(),
  ]);
  if (!rowA || !rowB) throw new Error("Member tidak ditemukan.");

  const [na, nb] = [rowA.normalized_name, rowB.normalized_name].sort();
  await supabase.from("distinct_name_pairs").upsert(
    {
      normalized_name_a: na,
      normalized_name_b: nb,
      created_by: params.actor,
    },
    { onConflict: "normalized_name_a,normalized_name_b" }
  );

  await logAuditEvent(supabase, {
    evaluationId: params.evaluationId,
    actionType: "MEMBER_MARK_DISTINCT",
    summary: `Menandai '${rowA.full_name}' dan '${rowB.full_name}' sebagai dua orang berbeda.`,
    performedBy: params.actor,
    details: { memberIdA: params.memberIdA, memberIdB: params.memberIdB },
  });
}

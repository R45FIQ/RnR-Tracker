import { QUARTERLY_CATEGORIES } from "@/lib/constants";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ExclusionPolicy, ExclusionPolicyMode } from "@/types/rnr";

export type SupaClient = ReturnType<typeof createSupabaseServerClient>;

export async function getSystemSetting(
  supabase: SupaClient,
  key: string,
  fallback = ""
): Promise<string> {
  const { data } = await supabase
    .from("system_settings")
    .select("setting_value")
    .eq("setting_key", key)
    .maybeSingle();
  return data?.setting_value ?? fallback;
}

export async function setSystemSetting(
  supabase: SupaClient,
  key: string,
  value: string,
  updatedBy: string,
  description = ""
): Promise<void> {
  const { error } = await supabase.from("system_settings").upsert(
    {
      setting_key: key,
      setting_value: value,
      description,
      updated_by: updatedBy,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "setting_key" }
  );
  if (error) throw new Error(error.message);
}

export async function getExclusionPolicy(supabase: SupaClient): Promise<ExclusionPolicy> {
  const [modeRaw, catsRaw] = await Promise.all([
    getSystemSetting(supabase, "exclusion_scope_mode", "UNCONFIRMED"),
    getSystemSetting(supabase, "exclusion_scope_categories", "[]"),
  ]);
  const mode = (
    ["UNCONFIRMED", "ALL_CATEGORIES", "SPECIFIC_CATEGORIES"].includes(modeRaw)
      ? modeRaw
      : "UNCONFIRMED"
  ) as ExclusionPolicyMode;
  let categories: string[] = [];
  try {
    const parsed = JSON.parse(catsRaw);
    if (Array.isArray(parsed)) categories = parsed.map(String);
  } catch {
    categories = [];
  }
  return {
    mode,
    isConfirmed: mode === "ALL_CATEGORIES" || mode === "SPECIFIC_CATEGORIES",
    categories,
  };
}

export async function confirmExclusionPolicy(
  supabase: SupaClient,
  mode: "ALL_CATEGORIES" | "SPECIFIC_CATEGORIES",
  categories: string[],
  actor: string
): Promise<ExclusionPolicy> {
  const validCodes = new Set(QUARTERLY_CATEGORIES.map((c) => c.code));
  const filteredCats = categories.filter((c) => validCodes.has(c));
  if (mode === "SPECIFIC_CATEGORIES" && filteredCats.length === 0) {
    throw new Error("Pilih minimal satu kategori untuk mode SPECIFIC_CATEGORIES.");
  }
  await setSystemSetting(supabase, "exclusion_scope_mode", mode, actor);
  await setSystemSetting(
    supabase,
    "exclusion_scope_categories",
    JSON.stringify(mode === "SPECIFIC_CATEGORIES" ? filteredCats : []),
    actor
  );
  await logAuditEvent(supabase, {
    evaluationId: null,
    actionType: "EXCLUSION_POLICY_CONFIRMED",
    summary: `Mengonfirmasi cakupan pengecualian: ${mode}.`,
    performedBy: actor,
    details: { mode, categories: filteredCats },
  });
  return getExclusionPolicy(supabase);
}

export async function logAuditEvent(
  supabase: SupaClient,
  params: {
    evaluationId: string | null;
    actionType: string;
    summary: string;
    performedBy: string;
    entityType?: string | null;
    entityId?: string | null;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  await supabase.from("evaluation_history").insert({
    evaluation_id: params.evaluationId,
    action_type: params.actionType,
    entity_type: params.entityType ?? null,
    entity_id: params.entityId ?? null,
    summary: params.summary,
    details: params.details ?? {},
    performed_by: params.performedBy,
  });
}

export async function cloneMappingsForEvaluation(
  supabase: SupaClient,
  evaluationId: string,
  actor: string
): Promise<void> {
  const { count } = await supabase
    .from("indicator_mappings")
    .select("id", { count: "exact", head: true })
    .eq("evaluation_id", evaluationId);

  if ((count || 0) > 0) return;

  const { data: templates } = await supabase
    .from("indicator_mappings")
    .select("*")
    .is("evaluation_id", null)
    .order("id");

  if (templates && templates.length > 0) {
    const rows = templates.map((t) => ({
      evaluation_id: evaluationId,
      quarterly_category_code: t.quarterly_category_code,
      quarterly_category_name: t.quarterly_category_name,
      entity_scope: t.entity_scope,
      quarterly_indicator: t.quarterly_indicator,
      source_type: t.source_type,
      source_monthly_category: t.source_monthly_category,
      source_monthly_indicator: t.source_monthly_indicator,
      formula: t.formula,
      weight: t.weight,
      is_required: t.is_required,
      status: t.status,
      cohort_filter: t.cohort_filter,
      notes: t.notes,
      updated_by: actor,
    }));
    const { error } = await supabase.from("indicator_mappings").insert(rows);
    if (error) throw new Error(error.message);
    return;
  }

  // Fallback if template rows were cleared
  const fallbackRows = QUARTERLY_CATEGORIES.flatMap((cat) =>
    cat.indicators.map((ind) => ({
      evaluation_id: evaluationId,
      quarterly_category_code: cat.code,
      quarterly_category_name: cat.name,
      entity_scope: cat.entityScope,
      quarterly_indicator: ind.name,
      source_type: ind.hintIndicator ? "MONTHLY_INDICATOR" : "MANUAL",
      source_monthly_category: ind.hintCategory,
      source_monthly_indicator: ind.hintIndicator,
      formula: "NEEDS_CONFIG",
      weight: 1.0,
      is_required: ind.isRequired,
      status: "NEEDS_CONFIGURATION",
      cohort_filter: cat.defaultCohort,
      notes: ind.hintIndicator
        ? `Referensi bulanan: ${ind.hintCategory} -> ${ind.hintIndicator}`
        : "Tidak tersedia langsung di referensi bulanan September; pilih sumber atau MANUAL.",
      updated_by: actor,
    }))
  );
  const { error } = await supabase.from("indicator_mappings").insert(fallbackRows);
  if (error) throw new Error(error.message);
}

import {
  ALLOWED_NOMINATION_STATUSES,
  CATEGORY_BY_CODE,
  QUARTERLY_CATEGORIES,
  SPECIAL_RECOGNITIONS,
} from "@/lib/constants";
import { evaluateEntityEligibility } from "@/lib/engines/exclusionEngine";
import { normalizeEntityName } from "@/lib/engines/normalizer";
import type { EntityScope, ExclusionRecord, NominationRecord, NominationStatus } from "@/types/rnr";
import { listExclusionRecords } from "./exclusionsRepo";
import { getExclusionPolicy, getSystemSetting, logAuditEvent, type SupaClient } from "./helpers";

export class ExclusionConflictError extends Error {}

function buildCategoryLookup() {
  const map = new Map<
    string,
    { code: string; name: string; entityScope: EntityScope; isSpecial: boolean }
  >();
  for (const cat of QUARTERLY_CATEGORIES) {
    map.set(cat.name.toLowerCase(), {
      code: cat.code,
      name: cat.name,
      entityScope: cat.entityScope,
      isSpecial: false,
    });
  }
  for (const sp of SPECIAL_RECOGNITIONS) {
    map.set(sp.name.toLowerCase(), {
      code: sp.code,
      name: sp.name,
      entityScope: sp.entityScope,
      isSpecial: true,
    });
  }
  return map;
}

export async function listNominations(
  supabase: SupaClient,
  evaluationId: string
): Promise<NominationRecord[]> {
  const { data: noms, error } = await supabase
    .from("nominations")
    .select("*")
    .eq("evaluation_id", evaluationId)
    .order("category_name")
    .order("created_at");
  if (error) throw new Error(error.message);

  const nomIds = (noms || []).map((n) => n.id);
  const notesByNom = new Map<string, NominationRecord["history_notes"]>();
  if (nomIds.length > 0) {
    const { data: notes } = await supabase
      .from("nomination_notes")
      .select("*")
      .in("nomination_id", nomIds)
      .order("created_at", { ascending: true });
    for (const nr of notes || []) {
      const list = notesByNom.get(nr.nomination_id) || [];
      list!.push(nr);
      notesByNom.set(nr.nomination_id, list);
    }
  }

  return (noms || []).map((n) => ({
    ...n,
    history_notes: notesByNom.get(n.id) || [],
  })) as NominationRecord[];
}

export async function generateRecommendations(
  supabase: SupaClient,
  evaluationId: string,
  actor: string
) {
  const [winnerLimitsRaw, existingRes, resultsRes] = await Promise.all([
    getSystemSetting(supabase, "winner_limits_json", "{}"),
    supabase
      .from("nominations")
      .select("category_name, candidate_name")
      .eq("evaluation_id", evaluationId),
    supabase
      .from("quarterly_results")
      .select("*")
      .eq("evaluation_id", evaluationId)
      .eq("eligibility_status", "ELIGIBLE")
      .not("total_result", "is", null)
      .order("manual_tie_break_rank", { ascending: true, nullsFirst: false })
      .order("eligible_rank", { ascending: true, nullsFirst: false })
      .order("total_result", { ascending: false })
      .order("entity_name", { ascending: true }),
  ]);

  let winnerLimits: Record<string, number> = {};
  try {
    winnerLimits = JSON.parse(winnerLimitsRaw);
  } catch {
    winnerLimits = {};
  }

  const existingPairs = new Set(
    (existingRes.data || []).map(
      (r) => `${r.category_name.toLowerCase()}|||${r.candidate_name.toLowerCase()}`
    )
  );

  const resultsByCat = new Map<string, typeof resultsRes.data>();
  for (const r of resultsRes.data || []) {
    const arr = resultsByCat.get(r.quarterly_category_code) || [];
    arr.push(r);
    resultsByCat.set(r.quarterly_category_code, arr);
  }

  const created: Array<{ id: string; category_name: string; candidate_name: string }> = [];
  for (const cat of QUARTERLY_CATEGORIES) {
    const eligibleRows = resultsByCat.get(cat.code) || [];
    if (eligibleRows.length === 0) continue;

    const limit = winnerLimits[cat.code];
    const topRank = eligibleRows[0].eligible_rank;
    let candidates = eligibleRows.filter((r) => r.eligible_rank === topRank);
    if (limit && Number(limit) > 0) {
      candidates = eligibleRows.slice(0, Number(limit));
    }

    for (const cand of candidates) {
      const pairKey = `${cat.name.toLowerCase()}|||${cand.entity_name.toLowerCase()}`;
      if (existingPairs.has(pairKey)) continue;

      let reason = `Rekomendasi otomatis peringkat #${cand.eligible_rank} eligible pada ${cat.name} (skor ${cand.total_result}).`;
      if (cand.is_tie) {
        reason += " Catatan: terdapat skor seri (TIE), membutuhkan review evaluator.";
      }

      const { data: nom, error } = await supabase
        .from("nominations")
        .insert({
          evaluation_id: evaluationId,
          category_name: cat.name,
          category_code: cat.code,
          entity_scope: cat.entityScope,
          entity_id: cand.entity_id,
          candidate_name: cand.entity_name,
          nominator_name: "System Recommendation",
          reason,
          candidate_score: cand.total_result,
          nomination_type: "RECOMMENDED",
          status: "Recommended",
          evaluator_notes: "",
          created_by: actor,
        })
        .select("id")
        .single();
      if (error || !nom) throw new Error(error?.message || "Gagal membuat rekomendasi.");

      await supabase.from("nomination_notes").insert({
        nomination_id: nom.id,
        previous_status: null,
        new_status: "Recommended",
        note: reason,
        author: actor,
      });

      created.push({ id: nom.id, category_name: cat.name, candidate_name: cand.entity_name });
      existingPairs.add(pairKey);
    }
  }

  if (created.length > 0) {
    const { data: ev } = await supabase
      .from("quarterly_evaluations")
      .select("current_step")
      .eq("id", evaluationId)
      .single();
    await supabase
      .from("quarterly_evaluations")
      .update({
        current_step: Math.max(Number(ev?.current_step || 1), 9),
        updated_at: new Date().toISOString(),
      })
      .eq("id", evaluationId);

    await logAuditEvent(supabase, {
      evaluationId,
      actionType: "NOMINATIONS_RECOMMENDED",
      summary: `Menghasilkan ${created.length} rekomendasi nominasi eligible.`,
      performedBy: actor,
      details: { created },
    });
  }

  return { created_count: created.length, created };
}

export async function createManualNomination(
  supabase: SupaClient,
  evaluationId: string,
  payload: {
    category_name?: string;
    category_code?: string | null;
    entity_scope?: EntityScope;
    entity_id?: string | null;
    candidate_name: string;
    nominator_name: string;
    reason: string;
    candidate_score?: number | null;
    status?: NominationStatus;
    evaluator_notes?: string;
  },
  actor: string
): Promise<NominationRecord> {
  const { data: ev } = await supabase
    .from("quarterly_evaluations")
    .select("is_demo")
    .eq("id", evaluationId)
    .single();
  if (!ev) throw new Error("Evaluasi quarterly tidak ditemukan.");

  const lookup = buildCategoryLookup();
  let catName = (payload.category_name || "").trim();
  let catCode = (payload.category_code || "").trim() || null;
  let entityScope = (payload.entity_scope || "individual") as EntityScope;

  if (catCode && CATEGORY_BY_CODE[catCode]) {
    catName = CATEGORY_BY_CODE[catCode].name;
    entityScope = CATEGORY_BY_CODE[catCode].entityScope;
  } else if (catName && lookup.has(catName.toLowerCase())) {
    const info = lookup.get(catName.toLowerCase())!;
    catName = info.name;
    catCode = info.code;
    entityScope = info.entityScope;
  } else if (!catName) {
    throw new Error("Kategori R&R wajib dipilih.");
  }

  let candidateName = (payload.candidate_name || "").trim();
  const nominatorName = (payload.nominator_name || "").trim();
  const reason = (payload.reason || "").trim();
  let status = (payload.status || "Nominated") as NominationStatus;
  let entityId = payload.entity_id || null;

  if (!candidateName || !nominatorName || !reason) {
    throw new Error("Nama kandidat, nama pemberi nominasi, dan alasan nominasi wajib diisi.");
  }
  if (!ALLOWED_NOMINATION_STATUSES.includes(status)) {
    throw new Error(`Status nominasi tidak valid: ${status}`);
  }

  let candidateScore =
    payload.candidate_score !== undefined && payload.candidate_score !== null
      ? Number(payload.candidate_score)
      : null;

  const normCand = normalizeEntityName(candidateName);
  if (!entityId) {
    if (entityScope === "individual") {
      const { data: m } = await supabase
        .from("members")
        .select("id, full_name")
        .eq("normalized_name", normCand)
        .maybeSingle();
      if (m) {
        entityId = m.id;
        candidateName = m.full_name;
      }
    } else if (entityScope === "department") {
      let { data: d } = await supabase
        .from("departments")
        .select("id, name")
        .eq("normalized_name", normCand)
        .maybeSingle();
      if (!d) {
        const res = await supabase
          .from("departments")
          .select("id, name")
          .ilike("code", normCand)
          .maybeSingle();
        d = res.data;
      }
      if (d) {
        entityId = d.id;
        candidateName = d.name;
      }
    } else {
      let { data: f } = await supabase
        .from("functionals")
        .select("id, name")
        .eq("normalized_name", normCand)
        .maybeSingle();
      if (!f) {
        const res = await supabase
          .from("functionals")
          .select("id, name")
          .ilike("code", normCand)
          .maybeSingle();
        f = res.data;
      }
      if (f) {
        entityId = f.id;
        candidateName = f.name;
      }
    }
  }

  if (candidateScore === null && entityId && catCode && CATEGORY_BY_CODE[catCode]) {
    const { data: resRow } = await supabase
      .from("quarterly_results")
      .select("total_result")
      .eq("evaluation_id", evaluationId)
      .eq("quarterly_category_code", catCode)
      .eq("entity_id", entityId)
      .maybeSingle();
    if (resRow && resRow.total_result !== null) {
      candidateScore = Number(resRow.total_result);
    }
  }

  if (entityId) {
    const [policy, activeExclusions] = await Promise.all([
      getExclusionPolicy(supabase),
      listExclusionRecords(supabase, { includeInactive: false, isDemo: Boolean(ev.is_demo) }),
    ]);
    const checkCode = catCode && CATEGORY_BY_CODE[catCode] ? catCode : "best_vp_mb";
    const elig = evaluateEntityEligibility({
      categoryCode: checkCode,
      entityType: entityScope,
      entityId,
      entityName: candidateName,
      isDemo: Boolean(ev.is_demo),
      policy,
      activeExclusions: activeExclusions as ExclusionRecord[],
    });
    if (elig.eligibilityStatus === "EXCLUDED" && status === "Approved") {
      throw new ExclusionConflictError(
        `Kandidat '${candidateName}' masuk dalam exclusion list (${elig.exclusionReason}) sehingga tidak dapat disetujui.`
      );
    }
    if (elig.eligibilityStatus === "EXCLUDED" && (status === "Recommended" || status === "Nominated")) {
      status = "Excluded";
    }
  }

  const { data: created, error } = await supabase
    .from("nominations")
    .insert({
      evaluation_id: evaluationId,
      category_name: catName,
      category_code: catCode,
      entity_scope: entityScope,
      entity_id: entityId,
      candidate_name: candidateName,
      nominator_name: nominatorName,
      reason,
      candidate_score: candidateScore,
      nomination_type: "MANUAL",
      status,
      evaluator_notes: (payload.evaluator_notes || "").trim(),
      created_by: actor,
    })
    .select("*")
    .single();
  if (error || !created) throw new Error(error?.message || "Gagal membuat nominasi.");

  await supabase.from("nomination_notes").insert({
    nomination_id: created.id,
    previous_status: null,
    new_status: status,
    note: `Nominasi manual oleh ${nominatorName}: ${reason}`,
    author: actor,
  });

  await logAuditEvent(supabase, {
    evaluationId,
    actionType: "NOMINATION_CREATED",
    entityType: entityScope,
    entityId,
    summary: `Menambahkan nominasi manual '${candidateName}' untuk ${catName} (status: ${status}).`,
    performedBy: actor,
    details: { nominationId: created.id, nominator: nominatorName },
  });

  return created as NominationRecord;
}

export async function reviewNomination(
  supabase: SupaClient,
  nominationId: string,
  newStatus: NominationStatus,
  note: string,
  actor: string
): Promise<NominationRecord> {
  const { data: existing, error: findErr } = await supabase
    .from("nominations")
    .select("*")
    .eq("id", nominationId)
    .single();
  if (findErr || !existing) throw new Error("Nominasi tidak ditemukan.");
  if (!ALLOWED_NOMINATION_STATUSES.includes(newStatus)) {
    throw new Error(`Status nominasi tidak valid: ${newStatus}`);
  }

  const { data: ev } = await supabase
    .from("quarterly_evaluations")
    .select("is_demo, current_step")
    .eq("id", existing.evaluation_id)
    .single();

  if (newStatus === "Approved" && existing.entity_id) {
    const [policy, activeExclusions] = await Promise.all([
      getExclusionPolicy(supabase),
      listExclusionRecords(supabase, {
        includeInactive: false,
        isDemo: Boolean(ev?.is_demo),
      }),
    ]);
    const checkCode =
      existing.category_code && CATEGORY_BY_CODE[existing.category_code]
        ? existing.category_code
        : "best_vp_mb";
    const elig = evaluateEntityEligibility({
      categoryCode: checkCode,
      entityType: existing.entity_scope,
      entityId: existing.entity_id,
      entityName: existing.candidate_name,
      isDemo: Boolean(ev?.is_demo),
      policy,
      activeExclusions: activeExclusions as ExclusionRecord[],
    });
    if (elig.eligibilityStatus === "EXCLUDED") {
      throw new ExclusionConflictError(
        `Tidak dapat menyetujui '${existing.candidate_name}': ${elig.exclusionReason}`
      );
    }
  }

  const cleanNote =
    (note || "").trim() || `Status diubah dari ${existing.status} ke ${newStatus}.`;
  const now = new Date().toISOString();

  const { data: updated, error } = await supabase
    .from("nominations")
    .update({ status: newStatus, evaluator_notes: cleanNote, updated_at: now })
    .eq("id", nominationId)
    .select("*")
    .single();
  if (error || !updated) throw new Error(error?.message || "Gagal memperbarui nominasi.");

  await supabase.from("nomination_notes").insert({
    nomination_id: nominationId,
    previous_status: existing.status,
    new_status: newStatus,
    note: cleanNote,
    author: actor,
  });

  await supabase
    .from("quarterly_evaluations")
    .update({
      current_step: Math.max(Number(ev?.current_step || 1), 10),
      updated_at: now,
    })
    .eq("id", existing.evaluation_id);

  await logAuditEvent(supabase, {
    evaluationId: existing.evaluation_id,
    actionType: "NOMINATION_REVIEWED",
    entityType: existing.entity_scope,
    entityId: existing.entity_id,
    summary: `Review nominasi '${existing.candidate_name}' (${existing.category_name}): ${existing.status} -> ${newStatus}.`,
    performedBy: actor,
    details: { nominationId, note: cleanNote },
  });

  return updated as NominationRecord;
}

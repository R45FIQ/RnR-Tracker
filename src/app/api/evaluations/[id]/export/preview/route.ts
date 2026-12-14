import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getEvaluationMappings, getPersistedRankings } from "@/lib/db/calculationRepo";
import { getExclusionPolicy } from "@/lib/db/helpers";
import { listNominations } from "@/lib/db/nominationsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { supabase } = auth.context;
    const { data: ev } = await supabase
      .from("quarterly_evaluations")
      .select("*")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }

    const [mappings, rankings, nominations, policy] = await Promise.all([
      getEvaluationMappings(supabase, params.id),
      getPersistedRankings(supabase, params.id),
      listNominations(supabase, params.id),
      getExclusionPolicy(supabase),
    ]);

    const reqUnconfiguredCount = mappings.filter(
      (m) => m.is_required && m.status === "NEEDS_CONFIGURATION"
    ).length;

    const unresolvedTies = rankings.categories
      .filter(
        (cat) =>
          cat.summary.hasTies &&
          !cat.rows.some((r) => r.isTie && r.manualTieBreakRank !== null)
      )
      .map((cat) => cat.categoryName);

    return NextResponse.json({
      evaluation: ev,
      readiness: {
        has_calculated_scores: rankings.categories.some((c) => c.rows.length > 0),
        required_unconfigured_count: reqUnconfiguredCount,
        exclusion_policy_confirmed: policy.isConfirmed,
        exclusion_mode: policy.mode,
        unresolved_ties: unresolvedTies,
        nominations_count: nominations.length,
      },
      rankings,
      nominations,
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

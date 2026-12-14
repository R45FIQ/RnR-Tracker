import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getEvaluationMappings, updateIndicatorMappings } from "@/lib/db/calculationRepo";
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
      .select("id")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }

    const [mappings, msRes] = await Promise.all([
      getEvaluationMappings(supabase, params.id),
      supabase
        .from("monthly_scores")
        .select("entity_type, monthly_category, indicator_name")
        .eq("evaluation_id", params.id),
    ]);

    const seen = new Set<string>();
    const avail: Array<{ entity_type: string; monthly_category: string; indicator_name: string }> = [];
    for (const r of msRes.data || []) {
      const k = `${r.entity_type}|${r.monthly_category}|${r.indicator_name}`;
      if (!seen.has(k)) {
        seen.add(k);
        avail.push(r);
      }
    }
    avail.sort((a, b) =>
      `${a.monthly_category}|${a.indicator_name}`.localeCompare(
        `${b.monthly_category}|${b.indicator_name}`
      )
    );

    return NextResponse.json({ mappings, available_monthly_indicators: avail });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const updates = Array.isArray(body?.mappings) ? body.mappings : [];
    const updated = await updateIndicatorMappings(
      auth.context.supabase,
      params.id,
      updates,
      auth.context.displayName
    );
    return NextResponse.json({ mappings: updated });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

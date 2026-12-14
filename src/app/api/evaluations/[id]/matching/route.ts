import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { matchEvaluationEntities } from "@/lib/db/evaluationsRepo";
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
      .select("is_demo")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }
    const diagnostics = await matchEvaluationEntities(supabase, params.id, Boolean(ev.is_demo));
    return NextResponse.json(diagnostics);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

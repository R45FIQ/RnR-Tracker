import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getPersistedRankings } from "@/lib/db/calculationRepo";
import { buildIndicatorTotalsReport } from "@/lib/engines/indicatorReportEngine";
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
    const { data: ev } = await auth.context.supabase
      .from("quarterly_evaluations")
      .select("id, title, term_year, quarter, period_label")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }
    const data = await getPersistedRankings(auth.context.supabase, params.id);
    const indicatorReport = buildIndicatorTotalsReport({
      evaluation: ev,
      categories: data.categories,
    });
    return NextResponse.json({ ...data, evaluation: ev, indicatorReport });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

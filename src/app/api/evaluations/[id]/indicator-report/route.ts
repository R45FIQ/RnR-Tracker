import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getPersistedRankings } from "@/lib/db/calculationRepo";
import { buildIndicatorTotalsReport } from "@/lib/engines/indicatorReportEngine";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { data: ev } = await auth.context.supabase
      .from("quarterly_evaluations")
      .select("id, title, term_year, quarter, period_label, status, is_demo")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }

    const rankings = await getPersistedRankings(auth.context.supabase, params.id);
    const fullReport = buildIndicatorTotalsReport({
      evaluation: ev,
      categories: rankings.categories,
    });

    const catParam = request.nextUrl.searchParams.get("category_code")?.trim();
    const indParam = request.nextUrl.searchParams.get("indicator")?.trim().toLowerCase();

    const filteredIndicators = fullReport.indicators.filter((item) => {
      if (catParam && item.categoryCode !== catParam) return false;
      if (indParam && item.indicatorName.toLowerCase() !== indParam) return false;
      return true;
    });

    return NextResponse.json({
      evaluation: ev,
      indicatorReport: {
        ...fullReport,
        indicators: filteredIndicators,
      },
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

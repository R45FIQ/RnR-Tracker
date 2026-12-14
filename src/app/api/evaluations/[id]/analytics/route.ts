import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getEvaluationAnalytics } from "@/lib/db/analyticsRepo";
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
    const categoryCode =
      request.nextUrl.searchParams.get("category_code") || "best_vp_mb";
    const analytics = await getEvaluationAnalytics(
      auth.context.supabase,
      params.id,
      categoryCode
    );
    return NextResponse.json(analytics);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getCrossQuarterComparison } from "@/lib/db/analyticsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const evalId = request.nextUrl.searchParams.get("evaluation_id");
    let query = auth.context.supabase
      .from("evaluation_history")
      .select("*")
      .order("performed_at", { ascending: false })
      .limit(200);

    if (evalId) {
      query = query.or(`evaluation_id.eq.${evalId},evaluation_id.is.null`);
    }

    const [{ data: events, error }, crossQuarter] = await Promise.all([
      query,
      getCrossQuarterComparison(auth.context.supabase),
    ]);
    if (error) throw new Error(error.message);

    return NextResponse.json({ events: events || [], cross_quarter: crossQuarter });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

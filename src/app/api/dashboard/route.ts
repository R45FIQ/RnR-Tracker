import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getDashboardSummary } from "@/lib/db/analyticsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const evalId = request.nextUrl.searchParams.get("evaluation_id");
    const data = await getDashboardSummary(
      auth.context.supabase,
      evalId,
      auth.context.displayName
    );
    return NextResponse.json(data);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

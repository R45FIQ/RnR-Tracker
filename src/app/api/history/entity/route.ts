import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getEntityHistory } from "@/lib/db/analyticsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const entityType = request.nextUrl.searchParams.get("entity_type") || "individual";
    const entityId = request.nextUrl.searchParams.get("entity_id");
    if (!entityId) {
      throw new Error("entity_id wajib diisi.");
    }
    const history = await getEntityHistory(auth.context.supabase, entityType, entityId);
    return NextResponse.json(history);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

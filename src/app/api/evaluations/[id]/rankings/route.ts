import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getPersistedRankings } from "@/lib/db/calculationRepo";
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
      .select("id")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }
    const data = await getPersistedRankings(auth.context.supabase, params.id);
    return NextResponse.json(data);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

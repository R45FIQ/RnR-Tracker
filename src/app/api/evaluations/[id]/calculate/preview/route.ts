import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { runCalculation } from "@/lib/db/calculationRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const targetCategories = Array.isArray(body?.categories) ? body.categories : undefined;
    const result = await runCalculation(auth.context.supabase, {
      evaluationId: params.id,
      commit: false,
      actor: auth.context.displayName,
      targetCategories,
    });
    return NextResponse.json(result);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

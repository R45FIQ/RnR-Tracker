import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { fetchMatchingDiagnostics, markMembersDistinct } from "@/lib/db/evaluationsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const distinctSchema = z.object({
  member_id_a: z.string().uuid(),
  member_id_b: z.string().uuid(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = distinctSchema.parse(await request.json());
    await markMembersDistinct(auth.context.supabase, {
      evaluationId: params.id,
      memberIdA: body.member_id_a,
      memberIdB: body.member_id_b,
      actor: auth.context.displayName,
    });
    const matching = await fetchMatchingDiagnostics(auth.context.supabase, params.id);
    return NextResponse.json({ marked_distinct: true, matching });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

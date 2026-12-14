import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { fetchMatchingDiagnostics, mergeMembersManually } from "@/lib/db/evaluationsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const mergeSchema = z.object({
  keep_member_id: z.string().uuid(),
  merge_member_id: z.string().uuid(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = mergeSchema.parse(await request.json());
    const merged = await mergeMembersManually(auth.context.supabase, {
      evaluationId: params.id,
      keepMemberId: body.keep_member_id,
      mergeMemberId: body.merge_member_id,
      actor: auth.context.displayName,
    });
    const matching = await fetchMatchingDiagnostics(auth.context.supabase, params.id);
    return NextResponse.json({ merged, matching });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getPersistedRankings, saveManualTieBreak } from "@/lib/db/calculationRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const tieBreakSchema = z.object({
  category_code: z.string().min(1),
  note: z.string().min(1, "Catatan keputusan tie-break wajib diisi."),
  decisions: z.array(
    z.object({
      entity_id: z.string().uuid(),
      manual_rank: z.coerce.number().int().min(1),
    })
  ),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = tieBreakSchema.parse(await request.json());
    await saveManualTieBreak(auth.context.supabase, {
      evaluationId: params.id,
      categoryCode: body.category_code,
      decisions: body.decisions.map((d) => ({
        entityId: d.entity_id,
        manualRank: d.manual_rank,
      })),
      note: body.note,
      actor: auth.context.displayName,
    });
    const rankings = await getPersistedRankings(auth.context.supabase, params.id);
    return NextResponse.json(rankings);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

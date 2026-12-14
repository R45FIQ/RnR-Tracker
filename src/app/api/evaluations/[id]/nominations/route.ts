import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { createManualNomination, listNominations } from "@/lib/db/nominationsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const nomSchema = z.object({
  category_name: z.string().optional(),
  category_code: z.string().nullable().optional(),
  entity_scope: z.enum(["individual", "department", "functional"]).optional(),
  entity_id: z.string().uuid().nullable().optional(),
  candidate_name: z.string().min(1),
  nominator_name: z.string().min(1),
  reason: z.string().min(1),
  candidate_score: z.union([z.number(), z.string(), z.null()]).optional(),
  status: z
    .enum(["Recommended", "Nominated", "Under Review", "Approved", "Rejected", "Excluded"])
    .optional(),
  evaluator_notes: z.string().optional(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const nominations = await listNominations(auth.context.supabase, params.id);
    return NextResponse.json({ nominations });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = nomSchema.parse(await request.json());
    const score =
      body.candidate_score === "" || body.candidate_score === null || body.candidate_score === undefined
        ? null
        : Number(body.candidate_score);

    const created = await createManualNomination(
      auth.context.supabase,
      params.id,
      {
        ...body,
        candidate_score: score,
      },
      auth.context.displayName
    );
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

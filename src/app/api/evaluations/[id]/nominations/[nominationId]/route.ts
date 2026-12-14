import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { reviewNomination } from "@/lib/db/nominationsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reviewSchema = z.object({
  status: z.enum(["Recommended", "Nominated", "Under Review", "Approved", "Rejected", "Excluded"]),
  note: z.string().optional().default(""),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string; nominationId: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = reviewSchema.parse(await request.json());
    const updated = await reviewNomination(
      auth.context.supabase,
      params.nominationId,
      body.status,
      body.note,
      auth.context.displayName
    );
    return NextResponse.json(updated);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { id: string; nominationId: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { error } = await auth.context.supabase
      .from("nominations")
      .delete()
      .eq("id", params.nominationId)
      .eq("evaluation_id", params.id);
    if (error) throw new Error(error.message);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

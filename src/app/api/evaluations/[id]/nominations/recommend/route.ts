import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { generateRecommendations, listNominations } from "@/lib/db/nominationsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const res = await generateRecommendations(
      auth.context.supabase,
      params.id,
      auth.context.displayName
    );
    const nominations = await listNominations(auth.context.supabase, params.id);
    return NextResponse.json({ ...res, nominations });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

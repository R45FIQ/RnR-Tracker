import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { createEvaluation, listEvaluations } from "@/lib/db/evaluationsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createEvalSchema = z.object({
  term_year: z.coerce.number().int().min(2020).max(2100),
  quarter: z.enum(["Q1", "Q2", "Q3", "Q4"]),
  title: z.string().max(160).optional(),
});

export async function GET() {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const evaluations = await listEvaluations(auth.context.supabase);
    return NextResponse.json({ evaluations });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = createEvalSchema.parse(body);
    const created = await createEvaluation(
      auth.context.supabase,
      {
        termYear: parsed.term_year,
        quarter: parsed.quarter,
        title: parsed.title,
      },
      auth.context.displayName
    );
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

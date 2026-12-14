import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { confirmExclusionPolicy, getExclusionPolicy } from "@/lib/db/helpers";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const policySchema = z.object({
  mode: z.enum(["ALL_CATEGORIES", "SPECIFIC_CATEGORIES"]),
  categories: z.array(z.string()).default([]),
});

export async function GET() {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const policy = await getExclusionPolicy(auth.context.supabase);
    return NextResponse.json(policy);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = policySchema.parse(await request.json());
    const policy = await confirmExclusionPolicy(
      auth.context.supabase,
      body.mode,
      body.categories,
      auth.context.displayName
    );
    return NextResponse.json(policy);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

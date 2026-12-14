import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { createExclusionRecord, listExclusionRecords } from "@/lib/db/exclusionsRepo";
import { getExclusionPolicy } from "@/lib/db/helpers";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createExcSchema = z.object({
  entity_type: z.enum(["individual", "department", "functional"]).default("individual"),
  member_id: z.string().uuid().nullable().optional(),
  department_id: z.string().uuid().nullable().optional(),
  functional_id: z.string().uuid().nullable().optional(),
  member_code: z.string().optional(),
  entity_name: z.string().optional(),
  previous_term_year: z.coerce.number().int().min(2020).max(2100),
  previous_quarter: z.string().min(1),
  awarded_category: z.string().min(1),
  scope_type: z
    .enum(["USE_SYSTEM_POLICY", "ALL_CATEGORIES", "SPECIFIC_CATEGORIES"])
    .optional(),
  specific_categories: z.array(z.string()).optional(),
  reason: z.string().min(1),
  notes: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const includeInactive = request.nextUrl.searchParams.get("include_inactive") !== "0";
    const [exclusions, policy] = await Promise.all([
      listExclusionRecords(auth.context.supabase, { includeInactive }),
      getExclusionPolicy(auth.context.supabase),
    ]);
    return NextResponse.json({ exclusions, policy });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = createExcSchema.parse(await request.json());
    const rec = await createExclusionRecord(
      auth.context.supabase,
      body,
      auth.context.displayName
    );
    return NextResponse.json(rec, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

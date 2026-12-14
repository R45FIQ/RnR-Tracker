import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { createExclusionRecord } from "@/lib/db/exclusionsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const commitSchema = z.object({
  rows: z.array(
    z.object({
      entity_type: z.enum(["individual", "department", "functional"]).default("individual"),
      member_code: z.string().optional(),
      entity_name: z.string().min(1),
      previous_term_year: z.coerce.number().int().min(2020).max(2100),
      previous_quarter: z.string().min(1),
      awarded_category: z.string().min(1),
      reason: z.string().min(1),
      notes: z.string().optional(),
    })
  ),
});

export async function POST(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = commitSchema.parse(await request.json());
    if (body.rows.length === 0) {
      throw new Error("Tidak ada baris exclusion untuk diimpor.");
    }
    const created = [];
    for (const row of body.rows) {
      created.push(
        await createExclusionRecord(auth.context.supabase, row, auth.context.displayName)
      );
    }
    return NextResponse.json({ imported_count: created.length, exclusions: created }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

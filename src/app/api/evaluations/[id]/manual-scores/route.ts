import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { logAuditEvent } from "@/lib/db/helpers";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const manualSchema = z.object({
  entries: z.array(
    z.object({
      quarterly_category_code: z.string().min(1),
      quarterly_indicator: z.string().min(1),
      entity_type: z.enum(["individual", "department", "functional"]),
      entity_id: z.string().uuid(),
      value: z.union([z.number(), z.string(), z.null()]).optional(),
      notes: z.string().optional(),
    })
  ),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { data, error } = await auth.context.supabase
      .from("manual_indicator_values")
      .select("*")
      .eq("evaluation_id", params.id)
      .order("quarterly_category_code")
      .order("quarterly_indicator");
    if (error) throw new Error(error.message);
    return NextResponse.json({ manual_scores: data || [] });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = manualSchema.parse(await request.json());
    const { supabase, displayName } = auth.context;
    const now = new Date().toISOString();

    const rows = body.entries.map((item) => {
      const raw = item.value;
      const val = raw === "" || raw === null || raw === undefined ? null : Number(raw);
      if (val !== null && !Number.isFinite(val)) {
        throw new Error(`Nilai manual tidak valid untuk ${item.quarterly_indicator}.`);
      }
      return {
        evaluation_id: params.id,
        quarterly_category_code: item.quarterly_category_code,
        quarterly_indicator: item.quarterly_indicator,
        entity_type: item.entity_type,
        entity_id: item.entity_id,
        value: val,
        value_status: val === null ? "EMPTY" : "MANUAL",
        notes: (item.notes || "").trim(),
        updated_by: displayName,
        updated_at: now,
      };
    });

    if (rows.length > 0) {
      const { error } = await supabase.from("manual_indicator_values").upsert(rows, {
        onConflict:
          "evaluation_id,quarterly_category_code,quarterly_indicator,entity_type,entity_id",
      });
      if (error) throw new Error(error.message);
    }

    await logAuditEvent(supabase, {
      evaluationId: params.id,
      actionType: "MANUAL_SCORES_UPDATED",
      summary: `Menyimpan ${rows.length} entri nilai manual indikator.`,
      performedBy: displayName,
    });

    const { data } = await supabase
      .from("manual_indicator_values")
      .select("*")
      .eq("evaluation_id", params.id);
    return NextResponse.json({ manual_scores: data || [] });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

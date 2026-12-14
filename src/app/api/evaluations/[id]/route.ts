import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getQuarterMonths } from "@/lib/constants";
import { getEvaluationMappings } from "@/lib/db/calculationRepo";
import { logAuditEvent } from "@/lib/db/helpers";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { supabase } = auth.context;
    const { data: ev, error } = await supabase
      .from("quarterly_evaluations")
      .select("*")
      .eq("id", params.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }

    const [{ data: reports }, mappings] = await Promise.all([
      supabase
        .from("monthly_reports")
        .select("*")
        .eq("evaluation_id", params.id)
        .order("month_slot", { ascending: true })
        .order("uploaded_at", { ascending: false }),
      getEvaluationMappings(supabase, params.id),
    ]);

    return NextResponse.json({
      evaluation: {
        ...ev,
        month_slots: getQuarterMonths(ev.term_year, ev.quarter),
      },
      reports: reports || [],
      mappings,
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { supabase, displayName } = auth.context;
    const { data: ev } = await supabase
      .from("quarterly_evaluations")
      .select("title")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }
    const { error } = await supabase.from("quarterly_evaluations").delete().eq("id", params.id);
    if (error) throw new Error(error.message);

    await logAuditEvent(supabase, {
      evaluationId: null,
      actionType: "EVALUATION_DELETED",
      summary: `Menghapus evaluasi '${ev.title}'.`,
      performedBy: displayName,
    });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

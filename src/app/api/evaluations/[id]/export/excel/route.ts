import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getPersistedRankings } from "@/lib/db/calculationRepo";
import { getSystemSetting, logAuditEvent } from "@/lib/db/helpers";
import { listNominations } from "@/lib/db/nominationsRepo";
import { buildQuarterlyExcelBuffer } from "@/lib/engines/exportExcel";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { supabase, displayName } = auth.context;
    const { data: ev } = await supabase
      .from("quarterly_evaluations")
      .select("*")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }

    const [orgName, rankings, nominations, scoresRes, membersRes, deptsRes, funcsRes] =
      await Promise.all([
        getSystemSetting(supabase, "organization_name", "AIESEC in UMM"),
        getPersistedRankings(supabase, params.id),
        listNominations(supabase, params.id),
        supabase
          .from("quarterly_scores")
          .select("*")
          .eq("evaluation_id", params.id)
          .order("quarterly_category_code")
          .order("quarterly_indicator"),
        supabase.from("members").select("id, full_name"),
        supabase.from("departments").select("id, name"),
        supabase.from("functionals").select("id, name"),
      ]);

    const nameLookup = new Map<string, string>();
    for (const m of membersRes.data || []) nameLookup.set(m.id, m.full_name);
    for (const d of deptsRes.data || []) nameLookup.set(d.id, d.name);
    for (const f of funcsRes.data || []) nameLookup.set(f.id, f.name);

    const traceRows = (scoresRes.data || []).map((tr) => ({
      quarterly_category_code: tr.quarterly_category_code,
      entity_type: tr.entity_type,
      entity_name: nameLookup.get(tr.entity_id) || tr.entity_id,
      quarterly_indicator: tr.quarterly_indicator,
      formula_used: tr.formula_used,
      source_month_1: tr.source_month_1,
      source_month_2: tr.source_month_2,
      source_month_3: tr.source_month_3,
      calculated_value: tr.calculated_value,
      value_status: tr.value_status,
      expression: tr.trace?.expression || "",
      calculated_by: tr.calculated_by,
      calculated_at: tr.calculated_at,
    }));

    const { buffer, filename } = await buildQuarterlyExcelBuffer({
      orgName,
      evaluation: ev,
      categories: rankings.categories,
      nominations,
      traceRows,
    });

    await logAuditEvent(supabase, {
      evaluationId: params.id,
      actionType: "EXPORT_EXCEL",
      summary: `Mengekspor Excel '${filename}'.`,
      performedBy: displayName,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

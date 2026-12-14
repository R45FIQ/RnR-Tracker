import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { matchEvaluationEntities } from "@/lib/db/evaluationsRepo";
import { logAuditEvent } from "@/lib/db/helpers";
import { requireEvaluator } from "@/lib/supabase/auth";
import type { ParsedSpreadsheetPayload, ValidationResult } from "@/types/rnr";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _request: NextRequest,
  { params }: { params: { id: string; reportId: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { supabase, displayName } = auth.context;
    const [{ data: ev }, { data: rep }] = await Promise.all([
      supabase.from("quarterly_evaluations").select("*").eq("id", params.id).maybeSingle(),
      supabase
        .from("monthly_reports")
        .select("*")
        .eq("id", params.reportId)
        .eq("evaluation_id", params.id)
        .maybeSingle(),
    ]);

    if (!ev || !rep) {
      return NextResponse.json(
        { error: "Evaluasi atau laporan tidak ditemukan." },
        { status: 404 }
      );
    }

    const validation = rep.validation_summary as ValidationResult;
    if (!validation?.canConfirm) {
      return NextResponse.json(
        {
          error:
            "Laporan masih memiliki kesalahan CRITICAL yang harus diperbaiki sebelum konfirmasi.",
          validation,
        },
        { status: 400 }
      );
    }

    const payload = rep.parsed_payload as ParsedSpreadsheetPayload;
    await supabase.from("monthly_scores").delete().eq("monthly_report_id", params.reportId);

    const scoreRows = (payload.blocks || []).flatMap((block) =>
      (block.rows || []).flatMap((row) =>
        (row.cells || []).map((cell) => ({
          monthly_report_id: params.reportId,
          evaluation_id: params.id,
          month_slot: rep.month_slot,
          entity_type: block.entityScope,
          entity_id: null,
          raw_entity_name: row.entityName,
          raw_member_code: row.rawMemberCode || "",
          monthly_category: block.monthlyCategory,
          indicator_name: cell.indicatorName,
          raw_value: cell.rawValue,
          numeric_value: cell.numericValue,
          value_status: cell.valueStatus,
          row_number: row.rowNumber,
          sheet_name: block.sheetName,
          raw_result_value: row.rawResultValue,
        }))
      )
    );

    if (scoreRows.length > 0) {
      const { error: insErr } = await supabase.from("monthly_scores").insert(scoreRows);
      if (insErr) throw new Error(insErr.message);
    }

    await supabase
      .from("monthly_reports")
      .update({ is_confirmed: true })
      .eq("id", params.reportId);

    const diagnostics = await matchEvaluationEntities(supabase, params.id, Boolean(ev.is_demo));

    await supabase
      .from("quarterly_evaluations")
      .update({
        current_step: Math.max(Number(ev.current_step || 1), 4),
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.id);

    await logAuditEvent(supabase, {
      evaluationId: params.id,
      actionType: "REPORT_CONFIRMED",
      summary: `Mengonfirmasi laporan '${rep.original_filename}' (${scoreRows.length} sel indikator) dan mencocokkan entitas.`,
      performedBy: displayName,
      details: { reportId: params.reportId, cellsInserted: scoreRows.length },
    });

    return NextResponse.json({
      confirmed: true,
      cells_inserted: scoreRows.length,
      matching: diagnostics,
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

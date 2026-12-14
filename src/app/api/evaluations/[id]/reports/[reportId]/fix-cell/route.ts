import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { classifyNumericCell } from "@/lib/engines/normalizer";
import { validateParsedReport } from "@/lib/engines/validator";
import { requireEvaluator } from "@/lib/supabase/auth";
import type { ParsedSpreadsheetPayload } from "@/types/rnr";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fixSchema = z.object({
  block_index: z.coerce.number().int().nonnegative(),
  row_index: z.coerce.number().int().nonnegative(),
  cell_index: z.coerce.number().int().nonnegative().optional(),
  action: z.enum(["edit_cell", "delete_row"]).default("edit_cell"),
  new_value: z.string().optional().default(""),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string; reportId: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const input = fixSchema.parse(body);

    const { supabase } = auth.context;
    const { data: rep } = await supabase
      .from("monthly_reports")
      .select("*")
      .eq("id", params.reportId)
      .eq("evaluation_id", params.id)
      .maybeSingle();

    if (!rep) {
      return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
    }

    const payload = rep.parsed_payload as ParsedSpreadsheetPayload;
    const blocks = payload?.blocks || [];
    if (input.block_index >= blocks.length) {
      throw new Error("block_index tidak valid.");
    }
    const rows = blocks[input.block_index].rows || [];
    if (input.row_index >= rows.length) {
      throw new Error("row_index tidak valid.");
    }

    if (input.action === "delete_row") {
      rows.splice(input.row_index, 1);
    } else {
      const cIdx = input.cell_index ?? -1;
      const cells = rows[input.row_index].cells || [];
      if (cIdx < 0 || cIdx >= cells.length) {
        throw new Error("cell_index tidak valid.");
      }
      const classified = classifyNumericCell(input.new_value);
      cells[cIdx].rawValue = classified.rawStr;
      cells[cIdx].numericValue = classified.numericValue;
      cells[cIdx].valueStatus = classified.valueStatus;
    }

    const validation = validateParsedReport(payload, rep.month_number, rep.calendar_year);
    const { error } = await supabase
      .from("monthly_reports")
      .update({
        parsed_payload: payload,
        validation_summary: validation,
        validation_status: validation.validationStatus,
      })
      .eq("id", params.reportId);

    if (error) throw new Error(error.message);

    return NextResponse.json({
      report_id: params.reportId,
      validation,
      preview: payload,
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

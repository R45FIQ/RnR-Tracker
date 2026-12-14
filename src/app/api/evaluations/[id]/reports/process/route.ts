import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getQuarterMonths, STORAGE_BUCKET } from "@/lib/constants";
import { logAuditEvent } from "@/lib/db/helpers";
import { parseSpreadsheetBuffer } from "@/lib/engines/spreadsheetParser";
import { validateParsedReport } from "@/lib/engines/validator";
import { getStorageClient } from "@/lib/supabase/admin";
import { requireEvaluator } from "@/lib/supabase/auth";
import type { ParsedSpreadsheetPayload, ValidationResult } from "@/types/rnr";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const processSchema = z.object({
  month_slot: z.coerce.number().int().min(1).max(3),
  report_scope: z.enum(["AUTO", "individual", "department", "functional"]).default("AUTO"),
  original_filename: z.string().min(1),
  storage_path: z.string().min(1),
  file_size_bytes: z.coerce.number().int().nonnegative().optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const input = processSchema.parse(body);

    const { supabase, displayName } = auth.context;
    const { data: ev } = await supabase
      .from("quarterly_evaluations")
      .select("*")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }

    const slots = getQuarterMonths(ev.term_year, ev.quarter);
    const slotInfo = slots[input.month_slot - 1];

    const storageClient = getStorageClient(supabase);
    const { data: blob, error: dlErr } = await storageClient.storage
      .from(STORAGE_BUCKET)
      .download(input.storage_path);

    if (dlErr || !blob) {
      throw new Error(
        dlErr?.message || "Gagal mengunduh file dari Supabase Storage untuk validasi."
      );
    }

    const arrayBuffer = await blob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const extMatch = /\.([a-z0-9]+)$/i.exec(input.original_filename);
    const fileFormat = (extMatch ? extMatch[1] : "CSV").toUpperCase();

    let parsedPayload: ParsedSpreadsheetPayload;
    let validation: ValidationResult;
    try {
      parsedPayload = await parseSpreadsheetBuffer(
        buffer,
        input.original_filename,
        input.report_scope
      );
      validation = validateParsedReport(
        parsedPayload,
        slotInfo.monthNumber,
        slotInfo.calendarYear
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      parsedPayload = {
        filename: input.original_filename,
        fileFormat,
        sheets: [],
        titleHints: [],
        blocks: [],
      };
      validation = {
        validationStatus: "HAS_CRITICAL",
        canConfirm: false,
        criticalCount: 1,
        warningCount: 0,
        infoCount: 0,
        stats: { blocksCount: 0, totalRows: 0, emptyCells: 0, zeroCells: 0, invalidCells: 0 },
        issues: [
          {
            severity: "CRITICAL",
            code: "FILE_READ_ERROR",
            message: `Gagal membaca file: ${msg}`,
            details: {},
          },
        ],
      };
    }

    const { data: rep, error: insErr } = await supabase
      .from("monthly_reports")
      .insert({
        evaluation_id: params.id,
        month_slot: input.month_slot,
        month_number: slotInfo.monthNumber,
        month_name: slotInfo.monthNameId,
        calendar_year: slotInfo.calendarYear,
        report_scope: input.report_scope,
        original_filename: input.original_filename,
        storage_bucket: STORAGE_BUCKET,
        storage_path: input.storage_path,
        file_size_bytes: input.file_size_bytes ?? buffer.byteLength,
        file_format: fileFormat,
        validation_status: validation.validationStatus,
        validation_summary: validation,
        parsed_payload: parsedPayload,
        is_confirmed: false,
        uploaded_by: displayName,
      })
      .select("id")
      .single();
    if (insErr || !rep) throw new Error(insErr?.message || "Gagal menyimpan preview laporan.");

    await logAuditEvent(supabase, {
      evaluationId: params.id,
      actionType: "REPORT_STAGED",
      summary: `Mengunggah file '${input.original_filename}' ke slot ${slotInfo.label} (status: ${validation.validationStatus}).`,
      performedBy: displayName,
      details: {
        reportId: rep.id,
        critical: validation.criticalCount,
        warnings: validation.warningCount,
      },
    });

    return NextResponse.json(
      {
        report_id: rep.id,
        month_slot: input.month_slot,
        slot_info: slotInfo,
        validation,
        preview: parsedPayload,
      },
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

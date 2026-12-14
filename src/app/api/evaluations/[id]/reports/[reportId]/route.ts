import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { STORAGE_BUCKET } from "@/lib/constants";
import { logAuditEvent } from "@/lib/db/helpers";
import { getStorageClient } from "@/lib/supabase/admin";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { id: string; reportId: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { supabase, displayName } = auth.context;
    const { data: rep } = await supabase
      .from("monthly_reports")
      .select("original_filename, storage_bucket, storage_path")
      .eq("id", params.reportId)
      .eq("evaluation_id", params.id)
      .maybeSingle();

    if (!rep) {
      return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
    }

    await supabase.from("monthly_scores").delete().eq("monthly_report_id", params.reportId);
    await supabase.from("monthly_reports").delete().eq("id", params.reportId);

    if (rep.storage_path) {
      try {
        const storageClient = getStorageClient(supabase);
        await storageClient.storage
          .from(rep.storage_bucket || STORAGE_BUCKET)
          .remove([rep.storage_path]);
      } catch {
        // Ignore missing storage object cleanup errors
      }
    }

    await logAuditEvent(supabase, {
      evaluationId: params.id,
      actionType: "REPORT_DELETED",
      summary: `Menghapus laporan '${rep.original_filename}'.`,
      performedBy: displayName,
    });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { updateExclusionRecord } from "@/lib/db/exclusionsRepo";
import { logAuditEvent } from "@/lib/db/helpers";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const rec = await updateExclusionRecord(
      auth.context.supabase,
      params.id,
      body,
      auth.context.displayName
    );
    return NextResponse.json(rec);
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
    const { data: existing } = await supabase
      .from("exclusion_records")
      .select("entity_name")
      .eq("id", params.id)
      .maybeSingle();
    if (!existing) {
      return NextResponse.json({ error: "Data pengecualian tidak ditemukan." }, { status: 404 });
    }
    const { error } = await supabase.from("exclusion_records").delete().eq("id", params.id);
    if (error) throw new Error(error.message);

    await logAuditEvent(supabase, {
      evaluationId: null,
      actionType: "EXCLUSION_DELETED",
      summary: `Menghapus data pengecualian '${existing.entity_name}'.`,
      performedBy: displayName,
    });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

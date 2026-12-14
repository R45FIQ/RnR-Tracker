import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { logAuditEvent } from "@/lib/db/helpers";
import { normalizeEntityName } from "@/lib/engines/normalizer";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchSchema = z.object({
  full_name: z.string().min(1).optional(),
  member_code: z.string().nullable().optional(),
  role_group: z.enum(["VP_MB", "GB", "UNASSIGNED"]).optional(),
  role_title: z.string().optional(),
  department_id: z.string().uuid().nullable().optional(),
  functional_id: z.string().uuid().nullable().optional(),
  is_active: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = patchSchema.parse(await request.json());
    const { supabase, displayName } = auth.context;
    const { data: existing } = await supabase
      .from("members")
      .select("*")
      .eq("id", params.id)
      .maybeSingle();
    if (!existing) {
      return NextResponse.json({ error: "Member tidak ditemukan." }, { status: 404 });
    }

    const fullName = body.full_name ? body.full_name.trim() : existing.full_name;
    const { data: updated, error } = await supabase
      .from("members")
      .update({
        full_name: fullName,
        normalized_name: normalizeEntityName(fullName),
        member_code:
          body.member_code !== undefined
            ? (body.member_code || "").trim() || null
            : existing.member_code,
        role_group: body.role_group ?? existing.role_group,
        role_title: body.role_title !== undefined ? body.role_title.trim() : existing.role_title,
        department_id:
          body.department_id !== undefined ? body.department_id : existing.department_id,
        functional_id:
          body.functional_id !== undefined ? body.functional_id : existing.functional_id,
        is_active: body.is_active ?? existing.is_active,
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.id)
      .select("*")
      .single();
    if (error || !updated) throw new Error(error?.message || "Gagal memperbarui member.");

    await logAuditEvent(supabase, {
      evaluationId: null,
      actionType: "MEMBER_UPDATED",
      entityType: "individual",
      entityId: params.id,
      summary: `Memperbarui master member '${updated.full_name}' (cohort=${updated.role_group}).`,
      performedBy: displayName,
    });
    return NextResponse.json(updated);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { logAuditEvent } from "@/lib/db/helpers";
import { normalizeEntityName } from "@/lib/engines/normalizer";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const memberSchema = z.object({
  full_name: z.string().min(1),
  member_code: z.string().nullable().optional(),
  role_group: z.enum(["VP_MB", "GB", "UNASSIGNED"]).default("UNASSIGNED"),
  role_title: z.string().optional(),
  department_id: z.string().uuid().nullable().optional(),
  functional_id: z.string().uuid().nullable().optional(),
});

export async function GET() {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { supabase } = auth.context;
    const [{ data: members, error }, { data: aliases }, { data: depts }, { data: funcs }] =
      await Promise.all([
        supabase
          .from("members")
          .select("*")
          .order("is_demo", { ascending: true })
          .order("full_name", { ascending: true }),
        supabase.from("member_aliases").select("*").order("created_at"),
        supabase.from("departments").select("id, name"),
        supabase.from("functionals").select("id, name"),
      ]);
    if (error) throw new Error(error.message);

    const deptMap = new Map((depts || []).map((d) => [d.id, d.name]));
    const funcMap = new Map((funcs || []).map((f) => [f.id, f.name]));
    const aliasMap = new Map<string, Array<{ id: string; alias_name: string }>>();
    for (const a of aliases || []) {
      const list = aliasMap.get(a.member_id) || [];
      list.push(a);
      aliasMap.set(a.member_id, list);
    }

    const out = (members || []).map((m) => ({
      ...m,
      department_name: m.department_id ? deptMap.get(m.department_id) || null : null,
      functional_name: m.functional_id ? funcMap.get(m.functional_id) || null : null,
      aliases: aliasMap.get(m.id) || [],
    }));
    return NextResponse.json({ members: out });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = memberSchema.parse(await request.json());
    const { supabase, displayName } = auth.context;
    const norm = normalizeEntityName(body.full_name);

    const { data: dup } = await supabase
      .from("members")
      .select("id")
      .eq("normalized_name", norm)
      .maybeSingle();
    if (dup) {
      throw new Error(`Member '${body.full_name}' sudah terdaftar.`);
    }

    const { data: created, error } = await supabase
      .from("members")
      .insert({
        member_code: (body.member_code || "").trim() || null,
        full_name: body.full_name.trim(),
        normalized_name: norm,
        role_group: body.role_group,
        role_title: (body.role_title || "").trim(),
        department_id: body.department_id || null,
        functional_id: body.functional_id || null,
        is_active: true,
        is_demo: false,
      })
      .select("*")
      .single();
    if (error || !created) throw new Error(error?.message || "Gagal membuat member.");

    await logAuditEvent(supabase, {
      evaluationId: null,
      actionType: "MEMBER_CREATED",
      entityType: "individual",
      entityId: created.id,
      summary: `Menambah master member '${created.full_name}'.`,
      performedBy: displayName,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

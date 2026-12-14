import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { normalizeEntityName } from "@/lib/engines/normalizer";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const funcSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  department_id: z.string().uuid().nullable().optional(),
});

export async function GET() {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const [{ data: funcs, error }, { data: depts }] = await Promise.all([
      auth.context.supabase.from("functionals").select("*").order("name", { ascending: true }),
      auth.context.supabase.from("departments").select("id, name"),
    ]);
    if (error) throw new Error(error.message);
    const deptMap = new Map((depts || []).map((d) => [d.id, d.name]));
    return NextResponse.json({
      functionals: (funcs || []).map((f) => ({
        ...f,
        department_name: f.department_id ? deptMap.get(f.department_id) || null : null,
      })),
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = funcSchema.parse(await request.json());
    const { data, error } = await auth.context.supabase
      .from("functionals")
      .insert({
        code: body.code.trim().toUpperCase(),
        name: body.name.trim(),
        normalized_name: normalizeEntityName(body.name),
        department_id: body.department_id || null,
        is_active: true,
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "Gagal membuat functional.");
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

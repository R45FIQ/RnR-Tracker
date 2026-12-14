import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { normalizeEntityName } from "@/lib/engines/normalizer";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deptSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
});

export async function GET() {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { data, error } = await auth.context.supabase
      .from("departments")
      .select("*")
      .order("name", { ascending: true });
    if (error) throw new Error(error.message);
    return NextResponse.json({ departments: data || [] });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = deptSchema.parse(await request.json());
    const { data, error } = await auth.context.supabase
      .from("departments")
      .insert({
        code: body.code.trim().toUpperCase(),
        name: body.name.trim(),
        normalized_name: normalizeEntityName(body.name),
        description: (body.description || "").trim(),
        is_active: true,
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "Gagal membuat department.");
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

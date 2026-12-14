import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const profileSchema = z.object({
  display_name: z.string().min(1),
  role: z.string().min(1),
});

export async function PATCH(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = profileSchema.parse(await request.json());
    const { supabase, authUserId } = auth.context;
    const { error } = await supabase
      .from("users")
      .update({
        display_name: body.display_name.trim(),
        role: body.role.trim(),
      })
      .eq("auth_user_id", authUserId);
    if (error) throw new Error(error.message);

    const { data: users } = await supabase.from("users").select("*").order("created_at");
    return NextResponse.json({ users: users || [] });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

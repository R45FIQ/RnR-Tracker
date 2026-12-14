import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { clearDemoWorkspace, loadDemoWorkspace } from "@/lib/db/demoRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const res = await loadDemoWorkspace(auth.context.supabase, auth.context.displayName);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function DELETE() {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    await clearDemoWorkspace(auth.context.supabase, auth.context.displayName);
    return NextResponse.json({ cleared: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

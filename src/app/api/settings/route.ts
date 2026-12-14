import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { logAuditEvent, setSystemSetting } from "@/lib/db/helpers";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { supabase } = auth.context;
    const [{ data: settingsRows, error }, { data: users }] = await Promise.all([
      supabase.from("system_settings").select("*").order("setting_key"),
      supabase.from("users").select("*").order("created_at"),
    ]);
    if (error) throw new Error(error.message);

    const settings: Record<string, string> = {};
    for (const r of settingsRows || []) {
      settings[r.setting_key] = r.setting_value;
    }

    return NextResponse.json({ settings, users: users || [] });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const { supabase, displayName } = auth.context;

    for (const key of [
      "organization_name",
      "winner_limits_json",
      "result_aggregation_policy",
      "cohort_rules_json",
    ]) {
      if (key in body) {
        const val = typeof body[key] === "string" ? body[key] : JSON.stringify(body[key]);
        await setSystemSetting(supabase, key, val, displayName);
      }
    }

    await logAuditEvent(supabase, {
      evaluationId: null,
      actionType: "SETTINGS_UPDATED",
      summary: "Memperbarui pengaturan sistem.",
      performedBy: displayName,
    });

    const { data: rows } = await supabase.from("system_settings").select("*").order("setting_key");
    const settings: Record<string, string> = {};
    for (const r of rows || []) settings[r.setting_key] = r.setting_value;
    return NextResponse.json({ settings });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

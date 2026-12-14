import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { logAuditEvent } from "@/lib/db/helpers";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { supabase, displayName } = auth.context;
    const [
      settings,
      departments,
      functionals,
      members,
      evaluations,
      mappings,
      exclusions,
      results,
      nominations,
    ] = await Promise.all([
      supabase.from("system_settings").select("*"),
      supabase.from("departments").select("*"),
      supabase.from("functionals").select("*"),
      supabase.from("members").select("*"),
      supabase.from("quarterly_evaluations").select("*"),
      supabase.from("indicator_mappings").select("*"),
      supabase.from("exclusion_records").select("*"),
      supabase.from("quarterly_results").select("*"),
      supabase.from("nominations").select("*"),
    ]);

    const snapshot = {
      exported_at: new Date().toISOString(),
      exported_by: displayName,
      tables: {
        system_settings: settings.data || [],
        departments: departments.data || [],
        functionals: functionals.data || [],
        members: members.data || [],
        quarterly_evaluations: evaluations.data || [],
        indicator_mappings: mappings.data || [],
        exclusion_records: exclusions.data || [],
        quarterly_results: results.data || [],
        nominations: nominations.data || [],
      },
    };

    await logAuditEvent(supabase, {
      evaluationId: null,
      actionType: "BACKUP_EXPORTED",
      summary: "Mengunduh snapshot backup PostgreSQL (JSON).",
      performedBy: displayName,
    });

    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const filename = `rnr_postgres_backup_${stamp}.json`;
    return new NextResponse(JSON.stringify(snapshot, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

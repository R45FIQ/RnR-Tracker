import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { getPersistedRankings } from "@/lib/db/calculationRepo";
import { listExclusionRecords } from "@/lib/db/exclusionsRepo";
import { getExclusionPolicy, getSystemSetting, logAuditEvent } from "@/lib/db/helpers";
import { listNominations } from "@/lib/db/nominationsRepo";
import { buildQuarterlyPdfBytes } from "@/lib/engines/exportPdf";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { supabase, displayName } = auth.context;
    const { data: ev } = await supabase
      .from("quarterly_evaluations")
      .select("*")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }

    const [orgName, policy, exclusions, rankings, nominations] = await Promise.all([
      getSystemSetting(supabase, "organization_name", "AIESEC in UMM"),
      getExclusionPolicy(supabase),
      listExclusionRecords(supabase, {
        includeInactive: false,
        isDemo: Boolean(ev.is_demo),
      }),
      getPersistedRankings(supabase, params.id),
      listNominations(supabase, params.id),
    ]);

    const { bytes, filename } = await buildQuarterlyPdfBytes({
      orgName,
      evaluation: ev,
      policy,
      exclusions,
      categories: rankings.categories,
      nominations,
    });

    await logAuditEvent(supabase, {
      evaluationId: params.id,
      actionType: "EXPORT_PDF",
      summary: `Mengekspor PDF '${filename}'.`,
      performedBy: displayName,
    });

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

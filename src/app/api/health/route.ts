import { NextResponse } from "next/server";
import {
  PIPELINE_STEPS,
  QUARTERLY_CATEGORIES,
  SPECIAL_RECOGNITIONS,
} from "@/lib/constants";
import { getSystemSetting } from "@/lib/db/helpers";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const configured = isSupabaseConfigured();
  let organizationName = "AIESEC in UMM";
  let activeActor: string | null = null;
  let authenticated = false;

  if (configured) {
    try {
      const supabase = createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        authenticated = true;
        const [org, prof] = await Promise.all([
          getSystemSetting(supabase, "organization_name", "AIESEC in UMM"),
          supabase
            .from("users")
            .select("display_name")
            .eq("auth_user_id", user.id)
            .maybeSingle(),
        ]);
        organizationName = org;
        activeActor =
          prof.data?.display_name ||
          (user.user_metadata?.display_name as string | undefined) ||
          user.email ||
          "Evaluator";
      }
    } catch {
      // Keep graceful health output even before migrations run
    }
  }

  return NextResponse.json({
    status: "ok",
    supabaseConfigured: configured,
    authenticated,
    organizationName,
    activeActor,
    categories: QUARTERLY_CATEGORIES,
    specialRecognitions: SPECIAL_RECOGNITIONS,
    pipelineSteps: PIPELINE_STEPS,
  });
}

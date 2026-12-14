import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "./env";
import { createSupabaseServerClient } from "./server";

export interface AuthenticatedEvaluator {
  supabase: ReturnType<typeof createSupabaseServerClient>;
  authUserId: string;
  email: string;
  displayName: string;
  role: string;
}

export type AuthCheckResult =
  | { ok: true; context: AuthenticatedEvaluator }
  | { ok: false; response: NextResponse };

export async function requireEvaluator(): Promise<AuthCheckResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Supabase belum dikonfigurasi. Tambahkan NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY.",
          code: "SUPABASE_NOT_CONFIGURED",
        },
        { status: 503 }
      ),
    };
  }

  const supabase = createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Sesi login diperlukan untuk mengakses API ini.", code: "UNAUTHORIZED" },
        { status: 401 }
      ),
    };
  }

  const { data: profile } = await supabase
    .from("users")
    .select("display_name, role, is_active")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (profile && profile.is_active === false) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Akun evaluator dinonaktifkan.", code: "FORBIDDEN" },
        { status: 403 }
      ),
    };
  }

  const fallbackName =
    (user.user_metadata?.display_name as string | undefined) ||
    user.email?.split("@")[0] ||
    "TL Talent Analytics";

  return {
    ok: true,
    context: {
      supabase,
      authUserId: user.id,
      email: user.email || "",
      displayName: profile?.display_name || fallbackName,
      role: profile?.role || "Team Leader Talent Analytics",
    },
  };
}

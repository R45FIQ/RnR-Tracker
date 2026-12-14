import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { STORAGE_BUCKET } from "@/lib/constants";
import { getStorageClient } from "@/lib/supabase/admin";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string; reportId: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const { data: rep } = await auth.context.supabase
      .from("monthly_reports")
      .select("original_filename, storage_bucket, storage_path")
      .eq("id", params.reportId)
      .eq("evaluation_id", params.id)
      .maybeSingle();

    if (!rep || !rep.storage_path) {
      return NextResponse.json({ error: "File sumber tidak ditemukan." }, { status: 404 });
    }

    const storageClient = getStorageClient(auth.context.supabase);
    const { data, error } = await storageClient.storage
      .from(rep.storage_bucket || STORAGE_BUCKET)
      .createSignedUrl(rep.storage_path, 60, { download: rep.original_filename });

    if (error || !data?.signedUrl) {
      throw new Error(error?.message || "Gagal membuat URL unduhan.");
    }

    return NextResponse.json({ signedUrl: data.signedUrl, filename: rep.original_filename });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

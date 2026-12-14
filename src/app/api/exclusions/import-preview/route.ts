import { NextResponse, type NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/apiUtils";
import { parseExclusionImportBuffer } from "@/lib/db/exclusionsRepo";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file || !file.name) {
      throw new Error("File Excel/CSV exclusion list wajib dipilih.");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const rows = await parseExclusionImportBuffer(buffer, file.name);
    return NextResponse.json({ filename: file.name, rows });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

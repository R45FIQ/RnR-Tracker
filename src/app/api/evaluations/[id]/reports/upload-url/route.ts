import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/apiUtils";
import { STORAGE_BUCKET } from "@/lib/constants";
import { getStorageClient } from "@/lib/supabase/admin";
import { requireEvaluator } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uploadUrlSchema = z.object({
  filename: z.string().min(1).max(200),
  month_slot: z.coerce.number().int().min(1).max(3),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireEvaluator();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = uploadUrlSchema.parse(body);
    const extMatch = /\.([a-z0-9]+)$/i.exec(parsed.filename);
    const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : "";
    if (![".xlsx", ".xls", ".csv"].includes(ext)) {
      throw new Error(`Format ${ext || "file"} tidak didukung. Gunakan .xlsx, .xls, atau .csv.`);
    }

    const { data: ev } = await auth.context.supabase
      .from("quarterly_evaluations")
      .select("id")
      .eq("id", params.id)
      .maybeSingle();
    if (!ev) {
      return NextResponse.json({ error: "Evaluasi tidak ditemukan." }, { status: 404 });
    }

    const safeName = parsed.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `evaluations/${params.id}/slot_${parsed.month_slot}_${Date.now()}_${safeName}`;
    const storageClient = getStorageClient(auth.context.supabase);

    const { data, error } = await storageClient.storage
      .from(STORAGE_BUCKET)
      .createSignedUploadUrl(storagePath);

    if (error || !data) {
      throw new Error(
        error?.message ||
          "Gagal membuat signed upload URL di Supabase Storage. Pastikan bucket 'rnr-uploads' sudah dibuat."
      );
    }

    return NextResponse.json({
      bucket: STORAGE_BUCKET,
      storagePath,
      signedUrl: data.signedUrl,
      token: data.token,
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

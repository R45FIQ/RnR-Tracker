import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { BlockingConfigurationError } from "@/lib/engines/calculationEngine";
import { ExclusionConflictError } from "@/lib/db/nominationsRepo";

export function apiErrorResponse(err: unknown) {
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: err.errors.map((e) => e.message).join("; ") },
      { status: 400 }
    );
  }
  if (err instanceof BlockingConfigurationError) {
    return NextResponse.json(
      { error: err.message, blockingIndicators: err.blockers },
      { status: 400 }
    );
  }
  if (err instanceof ExclusionConflictError) {
    return NextResponse.json({ error: err.message }, { status: 409 });
  }
  const message = err instanceof Error ? err.message : "Terjadi kesalahan pada server.";
  return NextResponse.json({ error: message }, { status: 400 });
}

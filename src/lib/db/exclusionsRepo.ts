import ExcelJS from "exceljs";
import * as XLSX from "xlsx";
import { cleanCellStr, normalizeEntityName } from "@/lib/engines/normalizer";
import type { EntityScope, ExclusionRecord } from "@/types/rnr";
import { resolveOrCreateEntity } from "./evaluationsRepo";
import { logAuditEvent, type SupaClient } from "./helpers";

export async function listExclusionRecords(
  supabase: SupaClient,
  opts: { includeInactive?: boolean; isDemo?: boolean } = {}
): Promise<ExclusionRecord[]> {
  let query = supabase
    .from("exclusion_records")
    .select("*")
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false });

  if (opts.includeInactive === false) {
    query = query.eq("is_active", true);
  }
  if (opts.isDemo !== undefined) {
    query = query.eq("is_demo", opts.isDemo);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []).map((r) => ({
    ...r,
    specific_categories: Array.isArray(r.specific_categories) ? r.specific_categories : [],
  })) as ExclusionRecord[];
}

export async function createExclusionRecord(
  supabase: SupaClient,
  payload: {
    entity_type?: EntityScope;
    member_id?: string | null;
    department_id?: string | null;
    functional_id?: string | null;
    member_code?: string;
    entity_name?: string;
    previous_term_year: number;
    previous_quarter: string;
    awarded_category: string;
    scope_type?: "USE_SYSTEM_POLICY" | "ALL_CATEGORIES" | "SPECIFIC_CATEGORIES";
    specific_categories?: string[];
    reason: string;
    notes?: string;
    is_demo?: boolean;
  },
  actor: string
): Promise<ExclusionRecord> {
  const entityType = (payload.entity_type || "individual") as EntityScope;
  let entityName = (payload.entity_name || "").trim();
  let memberCode = (payload.member_code || "").trim();
  let memberId = payload.member_id || null;
  let departmentId = payload.department_id || null;
  let functionalId = payload.functional_id || null;
  const isDemo = Boolean(payload.is_demo);

  if (entityType === "individual") {
    if (memberId) {
      const { data: m } = await supabase
        .from("members")
        .select("id, full_name, member_code")
        .eq("id", memberId)
        .single();
      if (!m) throw new Error("Member tidak ditemukan.");
      entityName = m.full_name;
      memberCode = m.member_code || memberCode;
    } else if (entityName) {
      memberId = await resolveOrCreateEntity(supabase, {
        entityType: "individual",
        rawName: entityName,
        rawCode: memberCode,
        isDemo,
      });
    } else {
      throw new Error("Nama member atau Member ID wajib diisi.");
    }
  } else if (entityType === "department") {
    if (departmentId) {
      const { data: d } = await supabase.from("departments").select("id, name").eq("id", departmentId).single();
      if (!d) throw new Error("Department tidak ditemukan.");
      entityName = d.name;
    } else if (entityName) {
      departmentId = await resolveOrCreateEntity(supabase, {
        entityType: "department",
        rawName: entityName,
        isDemo,
      });
    } else {
      throw new Error("Nama department wajib diisi.");
    }
  } else {
    if (functionalId) {
      const { data: f } = await supabase.from("functionals").select("id, name").eq("id", functionalId).single();
      if (!f) throw new Error("Functional tidak ditemukan.");
      entityName = f.name;
    } else if (entityName) {
      functionalId = await resolveOrCreateEntity(supabase, {
        entityType: "functional",
        rawName: entityName,
        isDemo,
      });
    } else {
      throw new Error("Nama functional wajib diisi.");
    }
  }

  const prevYear = Number(payload.previous_term_year);
  const prevQuarter = (payload.previous_quarter || "").trim().toUpperCase();
  const awardedCat = (payload.awarded_category || "").trim();
  const reason = (payload.reason || "").trim();

  if (!prevYear || !prevQuarter || !awardedCat || !reason) {
    throw new Error("Tahun quarter sebelumnya, quarter, kategori R&R yang diperoleh, dan alasan wajib diisi.");
  }

  const { data: created, error } = await supabase
    .from("exclusion_records")
    .insert({
      entity_type: entityType,
      member_id: entityType === "individual" ? memberId : null,
      department_id: entityType === "department" ? departmentId : null,
      functional_id: entityType === "functional" ? functionalId : null,
      member_code: memberCode || null,
      entity_name: entityName,
      normalized_name: normalizeEntityName(entityName),
      previous_term_year: prevYear,
      previous_quarter: prevQuarter,
      awarded_category: awardedCat,
      scope_type: payload.scope_type || "USE_SYSTEM_POLICY",
      specific_categories: payload.specific_categories || [],
      reason,
      notes: (payload.notes || "").trim(),
      is_active: true,
      is_demo: isDemo,
      created_by: actor,
    })
    .select("*")
    .single();

  if (error || !created) throw new Error(error?.message || "Gagal menyimpan exclusion record.");

  await logAuditEvent(supabase, {
    evaluationId: null,
    actionType: "EXCLUSION_CREATED",
    entityType,
    entityId: memberId || departmentId || functionalId,
    summary: `Menambahkan '${entityName}' ke exclusion list (${prevQuarter} ${prevYear}, ${awardedCat}).`,
    performedBy: actor,
    details: { exclusionId: created.id, reason },
  });

  return created as ExclusionRecord;
}

export async function updateExclusionRecord(
  supabase: SupaClient,
  exclusionId: string,
  payload: Record<string, unknown>,
  actor: string
): Promise<ExclusionRecord> {
  const { data: existing, error: findErr } = await supabase
    .from("exclusion_records")
    .select("*")
    .eq("id", exclusionId)
    .single();
  if (findErr || !existing) throw new Error("Data pengecualian tidak ditemukan.");

  const isActive = payload.is_active !== undefined ? Boolean(payload.is_active) : existing.is_active;
  const reason =
    payload.reason !== undefined ? String(payload.reason).trim() : existing.reason;
  const notes =
    payload.notes !== undefined ? String(payload.notes).trim() : existing.notes || "";
  const scopeType =
    payload.scope_type !== undefined
      ? String(payload.scope_type).trim().toUpperCase()
      : existing.scope_type;
  const specificCats =
    payload.specific_categories !== undefined
      ? payload.specific_categories
      : existing.specific_categories;

  const { data: updated, error } = await supabase
    .from("exclusion_records")
    .update({
      is_active: isActive,
      reason,
      notes,
      scope_type: scopeType,
      specific_categories: specificCats,
      updated_at: new Date().toISOString(),
    })
    .eq("id", exclusionId)
    .select("*")
    .single();
  if (error || !updated) throw new Error(error?.message || "Gagal memperbarui exclusion record.");

  await logAuditEvent(supabase, {
    evaluationId: null,
    actionType: "EXCLUSION_UPDATED",
    entityType: existing.entity_type,
    summary: `Memperbarui pengecualian '${existing.entity_name}' (aktif=${isActive}).`,
    performedBy: actor,
    details: { exclusionId, isActive },
  });

  return updated as ExclusionRecord;
}

export async function parseExclusionImportBuffer(buffer: Buffer, filename: string) {
  const extMatch = /\.([a-z0-9]+)$/i.exec(filename || "");
  const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : "";

  let rows: string[][] = [];
  if (ext === ".csv") {
    const text = new TextDecoder("utf-8").decode(buffer).replace(/^\uFEFF/, "");
    rows = text
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
  } else if (ext === ".xlsx") {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);
    const ws = wb.worksheets[0];
    if (ws) {
      ws.eachRow((row) => {
        const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
        rows.push(vals.map((c) => cleanCellStr(c)));
      });
    }
  } else if (ext === ".xls") {
    const wb = XLSX.read(buffer, { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });
    rows = aoa.map((r) => (Array.isArray(r) ? r.map((c) => cleanCellStr(c)) : []));
  } else {
    throw new Error(`Format import exclusion tidak didukung: ${ext}`);
  }

  if (rows.length < 2) {
    throw new Error("File exclusion tidak memiliki baris data.");
  }

  const headers = rows[0].map((c) => c.trim().toLowerCase());
  const findCol = (cands: string[]) => {
    const idx = headers.findIndex((h) => cands.some((c) => h.includes(c)));
    return idx >= 0 ? idx : null;
  };

  const colName = findCol(["name", "nama", "entity"]);
  if (colName === null) {
    throw new Error("Kolom 'Name' atau 'Nama' tidak ditemukan pada baris header file exclusion.");
  }
  const colCode = findCol(["member id", "id", "kode"]);
  const colType = findCol(["type", "scope", "tipe"]);
  const colYear = findCol(["year", "tahun"]);
  const colQuarter = findCol(["quarter", "kuartal"]);
  const colCat = findCol(["category", "kategori", "award"]);
  const colReason = findCol(["reason", "alasan"]);
  const colNotes = findCol(["note", "catatan"]);

  return rows
    .slice(1)
    .map((row, idx) => {
      const entityName = (row[colName] || "").trim();
      if (!entityName) return null;
      return {
        row_number: idx + 2,
        entity_name: entityName,
        member_code: colCode !== null ? (row[colCode] || "").trim() : "",
        entity_type:
          colType !== null && (row[colType] || "").trim()
            ? (row[colType].trim().toLowerCase() as EntityScope)
            : ("individual" as EntityScope),
        previous_term_year:
          colYear !== null && (row[colYear] || "").trim()
            ? Number(row[colYear])
            : 2026,
        previous_quarter:
          colQuarter !== null && (row[colQuarter] || "").trim()
            ? row[colQuarter].trim().toUpperCase()
            : "Q1",
        awarded_category:
          colCat !== null && (row[colCat] || "").trim()
            ? row[colCat].trim()
            : "Quarterly R&R",
        reason:
          colReason !== null && (row[colReason] || "").trim()
            ? row[colReason].trim()
            : "Penerima R&R quarter sebelumnya",
        notes: colNotes !== null ? (row[colNotes] || "").trim() : "",
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

import { getQuarterMonths, STORAGE_BUCKET } from "@/lib/constants";
import { parseSpreadsheetBuffer } from "@/lib/engines/spreadsheetParser";
import { validateParsedReport } from "@/lib/engines/validator";
import { getStorageClient } from "@/lib/supabase/admin";
import { getEvaluationMappings, runCalculation, updateIndicatorMappings } from "./calculationRepo";
import { matchEvaluationEntities } from "./evaluationsRepo";
import { createExclusionRecord } from "./exclusionsRepo";
import { cloneMappingsForEvaluation, confirmExclusionPolicy, logAuditEvent, type SupaClient } from "./helpers";
import { createManualNomination, generateRecommendations } from "./nominationsRepo";

function buildDemoCsv(monthLabel: string, offset: number): string {
  const lines: string[] = [
    `Monthly R&R ${monthLabel} 2026 [DEMO]`,
    "",
    "Most Valuable Player",
    "No,Name,PDP Score,Motivation Type,Work Activity,Pop Up,High Role,Local Conference Attended,National Conference Attended,HR Tools Fulfill Before Deadline or No Finding,Result",
    `1,Camelia Najwa [DEMO],2,,1,,1,${offset === 0 ? 1 : ""},,1,${5 + (offset === 0 ? 1 : 0)}`,
    "2,Tiara Zahrakamalia [DEMO],2,,1,,1,,,1,5",
    `3,Faris Nurrahman [DEMO],2,,1,${offset === 1 ? 1 : ""},1,,,1,${5 + (offset === 1 ? 1 : 0)}`,
    `4,Ashar Haidar Absalom [DEMO],${1 + (offset === 2 ? 1 : 0)},,1,,1,1,,,${4 + (offset === 2 ? 1 : 0)}`,
    "5,Savatra Eva [DEMO],2,,1,1,1,1,,,6",
    "6,Salwa [DEMO],1,,1,,,,,,2",
    "7,Salwa Qadasa [DEMO],2,,1,,1,,,,4",
    "",
    "Most Outstanding Player",
    "No,Name,PDP Score,High Role,Performance,Respect,Result",
    "1,Ashar Haidar Absalom [DEMO],1,1,1,2,5",
    "2,Savatra Eva [DEMO],2,1,1,2,6",
    "3,Salwa Qadasa [DEMO],2,1,,2,5",
    "4,Rizqa Shafwaty [DEMO],2,0,1,2,5",
    "",
    "The Rising Star",
    "No,Name,PDP Score,MX Implementation NPS,High Role,Respect,Performance,Motivation Type,Result",
    "1,Camelia Najwa [DEMO],2,1,1,2,1,,7",
    "2,Tiara Zahrakamalia [DEMO],2,1,1,2,1,,7",
    "3,Faris Nurrahman [DEMO],2,1,1,2,,,6",
    "4,Salwa [DEMO],1,1,0,1,,,3",
    "",
    "Demonstrating Integrity & Acting sustainability",
    "No,Name,FINDING TRACKER,DEPARTMENT ACTIVITIES,FEEDBACK,MX NPS,MX IMPLEMENTATION,ACTIVE MEMBER,Result",
    "1,TM [DEMO],1,1,,1,,1,4",
    "2,FGL [DEMO],1,,,1,,1,3",
    "3,MKT [DEMO],,1,,1,,,2",
    "",
    "Living Diversity",
    "No,Name,FINDING TRACKER,ACTIVE MEMBER,MEMBER & LEADERSHIP RELATIONSHIP,RESPECT,Result",
    "1,Talent Acquisition & Experience [DEMO],1,1,1,2,5",
    "2,Talent Analytics [DEMO],1,1,1,2,5",
    "3,Public Relation [DEMO],1,1,,2,4",
  ];
  return lines.join("\n");
}

export async function clearDemoWorkspace(supabase: SupaClient, actor: string) {
  await supabase.from("quarterly_evaluations").delete().eq("is_demo", true);
  await supabase.from("exclusion_records").delete().eq("is_demo", true);
  await supabase.from("members").delete().eq("is_demo", true);
  await supabase.from("departments").delete().ilike("name", "%[DEMO]%");
  await supabase.from("functionals").delete().ilike("name", "%[DEMO]%");

  await logAuditEvent(supabase, {
    evaluationId: null,
    actionType: "DEMO_CLEARED",
    summary: "Membersihkan seluruh data simulasi [DEMO].",
    performedBy: actor,
  });
}

export async function loadDemoWorkspace(supabase: SupaClient, actor: string) {
  await clearDemoWorkspace(supabase, actor);
  const slots = getQuarterMonths(2026, "Q2");

  const { data: ev, error: evErr } = await supabase
    .from("quarterly_evaluations")
    .insert({
      title: "[DEMO] Q2 Quarterly R&R 2026",
      term_year: 2026,
      quarter: "Q2",
      period_label: "Mei - Juli 2026",
      status: "DRAFT",
      current_step: 1,
      is_demo: true,
      created_by: actor,
    })
    .select("*")
    .single();
  if (evErr || !ev) throw new Error(evErr?.message || "Gagal membuat evaluasi [DEMO].");

  await cloneMappingsForEvaluation(supabase, ev.id, actor);
  const storageClient = getStorageClient(supabase);

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const csvText = buildDemoCsv(slot.monthNameId, i);
    const buffer = Buffer.from(csvText, "utf-8");
    const filename = `DEMO_Monthly_RnR_${slot.monthNameId}_2026.csv`;
    const storagePath = `demo/${ev.id}/slot_${slot.slot}_${filename}`;

    await storageClient.storage.from(STORAGE_BUCKET).upload(storagePath, buffer, {
      contentType: "text/csv",
      upsert: true,
    });

    const parsed = await parseSpreadsheetBuffer(buffer, filename);
    const validation = validateParsedReport(parsed, slot.monthNumber, slot.calendarYear);

    const { data: rep, error: repErr } = await supabase
      .from("monthly_reports")
      .insert({
        evaluation_id: ev.id,
        month_slot: slot.slot,
        month_number: slot.monthNumber,
        month_name: slot.monthNameId,
        calendar_year: slot.calendarYear,
        report_scope: "AUTO",
        original_filename: filename,
        storage_bucket: STORAGE_BUCKET,
        storage_path: storagePath,
        file_size_bytes: buffer.byteLength,
        file_format: "CSV",
        validation_status: validation.validationStatus,
        validation_summary: validation,
        parsed_payload: {},
        is_confirmed: true,
        uploaded_by: actor,
      })
      .select("id")
      .single();
    if (repErr || !rep) throw new Error(repErr?.message || "Gagal menyimpan laporan [DEMO].");

    const scoreRows = parsed.blocks.flatMap((block) =>
      block.rows.flatMap((row) =>
        row.cells.map((cell) => ({
          monthly_report_id: rep.id,
          evaluation_id: ev.id,
          month_slot: slot.slot,
          entity_type: block.entityScope,
          entity_id: null,
          raw_entity_name: row.entityName,
          raw_member_code: row.rawMemberCode || "",
          monthly_category: block.monthlyCategory,
          indicator_name: cell.indicatorName,
          raw_value: cell.rawValue,
          numeric_value: cell.numericValue,
          value_status: cell.valueStatus,
          row_number: row.rowNumber,
          sheet_name: block.sheetName,
          raw_result_value: row.rawResultValue,
        }))
      )
    );
    if (scoreRows.length > 0) {
      const { error: msErr } = await supabase.from("monthly_scores").insert(scoreRows);
      if (msErr) throw new Error(msErr.message);
    }
  }

  await matchEvaluationEntities(supabase, ev.id, true);

  const mappings = await getEvaluationMappings(supabase, ev.id);
  const updates = mappings.map((m) =>
    m.source_monthly_indicator
      ? {
          id: m.id,
          source_type: "MONTHLY_INDICATOR",
          source_monthly_category: m.source_monthly_category,
          source_monthly_indicator: m.source_monthly_indicator,
          formula: "SUM",
        }
      : {
          id: m.id,
          source_type: "NOT_AVAILABLE",
          formula: "SUM",
        }
  );
  await updateIndicatorMappings(supabase, ev.id, updates, actor);

  await confirmExclusionPolicy(supabase, "ALL_CATEGORIES", [], actor);
  await createExclusionRecord(
    supabase,
    {
      entity_type: "individual",
      entity_name: "Tiara Zahrakamalia [DEMO]",
      previous_term_year: 2026,
      previous_quarter: "Q1",
      awarded_category: "BEST VP & MB",
      reason: "[DEMO] Sudah meraih penghargaan Q1 2026",
      notes: "Simulasi data demo untuk verifikasi non-destructive exclusion",
      is_demo: true,
    },
    actor
  );

  await runCalculation(supabase, { evaluationId: ev.id, commit: true, actor });
  await generateRecommendations(supabase, ev.id, actor);
  await createManualNomination(
    supabase,
    ev.id,
    {
      category_name: "BEST VP",
      entity_scope: "individual",
      candidate_name: "Camelia Najwa [DEMO]",
      nominator_name: "TL Talent Analytics [DEMO]",
      reason: "[DEMO] Konsistensi skor tertinggi di kategori VP & MB",
      status: "Nominated",
    },
    actor
  );

  await logAuditEvent(supabase, {
    evaluationId: ev.id,
    actionType: "DEMO_LOADED",
    summary: "Memuat workspace simulasi [DEMO] Q2 2026.",
    performedBy: actor,
  });

  return { evaluation_id: ev.id, title: ev.title };
}

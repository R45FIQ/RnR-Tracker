"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useEvaluationContext } from "@/components/layout/EvaluationContext";
import {
  apiJson,
  Badge,
  ErrorPanel,
  fmtScore,
  LoadingPanel,
  StatusBadge,
} from "@/components/ui/Primitives";

interface AuditEvent {
  id: string;
  action_type: string;
  summary: string;
  performed_by: string;
  performed_at: string;
}

export default function HistoryPage() {
  const router = useRouter();
  const { activeEvaluationId, evaluations, setActiveEvaluationId } = useEvaluationContext();
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [members, setMembers] = useState<Array<{ id: string; full_name: string }>>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedEntity, setSelectedEntity] = useState("");
  const [entityResults, setEntityResults] = useState<
    Array<{
      id: string;
      quarter: string;
      term_year: number;
      category_name: string;
      total_result: number | null;
      original_rank: number | null;
      eligibility_status: string;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = activeEvaluationId ? `?evaluation_id=${encodeURIComponent(activeEvaluationId)}` : "";
      const [histRes, mRes, dRes] = await Promise.all([
        apiJson<{ events: AuditEvent[] }>(`/api/history/audit${q}`),
        apiJson<{ members: Array<{ id: string; full_name: string }> }>("/api/members"),
        apiJson<{ departments: Array<{ id: string; name: string }> }>("/api/departments"),
      ]);
      setEvents(histRes.events || []);
      setMembers(mRes.members || []);
      setDepartments(dRes.departments || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat riwayat.");
    } finally {
      setLoading(false);
    }
  }, [activeEvaluationId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!selectedEntity) {
      setEntityResults([]);
      return;
    }
    const [etype, eid] = selectedEntity.split(":");
    apiJson<{ results: typeof entityResults }>(
      `/api/history/entity?entity_type=${encodeURIComponent(etype)}&entity_id=${encodeURIComponent(eid)}`
    )
      .then((res) => setEntityResults(res.results || []))
      .catch(() => setEntityResults([]));
  }, [selectedEntity]);

  if (loading) return <LoadingPanel label="Memuat riwayat evaluasi dan audit trail..." />;
  if (error) return <ErrorPanel title="Gagal memuat R&R History" message={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-bold text-2xl text-ink-primary">
          R&amp;R History &amp; Audit Trail
        </h1>
        <p className="text-sm text-ink-secondary">
          Arsip evaluasi antarperiode, riwayat nilai member atau department, serta catatan perubahan
          manual.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="panel p-5 space-y-3">
          <h2 className="font-display font-bold text-base text-ink-primary">
            Riwayat Quarter Tersimpan ({evaluations.length})
          </h2>
          {evaluations.length === 0 ? (
            <p className="text-sm text-ink-secondary">Belum ada quarter tersimpan.</p>
          ) : (
            <div className="table-scroll">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-well text-ink-secondary uppercase">
                  <tr>
                    <th className="px-3 py-2">Evaluasi</th>
                    <th className="px-3 py-2">Periode</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {evaluations.map((e) => (
                    <tr key={e.id}>
                      <td className="px-3 py-2 font-semibold">{e.title}</td>
                      <td className="px-3 py-2">{e.period_label}</td>
                      <td className="px-3 py-2">
                        <StatusBadge status={e.status} />
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveEvaluationId(e.id);
                            router.push("/");
                          }}
                          className="btn-secondary btn-sm"
                        >
                          Buka
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel p-5 space-y-3">
          <h2 className="font-display font-bold text-base text-ink-primary">
            Cek Riwayat Nilai Member / Department
          </h2>
          <select
            aria-label="Pilih member atau department"
            value={selectedEntity}
            onChange={(e) => setSelectedEntity(e.target.value)}
            className="input-control"
          >
            <option value="">-- Pilih Member atau Department --</option>
            {members.map((m) => (
              <option key={m.id} value={`individual:${m.id}`}>
                [Member] {m.full_name}
              </option>
            ))}
            {departments.map((d) => (
              <option key={d.id} value={`department:${d.id}`}>
                [Department] {d.name}
              </option>
            ))}
          </select>

          {!selectedEntity ? (
            <p className="text-xs text-ink-secondary">
              Pilih member atau department di atas untuk melihat riwayat skor lintas quarter.
            </p>
          ) : entityResults.length === 0 ? (
            <p className="text-xs text-ink-secondary">
              Belum ada hasil evaluasi tersimpan untuk entitas ini.
            </p>
          ) : (
            <div className="table-scroll border border-border-subtle rounded">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-well">
                  <tr>
                    <th className="px-2 py-1.5">Quarter</th>
                    <th className="px-2 py-1.5">Kategori</th>
                    <th className="px-2 py-1.5 text-right">Result</th>
                    <th className="px-2 py-1.5">Rank</th>
                    <th className="px-2 py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {entityResults.map((r) => (
                    <tr key={r.id}>
                      <td className="px-2 py-1.5">
                        {r.quarter} {r.term_year}
                      </td>
                      <td className="px-2 py-1.5">{r.category_name}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums font-bold">
                        {fmtScore(r.total_result)}
                      </td>
                      <td className="px-2 py-1.5 tabular-nums">{r.original_rank ?? "-"}</td>
                      <td className="px-2 py-1.5">
                        <StatusBadge status={r.eligibility_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="panel overflow-hidden">
        <div className="px-5 py-4 border-b border-border-subtle">
          <h2 className="font-display font-bold text-base text-ink-primary">
            Log Audit Trail ({events.length})
          </h2>
        </div>
        {events.length === 0 ? (
          <p className="p-5 text-sm text-ink-secondary">Belum ada aktivitas tercatat.</p>
        ) : (
          <div className="table-scroll">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-well text-ink-secondary uppercase">
                <tr>
                  <th className="px-4 py-2.5">Waktu (UTC)</th>
                  <th className="px-4 py-2.5">Aksi</th>
                  <th className="px-4 py-2.5">Ringkasan</th>
                  <th className="px-4 py-2.5">Oleh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-2 font-mono">{ev.performed_at}</td>
                    <td className="px-4 py-2">
                      <Badge variant="neutral">{ev.action_type}</Badge>
                    </td>
                    <td className="px-4 py-2">{ev.summary}</td>
                    <td className="px-4 py-2 font-medium">{ev.performed_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

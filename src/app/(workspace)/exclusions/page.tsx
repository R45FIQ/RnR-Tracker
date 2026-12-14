"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useEvaluationContext } from "@/components/layout/EvaluationContext";
import {
  apiJson,
  Badge,
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  Modal,
  StatusBadge,
} from "@/components/ui/Primitives";
import type { EntityScope, ExclusionPolicy, ExclusionRecord } from "@/types/rnr";

export default function ExclusionsPage() {
  const { health, showToast } = useEvaluationContext();
  const [exclusions, setExclusions] = useState<ExclusionRecord[]>([]);
  const [policy, setPolicy] = useState<ExclusionPolicy>({
    mode: "UNCONFIRMED",
    isConfirmed: false,
    categories: [],
  });
  const [selectedMode, setSelectedMode] = useState<"ALL_CATEGORIES" | "SPECIFIC_CATEGORIES">(
    "ALL_CATEGORIES"
  );
  const [selectedCats, setSelectedCats] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    filename: string;
    rows: Array<Record<string, unknown>>;
  } | null>(null);

  const [newExc, setNewExc] = useState({
    entity_type: "individual" as EntityScope,
    member_code: "",
    entity_name: "",
    previous_term_year: 2026,
    previous_quarter: "Q1",
    awarded_category: "",
    reason: "",
    notes: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiJson<{ exclusions: ExclusionRecord[]; policy: ExclusionPolicy }>(
        "/api/exclusions"
      );
      setExclusions(res.exclusions || []);
      setPolicy(res.policy);
      if (res.policy.mode === "SPECIFIC_CATEGORIES") {
        setSelectedMode("SPECIFIC_CATEGORIES");
        setSelectedCats(res.policy.categories || []);
      } else {
        setSelectedMode("ALL_CATEGORIES");
        setSelectedCats([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat exclusion list.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) return <LoadingPanel label="Memuat exclusion list dan kebijakan pengecualian..." />;
  if (error) {
    return (
      <ErrorPanel title="Gagal memuat Exclusion Management" message={error} onRetry={loadData} />
    );
  }

  const categories = health?.categories || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl text-ink-primary">
            Exclusion Management
          </h1>
          <p className="text-sm text-ink-secondary">
            Kelola member atau entitas yang sudah meraih R&amp;R pada quarter sebelumnya. Skor dan
            peringkat asli tetap ditampilkan.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setImportPreview(null);
              setImportModalOpen(true);
            }}
            className="btn-secondary"
          >
            Import Excel / CSV
          </button>
          <button type="button" onClick={() => setAddModalOpen(true)} className="btn-primary">
            + Tambah Exclusion
          </button>
        </div>
      </div>

      {/* Explicit Policy Scope Confirmation */}
      <section className="panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-ink-primary">
              Konfirmasi Cakupan Aturan Exclusion
            </h2>
            <p className="text-xs text-ink-secondary">
              Tentukan apakah pengecualian berlaku untuk seluruh kategori atau kategori tertentu
              saja sebelum finalisasi.
            </p>
          </div>
          <StatusBadge status={policy.mode} />
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiJson("/api/exclusions/policy", {
                method: "PUT",
                body: JSON.stringify({ mode: selectedMode, categories: selectedCats }),
              });
              showToast("Kebijakan cakupan exclusion berhasil dikonfirmasi.", "green");
              await loadData();
            } catch (err) {
              showToast(err instanceof Error ? err.message : "Gagal konfirmasi.", "red");
            }
          }}
          className="space-y-3"
        >
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-2 text-sm font-medium">
              <input
                type="radio"
                name="policy_mode"
                value="ALL_CATEGORIES"
                checked={selectedMode === "ALL_CATEGORIES"}
                onChange={() => setSelectedMode("ALL_CATEGORIES")}
              />
              Berlaku untuk Semua Kategori
            </label>
            <label className="inline-flex items-center gap-2 text-sm font-medium">
              <input
                type="radio"
                name="policy_mode"
                value="SPECIFIC_CATEGORIES"
                checked={selectedMode === "SPECIFIC_CATEGORIES"}
                onChange={() => setSelectedMode("SPECIFIC_CATEGORIES")}
              />
              Berlaku untuk Kategori Tertentu
            </label>
          </div>

          {selectedMode === "SPECIFIC_CATEGORIES" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2">
              {categories.map((c) => {
                const checked = selectedCats.includes(c.code);
                return (
                  <label
                    key={c.code}
                    className="inline-flex items-center gap-2 text-xs p-2 border border-border-subtle rounded bg-canvas"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedCats((prev) =>
                          e.target.checked
                            ? [...prev, c.code]
                            : prev.filter((x) => x !== c.code)
                        );
                      }}
                    />
                    <span>{c.name}</span>
                  </label>
                );
              })}
            </div>
          ) : null}

          <div>
            <button type="submit" className="btn-primary btn-sm">
              Konfirmasi Kebijakan Exclusion
            </button>
          </div>
        </form>
      </section>

      {/* Exclusions List */}
      <section className="panel overflow-hidden">
        <div className="px-5 py-4 border-b border-border-subtle">
          <h2 className="font-display font-bold text-base text-ink-primary">
            Daftar Exclusion ({exclusions.length})
          </h2>
        </div>
        {exclusions.length === 0 ? (
          <div className="p-6">
            <EmptyPanel
              title="Belum ada member atau entitas di exclusion list"
              reason='Tambahkan secara manual melalui "+ Tambah Exclusion" atau gunakan "Import Excel / CSV" saat daftar penerima quarter sebelumnya tersedia.'
            />
          </div>
        ) : (
          <div className="table-scroll">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-well text-xs font-semibold text-ink-secondary uppercase">
                <tr>
                  <th className="px-4 py-3">Nama Entitas</th>
                  <th className="px-4 py-3">Tipe</th>
                  <th className="px-4 py-3">Quarter Sebelumnya</th>
                  <th className="px-4 py-3">Kategori Diperoleh</th>
                  <th className="px-4 py-3">Alasan &amp; Catatan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {exclusions.map((ex) => (
                  <tr key={ex.id} className="hover:bg-canvas">
                    <td className="px-4 py-3 font-semibold text-ink-primary">
                      <span className="mr-2">{ex.entity_name}</span>
                      {ex.is_demo ? <Badge variant="amber">DEMO</Badge> : null}
                      {ex.member_code ? (
                        <span className="block font-mono text-xs text-ink-secondary">
                          {ex.member_code}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="neutral">{ex.entity_type.toUpperCase()}</Badge>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {ex.previous_quarter} {ex.previous_term_year}
                    </td>
                    <td className="px-4 py-3">{ex.awarded_category}</td>
                    <td className="px-4 py-3 text-xs">
                      <p>{ex.reason}</p>
                      {ex.notes ? <p className="text-ink-secondary mt-0.5">{ex.notes}</p> : null}
                    </td>
                    <td className="px-4 py-3">
                      {ex.is_active ? (
                        <Badge variant="red">AKTIF (EXCLUDED)</Badge>
                      ) : (
                        <Badge variant="neutral">NONAKTIF</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiJson(`/api/exclusions/${ex.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ is_active: !ex.is_active }),
                            });
                            showToast("Status exclusion diperbarui.", "blue");
                            await loadData();
                          }}
                          className="btn-secondary btn-sm"
                        >
                          {ex.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiJson(`/api/exclusions/${ex.id}`, { method: "DELETE" });
                            showToast("Data exclusion dihapus.", "blue");
                            await loadData();
                          }}
                          className="btn-danger btn-sm"
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal: Add Exclusion */}
      <Modal
        open={addModalOpen}
        title="Tambah Data Exclusion"
        onClose={() => setAddModalOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiJson("/api/exclusions", { method: "POST", body: JSON.stringify(newExc) });
            setAddModalOpen(false);
            setNewExc({
              entity_type: "individual",
              member_code: "",
              entity_name: "",
              previous_term_year: 2026,
              previous_quarter: "Q1",
              awarded_category: "",
              reason: "",
              notes: "",
            });
            showToast("Exclusion record berhasil ditambahkan.", "green");
            await loadData();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ex-type" className="block text-xs font-semibold text-ink-secondary mb-1">
                Tipe Entitas
              </label>
              <select
                id="ex-type"
                className="input-control"
                value={newExc.entity_type}
                onChange={(e) =>
                  setNewExc({ ...newExc, entity_type: e.target.value as EntityScope })
                }
              >
                <option value="individual">Individual (Member)</option>
                <option value="department">Department</option>
                <option value="functional">Functional</option>
              </select>
            </div>
            <div>
              <label htmlFor="ex-code" className="block text-xs font-semibold text-ink-secondary mb-1">
                Member ID (Opsional)
              </label>
              <input
                id="ex-code"
                type="text"
                className="input-control"
                value={newExc.member_code}
                onChange={(e) => setNewExc({ ...newExc, member_code: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label htmlFor="ex-name" className="block text-xs font-semibold text-ink-secondary mb-1">
              Nama Member / Department / Functional
            </label>
            <input
              id="ex-name"
              type="text"
              className="input-control"
              value={newExc.entity_name}
              onChange={(e) => setNewExc({ ...newExc, entity_name: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ex-year" className="block text-xs font-semibold text-ink-secondary mb-1">
                Tahun Quarter
              </label>
              <input
                id="ex-year"
                type="number"
                className="input-control"
                value={newExc.previous_term_year}
                onChange={(e) =>
                  setNewExc({ ...newExc, previous_term_year: Number(e.target.value || 2026) })
                }
                required
              />
            </div>
            <div>
              <label htmlFor="ex-quarter" className="block text-xs font-semibold text-ink-secondary mb-1">
                Quarter
              </label>
              <select
                id="ex-quarter"
                className="input-control"
                value={newExc.previous_quarter}
                onChange={(e) => setNewExc({ ...newExc, previous_quarter: e.target.value })}
              >
                <option value="Q1">Q1</option>
                <option value="Q2">Q2</option>
                <option value="Q3">Q3</option>
                <option value="Q4">Q4</option>
              </select>
            </div>
            <div>
              <label htmlFor="ex-cat" className="block text-xs font-semibold text-ink-secondary mb-1">
                Kategori Diperoleh
              </label>
              <input
                id="ex-cat"
                type="text"
                className="input-control"
                value={newExc.awarded_category}
                onChange={(e) => setNewExc({ ...newExc, awarded_category: e.target.value })}
                placeholder="Misal: BEST VP & MB"
                required
              />
            </div>
          </div>
          <div>
            <label htmlFor="ex-reason" className="block text-xs font-semibold text-ink-secondary mb-1">
              Alasan Pengecualian
            </label>
            <input
              id="ex-reason"
              type="text"
              className="input-control"
              value={newExc.reason}
              onChange={(e) => setNewExc({ ...newExc, reason: e.target.value })}
              placeholder="Sudah menerima R&R pada quarter sebelumnya"
              required
            />
          </div>
          <div>
            <label htmlFor="ex-notes" className="block text-xs font-semibold text-ink-secondary mb-1">
              Catatan Tambahan
            </label>
            <input
              id="ex-notes"
              type="text"
              className="input-control"
              value={newExc.notes}
              onChange={(e) => setNewExc({ ...newExc, notes: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddModalOpen(false)} className="btn-secondary">
              Batal
            </button>
            <button type="submit" className="btn-primary">
              Simpan Exclusion
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Import Excel/CSV */}
      <Modal
        open={importModalOpen}
        title="Import Exclusion List dari Excel / CSV"
        onClose={() => setImportModalOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-xs text-ink-secondary">
            Kolom yang didukung: Name/Nama, Member ID (opsional), Type (individual/department/functional),
            Year, Quarter, Category, Reason, Notes.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const res = await apiJson<{
                filename: string;
                rows: Array<Record<string, unknown>>;
              }>("/api/exclusions/import-preview", {
                method: "POST",
                body: fd,
              });
              setImportPreview(res);
            }}
            className="space-y-3"
          >
            <label htmlFor="exc-import-file" className="block text-xs font-semibold text-ink-secondary">
              Pilih File (.xlsx, .xls, .csv)
            </label>
            <input
              id="exc-import-file"
              name="file"
              type="file"
              accept=".xlsx,.xls,.csv"
              required
              className="block w-full text-xs"
            />
            <button type="submit" className="btn-secondary btn-sm">
              Preview Isi File
            </button>
          </form>

          {importPreview ? (
            <div className="space-y-3 border-t border-border-subtle pt-3">
              <p className="text-xs font-semibold">
                Ditemukan {importPreview.rows.length} baris dari {importPreview.filename}.
              </p>
              <button
                type="button"
                onClick={async () => {
                  await apiJson("/api/exclusions/import-commit", {
                    method: "POST",
                    body: JSON.stringify({ rows: importPreview.rows }),
                  });
                  setImportModalOpen(false);
                  showToast(`${importPreview.rows.length} data exclusion berhasil diimpor.`, "green");
                  await loadData();
                }}
                className="btn-primary btn-sm"
              >
                Konfirmasi &amp; Import {importPreview.rows.length} Baris
              </button>
            </div>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}

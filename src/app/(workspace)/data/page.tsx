"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useEvaluationContext } from "@/components/layout/EvaluationContext";
import { apiJson, Badge, ErrorPanel, LoadingPanel, Modal } from "@/components/ui/Primitives";

interface MemberRow {
  id: string;
  member_code: string | null;
  full_name: string;
  role_group: "VP_MB" | "GB" | "UNASSIGNED";
  department_id: string | null;
  functional_id: string | null;
  department_name: string | null;
  functional_name: string | null;
  is_demo: boolean;
  aliases: Array<{ id: string; alias_name: string }>;
}

interface DeptRow {
  id: string;
  code: string;
  name: string;
}

interface FuncRow {
  id: string;
  code: string;
  name: string;
}

export default function DataManagementPage() {
  const { showToast } = useEvaluationContext();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [departments, setDepartments] = useState<DeptRow[]>([]);
  const [functionals, setFunctionals] = useState<FuncRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [cohortFilter, setCohortFilter] = useState("ALL");

  const [editMember, setEditMember] = useState<MemberRow | null>(null);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [addDeptOpen, setAddDeptOpen] = useState(false);
  const [addFuncOpen, setAddFuncOpen] = useState(false);

  const [newMember, setNewMember] = useState({ full_name: "", member_code: "", role_group: "VP_MB" });
  const [newDept, setNewDept] = useState({ code: "", name: "" });
  const [newFunc, setNewFunc] = useState({ code: "", name: "" });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mRes, dRes, fRes] = await Promise.all([
        apiJson<{ members: MemberRow[] }>("/api/members"),
        apiJson<{ departments: DeptRow[] }>("/api/departments"),
        apiJson<{ functionals: FuncRow[] }>("/api/functionals"),
      ]);
      setMembers(mRes.members || []);
      setDepartments(dRes.departments || []);
      setFunctionals(fRes.functionals || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat master data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) return <LoadingPanel label="Memuat data master member, department, dan functional..." />;
  if (error) return <ErrorPanel title="Gagal memuat Data Management" message={error} onRetry={loadData} />;

  const filteredMembers = members.filter((m) => {
    const q = search.toLowerCase().trim();
    const matchQ =
      !q ||
      m.full_name.toLowerCase().includes(q) ||
      (m.member_code || "").toLowerCase().includes(q);
    const matchC = cohortFilter === "ALL" || m.role_group === cohortFilter;
    return matchQ && matchC;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl text-ink-primary">Data Management</h1>
          <p className="text-sm text-ink-secondary">
            Kelola master member, cohort (VP/MB atau GB), department, dan functional.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setAddMemberOpen(true)} className="btn-primary btn-sm">
            + Tambah Member
          </button>
          <button type="button" onClick={() => setAddDeptOpen(true)} className="btn-secondary btn-sm">
            + Tambah Department
          </button>
          <button type="button" onClick={() => setAddFuncOpen(true)} className="btn-secondary btn-sm">
            + Tambah Functional
          </button>
        </div>
      </div>

      <section className="panel overflow-hidden">
        <div className="px-5 py-4 border-b border-border-subtle flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display font-bold text-base text-ink-primary">
            Master Member ({members.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Cari nama atau kode member"
              placeholder="Cari nama atau kode member..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded border border-border-control text-sm bg-white"
            />
            <select
              aria-label="Filter cohort"
              value={cohortFilter}
              onChange={(e) => setCohortFilter(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded border border-border-control text-sm bg-white"
            >
              <option value="ALL">Semua Cohort</option>
              <option value="VP_MB">VP_MB</option>
              <option value="GB">GB</option>
              <option value="UNASSIGNED">UNASSIGNED</option>
            </select>
          </div>
        </div>
        <div className="table-scroll">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-well text-xs font-semibold text-ink-secondary uppercase">
              <tr>
                <th className="px-4 py-3">Kode</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Cohort</th>
                <th className="px-4 py-3">Department / Functional</th>
                <th className="px-4 py-3">Alias</th>
                <th className="px-4 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-sm text-ink-secondary">
                    Tidak ada member yang sesuai filter atau data master masih kosong.
                  </td>
                </tr>
              ) : (
                filteredMembers.map((m) => (
                  <tr key={m.id} className="hover:bg-canvas">
                    <td className="px-4 py-2.5 font-mono text-xs">{m.member_code || "-"}</td>
                    <td className="px-4 py-2.5 font-semibold text-ink-primary">
                      <span className="mr-2">{m.full_name}</span>
                      {m.is_demo ? <Badge variant="amber">DEMO</Badge> : null}
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        value={m.role_group}
                        aria-label={`Cohort untuk ${m.full_name}`}
                        onChange={async (e) => {
                          await apiJson(`/api/members/${m.id}`, {
                            method: "PATCH",
                            body: JSON.stringify({ role_group: e.target.value }),
                          });
                          showToast("Cohort member diperbarui.", "green");
                          await loadData();
                        }}
                        className="min-h-[34px] px-2 py-1 rounded border border-border-control bg-white text-xs"
                      >
                        <option value="VP_MB">VP_MB</option>
                        <option value="GB">GB</option>
                        <option value="UNASSIGNED">UNASSIGNED</option>
                      </select>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-ink-secondary">
                      {m.department_name || "-"} / {m.functional_name || "-"}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-ink-secondary">
                      {m.aliases.map((a) => a.alias_name).join(", ") || "-"}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => setEditMember(m)}
                        className="btn-secondary btn-sm"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="panel overflow-hidden">
          <div className="px-5 py-3 border-b border-border-subtle bg-well">
            <h2 className="font-display font-bold text-sm text-ink-primary">
              Master Department ({departments.length})
            </h2>
          </div>
          <div className="table-scroll">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-canvas text-xs text-ink-secondary uppercase border-b border-border-subtle">
                <tr>
                  <th className="px-4 py-2.5">Kode</th>
                  <th className="px-4 py-2.5">Nama Department</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {departments.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="px-4 py-4 text-xs text-ink-secondary">
                      Belum ada master department.
                    </td>
                  </tr>
                ) : (
                  departments.map((d) => (
                    <tr key={d.id}>
                      <td className="px-4 py-2 font-mono text-xs">{d.code}</td>
                      <td className="px-4 py-2 font-medium">{d.name}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel overflow-hidden">
          <div className="px-5 py-3 border-b border-border-subtle bg-well">
            <h2 className="font-display font-bold text-sm text-ink-primary">
              Master Functional ({functionals.length})
            </h2>
          </div>
          <div className="table-scroll">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-canvas text-xs text-ink-secondary uppercase border-b border-border-subtle">
                <tr>
                  <th className="px-4 py-2.5">Kode</th>
                  <th className="px-4 py-2.5">Nama Functional</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {functionals.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="px-4 py-4 text-xs text-ink-secondary">
                      Belum ada master functional.
                    </td>
                  </tr>
                ) : (
                  functionals.map((f) => (
                    <tr key={f.id}>
                      <td className="px-4 py-2 font-mono text-xs">{f.code}</td>
                      <td className="px-4 py-2 font-medium">{f.name}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Edit Member Modal */}
      <Modal
        open={Boolean(editMember)}
        title={`Edit Member: ${editMember?.full_name || ""}`}
        onClose={() => setEditMember(null)}
      >
        {editMember ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiJson(`/api/members/${editMember.id}`, {
                method: "PATCH",
                body: JSON.stringify({
                  full_name: editMember.full_name,
                  member_code: editMember.member_code,
                  role_group: editMember.role_group,
                  department_id: editMember.department_id,
                  functional_id: editMember.functional_id,
                }),
              });
              setEditMember(null);
              showToast("Data member diperbarui.", "green");
              await loadData();
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="em-name" className="block text-xs font-semibold text-ink-secondary mb-1">
                Nama Lengkap
              </label>
              <input
                id="em-name"
                type="text"
                className="input-control"
                value={editMember.full_name}
                onChange={(e) => setEditMember({ ...editMember, full_name: e.target.value })}
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="em-code" className="block text-xs font-semibold text-ink-secondary mb-1">
                  Member ID
                </label>
                <input
                  id="em-code"
                  type="text"
                  className="input-control"
                  value={editMember.member_code || ""}
                  onChange={(e) => setEditMember({ ...editMember, member_code: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="em-cohort" className="block text-xs font-semibold text-ink-secondary mb-1">
                  Cohort
                </label>
                <select
                  id="em-cohort"
                  className="input-control"
                  value={editMember.role_group}
                  onChange={(e) =>
                    setEditMember({
                      ...editMember,
                      role_group: e.target.value as MemberRow["role_group"],
                    })
                  }
                >
                  <option value="VP_MB">VP_MB</option>
                  <option value="GB">GB</option>
                  <option value="UNASSIGNED">UNASSIGNED</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="em-dept" className="block text-xs font-semibold text-ink-secondary mb-1">
                  Department
                </label>
                <select
                  id="em-dept"
                  className="input-control"
                  value={editMember.department_id || ""}
                  onChange={(e) =>
                    setEditMember({ ...editMember, department_id: e.target.value || null })
                  }
                >
                  <option value="">-- Tidak dipilih --</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="em-func" className="block text-xs font-semibold text-ink-secondary mb-1">
                  Functional
                </label>
                <select
                  id="em-func"
                  className="input-control"
                  value={editMember.functional_id || ""}
                  onChange={(e) =>
                    setEditMember({ ...editMember, functional_id: e.target.value || null })
                  }
                >
                  <option value="">-- Tidak dipilih --</option>
                  {functionals.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditMember(null)} className="btn-secondary">
                Batal
              </button>
              <button type="submit" className="btn-primary">
                Simpan Perubahan
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Add Member Modal */}
      <Modal open={addMemberOpen} title="Tambah Master Member" onClose={() => setAddMemberOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiJson("/api/members", {
              method: "POST",
              body: JSON.stringify(newMember),
            });
            setAddMemberOpen(false);
            setNewMember({ full_name: "", member_code: "", role_group: "VP_MB" });
            showToast("Member baru ditambahkan.", "green");
            await loadData();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="nm-name" className="block text-xs font-semibold text-ink-secondary mb-1">
              Nama Lengkap
            </label>
            <input
              id="nm-name"
              type="text"
              className="input-control"
              value={newMember.full_name}
              onChange={(e) => setNewMember({ ...newMember, full_name: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="nm-code" className="block text-xs font-semibold text-ink-secondary mb-1">
                Member ID
              </label>
              <input
                id="nm-code"
                type="text"
                className="input-control"
                value={newMember.member_code}
                onChange={(e) => setNewMember({ ...newMember, member_code: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="nm-cohort" className="block text-xs font-semibold text-ink-secondary mb-1">
                Cohort
              </label>
              <select
                id="nm-cohort"
                className="input-control"
                value={newMember.role_group}
                onChange={(e) => setNewMember({ ...newMember, role_group: e.target.value })}
              >
                <option value="VP_MB">VP_MB</option>
                <option value="GB">GB</option>
                <option value="UNASSIGNED">UNASSIGNED</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddMemberOpen(false)} className="btn-secondary">
              Batal
            </button>
            <button type="submit" className="btn-primary">
              Simpan Member
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Department Modal */}
      <Modal open={addDeptOpen} title="Tambah Master Department" onClose={() => setAddDeptOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiJson("/api/departments", { method: "POST", body: JSON.stringify(newDept) });
            setAddDeptOpen(false);
            setNewDept({ code: "", name: "" });
            showToast("Department ditambahkan.", "green");
            await loadData();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="nd-code" className="block text-xs font-semibold text-ink-secondary mb-1">
              Kode (misal: TM, FGL, MKT)
            </label>
            <input
              id="nd-code"
              type="text"
              className="input-control"
              value={newDept.code}
              onChange={(e) => setNewDept({ ...newDept, code: e.target.value })}
              required
            />
          </div>
          <div>
            <label htmlFor="nd-name" className="block text-xs font-semibold text-ink-secondary mb-1">
              Nama Department
            </label>
            <input
              id="nd-name"
              type="text"
              className="input-control"
              value={newDept.name}
              onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddDeptOpen(false)} className="btn-secondary">
              Batal
            </button>
            <button type="submit" className="btn-primary">
              Simpan Department
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Functional Modal */}
      <Modal open={addFuncOpen} title="Tambah Master Functional" onClose={() => setAddFuncOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiJson("/api/functionals", { method: "POST", body: JSON.stringify(newFunc) });
            setAddFuncOpen(false);
            setNewFunc({ code: "", name: "" });
            showToast("Functional ditambahkan.", "green");
            await loadData();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="nf-code" className="block text-xs font-semibold text-ink-secondary mb-1">
              Kode Functional
            </label>
            <input
              id="nf-code"
              type="text"
              className="input-control"
              value={newFunc.code}
              onChange={(e) => setNewFunc({ ...newFunc, code: e.target.value })}
              required
            />
          </div>
          <div>
            <label htmlFor="nf-name" className="block text-xs font-semibold text-ink-secondary mb-1">
              Nama Functional
            </label>
            <input
              id="nf-name"
              type="text"
              className="input-control"
              value={newFunc.name}
              onChange={(e) => setNewFunc({ ...newFunc, name: e.target.value })}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddFuncOpen(false)} className="btn-secondary">
              Batal
            </button>
            <button type="submit" className="btn-primary">
              Simpan Functional
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

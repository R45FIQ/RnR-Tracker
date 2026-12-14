"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useEvaluationContext } from "@/components/layout/EvaluationContext";
import { apiJson, ErrorPanel, LoadingPanel } from "@/components/ui/Primitives";

export default function SettingsPage() {
  const router = useRouter();
  const { refreshWorkspace, setActiveEvaluationId, showToast } = useEvaluationContext();
  const [orgName, setOrgName] = useState("AIESEC in UMM");
  const [winnerLimits, setWinnerLimits] = useState("{}");
  const [displayName, setDisplayName] = useState("TL Talent Analytics");
  const [role, setRole] = useState("Team Leader Talent Analytics");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiJson<{
        settings: Record<string, string>;
        users: Array<{ display_name: string; role: string; is_active: boolean }>;
      }>("/api/settings");
      setOrgName(res.settings.organization_name || "AIESEC in UMM");
      setWinnerLimits(res.settings.winner_limits_json || "{}");
      const activeUser = res.users.find((u) => u.is_active) || res.users[0];
      if (activeUser) {
        setDisplayName(activeUser.display_name);
        setRole(activeUser.role);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat pengaturan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) return <LoadingPanel label="Memuat pengaturan sistem..." />;
  if (error) return <ErrorPanel title="Gagal memuat Settings" message={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-bold text-2xl text-ink-primary">
          Settings &amp; Database Snapshot
        </h1>
        <p className="text-sm text-ink-secondary">
          Pengaturan identitas organisasi, profil evaluator aktif, ekspor snapshot PostgreSQL, dan
          manajemen data simulasi [DEMO].
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiJson("/api/settings", {
                method: "PUT",
                body: JSON.stringify({
                  organization_name: orgName,
                  winner_limits_json: winnerLimits,
                }),
              });
              showToast("Pengaturan organisasi disimpan.", "green");
              await refreshWorkspace();
            } catch (err) {
              showToast(err instanceof Error ? err.message : "Gagal menyimpan.", "red");
            }
          }}
          className="panel p-5 space-y-4"
        >
          <h2 className="font-display font-bold text-base text-ink-primary">
            Pengaturan Organisasi &amp; Kalkulasi
          </h2>
          <div>
            <label htmlFor="set-org" className="block text-xs font-semibold text-ink-secondary mb-1">
              Nama Organisasi
            </label>
            <input
              id="set-org"
              type="text"
              className="input-control"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="set-limits" className="block text-xs font-semibold text-ink-secondary mb-1">
              Batas Pemenang per Kategori (JSON opsional)
            </label>
            <input
              id="set-limits"
              type="text"
              className="input-control font-mono text-xs"
              value={winnerLimits}
              onChange={(e) => setWinnerLimits(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary">
            Simpan Pengaturan
          </button>
        </form>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiJson("/api/users", {
                method: "PATCH",
                body: JSON.stringify({ display_name: displayName, role }),
              });
              showToast("Profil evaluator diperbarui.", "green");
              await refreshWorkspace();
            } catch (err) {
              showToast(err instanceof Error ? err.message : "Gagal memperbarui profil.", "red");
            }
          }}
          className="panel p-5 space-y-4"
        >
          <h2 className="font-display font-bold text-base text-ink-primary">Profil Evaluator Aktif</h2>
          <p className="text-xs text-ink-secondary">
            Setiap perubahan formula, tie-break, nominasi, dan ekspor dicatat atas nama evaluator
            ini pada log audit trail.
          </p>
          <div>
            <label htmlFor="usr-display" className="block text-xs font-semibold text-ink-secondary mb-1">
              Nama Evaluator
            </label>
            <input
              id="usr-display"
              type="text"
              className="input-control"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="usr-role" className="block text-xs font-semibold text-ink-secondary mb-1">
              Jabatan / Role
            </label>
            <input
              id="usr-role"
              type="text"
              className="input-control"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn-secondary">
            Simpan Profil Evaluator
          </button>
        </form>
      </div>

      <section className="panel p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-base text-ink-primary">
            Backup Snapshot Database PostgreSQL
          </h2>
          <p className="text-xs text-ink-secondary">
            Unduh salinan JSON seluruh tabel evaluasi, member, exclusion, dan nominasi dari
            Supabase PostgreSQL.
          </p>
        </div>
        <a href="/api/backups/export" className="btn-primary btn-sm" download>
          Download Snapshot Backup (.json)
        </a>
      </section>

      <section className="panel p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-base text-ink-primary">
            Workspace Simulasi [DEMO]
          </h2>
          <p className="text-xs text-ink-secondary">
            Muat data simulasi berlabel [DEMO] untuk menguji seluruh alur, atau bersihkan agar
            database tetap steril.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={demoBusy}
            onClick={async () => {
              setDemoBusy(true);
              try {
                await apiJson("/api/demo", { method: "POST" });
                showToast("Simulasi [DEMO] berhasil dimuat.", "blue");
                await refreshWorkspace();
                router.push("/");
              } finally {
                setDemoBusy(false);
              }
            }}
            className="btn-secondary btn-sm"
          >
            Muat Simulasi [DEMO]
          </button>
          <button
            type="button"
            disabled={demoBusy}
            onClick={async () => {
              setDemoBusy(true);
              try {
                await apiJson("/api/demo", { method: "DELETE" });
                setActiveEvaluationId(null);
                showToast("Seluruh data simulasi [DEMO] telah dibersihkan.", "green");
                await refreshWorkspace();
              } finally {
                setDemoBusy(false);
              }
            }}
            className="btn-danger btn-sm"
          >
            Hapus Data [DEMO]
          </button>
        </div>
      </section>
    </div>
  );
}

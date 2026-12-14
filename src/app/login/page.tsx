"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiJson } from "@/components/ui/Primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean>(true);

  useEffect(() => {
    setConfigured(isSupabaseConfigured());
    apiJson<{ supabaseConfigured: boolean; authenticated: boolean }>("/api/health")
      .then((h) => {
        setConfigured(h.supabaseConfigured);
        if (h.authenticated) router.push("/");
      })
      .catch(() => {});
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!configured) {
      setErrorMsg("Environment Supabase belum dikonfigurasi pada server.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push("/");
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              display_name: displayName.trim() || email.split("@")[0],
              role: "Team Leader Talent Analytics",
            },
          },
        });
        if (error) throw error;
        if (data.session) {
          router.push("/");
          router.refresh();
        } else {
          setInfoMsg(
            "Akun berhasil didaftarkan. Periksa email konfirmasi jika verifikasi email aktif di proyek Supabase Anda, lalu masuk."
          );
          setMode("signin");
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Autentikasi gagal.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="min-h-screen bg-canvas flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md panel p-6 sm:p-8 space-y-6">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-steel">
            AIESEC in UMM | Talent Management
          </p>
          <h1 className="font-display font-bold text-2xl text-ink-primary">
            Quarterly R&amp;R Management System
          </h1>
          <p className="text-sm text-ink-secondary">
            Masuk menggunakan akun evaluator Supabase untuk mengolah nilai, ranking, dan nominasi.
          </p>
        </div>

        {!configured ? (
          <div
            className="border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] rounded-md p-3 text-xs space-y-1"
            role="alert"
          >
            <p className="font-semibold">Supabase Belum Dikonfigurasi</p>
            <p>
              Isi variabel environment Supabase di .env.local atau Vercel Project Settings sesuai
              panduan pada .env.example dan README.md.
            </p>
          </div>
        ) : null}

        <div role="tablist" aria-label="Mode autentikasi" className="grid grid-cols-2 gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            onClick={() => setMode("signin")}
            className={`min-h-[42px] rounded-md text-sm font-semibold border ${
              mode === "signin"
                ? "bg-navy text-white border-navy"
                : "bg-white text-ink-primary border-border-subtle hover:bg-well"
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => setMode("signup")}
            className={`min-h-[42px] rounded-md text-sm font-semibold border ${
              mode === "signup"
                ? "bg-navy text-white border-navy"
                : "bg-white text-ink-primary border-border-subtle hover:bg-well"
            }`}
          >
            Daftar Evaluator
          </button>
        </div>

        {errorMsg ? (
          <div
            className="border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] rounded-md p-3 text-xs font-medium"
            role="alert"
          >
            {errorMsg}
          </div>
        ) : null}
        {infoMsg ? (
          <div
            className="border border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF] rounded-md p-3 text-xs font-medium"
            role="status"
          >
            {infoMsg}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" ? (
            <div>
              <label
                htmlFor="login-display"
                className="block text-xs font-semibold text-ink-secondary mb-1"
              >
                Nama Evaluator
              </label>
              <input
                id="login-display"
                type="text"
                className="input-control"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Nama TL Talent Analytics"
                required
              />
            </div>
          ) : null}
          <div>
            <label
              htmlFor="login-email"
              className="block text-xs font-semibold text-ink-secondary mb-1"
            >
              Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              className="input-control"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@aiesec.org"
              required
            />
          </div>
          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-ink-secondary mb-1"
            >
              Kata Sandi
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              minLength={6}
              className="input-control"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button type="submit" disabled={loading || !configured} className="btn-primary w-full">
            {loading
              ? "Memproses..."
              : mode === "signin"
                ? "Masuk ke Workspace"
                : "Buat Akun Evaluator"}
          </button>
        </form>
      </div>
    </main>
  );
}

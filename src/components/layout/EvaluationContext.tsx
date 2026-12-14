"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiJson } from "@/components/ui/Primitives";
import type { QuarterMonthSlot, QuarterlyCategoryMeta, SpecialRecognitionMeta } from "@/types/rnr";

export interface EvaluationSummary {
  id: string;
  title: string;
  term_year: number;
  quarter: string;
  period_label: string;
  status: string;
  current_step: number;
  is_demo: boolean;
  month_slots?: QuarterMonthSlot[];
}

export interface HealthPayload {
  status: string;
  supabaseConfigured: boolean;
  authenticated: boolean;
  organizationName: string;
  activeActor: string | null;
  categories: QuarterlyCategoryMeta[];
  specialRecognitions: SpecialRecognitionMeta[];
  pipelineSteps: Array<{ step: number; key: string; label: string }>;
}

interface ToastState {
  message: string;
  variant: "blue" | "green" | "amber" | "red";
}

interface EvaluationContextValue {
  health: HealthPayload | null;
  evaluations: EvaluationSummary[];
  activeEvaluationId: string | null;
  setActiveEvaluationId: (id: string | null) => void;
  refreshWorkspace: () => Promise<void>;
  loadingBootstrap: boolean;
  setupError: string | null;
  toast: ToastState | null;
  showToast: (message: string, variant?: ToastState["variant"]) => void;
  dismissToast: () => void;
  createModalOpen: boolean;
  setCreateModalOpen: (open: boolean) => void;
}

const EvaluationContext = createContext<EvaluationContextValue | null>(null);

export function EvaluationProvider({ children }: { children: React.ReactNode }) {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [evaluations, setEvaluations] = useState<EvaluationSummary[]>([]);
  const [activeEvaluationId, setActiveEvaluationId] = useState<string | null>(null);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const showToast = useCallback(
    (message: string, variant: ToastState["variant"] = "blue") => {
      setToast({ message, variant });
    },
    []
  );

  const dismissToast = useCallback(() => setToast(null), []);

  const refreshWorkspace = useCallback(async () => {
    setLoadingBootstrap(true);
    setSetupError(null);
    try {
      const h = await apiJson<HealthPayload>("/api/health");
      setHealth(h);
      if (!h.supabaseConfigured) {
        setSetupError(
          "Environment Supabase belum dikonfigurasi. Lengkapi .env.local (atau Environment Variables di Vercel) sesuai .env.example dan jalankan migrasi SQL."
        );
        setEvaluations([]);
        setActiveEvaluationId(null);
        return;
      }
      if (!h.authenticated) {
        setEvaluations([]);
        setActiveEvaluationId(null);
        return;
      }
      const evRes = await apiJson<{ evaluations: EvaluationSummary[] }>("/api/evaluations");
      const list = evRes.evaluations || [];
      setEvaluations(list);
      setActiveEvaluationId((prev) => {
        if (prev && list.some((e) => e.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : "Gagal memuat konfigurasi.");
    } finally {
      setLoadingBootstrap(false);
    }
  }, []);

  useEffect(() => {
    refreshWorkspace();
  }, [refreshWorkspace]);

  return (
    <EvaluationContext.Provider
      value={{
        health,
        evaluations,
        activeEvaluationId,
        setActiveEvaluationId,
        refreshWorkspace,
        loadingBootstrap,
        setupError,
        toast,
        showToast,
        dismissToast,
        createModalOpen,
        setCreateModalOpen,
      }}
    >
      {children}
    </EvaluationContext.Provider>
  );
}

export function useEvaluationContext() {
  const ctx = useContext(EvaluationContext);
  if (!ctx) {
    throw new Error("useEvaluationContext must be used inside EvaluationProvider");
  }
  return ctx;
}

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { EvaluationProvider } from "@/components/layout/EvaluationContext";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <EvaluationProvider>
      <AppShell>{children}</AppShell>
    </EvaluationProvider>
  );
}

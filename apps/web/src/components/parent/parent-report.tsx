"use client";

import { StudentAnalysisCard } from "@/components/ai/analysis-live";
import { useParent } from "./parent-shell";

/** Ota-ona → Hisobot: tanlangan farzandning AI tahlili (muloyim qism) */
export function ParentReportLive() {
  const { selected } = useParent();
  if (!selected) return null;
  return <StudentAnalysisCard key={selected.id} studentId={selected.id} canAnalyze={false} />;
}

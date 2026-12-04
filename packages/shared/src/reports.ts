import { z } from "zod";

export const REPORT_KINDS = ["kunlik", "haftalik", "oylik", "yillik"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const ReportGenerateSchema = z.object({
  kind: z.enum(REPORT_KINDS, { errorMap: () => ({ message: "Hisobot turi noto'g'ri" }) }),
});

/** Hisobot tuzilgach Telegramga yuboriladigan direktorlar soni (tasdiq oynasi uchun) */
export type ReportRecipients = { directors: number };

export type AnomalySeverity = "yuqori" | "orta" | "past";
export type Anomaly = { severity: AnomalySeverity; text: string };

export type ReportMetrics = {
  from: string;
  to: string;
  students: number;
  newStudents: number;
  attendance: { records: number; presentPct: number | null; absent: number };
  finance: { collected: number; salaries: number; debt: number; debtors: number };
  tests: { attempts: number; average: number | null };
  dorm: { notSlept: number };
  ai: { mentorMessages: number };
};

export type SchoolReport = {
  id: string;
  kind: ReportKind;
  period: string;
  createdAt: string;
  metrics: ReportMetrics;
  anomalies: Anomaly[];
  summary: string | null;
  sentTo: number;
};

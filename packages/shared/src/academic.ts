import { z } from "zod";
import { DateSchema } from "./schedule";

/** Zavuch/direktor: o'qituvchilar sifati va akademik holat (davr: standart oxirgi 30 kun) */
export const AcademicQuerySchema = z.object({
  from: DateSchema.optional(),
  to: DateSchema.optional(),
});

/** «E'tibor kerak» chegarasi: o'rtacha test bali shundan past */
export const AT_RISK_SCORE = 65;

export type TeacherQualityItem = {
  teacherId: string;
  fullName: string;
  subject: string | null;
  /** Direktor qo'ygan reyting (bo'lsa) */
  rating: number | null;
  /** Dars jadvalidagi haftalik darslar */
  lessonsPerWeek: number;
  /** Davrda o'tishi kerak bo'lgan darslar (o'quvchisi bor) va davomati belgilanganlari */
  dueLessons: number;
  markedLessons: number;
  markedPercent: number | null;
  /** O'qituvchi tuzgan nashr qilingan testlar, ularning topshirishlari va o'rtacha bali */
  tests: number;
  attempts: number;
  avgScore: number | null;
};

export type AcademicClassRow = {
  classId: string;
  className: string;
  students: number;
  /** Davrdagi test topshirishlar o'rtacha bali */
  avgScore: number | null;
  attempts: number;
  /** Davrdagi davomat foizi (keldi + kechikdi) */
  attendancePercent: number | null;
};

export type AtRiskStudent = {
  id: string;
  fullName: string;
  className: string | null;
  subjects: string[];
  avgScore: number;
  attempts: number;
};

export type AcademicOverview = {
  from: string;
  to: string;
  classes: AcademicClassRow[];
  atRisk: AtRiskStudent[];
};

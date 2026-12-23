import { prisma } from "../db";
import { currentMonth } from "../lib/scope";
import type { GeminiUsage } from "./gemini";

/**
 * AI sozlamalari — hammasi env orqali (kodda model nomi tanlanmaydi):
 * - Provayder: Google Gemini (GEMINI_API_KEY).
 * - AI_MODEL_MENTOR / AI_MODEL_REPORT / AI_MODEL_ANALYSIS — har vazifa uchun Gemini modeli;
 *   berilmasa AI_MODEL_DEFAULT; u ham bo'lmasa — FALLBACK_MODEL (faqat zaxira qiymat).
 * - AI_MONTHLY_BUDGET_USD — oylik xarajat chegarasi (bo'sh yoki 0 — chegara yo'q).
 * - AI_PRICE_INPUT_PER_MTOK / AI_PRICE_OUTPUT_PER_MTOK — narx (USD / 1M token), taxminiy hisob uchun.
 */
const FALLBACK_MODEL = "gemini-2.5-flash";

export type AiFeature = "mentor" | "analysis" | "report" | "test_pdf";
const ENV: Record<AiFeature, string> = {
  mentor: "AI_MODEL_MENTOR",
  analysis: "AI_MODEL_ANALYSIS",
  report: "AI_MODEL_REPORT",
  test_pdf: "AI_MODEL_TEST_PDF",
};

export function aiModel(feature: AiFeature): string {
  return process.env[ENV[feature]] || process.env.AI_MODEL_DEFAULT || FALLBACK_MODEL;
}

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v && Number.isFinite(n) && n >= 0 ? n : d;
};

/**
 * Narx (USD / 1M token): standart qiymatlar Gemini Flash uchun taxminiy (ehtiyotkor, biroz yuqori);
 * aniq narx env bilan beriladi. Keshlangan kirish tokenlari — kirish narxining 25%.
 */
export function aiPrices() {
  const input = num(process.env.AI_PRICE_INPUT_PER_MTOK, 0.5);
  return {
    input,
    output: num(process.env.AI_PRICE_OUTPUT_PER_MTOK, 3),
    cacheRead: input * 0.25,
  };
}

/** Oylik chegara (USD); null — chegara yo'q */
export function aiBudgetUsd(): number | null {
  const b = num(process.env.AI_MONTHLY_BUDGET_USD, 0);
  return b > 0 ? b : null;
}

/**
 * Chaqiruv xarajatini yozish (taxminiy, mikro-dollarda). cachedTokens — inputTokens ning bir qismi.
 * Qaytaradi: shu chaqiruv narxi (mikro-dollar).
 */
export async function recordUsage(
  feature: AiFeature,
  model: string,
  u: GeminiUsage,
): Promise<number> {
  const p = aiPrices();
  const cacheRead = Math.min(u.cachedTokens, u.inputTokens);
  const usd =
    ((u.inputTokens - cacheRead) * p.input + cacheRead * p.cacheRead + u.outputTokens * p.output) /
    1_000_000;
  const costMicroUsd = Math.round(usd * 1_000_000);
  await prisma.aiUsage.create({
    data: {
      month: currentMonth(),
      feature,
      model,
      inputTokens: u.inputTokens,
      outputTokens: u.outputTokens,
      cacheRead,
      cacheWrite: 0,
      costMicroUsd,
    },
  });
  return costMicroUsd;
}

/** Joriy oy xarajati (USD) */
export async function monthSpendUsd(month = currentMonth()) {
  const r = await prisma.aiUsage.aggregate({ where: { month }, _sum: { costMicroUsd: true } });
  return (r._sum.costMicroUsd ?? 0) / 1_000_000;
}

/** Oylik chegara tugaganmi */
export async function budgetExceeded() {
  const budget = aiBudgetUsd();
  return budget !== null && (await monthSpendUsd()) >= budget;
}

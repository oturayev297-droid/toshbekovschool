import { prisma } from "../db";
import { currentMonth } from "../lib/scope";

/**
 * AI sozlamalari — hammasi env orqali (kodda model nomi tanlanmaydi):
 * - AI_MODEL_MENTOR / AI_MODEL_REPORT / AI_MODEL_ANALYSIS — har vazifa uchun model;
 *   berilmasa AI_MODEL_DEFAULT; u ham bo'lmasa — FALLBACK_MODEL (faqat zaxira qiymat).
 * - AI_MONTHLY_BUDGET_USD — oylik xarajat chegarasi (bo'sh yoki 0 — chegara yo'q).
 * - AI_PRICE_INPUT_PER_MTOK / AI_PRICE_OUTPUT_PER_MTOK — narx (USD / 1M token), taxminiy hisob uchun.
 */
const FALLBACK_MODEL = "claude-sonnet-5-5";

export type AiFeature = "mentor" | "analysis" | "report";
const ENV: Record<AiFeature, string> = {
  mentor: "AI_MODEL_MENTOR",
  analysis: "AI_MODEL_ANALYSIS",
  report: "AI_MODEL_REPORT",
};

export function aiModel(feature: AiFeature): string {
  return process.env[ENV[feature]] || process.env.AI_MODEL_DEFAULT || FALLBACK_MODEL;
}

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v && Number.isFinite(n) && n >= 0 ? n : d;
};

/** Narx (USD / 1M token): standart qiymatlar Claude Sonnet 5.5 ga mos; env bilan almashtiriladi */
export function aiPrices() {
  const input = num(process.env.AI_PRICE_INPUT_PER_MTOK, 2);
  return {
    input,
    output: num(process.env.AI_PRICE_OUTPUT_PER_MTOK, 10),
    cacheRead: input * 0.05,
    cacheWrite: input * 1.25,
  };
}

/** Oylik chegara (USD); null — chegara yo'q */
export function aiBudgetUsd(): number | null {
  const b = num(process.env.AI_MONTHLY_BUDGET_USD, 0);
  return b > 0 ? b : null;
}

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

/** Chaqiruv xarajatini yozish (taxminiy, mikro-dollarda) */
export async function recordUsage(feature: AiFeature, model: string, u: Usage) {
  const p = aiPrices();
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const cacheWrite = u.cache_creation_input_tokens ?? 0;
  const usd =
    (u.input_tokens * p.input +
      u.output_tokens * p.output +
      cacheRead * p.cacheRead +
      cacheWrite * p.cacheWrite) /
    1_000_000;
  await prisma.aiUsage.create({
    data: {
      month: currentMonth(),
      feature,
      model,
      inputTokens: u.input_tokens,
      outputTokens: u.output_tokens,
      cacheRead,
      cacheWrite,
      costMicroUsd: Math.round(usd * 1_000_000),
    },
  });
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

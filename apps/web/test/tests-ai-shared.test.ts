import { AiDraftUpdateSchema, AiGenerateInputSchema, splitEvenly } from "@toshbekov/shared";
import { describe, expect, it } from "vitest";

describe("PDF → AI test: umumiy sxemalar", () => {
  it("savollarni mavzular orasida teng taqsimlaydi", () => {
    expect(splitEvenly(40, 3)).toEqual([14, 13, 13]);
    expect(splitEvenly(20, 4)).toEqual([5, 5, 5, 5]);
    expect(splitEvenly(5, 0)).toEqual([]);
    expect(splitEvenly(100, 7).reduce((s, n) => s + n, 0)).toBe(100);
  });

  it("savollar soni 1..100, kamida bitta mavzu", () => {
    expect(AiGenerateInputSchema.safeParse({ topics: ["A"], count: 60 }).success).toBe(true);
    expect(AiGenerateInputSchema.safeParse({ topics: ["A"], count: 101 }).success).toBe(false);
    expect(AiGenerateInputSchema.safeParse({ topics: [], count: 20 }).success).toBe(false);
  });

  it("qoralama tahriri: faqat single/multi, oddiy savol qoidalari", () => {
    const ok = { text: "$2+2$?", type: "single", options: ["3", "4"], answer: ["1"] };
    expect(AiDraftUpdateSchema.safeParse(ok).success).toBe(true);
    expect(AiDraftUpdateSchema.safeParse({ ...ok, type: "short" }).success).toBe(false);
    expect(AiDraftUpdateSchema.safeParse({ ...ok, answer: ["5"] }).success).toBe(false);
    expect(
      AiDraftUpdateSchema.safeParse({ ...ok, type: "single", answer: ["0", "1"] }).success,
    ).toBe(false);
  });
});

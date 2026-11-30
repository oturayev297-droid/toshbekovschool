import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resetSample } from "../prisma/seed/lib";
import { prisma } from "../src/db";
import { mkStudent, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

describe("seed:reset", () => {
  it("faqat namunaviy yozuvlarni o'chiradi, haqiqiy ma'lumot qoladi", async () => {
    await prisma.schoolClass.create({ data: { grade: 1, letter: "A", isSample: true } });
    await prisma.schoolClass.create({ data: { grade: 1, letter: "B" } });
    await prisma.subject.create({ data: { name: "Namuna fan", price: 1, isSample: true } });
    await prisma.subject.create({ data: { name: "Haqiqiy fan", price: 1 } });

    const counts = await resetSample(prisma);
    expect(counts.sinflar).toBe(1);
    expect(counts.fanlar).toBe(1);
    expect((await prisma.schoolClass.findMany()).map((c) => `${c.grade}-${c.letter}`)).toEqual([
      "1-B",
    ]);
    expect((await prisma.subject.findMany()).map((s) => s.name)).toEqual(["Haqiqiy fan"]);
  });

  it("haqiqiy o'quvchi namunaviy sinfda bo'lsa — hech narsa o'chmaydi (tranzaksiya)", async () => {
    const sampleClass = await prisma.schoolClass.create({
      data: { grade: 2, letter: "A", isSample: true },
    });
    const subs = await Promise.all(
      ["Namuna fan", "Namuna fan 2"].map((name) =>
        prisma.subject.create({ data: { name, price: 1, isSample: true } }),
      ),
    );
    await mkStudent(
      { fullName: "Haqiqiy o'quvchi", gender: "qiz", classId: sampleClass.id },
      subs.map((s) => s.id),
    );

    await expect(resetSample(prisma)).rejects.toThrow();
    expect(await prisma.schoolClass.count()).toBe(1);
    expect(await prisma.subject.count()).toBe(2);
  });
});

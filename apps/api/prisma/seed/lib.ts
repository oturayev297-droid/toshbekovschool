// Umumiy: faqat namunaviy (isSample = true) ma'lumotni o'chiradi.
// Haqiqiy ma'lumot qolmaydi-yu, namunaga bog'langan bo'lsa (masalan haqiqiy o'quvchi namunaviy
// sinfda) — o'chirish to'xtatiladi va tushunarli xabar chiqadi.
import type { PrismaClient } from "@prisma/client";

export async function resetSample(prisma: PrismaClient) {
  const s = { isSample: true };
  return prisma.$transaction(async (tx) => {
    const counts: Record<string, number> = {};
    const run = async (name: string, p: Promise<{ count: number }>) => {
      counts[name] = (await p).count;
    };
    await run("davomat", tx.attendance.deleteMany({ where: s }));
    await run("dars jadvali", tx.timetableEntry.deleteMany({ where: s }));
    await run("test natijalari", tx.testAttempt.deleteMany({ where: s }));
    await run("testlar", tx.test.deleteMany({ where: s }));
    await run("to'lovlar", tx.payment.deleteMany({ where: s }));
    await run("to'lov rejalari", tx.tuitionPlan.deleteMany({ where: s }));
    await run("oyliklar", tx.salary.deleteMany({ where: s }));
    await run("yotoqxona yozuvlari", tx.dormLog.deleteMany({ where: s }));
    await run("smenalar", tx.dormShift.deleteMany({ where: s }));
    await run("menyular", tx.mealMenu.deleteMany({ where: s }));
    await run("o'quvchilar", tx.student.deleteMany({ where: s }));
    await run("ota-onalar", tx.parent.deleteMany({ where: s }));
    await run("o'qituvchilar", tx.teacher.deleteMany({ where: s }));
    await run("xodimlar", tx.staff.deleteMany({ where: s }));
    await run("foydalanuvchilar", tx.user.deleteMany({ where: s }));
    await run("fanlar", tx.subject.deleteMany({ where: s }));
    await run("sinflar", tx.schoolClass.deleteMany({ where: s }));
    await run("o'quv xonalari", tx.room.deleteMany({ where: s }));
    await run("yotoqxona xonalari", tx.dormRoom.deleteMany({ where: s }));
    return counts;
  });
}

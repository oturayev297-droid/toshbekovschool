import type { Prisma } from "@prisma/client";
import { scheduleMorning } from "./notify";
import {
  addDays,
  type AttendanceStatus,
  LESSONS,
  tashkentTime,
  tashkentToday,
} from "@toshbekov/shared";

/**
 * Yotoqxona: smena kechqurun boshlanadi, shuning uchun D kuni ertalabgi 1-dars
 * (D − 1) kungi smena yozuviga tegishli ("darsga tushish" vaqti).
 */
export const shiftDateFor = (lessonDate: string) => addDays(lessonDate, -1);

/**
 * 1-dars davomatidan "darsga tushish" vaqtini yotoqxona yozuviga yozadi (faqat yotoqxonadagilar):
 * - keldi → 1-dars boshlanish vaqti; kechikdi → belgilangan vaqt (bugun bo'lsa), aks holda boshlanish;
 * - kelmadi / sababli → davomatdan olingan vaqt olib tashlanadi (qo'lda kiritilgan qoladi).
 * Davomat — asosiy manba: tarbiyachi qo'lda kiritgan vaqtni ham almashtiradi.
 */
export async function applyFirstLesson(
  tx: Prisma.TransactionClient,
  lessonDate: string,
  marks: { studentId: string; status: AttendanceStatus }[],
) {
  const dormIds = new Set(
    (
      await tx.student.findMany({
        where: { id: { in: marks.map((m) => m.studentId) }, dormRoomId: { not: null } },
        select: { id: true },
      })
    ).map((s) => s.id),
  );
  const date = new Date(`${shiftDateFor(lessonDate)}T00:00:00Z`);
  const start = LESSONS[0].start;
  const lateTime = lessonDate === tashkentToday() ? tashkentTime() : start;

  for (const m of marks) {
    if (!dormIds.has(m.studentId)) continue;
    const where = { studentId_date: { studentId: m.studentId, date } };
    if (m.status === "keldi" || m.status === "kechikdi") {
      const lesson = m.status === "keldi" ? start : lateTime;
      await tx.dormLog.upsert({
        where,
        create: { studentId: m.studentId, date, lesson, lessonSource: "davomat" },
        update: { lesson, lessonSource: "davomat" },
      });
    } else {
      await tx.dormLog.updateMany({
        where: { studentId: m.studentId, date, lessonSource: "davomat" },
        data: { lesson: null, lessonSource: null },
      });
    }
  }
  // Turgan va endi darsga tushgan o'quvchilar uchun ertalabgi birlashgan xabar
  const ready = await tx.dormLog.findMany({
    where: { date, studentId: { in: [...dormIds] }, wake: { not: null }, lesson: { not: null } },
    select: { id: true },
  });
  await scheduleMorning(
    tx,
    ready.map((r) => r.id),
  );
}

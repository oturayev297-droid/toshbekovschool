import type { FastifyRequest } from "fastify";
import type { Prisma } from "@prisma/client";
import { DAYS, type TimetableEntry } from "@toshbekov/shared";
import { prisma } from "../db";
import { accessOf, currentUserId } from "./auth";
import { AppError } from "./errors";

export const entryInclude = {
  class: { select: { grade: true, letter: true } },
  subject: { select: { name: true } },
  teacher: { select: { fullName: true } },
  room: { select: { name: true } },
} satisfies Prisma.TimetableEntryInclude;

type EntryRow = Prisma.TimetableEntryGetPayload<{ include: typeof entryInclude }>;

export const toEntry = (e: EntryRow): TimetableEntry => ({
  id: e.id,
  day: e.day,
  lesson: e.lesson,
  classId: e.classId,
  className: `${e.class.grade}-${e.class.letter}`,
  subjectId: e.subjectId,
  subject: e.subject.name,
  teacherId: e.teacherId,
  teacher: e.teacher.fullName,
  roomId: e.roomId,
  room: e.room.name,
});

export const slotLabel = (day: number, lesson: number) => `${DAYS[day].name} ${lesson}-dars`;

/** Joriy o'qituvchi (foydalanuvchiga bog'langan) — yo'q bo'lsa null */
export async function currentTeacher(req: FastifyRequest) {
  const userId = await currentUserId(req);
  if (!userId) return null;
  return prisma.teacher.findUnique({ where: { userId } });
}

/** Joriy o'quvchi (foydalanuvchiga bog'langan) fanlari bilan */
export async function currentStudent(req: FastifyRequest) {
  const userId = await currentUserId(req);
  if (!userId) return null;
  return prisma.student.findUnique({
    where: { userId },
    include: { subjects: { select: { subjectId: true } } },
  });
}

/**
 * Rol bo'yicha jadval doirasi (schedule huquqi):
 * full/view → hamma; o'qituvchi → o'z darslari; o'quvchi → o'z sinfi va o'z 2 ta fani.
 */
export async function timetableScope(
  req: FastifyRequest,
): Promise<Prisma.TimetableEntryWhereInput | null> {
  if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
  const access = accessOf(req, "schedule");
  if (access === "none") throw new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
  if (access === "full" || access === "view") return null;
  const nothing = { id: { in: [] } };
  if (req.role === "oqituvchi") {
    const t = await currentTeacher(req);
    return t ? { teacherId: t.id } : nothing;
  }
  if (req.role === "oquvchi") {
    const s = await currentStudent(req);
    if (!s?.classId) return nothing;
    return { classId: s.classId, subjectId: { in: s.subjects.map((x) => x.subjectId) } };
  }
  return nothing;
}

import type { FastifyRequest } from "fastify";
import type { Prisma } from "@prisma/client";
import type { Resource } from "@toshbekov/shared";
import { prisma } from "../db";
import { accessOf, currentUserId } from "./auth";
import { AppError, notFound } from "./errors";

/**
 * Rol bo'yicha o'quvchilar doirasi (RBAC "own"):
 * - full / view → hamma o'quvchi;
 * - ota-ona → faqat o'z farzandlari;
 * - o'quvchi → faqat o'zi;
 * - o'qituvchi → o'z fanini o'qiydigan va dars jadvalida uning sinflaridagi o'quvchilar;
 * - tarbiyachi → yotoqxonada yashovchi o'quvchilar.
 * Qaytadi: Prisma `where` sharti (null — cheklovsiz). "none" → 403.
 */
export async function studentScope(
  req: FastifyRequest,
  resource: Resource,
): Promise<Prisma.StudentWhereInput | null> {
  const access = accessOf(req, resource);
  if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
  if (access === "none") throw new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
  if (access === "full" || access === "view") return null;
  // "Own" rollar (ota-ona, o'quvchi, o'qituvchi, tarbiyachi) faqat tasdiqlangan o'quvchilarni ko'radi
  const active: Prisma.StudentWhereInput = { status: "faol" };

  const userId = await currentUserId(req);
  const nothing: Prisma.StudentWhereInput = { id: { in: [] } };
  if (!userId) return nothing;

  switch (req.role) {
    case "otaona":
      return { ...active, parents: { some: { parent: { userId } } } };
    case "oquvchi":
      return { ...active, userId };
    case "oqituvchi": {
      const teacher = await prisma.teacher.findUnique({
        where: { userId },
        select: { id: true, subjectId: true, timetable: { select: { classId: true } } },
      });
      if (!teacher?.subjectId) return nothing;
      return {
        ...active,
        classId: { in: [...new Set(teacher.timetable.map((t) => t.classId))] },
        subjects: { some: { subjectId: teacher.subjectId } },
      };
    }
    case "tarbiyachi":
      return { ...active, dormRoomId: { not: null } };
    default:
      return nothing;
  }
}

/**
 * Bitta o'quvchiga kirish: doiradan tashqarida bo'lsa 404 (begona farzand borligi ham oshkor
 * qilinmaydi). Qaytadi: o'quvchi id (mavjudligi tekshirilgan).
 */
export async function assertStudentAccess(req: FastifyRequest, resource: Resource, id: string) {
  const scope = await studentScope(req, resource);
  // Tasdiqlanmagan o'quvchi: faqat direktor va zavuch ko'radi (ko'rib chiqish uchun)
  const reviewer = req.role === "direktor" || req.role === "zavuch";
  const where: Prisma.StudentWhereInput = { id, ...(reviewer ? {} : { status: "faol" }) };
  const found = await prisma.student.findFirst({
    where: scope ? { AND: [where, scope] } : where,
    select: { id: true },
  });
  if (!found) throw notFound("O'quvchi");
  return found.id;
}

/** Toshkent vaqti bo'yicha joriy oy: "2026-11" */
export function currentMonth(now = new Date()) {
  const t = new Date(now.getTime() + 5 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
}

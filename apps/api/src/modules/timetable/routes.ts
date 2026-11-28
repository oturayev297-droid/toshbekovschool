import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import {
  type ListResponse,
  type TimetableEntry,
  type TimetableEntryInput,
  TimetableEntryInputSchema,
  TimetableEntryUpdateSchema,
  type TimetableLookups,
  TimetableQuerySchema,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { requireFull } from "../../lib/auth";
import { AppError, conflict, notFound } from "../../lib/errors";
import { entryInclude, slotLabel, timetableScope, toEntry } from "../../lib/timetable";

const IdParams = z.object({ id: z.string().uuid("Dars topilmadi") });

/**
 * To'qnashuv: bir vaqtda (kun + dars) bir sinf, bir o'qituvchi yoki bir xona ikki darsda bo'lmaydi.
 * Xabar qaysi dars bilan to'qnashganini aytadi; details.conflictId — o'sha dars.
 */
async function assertNoClash(data: TimetableEntryInput, selfId?: string) {
  const clash = await prisma.timetableEntry.findFirst({
    where: {
      day: data.day,
      lesson: data.lesson,
      id: selfId ? { not: selfId } : undefined,
      OR: [{ classId: data.classId }, { teacherId: data.teacherId }, { roomId: data.roomId }],
    },
    include: entryInclude,
  });
  if (!clash) return;
  const e = toEntry(clash);
  const at = slotLabel(e.day, e.lesson);
  const [kind, message] =
    clash.classId === data.classId
      ? ["class", `${e.className} sinfida ${at} band: ${e.subject} (${e.teacher}, ${e.room})`]
      : clash.teacherId === data.teacherId
        ? [
            "teacher",
            `${e.teacher} ${at}da ${e.className} sinfida dars o'tadi (${e.subject}, ${e.room})`,
          ]
        : ["room", `${e.room} xonasi ${at}da band: ${e.className}, ${e.subject} (${e.teacher})`];
  throw new AppError("CONFLICT", message, { conflict: kind, conflictId: e.id });
}

/** Bog'langan yozuvlar mavjud va mos (o'qituvchi shu fanni o'qitadi) */
async function assertRefs(data: TimetableEntryInput) {
  const [cls, subject, teacher, room] = await Promise.all([
    prisma.schoolClass.findUnique({ where: { id: data.classId } }),
    prisma.subject.findUnique({ where: { id: data.subjectId } }),
    prisma.teacher.findUnique({ where: { id: data.teacherId } }),
    prisma.room.findUnique({ where: { id: data.roomId } }),
  ]);
  const details: Record<string, string> = {};
  if (!cls) details.classId = "Sinf topilmadi";
  if (!subject) details.subjectId = "Fan topilmadi";
  if (!teacher) details.teacherId = "O'qituvchi topilmadi";
  if (!room) details.roomId = "Xona topilmadi";
  if (teacher?.subjectId && subject && teacher.subjectId !== subject.id)
    details.teacherId = `${teacher.fullName} «${subject.name}» fanini o'qitmaydi`;
  if (Object.keys(details).length)
    throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", details);
}

/** Parallel so'rov: DB unikal cheklovi (sinf/o'qituvchi/xona + kun + dars) ushlaydi */
const clashFromDb = (e: unknown) => {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
    return conflict("Bu vaqtda sinf, o'qituvchi yoki xona band");
  return e;
};

export async function timetableRoutes(app: FastifyInstance) {
  const write = { preHandler: requireFull("schedule") };

  // Sinf, o'qituvchi yoki xona bo'yicha ko'rinish (rol doirasi bilan)
  app.get("/", async (req): Promise<ListResponse<TimetableEntry>> => {
    const q = TimetableQuerySchema.parse(req.query);
    const scope = await timetableScope(req);
    const rows = await prisma.timetableEntry.findMany({
      where: {
        AND: [
          scope ?? {},
          q.classId ? { classId: q.classId } : {},
          q.teacherId ? { teacherId: q.teacherId } : {},
          q.roomId ? { roomId: q.roomId } : {},
        ],
      },
      include: entryInclude,
      orderBy: [{ day: "asc" }, { lesson: "asc" }],
    });
    return { items: rows.map(toEntry) };
  });

  app.get("/lookups", write, async (): Promise<TimetableLookups> => {
    const [classes, subjects, teachers, rooms] = await Promise.all([
      prisma.schoolClass.findMany({ orderBy: [{ grade: "asc" }, { letter: "asc" }] }),
      prisma.subject.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
      prisma.teacher.findMany({ orderBy: { fullName: "asc" } }),
      prisma.room.findMany({ orderBy: { name: "asc" } }),
    ]);
    return {
      classes: classes.map((c) => ({ id: c.id, name: `${c.grade}-${c.letter}` })),
      subjects: subjects.map((s) => ({ id: s.id, name: s.name })),
      teachers: teachers.map((t) => ({ id: t.id, name: t.fullName, subjectId: t.subjectId })),
      rooms: rooms.map((r) => ({ id: r.id, name: r.name })),
    };
  });

  app.post("/", write, async (req, reply): Promise<TimetableEntry> => {
    const data = TimetableEntryInputSchema.parse(req.body);
    await assertRefs(data);
    await assertNoClash(data);
    const created = await prisma.timetableEntry
      .create({ data, include: entryInclude })
      .catch((e) => {
        throw clashFromDb(e);
      });
    reply.code(201);
    return toEntry(created);
  });

  app.patch("/:id", write, async (req): Promise<TimetableEntry> => {
    const { id } = IdParams.parse(req.params);
    const patch = TimetableEntryUpdateSchema.parse(req.body);
    const current = await prisma.timetableEntry.findUnique({ where: { id } });
    if (!current) throw notFound("Dars");
    const data: TimetableEntryInput = {
      day: patch.day ?? current.day,
      lesson: patch.lesson ?? current.lesson,
      classId: patch.classId ?? current.classId,
      subjectId: patch.subjectId ?? current.subjectId,
      teacherId: patch.teacherId ?? current.teacherId,
      roomId: patch.roomId ?? current.roomId,
    };
    await assertRefs(data);
    await assertNoClash(data, id);
    const updated = await prisma.timetableEntry
      .update({ where: { id }, data, include: entryInclude })
      .catch((e) => {
        throw clashFromDb(e);
      });
    return toEntry(updated);
  });

  /** O'chirish: shu darsning davomat yozuvlari ham o'chadi (Cascade) — UI ogohlantiradi */
  app.delete("/:id", write, async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const r = await prisma.timetableEntry.deleteMany({ where: { id } });
    if (r.count === 0) throw notFound("Dars");
    reply.code(204);
  });
}

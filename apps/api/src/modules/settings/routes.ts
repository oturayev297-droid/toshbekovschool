import type { FastifyInstance } from "fastify";
import {
  type Classroom,
  ClassroomInputSchema,
  type DormRoom,
  DormRoomInputSchema,
  DormRoomUpdateSchema,
  type DormSettings,
  DormSettingsSchema,
  type ListResponse,
  type SchoolClass,
  SchoolClassInputSchema,
  type Subject,
  SubjectInputSchema,
  SubjectUpdateSchema,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { requirePermission } from "../../lib/auth";
import { conflict, notFound } from "../../lib/errors";

const IdParams = z.object({ id: z.string().min(1) });

/** Smena sozlamalari standart qiymatlari (DB'da hali saqlanmagan bo'lsa) */
export const DORM_DEFAULTS: DormSettings = {
  shiftStart: "22:00",
  shiftEnd: "07:00",
  undoSeconds: 5,
};

const toClass = (c: {
  id: string;
  grade: number;
  letter: string;
  _count: { students: number };
}): SchoolClass => ({
  id: c.id,
  grade: c.grade,
  letter: c.letter,
  name: `${c.grade}-${c.letter}`,
  studentCount: c._count.students,
});

const toSubject = (s: {
  id: string;
  name: string;
  price: number;
  group: "asosiy" | "boshlangich";
  active: boolean;
  _count: { studentSubjects: number };
}): Subject => ({
  id: s.id,
  name: s.name,
  price: s.price,
  group: s.group,
  active: s.active,
  studentCount: s._count.studentSubjects,
});

const toRoom = (r: {
  id: string;
  number: string;
  group: "qiz" | "ogil";
  floor: number;
  capacity: number;
  _count: { students: number };
}): DormRoom => ({
  id: r.id,
  number: r.number,
  group: r.group,
  floor: r.floor,
  capacity: r.capacity,
  occupied: r._count.students,
});

export async function settingsRoutes(app: FastifyInstance) {
  const read = { preHandler: requirePermission("settings", "read") };
  const write = { preHandler: requirePermission("settings", "write") };

  // --- Sinflar ---

  app.get("/classes", read, async (): Promise<ListResponse<SchoolClass>> => {
    const rows = await prisma.schoolClass.findMany({
      orderBy: [{ grade: "asc" }, { letter: "asc" }],
      include: { _count: { select: { students: true } } },
    });
    return { items: rows.map(toClass) };
  });

  app.post("/classes", write, async (req, reply) => {
    const data = SchoolClassInputSchema.parse(req.body);
    const exists = await prisma.schoolClass.findUnique({ where: { grade_letter: data } });
    if (exists) throw conflict(`${data.grade}-${data.letter} sinfi allaqachon bor`);
    const row = await prisma.schoolClass.create({
      data,
      include: { _count: { select: { students: true } } },
    });
    return reply.code(201).send(toClass(row));
  });

  app.patch("/classes/:id", write, async (req) => {
    const { id } = IdParams.parse(req.params);
    const data = SchoolClassInputSchema.partial().parse(req.body);
    const current = await prisma.schoolClass.findUnique({ where: { id } });
    if (!current) throw notFound("Sinf");
    const next = { grade: data.grade ?? current.grade, letter: data.letter ?? current.letter };
    const clash = await prisma.schoolClass.findUnique({ where: { grade_letter: next } });
    if (clash && clash.id !== id)
      throw conflict(`${next.grade}-${next.letter} sinfi allaqachon bor`);
    const row = await prisma.schoolClass.update({
      where: { id },
      data: next,
      include: { _count: { select: { students: true } } },
    });
    return toClass(row);
  });

  app.delete("/classes/:id", write, async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const row = await prisma.schoolClass.findUnique({
      where: { id },
      include: { _count: { select: { students: true, timetable: true } } },
    });
    if (!row) throw notFound("Sinf");
    if (row._count.students)
      throw conflict(
        `${row.grade}-${row.letter} sinfida ${row._count.students} ta o'quvchi bor — avval ularni boshqa sinfga o'tkazing`,
      );
    if (row._count.timetable)
      throw conflict(
        `${row.grade}-${row.letter} sinfi dars jadvalida bor — avval darslarni olib tashlang`,
      );
    await prisma.schoolClass.delete({ where: { id } });
    return reply.code(204).send();
  });

  // --- Fanlar va narxlar ---

  const subjectInclude = { _count: { select: { studentSubjects: true } } } as const;

  app.get("/subjects", read, async (): Promise<ListResponse<Subject>> => {
    const rows = await prisma.subject.findMany({
      orderBy: [{ group: "asc" }, { name: "asc" }],
      include: subjectInclude,
    });
    return { items: rows.map(toSubject) };
  });

  app.post("/subjects", write, async (req, reply) => {
    const data = SubjectInputSchema.parse(req.body);
    const exists = await prisma.subject.findFirst({
      where: { name: { equals: data.name, mode: "insensitive" } },
    });
    if (exists) throw conflict(`«${data.name}» fani allaqachon bor`);
    const row = await prisma.subject.create({ data, include: subjectInclude });
    return reply.code(201).send(toSubject(row));
  });

  app.patch("/subjects/:id", write, async (req) => {
    const { id } = IdParams.parse(req.params);
    const data = SubjectUpdateSchema.parse(req.body);
    if (!(await prisma.subject.findUnique({ where: { id } }))) throw notFound("Fan");
    if (data.name) {
      const clash = await prisma.subject.findFirst({
        where: { name: { equals: data.name, mode: "insensitive" }, NOT: { id } },
      });
      if (clash) throw conflict(`«${data.name}» fani allaqachon bor`);
    }
    const row = await prisma.subject.update({ where: { id }, data, include: subjectInclude });
    return toSubject(row);
  });

  app.delete("/subjects/:id", write, async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const row = await prisma.subject.findUnique({
      where: { id },
      include: {
        _count: { select: { studentSubjects: true, teachers: true, timetable: true, tests: true } },
      },
    });
    if (!row) throw notFound("Fan");
    const c = row._count;
    if (c.studentSubjects)
      throw conflict(
        `«${row.name}» fanini ${c.studentSubjects} ta o'quvchi tanlagan — o'chirish o'rniga nofaol qiling`,
      );
    if (c.teachers || c.timetable || c.tests)
      throw conflict(
        `«${row.name}» faniga o'qituvchi, dars jadvali yoki testlar bog'langan — o'chirish o'rniga nofaol qiling`,
      );
    await prisma.subject.delete({ where: { id } });
    return reply.code(204).send();
  });

  // --- O'quv xonalari (dars jadvali shu xonalardan tanlaydi) ---

  const classroomInclude = { _count: { select: { timetable: true } } } as const;
  const toClassroom = (r: {
    id: string;
    name: string;
    _count: { timetable: number };
  }): Classroom => ({ id: r.id, name: r.name, lessonCount: r._count.timetable });

  app.get("/classrooms", read, async (): Promise<ListResponse<Classroom>> => {
    const rows = await prisma.room.findMany({
      orderBy: { name: "asc" },
      include: classroomInclude,
    });
    return { items: rows.map(toClassroom) };
  });

  app.post("/classrooms", write, async (req, reply) => {
    const data = ClassroomInputSchema.parse(req.body);
    const exists = await prisma.room.findFirst({
      where: { name: { equals: data.name, mode: "insensitive" } },
    });
    if (exists) throw conflict(`«${exists.name}» xonasi allaqachon bor`);
    const row = await prisma.room.create({ data, include: classroomInclude });
    await audit(req, "classroom.create", "room", row.id, { name: row.name });
    return reply.code(201).send(toClassroom(row));
  });

  app.delete("/classrooms/:id", write, async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const row = await prisma.room.findUnique({ where: { id }, include: classroomInclude });
    if (!row) throw notFound("Xona");
    if (row._count.timetable)
      throw conflict(
        `«${row.name}» xonasida jadvalda ${row._count.timetable} ta dars bor — avval darslarni boshqa xonaga o'tkazing`,
      );
    await prisma.room.delete({ where: { id } });
    await audit(req, "classroom.delete", "room", id, { name: row.name });
    return reply.code(204).send();
  });

  // --- Yotoqxona xonalari ---

  const roomInclude = { _count: { select: { students: true } } } as const;
  const floorOf = (n: string) => Number(n[0]);

  app.get("/dorm-rooms", read, async (): Promise<ListResponse<DormRoom>> => {
    const rows = await prisma.dormRoom.findMany({
      orderBy: [{ group: "asc" }, { number: "asc" }],
      include: roomInclude,
    });
    return { items: rows.map(toRoom) };
  });

  app.post("/dorm-rooms", write, async (req, reply) => {
    const data = DormRoomInputSchema.parse(req.body);
    if (await prisma.dormRoom.findUnique({ where: { number: data.number } }))
      throw conflict(`${data.number}-xona allaqachon bor`);
    const row = await prisma.dormRoom.create({
      data: { ...data, floor: floorOf(data.number) },
      include: roomInclude,
    });
    return reply.code(201).send(toRoom(row));
  });

  app.patch("/dorm-rooms/:id", write, async (req) => {
    const { id } = IdParams.parse(req.params);
    const data = DormRoomUpdateSchema.parse(req.body);
    const current = await prisma.dormRoom.findUnique({ where: { id }, include: roomInclude });
    if (!current) throw notFound("Xona");
    if (data.number && data.number !== current.number) {
      if (await prisma.dormRoom.findUnique({ where: { number: data.number } }))
        throw conflict(`${data.number}-xona allaqachon bor`);
    }
    if (data.capacity !== undefined && data.capacity < current._count.students)
      throw conflict(
        `Xonada ${current._count.students} kishi yashaydi — sig'im undan kam bo'lishi mumkin emas`,
      );
    if (data.group && data.group !== current.group && current._count.students)
      throw conflict("Xonada o'quvchilar yashaydi — guruhini o'zgartirib bo'lmaydi");
    const row = await prisma.dormRoom.update({
      where: { id },
      data: { ...data, ...(data.number ? { floor: floorOf(data.number) } : {}) },
      include: roomInclude,
    });
    return toRoom(row);
  });

  app.delete("/dorm-rooms/:id", write, async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const row = await prisma.dormRoom.findUnique({ where: { id }, include: roomInclude });
    if (!row) throw notFound("Xona");
    if (row._count.students)
      throw conflict(
        `${row.number}-xonada ${row._count.students} ta o'quvchi yashaydi — avval ularni boshqa xonaga o'tkazing`,
      );
    await prisma.dormRoom.delete({ where: { id } });
    return reply.code(204).send();
  });

  // --- Smena vaqti va bekor qilish oynasi ---

  app.get("/dorm", read, async (): Promise<DormSettings> => {
    const row = await prisma.schoolSetting.findUnique({ where: { key: "dorm" } });
    const parsed = DormSettingsSchema.safeParse(row?.value);
    return parsed.success ? parsed.data : DORM_DEFAULTS;
  });

  app.put("/dorm", write, async (req): Promise<DormSettings> => {
    const data = DormSettingsSchema.parse(req.body);
    await prisma.schoolSetting.upsert({
      where: { key: "dorm" },
      create: { key: "dorm", value: data },
      update: { value: data },
    });
    return data;
  });
}

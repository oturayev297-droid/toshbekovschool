import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import {
  addDays,
  DormBoardQuerySchema,
  type DormBoard,
  type DormBoardStudent,
  DormMarkSchema,
  DormShiftInputSchema,
  type DormShiftItem,
  DormUndoSchema,
  type MessageLogItem,
  tashkentTime,
  tashkentToday,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { requireFull, requireRole } from "../../lib/auth";
import { AppError, conflict, notFound } from "../../lib/errors";
import { cancelPending, dormSettings, NOT_LINKED, scheduleMorning } from "../../lib/notify";

const IdParams = z.object({ id: z.string().uuid("Yozuv topilmadi") });
const DateQuery = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

/**
 * Joriy smena sanasi: smena kechqurun boshlanadi (masalan 22:00–07:00) — ertalab tugashidan oldin
 * hali kechagi smena davom etadi.
 */
export function currentShiftDate(shiftEnd: string, now = new Date()) {
  const today = tashkentToday(now);
  return tashkentTime(now) < shiftEnd ? addDays(today, -1) : today;
}

const asDate = (d: string) => new Date(`${d}T00:00:00Z`);

/**
 * Yotoqxona (7-bosqich): tarbiyachi belgilari, ertalabgi birlashgan xabar, xabar jurnali, smenalar.
 * Yozish — "dorm" bo'limiga to'liq huquqli rollar (direktor, tarbiyachi).
 */
export async function dormRoutes(app: FastifyInstance) {
  const full = { preHandler: requireFull("dorm") };

  app.get("/board", full, async (req): Promise<DormBoard> => {
    const q = DormBoardQuerySchema.parse(req.query);
    const settings = await dormSettings();
    const date = q.date ?? currentShiftDate(settings.shiftEnd);
    const now = tashkentTime();
    const live =
      settings.shiftStart > settings.shiftEnd
        ? now >= settings.shiftStart || now < settings.shiftEnd
        : now >= settings.shiftStart && now < settings.shiftEnd;
    const [students, shifts] = await Promise.all([
      prisma.student.findMany({
        where: {
          status: "faol",
          archivedAt: null,
          dormRoomId: { not: null },
          ...(q.group ? { dormRoom: { group: q.group } } : {}),
        },
        orderBy: [{ dormRoom: { number: "asc" } }, { fullName: "asc" }],
        include: {
          class: true,
          dormRoom: true,
          dormLogs: { where: { date: asDate(date) } },
          parents: { include: { parent: { select: { telegramChatId: true } } } },
        },
      }),
      prisma.dormShift.findMany({ where: { date: asDate(date) } }),
    ]);
    const logIds = students.flatMap((s) => s.dormLogs.map((l) => l.id));
    const messages = logIds.length
      ? await prisma.notificationLog.findMany({
          where: { kind: "dorm", refId: { in: logIds } },
          orderBy: { createdAt: "desc" },
        })
      : [];
    const items: DormBoardStudent[] = students.map((s) => {
      const log = s.dormLogs[0];
      const msg = log ? messages.find((m) => m.refId === log.id) : undefined;
      return {
        id: s.id,
        fullName: s.fullName,
        className: s.class ? `${s.class.grade}-${s.class.letter}` : null,
        room: s.dormRoom!.number,
        group: s.dormRoom!.group,
        status: log?.status ?? "belgilanmagan",
        sleep: log?.sleep ?? null,
        wake: log?.wake ?? null,
        lesson: log?.lesson ?? null,
        lessonSource: (log?.lessonSource as "davomat" | "qolda" | null) ?? null,
        message: msg
          ? { id: msg.id, status: msg.status, sendAfter: msg.sendAfter?.toISOString() ?? null }
          : null,
        parentsLinked: s.parents.filter((p) => p.parent.telegramChatId).length,
      };
    });
    return {
      date,
      live,
      settings,
      shift: shifts.map((x) => ({
        group: x.group,
        dutyName: x.dutyName,
        assistantName: x.assistantName,
      })),
      students: items,
      totals: {
        total: items.length,
        slept: items.filter((x) => x.status === "uxladi").length,
        notSlept: items.filter((x) => x.status === "uxlamadi").length,
        woke: items.filter((x) => x.wake).length,
        atLesson: items.filter((x) => x.lesson).length,
      },
    };
  });

  /** Belgi qo'yish: turdi/darsga bo'lsa va ikkala vaqt ma'lum — ertalabgi xabar navbatga */
  app.post("/mark", full, async (req) => {
    const data = DormMarkSchema.parse(req.body);
    const settings = await dormSettings();
    const date = asDate(currentShiftDate(settings.shiftEnd));
    const student = await prisma.student.findFirst({
      where: { id: data.studentId, status: "faol", archivedAt: null, dormRoomId: { not: null } },
      select: { id: true, fullName: true },
    });
    if (!student) throw notFound("Yotoqxonadagi o'quvchi");
    const time = data.time ?? tashkentTime();
    const where = { studentId_date: { studentId: student.id, date } };
    const existing = await prisma.dormLog.findUnique({ where });
    if (data.action === "darsga" && existing?.lessonSource === "davomat")
      throw conflict("Darsga tushish vaqti 1-dars davomatidan olingan — qo'lda o'zgartirilmaydi");

    const patch: Omit<Prisma.DormLogUncheckedCreateInput, "studentId" | "date"> =
      data.action === "uxladi"
        ? { status: "uxladi", sleep: time, reason: null, reasonNote: null }
        : data.action === "uxlamadi"
          ? { status: "uxlamadi", sleep: null, reason: data.reason, reasonNote: data.reasonNote }
          : data.action === "turdi"
            ? { wake: time, cancelledAt: null }
            : { lesson: time, lessonSource: "qolda", cancelledAt: null };

    const result = await prisma.$transaction(async (tx) => {
      const log = await tx.dormLog.upsert({
        where,
        create: { ...patch, studentId: student.id, date },
        update: patch,
      });
      const morning =
        data.action === "turdi" || data.action === "darsga"
          ? await scheduleMorning(tx, [log.id])
          : { queued: 0, notLinked: 0 };
      return { log, ...morning };
    });
    // undoUntil — faqat haqiqatan ketadigan (Telegramga ulangan ota-onaga) xabar bo'lsa
    return {
      studentId: student.id,
      action: data.action,
      time,
      queued: result.queued,
      notLinked: result.notLinked,
      undoUntil:
        result.queued > 0 ? new Date(Date.now() + settings.undoSeconds * 1000).toISOString() : null,
    };
  });

  /** Belgini bekor qilish: xabar hali yuborilmagan bo'lsa — xabar ham bekor qilinadi */
  app.post("/undo", full, async (req) => {
    const data = DormUndoSchema.parse(req.body);
    const settings = await dormSettings();
    const date = asDate(currentShiftDate(settings.shiftEnd));
    const log = await prisma.dormLog.findUnique({
      where: { studentId_date: { studentId: data.studentId, date } },
    });
    if (!log) throw notFound("Belgi");
    await prisma.$transaction(async (tx) => {
      if (data.action === "turdi" || data.action === "darsga") {
        if (!(await cancelPending(tx, log.id)))
          throw conflict("Xabar allaqachon yuborilgan — belgini bekor qilib bo'lmaydi");
        if (data.action === "darsga" && log.lessonSource === "davomat")
          throw conflict("Darsga tushish vaqti davomatdan olingan");
        await tx.dormLog.update({
          where: { id: log.id },
          data:
            data.action === "turdi"
              ? { wake: null, cancelledAt: new Date() }
              : { lesson: null, lessonSource: null, cancelledAt: new Date() },
        });
      } else {
        await tx.dormLog.update({
          where: { id: log.id },
          data: { status: "belgilanmagan", sleep: null, reason: null, reasonNote: null },
        });
      }
    });
    return { ok: true };
  });

  // --- Xabar jurnali ---
  app.get("/messages", full, async (req): Promise<{ items: MessageLogItem[] }> => {
    const { date } = DateQuery.parse(req.query);
    const day = date ?? tashkentToday();
    const from = new Date(`${day}T00:00:00+05:00`);
    const to = new Date(from.getTime() + 24 * 3600 * 1000);
    const rows = await prisma.notificationLog.findMany({
      where: { createdAt: { gte: from, lt: to } },
      orderBy: { createdAt: "desc" },
      take: 300,
    });
    return {
      items: rows.map((r) => {
        const p = (r.payload ?? {}) as Record<string, string>;
        return {
          id: r.id,
          kind: r.kind,
          studentName: p.studentName ?? null,
          parentName: p.parentName ?? null,
          text: p.text ?? "",
          status: r.status,
          attempts: r.attempts,
          error: r.error,
          sendAfter: r.sendAfter?.toISOString() ?? null,
          sentAt: r.sentAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    };
  });

  /** Qayta urinish: xato bo'lgan xabar (ota-ona endi ulangan bo'lsa — yangi chat id bilan) */
  app.post("/messages/:id/retry", full, async (req) => {
    const { id } = IdParams.parse(req.params);
    const m = await prisma.notificationLog.findUnique({ where: { id } });
    if (!m) throw notFound("Xabar");
    if (m.status !== "xato") throw conflict("Faqat yetkazilmagan xabarni qayta yuborish mumkin");
    const parentId = (m.payload as Record<string, string> | null)?.parentId;
    const parent = parentId ? await prisma.parent.findUnique({ where: { id: parentId } }) : null;
    if (!parent?.telegramChatId)
      throw new AppError("CONFLICT", `${NOT_LINKED}: ota-ona avval botga ulanishi kerak`);
    await prisma.notificationLog.update({
      where: { id },
      data: {
        recipient: parent.telegramChatId,
        status: "navbatda",
        sendAfter: new Date(),
        error: null,
      },
    });
    return { id };
  });

  // --- Smenalar (direktor tuzadi; tarbiyachi ko'radi) ---
  app.get("/shifts", full, async (req): Promise<{ from: string; items: DormShiftItem[] }> => {
    const { from } = DateQuery.parse(req.query);
    const start = from ?? tashkentToday();
    const rows = await prisma.dormShift.findMany({
      where: { date: { gte: asDate(start), lt: asDate(addDays(start, 7)) } },
      orderBy: [{ date: "asc" }, { group: "asc" }],
    });
    return {
      from: start,
      items: rows.map((r) => ({
        id: r.id,
        date: r.date.toISOString().slice(0, 10),
        group: r.group,
        dutyName: r.dutyName,
        assistantName: r.assistantName,
      })),
    };
  });

  app.put("/shifts", { preHandler: requireRole("direktor") }, async (req) => {
    const data = DormShiftInputSchema.parse(req.body);
    const row = await prisma.dormShift.upsert({
      where: { date_group: { date: asDate(data.date), group: data.group } },
      create: { ...data, date: asDate(data.date) },
      update: { dutyName: data.dutyName, assistantName: data.assistantName },
    });
    await audit(req, "dorm.shift", "dorm_shift", row.id, {
      date: data.date,
      group: data.group,
      dutyName: data.dutyName,
    });
    return { id: row.id };
  });
}

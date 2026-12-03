import { randomInt } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { Prisma } from "@prisma/client";
import {
  type MyChild,
  type Paged,
  ParentInputSchema,
  type ParentListItem,
  ParentListQuerySchema,
  ParentUpdateSchema,
  type TelegramCode,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { accessOf, currentUserId, requireFull } from "../../lib/auth";
import { AppError, conflict, notFound } from "../../lib/errors";
import { audit } from "../../lib/audit";
import { botLink, cancelPendingFor } from "../../lib/telegram";

const IdParams = z.object({ id: z.string().uuid("Ota-ona topilmadi") });

/** Ota-onalar ro'yxati — o'quvchilar bo'limini to'liq yoki ko'rish huquqi bilan ko'radiganlar */
const requireListAccess = async (req: FastifyRequest) => {
  if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
  const a = accessOf(req, "students");
  if (a !== "full" && a !== "view")
    throw new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
};

/** Bir martalik kod: o'xshash belgilarsiz (0/O, 1/I yo'q), 8 belgi, 24 soat amal qiladi */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_TTL_MS = 24 * 3600 * 1000;
const newCode = () =>
  Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/**
 * Ota-onaga Telegram ulanish kodi (24 soat, bir marta): yangi kod eskisini bekor qiladi.
 * Xodim (ota-onalar ro'yxati) va ota-onaning o'zi (Profilim) shu funksiyadan foydalanadi.
 * Kod logga yozilmaydi.
 */
export async function issueParentCode(id: string): Promise<TelegramCode> {
  const parent = await prisma.parent.findUnique({ where: { id } });
  if (!parent) throw notFound("Ota-ona");
  if (parent.telegramLinked) throw conflict(`${parent.fullName} Telegramga allaqachon ulangan`);
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    try {
      await prisma.parent.update({
        where: { id },
        data: { telegramCode: code, telegramCodeExpiresAt: expiresAt },
      });
      return { code, expiresAt: expiresAt.toISOString(), link: botLink(code) };
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    }
  }
  throw new AppError("INTERNAL", "Kod yaratib bo'lmadi, qayta urinib ko'ring");
}

const phoneTaken = () => conflict("Bu telefon raqamli ota-ona allaqachon bor");

export async function parentsRoutes(app: FastifyInstance) {
  const write = { preHandler: requireFull("students") };

  app.get("/", { preHandler: requireListAccess }, async (req): Promise<Paged<ParentListItem>> => {
    const q = ParentListQuerySchema.parse(req.query);
    const where: Prisma.ParentWhereInput = q.q
      ? {
          OR: [
            { fullName: { contains: q.q, mode: "insensitive" } },
            { phone: { contains: q.q.replace(/\s/g, "") } },
          ],
        }
      : {};
    const [total, rows] = await Promise.all([
      prisma.parent.count({ where }),
      prisma.parent.findMany({
        where,
        orderBy: { fullName: "asc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          children: {
            // Barqaror tartib (ism bo'yicha) — aks holda DB tartibi tasodifiy bo'lishi mumkin
            orderBy: { student: { fullName: "asc" } },
            include: {
              student: { select: { id: true, fullName: true, class: true, archivedAt: true } },
            },
          },
        },
      }),
    ]);
    const now = Date.now();
    return {
      items: rows.map((p) => ({
        id: p.id,
        fullName: p.fullName,
        phone: p.phone,
        telegramLinked: p.telegramLinked,
        codePending:
          !!p.telegramCode && !!p.telegramCodeExpiresAt && p.telegramCodeExpiresAt.getTime() > now,
        children: p.children
          .filter((c) => !c.student.archivedAt)
          .map((c) => ({
            id: c.student.id,
            fullName: c.student.fullName,
            className: c.student.class
              ? `${c.student.class.grade}-${c.student.class.letter}`
              : null,
          })),
      })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  });

  app.post("/", write, async (req, reply) => {
    const data = ParentInputSchema.parse(req.body);
    if (await prisma.parent.findFirst({ where: { phone: data.phone } })) throw phoneTaken();
    const p = await prisma.parent.create({ data });
    reply.code(201);
    return { id: p.id };
  });

  app.patch("/:id", write, async (req) => {
    const { id } = IdParams.parse(req.params);
    const data = ParentUpdateSchema.parse(req.body);
    if (!(await prisma.parent.findUnique({ where: { id } }))) throw notFound("Ota-ona");
    if (
      data.phone &&
      (await prisma.parent.findFirst({ where: { phone: data.phone, NOT: { id } } }))
    )
      throw phoneTaken();
    await prisma.parent.update({ where: { id }, data });
    return { id };
  });

  /**
   * Telegram ulanish kodi: faqat kod yaratiladi (bot uni 7-bosqichda tekshiradi).
   * Yangi kod eskisini bekor qiladi. Kod logga yozilmaydi.
   */
  app.post("/:id/telegram-code", write, async (req, reply): Promise<TelegramCode> => {
    const { id } = IdParams.parse(req.params);
    const res = await issueParentCode(id);
    reply.code(201);
    return res;
  });

  /** Ota-ona Telegramini uzish (xodim): navbatdagi xabarlar bekor, kod ham bekor; audit */
  app.post("/:id/telegram-unlink", write, async (req) => {
    const { id } = IdParams.parse(req.params);
    const parent = await prisma.parent.findUnique({ where: { id } });
    if (!parent) throw notFound("Ota-ona");
    if (!parent.telegramChatId && !parent.telegramLinked)
      throw conflict(`${parent.fullName} Telegramga ulanmagan`);
    const cancelled = await prisma.$transaction(async (tx) => {
      await tx.parent.update({
        where: { id },
        data: {
          telegramChatId: null,
          telegramLinked: false,
          telegramCode: null,
          telegramCodeExpiresAt: null,
        },
      });
      const n = await cancelPendingFor(tx, parent.telegramChatId ? [parent.telegramChatId] : []);
      await audit(req, "telegram.unlink", "parent", id, { cancelled: n }, tx);
      return n;
    });
    return { id, cancelled };
  });
}

/** Ota-ona kabineti: farzandlarim (faqat joriy ota-onaning o'z farzandlari) */
export async function meRoutes(app: FastifyInstance) {
  app.get("/children", async (req): Promise<{ items: MyChild[] }> => {
    if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    if (req.role !== "otaona") throw new AppError("FORBIDDEN", "Bu bo'lim faqat ota-onalar uchun");
    const userId = await currentUserId(req);
    if (!userId) return { items: [] };
    const rows = await prisma.student.findMany({
      where: { archivedAt: null, status: "faol", parents: { some: { parent: { userId } } } },
      include: {
        class: true,
        subjects: { orderBy: { slot: "asc" }, include: { subject: { select: { name: true } } } },
      },
      orderBy: { fullName: "asc" },
    });
    return {
      items: rows.map((s) => ({
        id: s.id,
        fullName: s.fullName,
        className: s.class ? `${s.class.grade}-${s.class.letter}` : null,
        subjects: s.subjects.map((x) => x.subject.name),
      })),
    };
  });
}

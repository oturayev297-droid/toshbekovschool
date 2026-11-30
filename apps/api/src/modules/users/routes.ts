import type { FastifyInstance } from "fastify";
import {
  type ListResponse,
  type Role,
  STAFF_ROLES,
  type TempCredentials,
  UserCreateSchema,
  type UserListItem,
  UserListQuerySchema,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { requireRole } from "../../lib/auth";
import { AppError, conflict, notFound } from "../../lib/errors";
import { hashPassword, tempPassword } from "../../lib/password";

const IdParams = z.object({ id: z.string().uuid("Foydalanuvchi topilmadi") });

/** Xodim lavozimi (Staff jadvali uchun) */
const POSITION: Partial<Record<Role, { position: string; department: string }>> = {
  zavuch: { position: "Zavuch", department: "Ma'muriyat" },
  admin: { position: "Admin / buxgalter", department: "Ma'muriyat" },
  tarbiyachi: { position: "Tarbiyachi", department: "Yotoqxona" },
  psixolog: { position: "Psixolog", department: "Ma'muriyat" },
  oshpaz: { position: "Oshpaz", department: "Oshxona" },
};

const toItem = (u: {
  id: string;
  fullName: string;
  role: Role;
  login: string | null;
  phone: string | null;
  email: string | null;
  active: boolean;
  passwordHash: string | null;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
}): UserListItem => ({
  id: u.id,
  fullName: u.fullName,
  role: u.role,
  login: u.login,
  phone: u.phone,
  email: u.email,
  active: u.active,
  hasPassword: !!u.passwordHash,
  mustChangePassword: u.mustChangePassword,
  lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
});

export async function usersRoutes(app: FastifyInstance) {
  const director = { preHandler: requireRole("direktor") };

  /** Xodimlar va ustozlar hisoblari (o'quvchi va ota-ona — o'quvchi bo'limida) */
  app.get("/", director, async (req): Promise<ListResponse<UserListItem>> => {
    const q = UserListQuerySchema.parse(req.query);
    const rows = await prisma.user.findMany({
      where: {
        role: q.role ?? { in: ["direktor", ...STAFF_ROLES] },
        fullName: q.q ? { contains: q.q, mode: "insensitive" } : undefined,
      },
      orderBy: [{ role: "asc" }, { fullName: "asc" }],
    });
    return { items: rows.map(toItem) };
  });

  /** Ustoz va xodim hisobini faqat direktor yaratadi. Bir martalik parol — faqat shu javobda */
  app.post(
    "/",
    director,
    async (req, reply): Promise<UserListItem & { credentials: TempCredentials }> => {
      const data = UserCreateSchema.parse(req.body);
      const taken = await prisma.user.findFirst({
        where: {
          OR: [
            data.phone ? { phone: data.phone } : {},
            data.email ? { email: data.email } : {},
          ].filter((x) => Object.keys(x).length),
        },
      });
      if (taken) throw conflict("Bu telefon yoki email bilan hisob allaqachon bor");
      if (data.subjectId && !(await prisma.subject.findUnique({ where: { id: data.subjectId } })))
        throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
          subjectId: "Fan topilmadi",
        });
      const password = tempPassword();
      const user = await prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            fullName: data.fullName,
            role: data.role,
            phone: data.phone,
            email: data.email,
            passwordHash: await hashPassword(password),
            mustChangePassword: true,
          },
        });
        if (data.role === "oqituvchi")
          await tx.teacher.create({
            data: {
              fullName: data.fullName,
              phone: data.phone,
              subjectId: data.subjectId,
              salary: 0,
              userId: u.id,
            },
          });
        else {
          const pos = POSITION[data.role];
          if (pos)
            await tx.staff.create({
              data: { fullName: data.fullName, phone: data.phone, salary: 0, ...pos },
            });
        }
        await audit(
          req,
          "user.create",
          "user",
          u.id,
          { role: data.role, fullName: data.fullName },
          tx,
        );
        return u;
      });
      reply.code(201);
      return {
        ...toItem(user),
        credentials: { login: (data.phone ?? data.email)!, password },
      };
    },
  );

  /**
   * Parolni tiklash (bir martalik parol, birinchi kirishda almashtiriladi; sessiyalar yopiladi).
   * Direktor — istalgan hisob; zavuch — faqat o'quvchi va ota-ona hisoblari.
   */
  app.post(
    "/:id/reset-password",
    { preHandler: requireRole("direktor", "zavuch") },
    async (req): Promise<TempCredentials> => {
      const { id } = IdParams.parse(req.params);
      const user = await prisma.user.findUnique({ where: { id } });
      if (!user) throw notFound("Foydalanuvchi");
      if (req.role === "zavuch" && user.role !== "oquvchi" && user.role !== "otaona")
        throw new AppError("FORBIDDEN", "Zavuch faqat o'quvchi va ota-ona parolini tiklaydi");
      if (user.role === "direktor" && user.id !== req.userId)
        throw new AppError("FORBIDDEN", "Direktor parolini tiklab bo'lmaydi");
      const password = tempPassword();
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id },
          data: { passwordHash: await hashPassword(password), mustChangePassword: true },
        });
        await tx.session.deleteMany({ where: { userId: id } });
        await audit(req, "user.reset_password", "user", id, { role: user.role }, tx);
      });
      return { login: (user.login ?? user.phone ?? user.email)!, password };
    },
  );

  /** Hisobni o'chirish/yoqish (o'chirilsa — barcha sessiyalar yopiladi) */
  for (const [path, active] of [
    ["/:id/deactivate", false],
    ["/:id/activate", true],
  ] as const)
    app.post(path, director, async (req) => {
      const { id } = IdParams.parse(req.params);
      const user = await prisma.user.findUnique({ where: { id } });
      if (!user) throw notFound("Foydalanuvchi");
      if (user.id === req.userId) throw conflict("O'z hisobingizni o'chira olmaysiz");
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id }, data: { active } });
        if (!active) await tx.session.deleteMany({ where: { userId: id } });
        await audit(req, active ? "user.activate" : "user.deactivate", "user", id, undefined, tx);
      });
      return { id, active };
    });
}

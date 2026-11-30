import type { PrismaClient } from "@prisma/client";
import { EmailSchema, PhoneSchema } from "@toshbekov/shared";
import { z } from "zod";
import { hashPassword, tempPassword } from "./password";

const InputSchema = z.object({
  email: EmailSchema,
  phone: PhoneSchema,
  fullName: z.string().trim().min(2).max(120).default("Direktor"),
});

export type DirectorInput = { email?: string; phone?: string; fullName?: string };
export type DirectorResult =
  { ok: true; id: string; password: string | null } | { ok: false; reason: string };

/**
 * Birinchi direktor hisobi (production uchun bir martalik): namunaviy ma'lumotsiz.
 * - Bazada allaqachon direktor bo'lsa — hech narsa qilinmaydi (qayta ishga tushirish xavfsiz).
 * - Email (Google bilan kirish shu email bo'yicha) va telefon majburiy.
 * - withPassword: bir martalik parol yaratiladi (birinchi kirishda almashtirish majburiy);
 *   aks holda faqat Google bilan kiradi.
 */
export async function createFirstDirector(
  prisma: PrismaClient,
  input: DirectorInput,
  withPassword: boolean,
): Promise<DirectorResult> {
  const parsed = InputSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      reason: `DIRECTOR_EMAIL va DIRECTOR_PHONE to'g'ri berilishi kerak: ${parsed.error.issues
        .map((i) => `${i.path.join(".")} — ${i.message}`)
        .join("; ")}`,
    };
  const { email, phone, fullName } = parsed.data;

  const existing = await prisma.user.count({ where: { role: "direktor", isSample: false } });
  if (existing > 0)
    return { ok: false, reason: "Direktor hisobi allaqachon bor — o'zgartirilmadi" };

  const taken = await prisma.user.findFirst({ where: { OR: [{ email }, { phone }] } });
  if (taken) return { ok: false, reason: "Bu email yoki telefon boshqa hisobda band" };

  const password = withPassword ? tempPassword() : null;
  const user = await prisma.user.create({
    data: {
      fullName,
      role: "direktor",
      email,
      phone,
      passwordHash: password ? await hashPassword(password) : null,
      mustChangePassword: !!password,
    },
  });
  return { ok: true, id: user.id, password };
}

import type { FastifyInstance } from "fastify";
import { type PublicReceipt, RECEIPT_TOKEN_RE, type ReceiptView } from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { clientIp } from "../../lib/client-ip";
import { AppError, notFound } from "../../lib/errors";
import { overLimit } from "../../lib/rate-limit";
import { renderReceiptPdf } from "./pdf";
import { loadReceiptFor, toPublic, toView } from "./service";

const IdParams = z.object({ id: z.string().uuid("Kvitansiya topilmadi") });

/**
 * Kvitansiyalar (23-bosqich): /api/receipts — kirgan foydalanuvchi uchun (moliya huquqi,
 * ota-ona faqat o'z farzandi); /api/public/receipts/:token — QR tekshirish (login yo'q).
 */
export async function receiptsRoutes(app: FastifyInstance) {
  app.get("/:id", async (req): Promise<ReceiptView> => {
    const { id } = IdParams.parse(req.params);
    return toView(await loadReceiptFor(req, id));
  });

  app.get("/:id/pdf", async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const view = toView(await loadReceiptFor(req, id));
    const pdf = await renderReceiptPdf(view);
    return reply
      .header("Content-Type", "application/pdf")
      .header("Content-Disposition", `inline; filename="kvitansiya-${view.number}.pdf"`)
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .send(pdf);
  });
}

/** Ommaviy: 10 daqiqada bir IP'dan 60 ta so'rov (topilmagan token ham hisoblanadi) */
export const PUBLIC_RECEIPT_LIMIT = 60;
const PUBLIC_WINDOW_MS = 10 * 60_000;

export async function publicReceiptsRoutes(app: FastifyInstance) {
  app.get("/:token", async (req, reply): Promise<PublicReceipt> => {
    reply.header("Cache-Control", "no-store").header("X-Robots-Tag", "noindex, nofollow");
    if (overLimit("receipt-public", clientIp(req).ip, PUBLIC_RECEIPT_LIMIT, PUBLIC_WINDOW_MS))
      throw new AppError(
        "TOO_MANY_REQUESTS",
        "Juda ko'p so'rov. Birozdan keyin qayta urinib ko'ring",
      );
    const { token } = req.params as { token: string };
    if (!RECEIPT_TOKEN_RE.test(token)) throw notFound("Kvitansiya");
    const r = await prisma.issuedReceipt.findUnique({ where: { token } });
    if (!r) throw notFound("Kvitansiya");
    return toPublic(r);
  });
}

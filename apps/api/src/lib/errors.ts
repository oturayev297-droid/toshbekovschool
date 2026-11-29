import type { FastifyError, FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import type { ApiError, ErrorCode } from "@toshbekov/shared";
import { ZodError } from "zod";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  INTERNAL: 500,
};

/** Ilova xatosi — yagona formatga o'giriladi: { error: { code, message, details? } } */
export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public details?: Record<string, string>,
  ) {
    super(message);
  }
}

export const notFound = (what = "Yozuv") => new AppError("NOT_FOUND", `${what} topilmadi`);
export const conflict = (message: string) => new AppError("CONFLICT", message);

const body = (code: ErrorCode, message: string, details?: Record<string, string>): ApiError => ({
  error: details ? { code, message, details } : { code, message },
});

/** Zod xatolarini maydon → xabar ko'rinishiga keltirish */
export function zodDetails(e: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of e.issues) {
    const key = issue.path.join(".") || "_";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export function registerErrorHandler(app: FastifyInstance) {
  app.setNotFoundHandler((_req, reply) => {
    reply.code(404).send(body("NOT_FOUND", "Bunday manzil yo'q"));
  });

  app.setErrorHandler((err: FastifyError | Error, req, reply) => {
    if (err instanceof AppError) {
      return reply.code(STATUS[err.code]).send(body(err.code, err.message, err.details));
    }
    if (err instanceof ZodError) {
      return reply
        .code(400)
        .send(body("VALIDATION_ERROR", "Ma'lumotlarda xato bor", zodDetails(err)));
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      // P2002 — unikal cheklov, P2003 — bog'liq yozuv bor, P2025 — topilmadi
      if (err.code === "P2002")
        return reply.code(409).send(body("CONFLICT", "Bunday yozuv allaqachon bor"));
      if (err.code === "P2003")
        return reply
          .code(409)
          .send(body("CONFLICT", "Bu yozuvga boshqa ma'lumotlar bog'langan — o'chirib bo'lmaydi"));
      if (err.code === "P2025") return reply.code(404).send(body("NOT_FOUND", "Yozuv topilmadi"));
    }
    // JSON tahlil xatosi va boshqa fastify validatsiyalari
    const status = (err as FastifyError).statusCode;
    if (status && status >= 400 && status < 500) {
      return reply.code(400).send(body("VALIDATION_ERROR", "So'rov noto'g'ri tuzilgan"));
    }
    // Ichki xato: tafsilot faqat server logida (so'rov tanasi logga yozilmaydi)
    req.log.error({ err: { name: err.name, message: err.message } }, "Ichki xato");
    return reply
      .code(500)
      .send(body("INTERNAL", "Serverda xato yuz berdi. Birozdan keyin qayta urinib ko'ring."));
  });
}

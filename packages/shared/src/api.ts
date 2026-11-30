import { z } from "zod";

/** API xato kodlari — yagona format: { error: { code, message, details? } } */
export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  /** Juda ko'p urinish (kirish rate limit) */
  "TOO_MANY_REQUESTS",
  "INTERNAL",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    /** Foydalanuvchiga ko'rsatiladigan tushunarli o'zbekcha xabar */
    message: z.string(),
    /** Validatsiya xatolarida: maydon → xabar */
    details: z.record(z.string()).optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

/** Ro'yxat javobi */
export type ListResponse<T> = { items: T[] };

/** Dev rejimida rolni almashtirish uchun header (productionda API buni e'tiborsiz qoldiradi) */
export const DEV_ROLE_HEADER = "x-dev-role";
/** Dev: aniq foydalanuvchi nomidan (userId). Berilmasa — shu roldagi birinchi faol foydalanuvchi */
export const DEV_USER_HEADER = "x-dev-user";

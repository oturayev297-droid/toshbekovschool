import type { FastifyRequest } from "fastify";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { currentUserId } from "./auth";

/**
 * Audit log yozuvi (o'zgartirib/o'chirib bo'lmaydi — DB triggeri).
 * Sezgir ma'lumot (parol, kod) bu yerga yozilmaydi.
 */
export async function audit(
  req: FastifyRequest,
  action: string,
  entity: string,
  entityId: string,
  details?: Prisma.InputJsonValue,
  tx: Prisma.TransactionClient = prisma,
) {
  const actorId = await currentUserId(req);
  const actor = actorId
    ? await tx.user.findUnique({ where: { id: actorId }, select: { fullName: true, role: true } })
    : null;
  await tx.auditLog.create({
    data: {
      actorId,
      actorName: actor ? `${actor.fullName} (${actor.role})` : (req.role ?? "noma'lum"),
      action,
      entity,
      entityId,
      details,
    },
  });
}

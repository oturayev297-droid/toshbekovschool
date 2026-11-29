-- 7-bosqich: ota-ona Telegram chat id, xabar jurnali — xato sababi va bog'liq yozuv
ALTER TABLE "parents" ADD COLUMN "telegramChatId" TEXT;
CREATE UNIQUE INDEX "parents_telegramChatId_key" ON "parents"("telegramChatId");
ALTER TABLE "notifications_log" ADD COLUMN "error" TEXT;
ALTER TABLE "notifications_log" ADD COLUMN "refId" TEXT;
CREATE INDEX "notifications_log_refId_idx" ON "notifications_log"("refId");

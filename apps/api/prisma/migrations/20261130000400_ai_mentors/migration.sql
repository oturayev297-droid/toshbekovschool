-- 10-bosqich: AI mentor suhbati fanga bog'lanadi
ALTER TABLE "ai_conversations" ADD COLUMN "subjectId" TEXT;
CREATE INDEX "ai_conversations_studentId_subjectId_idx" ON "ai_conversations"("studentId", "subjectId");

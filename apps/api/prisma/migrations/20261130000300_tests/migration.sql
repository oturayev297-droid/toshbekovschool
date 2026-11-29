-- 9-bosqich: testlar — nashr, savol tartibi, urinish holati va javoblari
ALTER TABLE "tests" ADD COLUMN "published" BOOLEAN NOT NULL DEFAULT false;
UPDATE "tests" SET "published" = true;
ALTER TABLE "questions" ADD COLUMN "order" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "test_attempts" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'topshirildi';
ALTER TABLE "test_attempts" ADD COLUMN "answers" JSONB;
ALTER TABLE "test_attempts" ADD COLUMN "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "test_attempts_testId_studentId_idx" ON "test_attempts"("testId", "studentId");

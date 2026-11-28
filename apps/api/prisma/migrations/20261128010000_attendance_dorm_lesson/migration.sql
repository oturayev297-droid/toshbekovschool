-- 3b-bosqich: davomatda "sababli" holati, kim belgilagani; yotoqxonada "darsga tushish" manbasi

ALTER TYPE "AttendanceStatus" ADD VALUE 'sababli';

ALTER TABLE "attendance" ADD COLUMN "markedById" TEXT,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "dorm_logs" ADD COLUMN "lessonSource" TEXT;
ALTER TABLE "dorm_logs" ADD CONSTRAINT "dorm_logs_lesson_source_check"
  CHECK ("lessonSource" IS NULL OR "lessonSource" IN ('davomat', 'qolda'));

-- Davomat hisobotlari uchun (sana bo'yicha qidiruv)
CREATE INDEX "attendance_date_idx" ON "attendance"("date");

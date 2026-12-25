-- 3-bosqich: PDF → AI test chizmalari (faqat qo'shimcha ustunlar)
ALTER TABLE "ai_test_jobs" ADD COLUMN "imageCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ai_test_jobs" ADD COLUMN "imageBytes" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "ai_test_drafts" ADD COLUMN "diagram" TEXT;
ALTER TABLE "ai_test_drafts" ADD COLUMN "diagramSource" TEXT;
ALTER TABLE "ai_test_drafts" ADD COLUMN "diagramSpec" JSONB;
ALTER TABLE "ai_test_drafts" ADD COLUMN "diagramBusy" BOOLEAN NOT NULL DEFAULT false;

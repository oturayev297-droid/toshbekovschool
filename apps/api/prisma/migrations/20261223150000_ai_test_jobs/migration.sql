-- CreateTable
CREATE TABLE "ai_test_jobs" (
    "id" TEXT NOT NULL,
    "createdBy" TEXT,
    "role" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "pdfSize" INTEGER NOT NULL,
    "pdfPages" INTEGER NOT NULL,
    "pdfSha256" TEXT NOT NULL,
    "pdf" BYTEA,
    "geminiFile" TEXT,
    "geminiFileUri" TEXT,
    "geminiFileExp" TIMESTAMP(3),
    "status" TEXT NOT NULL,
    "topics" JSONB NOT NULL DEFAULT '[]',
    "selectedTopics" JSONB NOT NULL DEFAULT '[]',
    "requested" INTEGER NOT NULL DEFAULT 0,
    "generated" INTEGER NOT NULL DEFAULT 0,
    "failedStage" TEXT,
    "error" TEXT,
    "costMicroUsd" INTEGER NOT NULL DEFAULT 0,
    "testId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_test_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_test_drafts" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "answer" TEXT NOT NULL,
    "explanation" TEXT,
    "unsure" BOOLEAN NOT NULL DEFAULT false,
    "verifyNote" TEXT,
    "needsDiagram" BOOLEAN NOT NULL DEFAULT false,
    "diagramNote" TEXT,
    "edited" BOOLEAN NOT NULL DEFAULT false,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "regenerating" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ai_test_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_test_jobs_createdBy_createdAt_idx" ON "ai_test_jobs"("createdBy", "createdAt");

-- CreateIndex
CREATE INDEX "ai_test_jobs_status_idx" ON "ai_test_jobs"("status");

-- CreateIndex
CREATE INDEX "ai_test_drafts_jobId_order_idx" ON "ai_test_drafts"("jobId", "order");

-- AddForeignKey
ALTER TABLE "ai_test_jobs" ADD CONSTRAINT "ai_test_jobs_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_test_drafts" ADD CONSTRAINT "ai_test_drafts_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ai_test_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;


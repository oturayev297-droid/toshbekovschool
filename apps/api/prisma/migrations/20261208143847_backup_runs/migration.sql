-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('ok', 'xato');

-- CreateTable
CREATE TABLE "backup_runs" (
    "id" TEXT NOT NULL,
    "status" "BackupStatus" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3) NOT NULL,
    "sizeBytes" BIGINT,
    "tableCount" INTEGER,
    "rowCount" INTEGER,
    "restoreVerified" BOOLEAN NOT NULL DEFAULT false,
    "objectKey" TEXT,
    "deletedOld" INTEGER NOT NULL DEFAULT 0,
    "stage" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "backup_runs_status_finishedAt_idx" ON "backup_runs"("status", "finishedAt");

-- "ok" zaxira faqat tiklash sinovidan o'tgan bo'lsa (21-bosqich talabi)
ALTER TABLE "backup_runs" ADD CONSTRAINT "backup_runs_ok_verified" CHECK ("status" <> 'ok' OR "restoreVerified");

-- Faqat qo'shimcha: savol tushuntirishi va savol chizmalari jadvali

-- AlterTable
ALTER TABLE "questions" ADD COLUMN "explanation" TEXT;

-- CreateTable
CREATE TABLE "test_images" (
    "id" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "test_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "test_images_sha256_key" ON "test_images"("sha256");

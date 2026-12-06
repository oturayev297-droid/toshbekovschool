-- CreateEnum
CREATE TYPE "PaymentClaimStatus" AS ENUM ('kutilmoqda', 'tasdiqlandi', 'rad_etildi');

-- AlterTable
ALTER TABLE "students" ADD COLUMN     "paymentDueDay" INTEGER;

-- CreateTable
CREATE TABLE "payment_claims" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "paidOn" DATE NOT NULL,
    "note" TEXT,
    "status" "PaymentClaimStatus" NOT NULL DEFAULT 'kutilmoqda',
    "rejectReason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "paymentId" TEXT,
    "receiptId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_receipts" (
    "id" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_reminders" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_claims_paymentId_key" ON "payment_claims"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "payment_claims_receiptId_key" ON "payment_claims"("receiptId");

-- CreateIndex
CREATE INDEX "payment_claims_status_createdAt_idx" ON "payment_claims"("status", "createdAt");

-- CreateIndex
CREATE INDEX "payment_claims_studentId_month_idx" ON "payment_claims"("studentId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "payment_reminders_studentId_parentId_month_kind_key" ON "payment_reminders"("studentId", "parentId", "month", "kind");

-- AddForeignKey
ALTER TABLE "payment_claims" ADD CONSTRAINT "payment_claims_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_claims" ADD CONSTRAINT "payment_claims_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "parents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_claims" ADD CONSTRAINT "payment_claims_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_claims" ADD CONSTRAINT "payment_claims_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "payment_receipts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Bitta o'quvchi va oy uchun bir vaqtda faqat bitta tasdiq kutayotgan ariza
CREATE UNIQUE INDEX "payment_claims_one_pending" ON "payment_claims"("studentId", "month") WHERE "status" = 'kutilmoqda';

-- Qiymat chegaralari (API tekshiruvidan tashqari, bazada ham)
ALTER TABLE "students" ADD CONSTRAINT "students_payment_due_day_range" CHECK ("paymentDueDay" IS NULL OR ("paymentDueDay" BETWEEN 1 AND 28));
ALTER TABLE "payment_claims" ADD CONSTRAINT "payment_claims_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "payment_claims" ADD CONSTRAINT "payment_claims_reject_reason" CHECK ("status" <> 'rad_etildi' OR "rejectReason" IS NOT NULL);
ALTER TABLE "payment_receipts" ADD CONSTRAINT "payment_receipts_size_limit" CHECK ("size" > 0 AND "size" <= 3145728);

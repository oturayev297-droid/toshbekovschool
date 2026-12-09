-- CreateTable
CREATE TABLE "issued_receipts" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "token" TEXT NOT NULL,
    "paymentId" TEXT,
    "studentId" TEXT,
    "studentName" TEXT NOT NULL,
    "className" TEXT,
    "month" TEXT NOT NULL,
    "subjects" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "receivedBy" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "issued_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "issued_receipts_number_key" ON "issued_receipts"("number");

-- CreateIndex
CREATE UNIQUE INDEX "issued_receipts_token_key" ON "issued_receipts"("token");

-- CreateIndex
CREATE UNIQUE INDEX "issued_receipts_paymentId_key" ON "issued_receipts"("paymentId");

-- CreateIndex
CREATE INDEX "issued_receipts_studentId_idx" ON "issued_receipts"("studentId");

-- AddForeignKey
ALTER TABLE "issued_receipts" ADD CONSTRAINT "issued_receipts_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issued_receipts" ADD CONSTRAINT "issued_receipts_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE SET NULL ON UPDATE CASCADE;

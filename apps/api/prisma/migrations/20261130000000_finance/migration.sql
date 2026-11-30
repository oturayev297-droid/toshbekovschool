-- 5-bosqich: to'lov izohi, kim kiritgani, yaratilgan vaqti; oy bo'yicha indeks
ALTER TABLE "payments" ADD COLUMN "note" TEXT;
ALTER TABLE "payments" ADD COLUMN "createdById" TEXT;
ALTER TABLE "payments" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "payments_month_idx" ON "payments"("month");

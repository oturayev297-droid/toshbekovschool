-- 4-bosqich: kirish (sessiya, parol), o'quvchi holati va tasdiq, audit log, "aniq 2 fan"

-- Foydalanuvchi: email, parol xeshi, bir martalik parol belgisi
ALTER TABLE "users" ADD COLUMN "email" TEXT,
ADD COLUMN "passwordHash" TEXT,
ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "lastLoginAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- Ota-ona emaili (Google bilan kirish shu email bo'yicha)
ALTER TABLE "parents" ADD COLUMN "email" TEXT;

-- O'quvchi: ism/familiya, holat, ko'rib chiqish
CREATE TYPE "StudentStatus" AS ENUM ('kutilmoqda', 'faol', 'rad_etilgan');
ALTER TABLE "students" ADD COLUMN "firstName" TEXT,
ADD COLUMN "lastName" TEXT,
ADD COLUMN "status" "StudentStatus" NOT NULL DEFAULT 'faol',
ADD COLUMN "rejectReason" TEXT,
ADD COLUMN "createdById" TEXT,
ADD COLUMN "reviewedById" TEXT,
ADD COLUMN "reviewedAt" TIMESTAMP(3);
-- Mavjud o'quvchilar (3a) faol hisoblanadi; ism/familiya fullName dan ajratiladi
UPDATE "students" SET "firstName" = split_part("fullName", ' ', 1),
  "lastName" = COALESCE(NULLIF(substr("fullName", length(split_part("fullName", ' ', 1)) + 2), ''), '-');
ALTER TABLE "students" ALTER COLUMN "firstName" SET NOT NULL,
ALTER COLUMN "lastName" SET NOT NULL,
-- Yangi o'quvchi — "Tasdiq kutilmoqda"
ALTER COLUMN "status" SET DEFAULT 'kutilmoqda';
-- Rad etilganda sabab majburiy
ALTER TABLE "students" ADD CONSTRAINT "students_reject_reason_check"
  CHECK ("status" <> 'rad_etilgan' OR length(trim(coalesce("rejectReason", ''))) > 0);

-- Sessiyalar
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId")
  REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Audit log: faqat qo'shiladi, o'zgartirilmaydi va o'chirilmaydi
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "audit_logs_entity_entityId_idx" ON "audit_logs"("entity", "entityId");
CREATE FUNCTION audit_logs_readonly() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs_readonly' USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER audit_logs_readonly BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION audit_logs_readonly();

-- Aniq 2 ta fan: tranzaksiya oxirida (DEFERRED) tekshiriladi — o'quvchi va fanlari birga yoziladi
CREATE FUNCTION student_subjects_exactly2() RETURNS trigger AS $$
DECLARE
  sid TEXT;
  n INT;
BEGIN
  IF TG_TABLE_NAME = 'students' THEN
    sid := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    sid := OLD."studentId";
  ELSE
    sid := NEW."studentId";
  END IF;
  -- O'quvchi o'chirilgan bo'lsa (fanlari kaskad bilan) — tekshirilmaydi
  IF NOT EXISTS (SELECT 1 FROM "students" WHERE "id" = sid) THEN
    RETURN NULL;
  END IF;
  SELECT count(*) INTO n FROM "student_subjects" WHERE "studentId" = sid;
  IF n <> 2 THEN
    RAISE EXCEPTION 'student_subjects_exactly2: % ta fan', n USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER student_subjects_exactly2 AFTER INSERT OR UPDATE OR DELETE ON "student_subjects"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION student_subjects_exactly2();
CREATE CONSTRAINT TRIGGER students_exactly2 AFTER INSERT ON "students"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION student_subjects_exactly2();

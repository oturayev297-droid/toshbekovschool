-- 3a-bosqich: o'quvchini arxivlash, ota-ona Telegram kodi, bir o'quvchiga ko'pi bilan 2 ota-ona

ALTER TABLE "students" ADD COLUMN "archivedAt" TIMESTAMP(3);

ALTER TABLE "parents" ADD COLUMN "telegramCode" TEXT,
ADD COLUMN "telegramCodeExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "parents_telegramCode_key" ON "parents"("telegramCode");

-- Bir o'quvchiga 2 tadan ortiq ota-ona bog'lab bo'lmaydi (API ham tekshiradi; bu — oxirgi himoya)
CREATE FUNCTION student_parent_max2() RETURNS trigger AS $$
BEGIN
  IF (SELECT count(*) FROM "student_parent" WHERE "studentId" = NEW."studentId") >= 2 THEN
    RAISE EXCEPTION 'student_parent_max2' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER student_parent_max2
BEFORE INSERT ON "student_parent"
FOR EACH ROW EXECUTE FUNCTION student_parent_max2();

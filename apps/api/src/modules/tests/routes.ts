import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import {
  imageIds,
  isCorrect,
  TEST_IMAGE_MAX_BYTES,
  TEST_IMAGE_MAX_SIDE,
  type TestImageInfo,
  TestImageUploadSchema,
  imageToken,
  type QuestionType,
  type TestAttemptRow,
  type TestDetail,
  TestInputSchema,
  type TestListItem,
  type TestResult,
  type TestSession,
  TestSubmitSchema,
  type TopicStat,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { currentUserId } from "../../lib/auth";
import { AppError, conflict, notFound } from "../../lib/errors";
import { imageInfo } from "../../lib/image-info";

const IdParams = z.object({ id: z.string().uuid("Test topilmadi") });
const ListQuery = z.object({ subjectId: z.string().uuid().optional() });
/** Vaqt tugagandan keyin topshirish uchun qo'shimcha (tarmoq kechikishi) */
const GRACE_MS = 60_000;

const forbidden = () => new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
const STAFF = new Set(["direktor", "zavuch", "oqituvchi"]);

/** Kim: xodim (yozuvchi) yoki o'quvchi; o'qituvchi — faqat o'z fani */
async function actor(req: FastifyRequest) {
  if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
  const userId = await currentUserId(req);
  if (req.role === "oqituvchi") {
    const t = userId ? await prisma.teacher.findUnique({ where: { userId } }) : null;
    if (!t?.subjectId) throw new AppError("FORBIDDEN", "Sizga fan biriktirilmagan");
    return { kind: "teacher" as const, teacherId: t.id, subjectId: t.subjectId };
  }
  if (req.role === "direktor" || req.role === "zavuch") return { kind: "admin" as const };
  if (req.role === "oquvchi") {
    const s = userId
      ? await prisma.student.findFirst({
          where: { userId, status: "faol", archivedAt: null },
          include: { subjects: true },
        })
      : null;
    if (!s) throw forbidden();
    return {
      kind: "student" as const,
      studentId: s.id,
      subjectIds: s.subjects.map((x) => x.subjectId),
    };
  }
  throw forbidden();
}

type TestRow = Prisma.TestGetPayload<{
  include: { subject: true; teacher: true; questions: true };
}>;

function toDetail(t: TestRow, withAnswers: boolean): TestDetail {
  return {
    id: t.id,
    subjectId: t.subjectId,
    subject: t.subject.name,
    topic: t.topic,
    title: t.title,
    minutes: t.minutes,
    published: t.published,
    teacher: t.teacher?.fullName ?? null,
    createdAt: t.createdAt.toISOString(),
    questions: [...t.questions]
      .sort((a, b) => a.order - b.order)
      .map((q) => ({
        id: q.id,
        text: q.text,
        type: q.type as QuestionType,
        options: (q.options as string[] | null) ?? [],
        ...(withAnswers
          ? {
              answer: q.answer.split(q.type === "short" ? "|" : ","),
              explanation: q.explanation ?? null,
            }
          : {}),
      })),
  };
}

const storeAnswer = (type: QuestionType, answer: string[]) =>
  type === "short" ? answer.join("|") : [...new Set(answer)].sort().join(",");

/**
 * Testlar (9-bosqich): fan → mavzu → test, savol turlari (bitta / bir nechta javob, qisqa javob),
 * vaqt, avtomatik baholash, natija o'quvchi/ota-ona/direktorga, ota-onaga Telegram xabari,
 * mavzu bo'yicha statistika.
 */
export async function testsRoutes(app: FastifyInstance, opts: { devRoleSwitch?: boolean } = {}) {
  /**
   * Savol chizmasini yuklash (xodimlar): turi va o'lchami faylning o'z baytlaridan tekshiriladi,
   * bir xil rasm (sha256) qayta saqlanmaydi. Javob: matnga qo'yiladigan belgi (token).
   */
  app.post(
    "/images",
    { bodyLimit: 3.5 * 1024 * 1024 },
    async (req, reply): Promise<TestImageInfo> => {
      if (!req.role || !STAFF.has(req.role)) throw forbidden();
      const a = await actor(req);
      if (a.kind === "student") throw forbidden();
      const data = TestImageUploadSchema.parse(req.body);
      const bad = (msg: string) =>
        new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", { image: msg });
      const clean = data.data.replace(/^data:[^,]*,/, "").replace(/\s/g, "");
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) throw bad("Rasm fayli buzilgan — qayta tanlang");
      const buf = Buffer.from(clean, "base64");
      if (buf.length === 0) throw bad("Rasm fayli bo'sh");
      if (buf.length > TEST_IMAGE_MAX_BYTES) throw bad("Rasm 2 MB dan katta bo'lmasin");
      const info = imageInfo(buf);
      if (!info || info.mime !== data.mime) throw bad("Faqat PNG, JPEG yoki WebP rasm");
      if (
        info.width < 1 ||
        info.height < 1 ||
        info.width > TEST_IMAGE_MAX_SIDE ||
        info.height > TEST_IMAGE_MAX_SIDE
      )
        throw bad(`Rasm o'lchami ${TEST_IMAGE_MAX_SIDE}×${TEST_IMAGE_MAX_SIDE} px gacha bo'lsin`);
      const sha256 = createHash("sha256").update(buf).digest("hex");
      const userId = await currentUserId(req);
      const row =
        (await prisma.testImage.findUnique({ where: { sha256 } })) ??
        (await prisma.testImage.create({
          data: {
            mime: info.mime,
            size: buf.length,
            width: info.width,
            height: info.height,
            sha256,
            data: buf,
            uploadedBy: userId,
          },
        }));
      reply.code(201);
      return {
        id: row.id,
        width: row.width,
        height: row.height,
        token: imageToken(row.id, row.width, row.height),
      };
    },
  );

  /**
   * Chizmani berish: faqat tizimga kirganlarga (dev rejimida <img> sarlavha yubora olmaydi —
   * shuning uchun dev'da ochiq). Mazmun o'zgarmaydi (id bo'yicha) — uzoq keshlanadi.
   */
  app.get("/images/:id", async (req, reply) => {
    if (!req.role && !opts.devRoleSwitch)
      throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const { id } = z.object({ id: z.string().uuid("Rasm topilmadi") }).parse(req.params);
    const img = await prisma.testImage.findUnique({ where: { id } });
    if (!img) throw notFound("Rasm");
    return reply
      .header("Content-Type", img.mime)
      .header("Cache-Control", "private, max-age=31536000, immutable")
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", "default-src 'none'")
      .send(Buffer.from(img.data));
  });

  app.get("/", async (req): Promise<{ items: TestListItem[] }> => {
    const a = await actor(req);
    const { subjectId } = ListQuery.parse(req.query);
    const where: Prisma.TestWhereInput =
      a.kind === "student"
        ? // Savolsiz test o'quvchiga ko'rsatilmaydi (topshirsa 0% chiqib qolardi)
          { published: true, subjectId: { in: a.subjectIds }, questions: { some: {} } }
        : a.kind === "teacher"
          ? { subjectId: a.subjectId }
          : subjectId
            ? { subjectId }
            : {};
    const rows = await prisma.test.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        subject: true,
        teacher: true,
        _count: { select: { questions: true } },
        attempts: {
          where: a.kind === "student" ? { studentId: a.studentId } : { status: "topshirildi" },
          select: { score: true, status: true },
        },
      },
    });
    return {
      items: rows.map((t) => {
        const done = t.attempts.filter((x) => x.status === "topshirildi");
        const mine = a.kind === "student" ? t.attempts[0] : undefined;
        return {
          id: t.id,
          subjectId: t.subjectId,
          subject: t.subject.name,
          topic: t.topic,
          title: t.title,
          minutes: t.minutes,
          questions: t._count.questions,
          published: t.published,
          teacher: t.teacher?.fullName ?? null,
          attempts: a.kind === "student" ? 0 : done.length,
          average:
            a.kind === "student" || done.length === 0
              ? null
              : Math.round(done.reduce((s, x) => s + x.score, 0) / done.length),
          mine: mine
            ? {
                status: mine.status as "boshlangan" | "topshirildi",
                score: mine.status === "topshirildi" ? mine.score : null,
              }
            : null,
          createdAt: t.createdAt.toISOString(),
        };
      }),
    };
  });

  /** Test tuzish uchun fanlar: o'qituvchi — faqat o'z fani, direktor/zavuch — barcha faol fanlar */
  app.get("/subjects", async (req) => {
    const a = await actor(req);
    if (a.kind === "student") throw forbidden();
    const rows = await prisma.subject.findMany({
      where: a.kind === "teacher" ? { id: a.subjectId } : { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
    return { items: rows };
  });

  /** Mavzu bo'yicha statistika (xodimlar) */
  app.get("/stats", async (req): Promise<{ items: TopicStat[] }> => {
    const a = await actor(req);
    if (a.kind === "student") throw forbidden();
    const rows = await prisma.test.findMany({
      where: a.kind === "teacher" ? { subjectId: a.subjectId } : {},
      include: {
        subject: { select: { name: true } },
        attempts: { where: { status: "topshirildi" }, select: { score: true } },
      },
    });
    const map = new Map<string, TopicStat & { sum: number }>();
    for (const t of rows) {
      const key = `${t.subject.name}|${t.topic}`;
      const cur = map.get(key) ?? {
        subject: t.subject.name,
        topic: t.topic,
        tests: 0,
        attempts: 0,
        average: null,
        sum: 0,
      };
      cur.tests += 1;
      cur.attempts += t.attempts.length;
      cur.sum += t.attempts.reduce((s, x) => s + x.score, 0);
      map.set(key, cur);
    }
    return {
      items: [...map.values()]
        .map(({ sum, ...x }) => ({
          ...x,
          average: x.attempts ? Math.round(sum / x.attempts) : null,
        }))
        .sort((x, y) => x.subject.localeCompare(y.subject) || x.topic.localeCompare(y.topic)),
    };
  });

  app.get("/:id", async (req): Promise<TestDetail> => {
    const a = await actor(req);
    const { id } = IdParams.parse(req.params);
    const t = await prisma.test.findUnique({
      where: { id },
      include: { subject: true, teacher: true, questions: true },
    });
    if (!t) throw notFound("Test");
    if (a.kind === "teacher" && t.subjectId !== a.subjectId) throw notFound("Test");
    if (a.kind === "student") {
      if (!t.published || !a.subjectIds.includes(t.subjectId)) throw notFound("Test");
      const done = await prisma.testAttempt.findFirst({
        where: { testId: id, studentId: a.studentId, status: "topshirildi" },
      });
      return toDetail(t, !!done);
    }
    return toDetail(t, true);
  });

  async function assertWritable(req: FastifyRequest, subjectId: string) {
    const a = await actor(req);
    if (a.kind === "student") throw forbidden();
    if (a.kind === "teacher" && subjectId !== a.subjectId)
      throw new AppError("FORBIDDEN", "Faqat o'z faningiz bo'yicha test tuza olasiz");
    if (!(await prisma.subject.findUnique({ where: { id: subjectId } })))
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        subjectId: "Fan topilmadi",
      });
    return a;
  }

  const questionsData = (qs: z.infer<typeof TestInputSchema>["questions"]) =>
    qs.map((q, i) => ({
      text: q.text,
      type: q.type,
      options: q.type === "short" ? [] : q.options,
      answer: storeAnswer(q.type, q.answer),
      explanation: q.explanation ?? null,
      order: i,
    }));

  /** Savol/variant/tushuntirishdagi chizmalar faqat bizning jadvaldan bo'lishi kerak */
  async function assertImages(qs: z.infer<typeof TestInputSchema>["questions"]) {
    const ids = new Set(
      qs.flatMap((q) => [q.text, ...q.options, q.explanation ?? ""].flatMap(imageIds)),
    );
    if (!ids.size) return;
    const found = await prisma.testImage.count({ where: { id: { in: [...ids] } } });
    if (found !== ids.size)
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        questions: "Chizma topilmadi — rasmni qayta yuklang",
      });
  }

  app.post("/", async (req, reply) => {
    if (!req.role || !STAFF.has(req.role)) throw forbidden();
    const data = TestInputSchema.parse(req.body);
    const a = await assertWritable(req, data.subjectId);
    await assertImages(data.questions);
    const t = await prisma.$transaction(async (tx) => {
      const row = await tx.test.create({
        data: {
          subjectId: data.subjectId,
          teacherId: a.kind === "teacher" ? a.teacherId : null,
          topic: data.topic,
          title: data.title,
          minutes: data.minutes,
          questions: { create: questionsData(data.questions) },
        },
      });
      await audit(req, "test.create", "test", row.id, { title: data.title }, tx);
      return row;
    });
    reply.code(201);
    return { id: t.id };
  });

  /** Tahrirlash: topshirilgan urinish bo'lsa — savollar o'zgarmaydi (409) */
  app.put("/:id", async (req) => {
    if (!req.role || !STAFF.has(req.role)) throw forbidden();
    const { id } = IdParams.parse(req.params);
    const data = TestInputSchema.parse(req.body);
    const t = await prisma.test.findUnique({
      where: { id },
      include: { _count: { select: { attempts: true } } },
    });
    if (!t) throw notFound("Test");
    await assertWritable(req, t.subjectId);
    await assertWritable(req, data.subjectId);
    if (t._count.attempts > 0)
      throw conflict("Test topshirilgan — savollarni o'zgartirib bo'lmaydi");
    await assertImages(data.questions);
    await prisma.$transaction(async (tx) => {
      await tx.question.deleteMany({ where: { testId: id } });
      await tx.test.update({
        where: { id },
        data: {
          subjectId: data.subjectId,
          topic: data.topic,
          title: data.title,
          minutes: data.minutes,
          questions: { create: questionsData(data.questions) },
        },
      });
    });
    return { id };
  });

  for (const [path, published] of [
    ["/:id/publish", true],
    ["/:id/unpublish", false],
  ] as const)
    app.post(path, async (req) => {
      if (!req.role || !STAFF.has(req.role)) throw forbidden();
      const { id } = IdParams.parse(req.params);
      const t = await prisma.test.findUnique({ where: { id } });
      if (!t) throw notFound("Test");
      await assertWritable(req, t.subjectId);
      await prisma.test.update({ where: { id }, data: { published } });
      return { id, published };
    });

  app.delete("/:id", async (req, reply) => {
    if (!req.role || !STAFF.has(req.role)) throw forbidden();
    const { id } = IdParams.parse(req.params);
    const t = await prisma.test.findUnique({
      where: { id },
      include: { _count: { select: { attempts: true } } },
    });
    if (!t) throw notFound("Test");
    await assertWritable(req, t.subjectId);
    if (t._count.attempts > 0)
      throw conflict("Test topshirilgan — o'chirib bo'lmaydi (natijalar saqlanadi)");
    await prisma.$transaction(async (tx) => {
      await tx.test.delete({ where: { id } });
      await audit(req, "test.delete", "test", id, { title: t.title }, tx);
    });
    reply.code(204);
  });

  /** Natijalar (xodimlar) */
  app.get("/:id/results", async (req): Promise<{ items: TestAttemptRow[] }> => {
    const a = await actor(req);
    if (a.kind === "student") throw forbidden();
    const { id } = IdParams.parse(req.params);
    const t = await prisma.test.findUnique({ where: { id } });
    if (!t || (a.kind === "teacher" && t.subjectId !== a.subjectId)) throw notFound("Test");
    const rows = await prisma.testAttempt.findMany({
      where: { testId: id, status: "topshirildi" },
      orderBy: { score: "desc" },
      include: { student: { include: { class: true } } },
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        studentName: r.student.fullName,
        className: r.student.class ? `${r.student.class.grade}-${r.student.class.letter}` : null,
        score: r.score,
        correct: r.correct,
        total: r.total,
        minutes: r.minutes,
        submittedAt: r.submittedAt.toISOString(),
      })),
    };
  });

  /** O'quvchi testni boshlaydi (yoki davom ettiradi); bir test — bir urinish */
  app.post("/:id/start", async (req): Promise<TestSession> => {
    const a = await actor(req);
    if (a.kind !== "student") throw new AppError("FORBIDDEN", "Testni faqat o'quvchi topshiradi");
    const { id } = IdParams.parse(req.params);
    const t = await prisma.test.findUnique({
      where: { id },
      include: { subject: true, teacher: true, questions: true },
    });
    if (!t || !t.published || !a.subjectIds.includes(t.subjectId) || !t.questions.length)
      throw notFound("Test");
    // Bir vaqtda kelgan ikki «boshlash» so'rovi ikkita urinish yaratmasin: (test, o'quvchi) qulfi
    const attempt = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`test-start:${id}:${a.studentId}`}))`;
      const found = await tx.testAttempt.findFirst({
        where: { testId: id, studentId: a.studentId },
        orderBy: { startedAt: "asc" },
      });
      if (found) return found;
      return tx.testAttempt.create({
        data: {
          testId: id,
          studentId: a.studentId,
          status: "boshlangan",
          score: 0,
          correct: 0,
          total: t.questions.length,
          minutes: 0,
          submittedAt: new Date(),
        },
      });
    });
    if (attempt.status === "topshirildi") throw conflict("Bu test allaqachon topshirilgan");
    return {
      attemptId: attempt.id,
      test: toDetail(t, false),
      deadline: new Date(attempt.startedAt.getTime() + t.minutes * 60_000).toISOString(),
      answers: (attempt.answers as Record<string, string[]> | null) ?? {},
    };
  });

  /** Topshirish: avtomatik baholash; ota-onaga Telegram xabari navbatga */
  app.post("/:id/submit", async (req): Promise<TestResult> => {
    const a = await actor(req);
    if (a.kind !== "student") throw new AppError("FORBIDDEN", "Testni faqat o'quvchi topshiradi");
    const { id } = IdParams.parse(req.params);
    const { answers } = TestSubmitSchema.parse(req.body);
    const attempt = await prisma.testAttempt.findFirst({
      where: { testId: id, studentId: a.studentId },
      include: {
        test: { include: { questions: true, subject: true } },
        student: { include: { parents: { include: { parent: true } } } },
      },
    });
    if (!attempt) throw new AppError("VALIDATION_ERROR", "Avval testni boshlang");
    if (attempt.status === "topshirildi") throw conflict("Bu test allaqachon topshirilgan");
    const t = attempt.test;
    const deadline = attempt.startedAt.getTime() + t.minutes * 60_000 + GRACE_MS;
    // Vaqt tugagan bo'lsa ham topshiriladi (javoblar qabul qilinadi), lekin daqiqa — test vaqti bilan cheklanadi
    const minutes = Math.min(
      t.minutes,
      Math.max(1, Math.ceil((Date.now() - attempt.startedAt.getTime()) / 60_000)),
    );
    const review = [...t.questions]
      .sort((x, y) => x.order - y.order)
      .map((q) => {
        const type = q.type as QuestionType;
        const answer = q.answer.split(type === "short" ? "|" : ",");
        const given = answers[q.id] ?? [];
        return {
          questionId: q.id,
          correct: isCorrect(type, answer, given),
          answer,
          given,
          explanation: q.explanation ?? null,
        };
      });
    const correct = review.filter((r) => r.correct).length;
    const total = review.length;
    const score = total ? Math.round((correct / total) * 100) : 0;
    const late = Date.now() > deadline;
    await prisma.$transaction(async (tx) => {
      await tx.testAttempt.update({
        where: { id: attempt.id },
        data: {
          status: "topshirildi",
          answers,
          correct,
          total,
          score,
          minutes,
          submittedAt: new Date(),
        },
      });
      const text = `${attempt.student.fullName}: «${t.title}» (${t.subject.name}, ${t.topic}) testi — ${score}% (${correct}/${total}).${late ? " Vaqt tugagandan keyin topshirildi." : ""} — ToshbekovSchool`;
      for (const { parent } of attempt.student.parents)
        if (parent.telegramChatId)
          await tx.notificationLog.create({
            data: {
              kind: "test",
              recipient: parent.telegramChatId,
              payload: {
                text,
                parentId: parent.id,
                parentName: parent.fullName,
                studentName: attempt.student.fullName,
              },
              status: "kutilmoqda",
              sendAfter: new Date(),
              refId: attempt.id,
            },
          });
    });
    return { attemptId: attempt.id, score, correct, total, minutes, review };
  });
}

// `pnpm seed:sample` — namunaviy ma'lumot (isSample = true). Qayta ishga tushirsa — avval eski
// namunani o'chiradi (`seed:reset` bilan bir xil), keyin yangidan yaratadi. Haqiqiy ma'lumotga tegmaydi.
import { PrismaClient } from "@prisma/client";
import {
  addDays,
  type AttendanceStatus,
  dayIndex,
  LESSONS,
  PAYMENT_METHODS,
  tashkentTime,
  tashkentToday,
} from "@toshbekov/shared";
import { applyFirstLesson } from "../../src/lib/dorm-lesson";
import {
  REVIEW_STUDENTS,
  ROOM_BY_SUBJECT,
  STAFF,
  STUDENTS,
  SUBJECTS,
  TEACHERS,
  TOPICS,
  USERS,
} from "./data";

/** "Ism Familiya" → firstName / lastName */
const nameParts = (fullName: string) => {
  const [firstName, ...rest] = fullName.split(" ");
  return { firstName, lastName: rest.join(" ") || "-" };
};
import { assertSampleAllowed, resetSample } from "./lib";

const prisma = new PrismaClient();
const isSample = true;
const MONTHS = ["2026-09", "2026-10", "2026-11"];
const METHODS = PAYMENT_METHODS;

/** Familiya -ova/-eva bilan tugasa — ona, aks holda ota (namunaviy ma'lumot uchun) */
const relationOf = (fullName: string) =>
  /(ova|eva|a)$/.test(fullName.split(" ")[1] ?? "") ? "ona" : "ota";

async function main() {
  await resetSample(prisma);

  // 1. Fanlar va narxlar
  const subjects = new Map<string, string>();
  for (const s of SUBJECTS) {
    const row = await prisma.subject.create({ data: { ...s, isSample } });
    subjects.set(s.name, row.id);
  }
  const price = (name: string) => SUBJECTS.find((s) => s.name === name)!.price;

  // 2. Sinflar 1–11 (A, B)
  const classes = new Map<string, string>();
  for (let grade = 1; grade <= 11; grade++) {
    for (const letter of ["A", "B"]) {
      const row = await prisma.schoolClass.create({ data: { grade, letter, isSample } });
      classes.set(`${grade}-${letter}`, row.id);
    }
  }

  // 3. O'quv xonalari va 20 ta yotoqxona xonasi (qizlar 2-qavat, o'g'il bolalar 1-qavat)
  const rooms = new Map<string, string>();
  for (const name of new Set(Object.values(ROOM_BY_SUBJECT))) {
    rooms.set(name, (await prisma.room.create({ data: { name, isSample } })).id);
  }
  const dormRooms: Record<"qiz" | "ogil", string[]> = { qiz: [], ogil: [] };
  for (let i = 1; i <= 10; i++) {
    for (const [group, floor] of [
      ["qiz", 2],
      ["ogil", 1],
    ] as const) {
      const number = String(floor * 100 + i);
      const row = await prisma.dormRoom.create({
        data: { number, group, floor, capacity: 2, isSample },
      });
      dormRooms[group].push(row.id);
    }
  }

  // 4. Foydalanuvchilar (har rol uchun bittadan)
  const users = new Map<string, string>();
  for (const u of USERS) {
    const row = await prisma.user.create({
      data: { fullName: u.fullName, login: u.login, role: u.role as never, isSample },
    });
    users.set(u.role, row.id);
  }

  // 5. O'qituvchilar va xodimlar (+ oktabr oyliklari to'langan, noyabr kutilmoqda)
  const teachers = new Map<string, string>();
  for (const t of TEACHERS) {
    const row = await prisma.teacher.create({
      data: {
        fullName: t.fullName,
        phone: t.phone,
        salary: t.salary,
        rating: t.rating,
        subjectId: subjects.get(t.subject),
        userId: t.fullName === "Nilufar Hasanova" ? users.get("oqituvchi") : undefined,
        isSample,
      },
    });
    teachers.set(t.fullName, row.id);
    await prisma.salary.createMany({
      data: [
        {
          teacherId: row.id,
          month: "2026-10",
          amount: t.salary,
          status: "tolandi",
          paidAt: new Date("2026-10-31"),
          isSample,
        },
        { teacherId: row.id, month: "2026-11", amount: t.salary, status: "kutilmoqda", isSample },
      ],
    });
  }
  for (const s of STAFF) {
    const row = await prisma.staff.create({ data: { ...s, isSample } });
    await prisma.salary.create({
      data: {
        staffId: row.id,
        month: "2026-10",
        amount: s.salary,
        status: "tolandi",
        paidAt: new Date("2026-10-31"),
        isSample,
      },
    });
  }

  // 6. O'quvchilar, ota-onalar (bitta ota-onada ikki farzand bo'lishi mumkin), fanlar (aniq 2 ta)
  const parents = new Map<string, string>(); // telefon → id
  const studentIds: string[] = [];
  const dormFill: Record<"qiz" | "ogil", number> = { qiz: 0, ogil: 0 };
  for (const s of STUDENTS) {
    const dormRoomId = s.dorm
      ? dormRooms[s.gender][Math.floor(dormFill[s.gender]++ / 2)]
      : undefined;
    const student = await prisma.student.create({
      data: {
        ...nameParts(s.fullName),
        fullName: s.fullName,
        status: "faol",
        gender: s.gender,
        birthDate: new Date(s.birthDate),
        enrolledAt: new Date(s.enrolledAt),
        classId: classes.get(s.grade),
        dormRoomId,
        userId: s.key === "s-001" ? users.get("oquvchi") : undefined,
        isSample,
        subjects: {
          create: s.subjects.map((name, i) => ({ subjectId: subjects.get(name)!, slot: i + 1 })),
        },
      },
    });
    studentIds.push(student.id);

    for (const p of s.parents) {
      let parentId = parents.get(p.phone);
      if (!parentId) {
        parentId = (
          await prisma.parent.create({
            data: {
              ...p,
              // API bilan bir xil format: +998XXXXXXXXX (bo'shliqsiz)
              phone: p.phone.replace(/\s/g, ""),
              userId: p.fullName === "Dilnoza Karimova" ? users.get("otaona") : undefined,
              isSample,
            },
          })
        ).id;
        parents.set(p.phone, parentId);
        // Namunaviy ota-ona hisobi telefon bilan (telefon + parol bilan kirish uchun)
        if (p.fullName === "Dilnoza Karimova")
          await prisma.user.update({
            where: { id: users.get("otaona")! },
            data: { phone: p.phone.replace(/\s/g, "") },
          });
      }
      await prisma.studentParent.create({
        data: { studentId: student.id, parentId, relation: relationOf(p.fullName) },
      });
    }

    // 7. To'lov rejasi (2 fan narxi yig'indisi) va to'lovlar: sentabr–oktabr to'liq, noyabr holatga qarab
    const fee = price(s.subjects[0]) + price(s.subjects[1]);
    for (const [mi, month] of MONTHS.entries()) {
      await prisma.tuitionPlan.create({
        data: { studentId: student.id, month, amount: fee, isSample },
      });
      const amount =
        month !== "2026-11"
          ? fee
          : s.status === "tolangan"
            ? fee
            : s.status === "qisman"
              ? fee / 2
              : 0;
      if (amount > 0) {
        await prisma.payment.create({
          data: {
            studentId: student.id,
            month,
            amount,
            method: METHODS[(studentIds.length + mi) % METHODS.length],
            paidAt: new Date(`${month}-0${3 + (studentIds.length % 5)}`),
            isSample,
          },
        });
      }
    }
  }

  // 8. Testlar va natijalar (birinchi 14 o'quvchi — maketdagi natijalar bilan bir xil)
  const scores = [88, 67, 92, 74, 81, 58, 95, 72, 63, 86, 79, 90, 69, 84];
  const tests = new Map<string, string>();
  for (const [i, s] of STUDENTS.slice(0, 14).entries()) {
    const subject = s.subjects[i % 2];
    const topic = i === 0 ? "Vocabulary — Unit 6" : TOPICS[subject][i % TOPICS[subject].length];
    const key = `${subject}|${topic}`;
    if (!tests.has(key)) {
      const teacher = TEACHERS.find((t) => t.subject === subject);
      const test = await prisma.test.create({
        data: {
          subjectId: subjects.get(subject)!,
          teacherId: teacher ? teachers.get(teacher.fullName) : undefined,
          topic,
          title: `${topic} — haftalik test`,
          minutes: 25,
          isSample,
        },
      });
      tests.set(key, test.id);
    }
    await prisma.testAttempt.create({
      data: {
        testId: tests.get(key)!,
        studentId: studentIds[i],
        score: scores[i],
        correct: Math.round((scores[i] / 100) * 25),
        total: 25,
        minutes: 15 + (i % 10),
        submittedAt: new Date(`2026-11-${String(27 - (i % 6)).padStart(2, "0")}T15:40:00+05:00`),
        isSample,
      },
    });
  }

  // 9. Dars jadvali: o'qituvchi guruhlaridan, kuniga 4 tagacha dars; to'qnashuvsiz (DB ham tekshiradi)
  const busy = new Set<string>();
  const grades = [...new Set(TEACHERS.flatMap((t) => t.groups))];
  let lessons = 0;
  for (let day = 0; day < 6; day++) {
    for (let lesson = 1; lesson <= 4; lesson++) {
      for (const [gi, grade] of grades.entries()) {
        const own = TEACHERS.filter((t) => t.groups.includes(grade));
        for (let k = 0; k < own.length; k++) {
          const t = own[(day + lesson + gi + k) % own.length];
          const key = `${t.fullName}|${day}|${lesson}`;
          if (busy.has(key)) continue;
          busy.add(key);
          await prisma.timetableEntry.create({
            data: {
              classId: classes.get(grade)!,
              day,
              lesson,
              subjectId: subjects.get(t.subject)!,
              teacherId: teachers.get(t.fullName)!,
              roomId: rooms.get(ROOM_BY_SUBJECT[t.subject])!,
              isSample,
            },
          });
          lessons++;
          break;
        }
      }
    }
  }

  // 10. Davomat: oxirgi 2 haftaning o'tgan dars kunlari (har ~8-dars belgilanmagan qoldiriladi —
  // zavuch nazorati uchun). 1-dars davomati yotoqxonadagi "darsga tushish" vaqtini to'ldiradi.
  const today = tashkentToday();
  const nowTime = tashkentTime();
  const entries = await prisma.timetableEntry.findMany({
    where: { isSample: true },
    include: { subject: { select: { id: true } } },
  });
  const roster = new Map<string, string[]>();
  const rosterOf = async (classId: string, subjectId: string) => {
    const key = `${classId}|${subjectId}`;
    if (!roster.has(key))
      roster.set(
        key,
        (
          await prisma.student.findMany({
            where: { classId, archivedAt: null, subjects: { some: { subjectId } } },
            select: { id: true },
            orderBy: { fullName: "asc" },
          })
        ).map((s) => s.id),
      );
    return roster.get(key)!;
  };
  let attendanceRows = 0;
  let n = 0;
  for (let back = 13; back >= 0; back--) {
    const date = addDays(today, -back);
    const day = dayIndex(date);
    if (day === null) continue;
    for (const e of entries.filter((x) => x.day === day)) {
      if (date === today && LESSONS[e.lesson - 1].start > nowTime) continue;
      n++;
      if (n % 8 === 0) continue; // belgilanmagan dars
      const ids = await rosterOf(e.classId, e.subjectId);
      const marks = ids.map((studentId, i) => {
        const k = (n + i) * 7;
        const status: AttendanceStatus =
          k % 29 === 0 ? "kelmadi" : k % 17 === 0 ? "kechikdi" : k % 37 === 0 ? "sababli" : "keldi";
        return { studentId, status };
      });
      if (!marks.length) continue;
      await prisma.attendance.createMany({
        data: marks.map((m) => ({
          entryId: e.id,
          studentId: m.studentId,
          date: new Date(`${date}T00:00:00Z`),
          status: m.status,
          isSample,
        })),
      });
      attendanceRows += marks.length;
      if (e.lesson === 1) await applyFirstLesson(prisma, date, marks);
    }
  }
  // Davomatdan yaratilgan yotoqxona yozuvlari ham namunaviy (faqat namunaviy o'quvchilarniki)
  await prisma.dormLog.updateMany({ where: { student: { isSample: true } }, data: { isSample } });

  // 11. Ko'rib chiqish navbati: zavuch yaratgan "Tasdiq kutilmoqda" va bitta "Rad etilgan"
  const zavuchId = users.get("zavuch");
  const directorId = users.get("direktor");
  for (const r of REVIEW_STUDENTS) {
    let parentId = parents.get(r.parents[0].phone);
    if (!parentId) {
      const pu = await prisma.user.create({
        data: {
          fullName: r.parents[0].fullName,
          role: "otaona",
          phone: r.parents[0].phone,
          isSample,
        },
      });
      parentId = (
        await prisma.parent.create({
          data: {
            fullName: r.parents[0].fullName,
            phone: r.parents[0].phone,
            userId: pu.id,
            isSample,
          },
        })
      ).id;
      parents.set(r.parents[0].phone, parentId);
    }
    const st = await prisma.student.create({
      data: {
        ...nameParts(r.fullName),
        fullName: r.fullName,
        gender: r.gender,
        birthDate: new Date(r.birthDate),
        classId: classes.get(r.grade),
        status: r.review,
        rejectReason: r.rejectReason,
        createdById: zavuchId,
        reviewedById: r.review === "rad_etilgan" ? directorId : undefined,
        reviewedAt: r.review === "rad_etilgan" ? new Date() : undefined,
        isSample,
        subjects: {
          create: r.subjects.map((name, i) => ({ subjectId: subjects.get(name)!, slot: i + 1 })),
        },
      },
    });
    await prisma.studentParent.create({ data: { studentId: st.id, parentId, relation: "ota" } });
  }

  const counts = {
    "ko'rib chiqishda (kutilmoqda/rad)": REVIEW_STUDENTS.length,
    sinflar: classes.size,
    fanlar: subjects.size,
    "yotoqxona xonalari": dormRooms.qiz.length + dormRooms.ogil.length,
    "o'quvchilar": studentIds.length,
    "ota-onalar": parents.size,
    "o'qituvchilar": teachers.size,
    xodimlar: STAFF.length,
    "test natijalari": 14,
    "dars jadvali (dars)": lessons,
    "davomat (yozuv)": attendanceRows,
    foydalanuvchilar: users.size,
  };
  console.warn("Namunaviy ma'lumot yaratildi:");
  for (const [k, v] of Object.entries(counts)) console.warn(`  ${k}: ${v}`);
}

assertSampleAllowed();
try {
  await main();
} catch (e) {
  console.error("Xato:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

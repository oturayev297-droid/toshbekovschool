import {
  addDays,
  type Anomaly,
  type ReportKind,
  type ReportMetrics,
  shiftMonth,
  tashkentToday,
  weekStart,
} from "@toshbekov/shared";
import { prisma } from "../../db";
import { debtByStudent, lastDueMonth } from "../finance/plans";

/** Hisobot davri: kunlik — bugun; haftalik — o'tgan hafta; oylik — o'tgan oy; yillik — o'tgan yil */
export function periodFor(kind: ReportKind, today = tashkentToday()) {
  if (kind === "kunlik") return { period: today, from: today, to: today };
  if (kind === "haftalik") {
    const from = addDays(weekStart(today), -7);
    return { period: from, from, to: addDays(from, 6) };
  }
  if (kind === "oylik") {
    const m = shiftMonth(today.slice(0, 7), -1);
    const [y, mm] = m.split("-").map(Number);
    const last = new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10);
    return { period: m, from: `${m}-01`, to: last };
  }
  const y = String(Number(today.slice(0, 4)) - 1);
  return { period: y, from: `${y}-01-01`, to: `${y}-12-31` };
}

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const tz = (s: string, end = false) => new Date(`${end ? addDays(s, 1) : s}T00:00:00+05:00`);
const months = (from: string, to: string) => {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = shiftMonth(m, 1)) out.push(m);
  return out;
};

/** Davr ko'rsatkichlari (faqat raqamlar — ism va shaxsiy ma'lumotsiz) */
export async function buildMetrics(from: string, to: string): Promise<ReportMetrics> {
  const ms = months(from, to);
  const [students, newStudents, att, collected, salaries, debts, attempts, notSlept, mentor] =
    await Promise.all([
      prisma.student.count({ where: { status: "faol", archivedAt: null } }),
      prisma.student.count({ where: { createdAt: { gte: tz(from), lt: tz(to, true) } } }),
      prisma.attendance.groupBy({
        by: ["status"],
        where: { date: { gte: d(from), lte: d(to) } },
        _count: { _all: true },
      }),
      prisma.payment.aggregate({
        where: { paidAt: { gte: tz(from), lt: tz(to, true) } },
        _sum: { amount: true },
      }),
      prisma.salary.aggregate({
        where: { status: "tolandi", month: { in: ms } },
        _sum: { amount: true },
      }),
      debtByStudent(lastDueMonth()),
      prisma.testAttempt.aggregate({
        where: { status: "topshirildi", submittedAt: { gte: tz(from), lt: tz(to, true) } },
        _count: { _all: true },
        _avg: { score: true },
      }),
      prisma.dormLog.count({ where: { status: "uxlamadi", date: { gte: d(from), lte: d(to) } } }),
      prisma.aiMessage.count({
        where: { sender: "student", createdAt: { gte: tz(from), lt: tz(to, true) } },
      }),
    ]);
  const c = (s: string) => att.find((a) => a.status === s)?._count._all ?? 0;
  const records = att.reduce((n, a) => n + a._count._all, 0);
  return {
    from,
    to,
    students,
    newStudents,
    attendance: {
      records,
      presentPct: records ? Math.round(((c("keldi") + c("kechikdi")) / records) * 1000) / 10 : null,
      absent: c("kelmadi"),
    },
    finance: {
      collected: collected._sum.amount ?? 0,
      salaries: salaries._sum.amount ?? 0,
      debt: [...debts.values()].reduce((n, x) => n + x.debt, 0),
      debtors: debts.size,
    },
    tests: {
      attempts: attempts._count._all,
      average: attempts._avg.score === null ? null : Math.round(attempts._avg.score),
    },
    dorm: { notSlept },
    ai: { mentorMessages: mentor },
  };
}

/**
 * Anomaliya signallari: oldingi davrga nisbatan davomat keskin tushishi, ko'p dars qoldirgan
 * o'quvchilar soni, uzoq qarzdorlar, past test natijali mavzular, yotoqxonada takroriy uxlamaslik.
 * Matnda ism yo'q — faqat soni (Telegramga ham shunday ketadi); tafsilot saytda.
 */
export async function findAnomalies(
  cur: ReportMetrics,
  prev: ReportMetrics | null,
): Promise<Anomaly[]> {
  const out: Anomaly[] = [];
  if (
    prev?.attendance.presentPct != null &&
    cur.attendance.presentPct != null &&
    prev.attendance.presentPct - cur.attendance.presentPct >= 10
  )
    out.push({
      severity: "yuqori",
      text: `Davomat keskin tushdi: ${prev.attendance.presentPct}% → ${cur.attendance.presentPct}%`,
    });
  const absentees = await prisma.attendance.groupBy({
    by: ["studentId"],
    where: { status: "kelmadi", date: { gte: d(cur.from), lte: d(cur.to) } },
    _count: { _all: true },
    having: { studentId: { _count: { gte: 3 } } },
  });
  if (absentees.length)
    out.push({
      severity: "orta",
      text: `${absentees.length} ta o'quvchi 3 va undan ko'p dars qoldirgan`,
    });
  const debts = await debtByStudent(lastDueMonth());
  const longDebt = [...debts.values()].filter((x) => x.months >= 2).length;
  if (longDebt)
    out.push({
      severity: "orta",
      text: `${longDebt} ta o'quvchining 2 oy va undan ko'p qarzi bor`,
    });
  const low = await prisma.test.findMany({
    where: {
      attempts: {
        some: { status: "topshirildi", submittedAt: { gte: tz(cur.from), lt: tz(cur.to, true) } },
      },
    },
    select: {
      topic: true,
      attempts: { where: { status: "topshirildi" }, select: { score: true } },
    },
  });
  const lowTopics = low.filter(
    (t) =>
      t.attempts.length >= 3 &&
      t.attempts.reduce((n, a) => n + a.score, 0) / t.attempts.length < 50,
  );
  if (lowTopics.length)
    out.push({
      severity: "past",
      text: `Past natijali mavzular (o'rtacha < 50%): ${[...new Set(lowTopics.map((t) => t.topic))].slice(0, 5).join(", ")}`,
    });
  const sleepless = await prisma.dormLog.groupBy({
    by: ["studentId"],
    where: { status: "uxlamadi", date: { gte: d(cur.from), lte: d(cur.to) } },
    _count: { _all: true },
    having: { studentId: { _count: { gte: 2 } } },
  });
  if (sleepless.length)
    out.push({
      severity: "orta",
      text: `${sleepless.length} ta o'quvchi yotoqxonada 2+ marta uxlamagan`,
    });
  return out;
}

const som = (n: number) => `${n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} so'm`;
const KIND_LABEL: Record<ReportKind, string> = {
  kunlik: "Kunlik",
  haftalik: "Haftalik",
  oylik: "Oylik",
  yillik: "Yillik",
};

/** Direktorga Telegram matni (ismsiz, faqat ko'rsatkichlar) */
export function reportText(
  kind: ReportKind,
  m: ReportMetrics,
  anomalies: Anomaly[],
  summary: string | null,
) {
  const lines = [
    `ToshbekovSchool — ${KIND_LABEL[kind]} hisobot (${m.from === m.to ? m.from : `${m.from} — ${m.to}`})`,
    "",
    `O'quvchilar: ${m.students} (yangi: ${m.newStudents})`,
    `Davomat: ${m.attendance.presentPct ?? "—"}% (kelmadi: ${m.attendance.absent})`,
    `Tushum: ${som(m.finance.collected)}; oyliklar: ${som(m.finance.salaries)}`,
    `Qarzdorlik: ${som(m.finance.debt)} (${m.finance.debtors} ta)`,
    `Testlar: ${m.tests.attempts} ta, o'rtacha ${m.tests.average ?? "—"}%`,
    `Yotoqxona: uxlamagan ${m.dorm.notSlept} marta; AI mentor: ${m.ai.mentorMessages} xabar`,
  ];
  if (anomalies.length) lines.push("", "Signallar:", ...anomalies.map((a) => `• ${a.text}`));
  if (summary) lines.push("", summary);
  return lines.join("\n");
}

import { dayIndex, tashkentTime, tashkentToday } from "@toshbekov/shared";
import { prisma } from "../../db";
import { periodFor } from "./build";
import { claudeSummarizer, generateReport, sendWeeklyParentDigest } from "./routes";

/** Rejali vaqtlar (Toshkent): kunlik — 20:00; haftalik — dushanba 08:00; oylik — 1-sana 08:00; yillik — 1-yanvar 08:00 */
export const REPORT_TIMES = { daily: "20:00", morning: "08:00" };

const exists = async (kind: string, period: string) =>
  !!(await prisma.aiReport.findFirst({
    where: { kind, period, studentId: null },
    select: { id: true },
  }));

/**
 * Har daqiqa chaqiriladi; har hisobot o'z davri uchun bir marta tuziladi (bazada bor bo'lsa — o'tkaziladi).
 * Haftalik hisobot bilan birga ota-onalarga haftalik xabar ketadi.
 */
export async function runScheduledReports(now = new Date()) {
  const today = tashkentToday(now);
  const time = tashkentTime(now);
  if (time >= REPORT_TIMES.daily && !(await exists("kunlik", today)))
    await generateReport("kunlik", claudeSummarizer, today);
  if (time < REPORT_TIMES.morning) return;
  if (dayIndex(today) === 0 && !(await exists("haftalik", periodFor("haftalik", today).period))) {
    await generateReport("haftalik", claudeSummarizer, today);
    await sendWeeklyParentDigest(today);
  }
  if (today.endsWith("-01") && !(await exists("oylik", periodFor("oylik", today).period)))
    await generateReport("oylik", claudeSummarizer, today);
  if (today.endsWith("-01-01") && !(await exists("yillik", periodFor("yillik", today).period)))
    await generateReport("yillik", claudeSummarizer, today);
}

import { students } from "./data";
import { parentAccount } from "./parent";
import { teachers } from "./people";

/**
 * "Profilim" sahifalari uchun maket ma'lumotlari (12-bosqichda login foydalanuvchisidan olinadi).
 * Bildirishnoma kalitlari — har rol o'zi ko'ra oladigan voqealar.
 */
export type NotifyKey =
  | "dailyReport"
  | "payments"
  | "aiAlerts"
  | "dorm"
  | "attendance"
  | "lessonChanges"
  | "academic"
  | "weeklyReport"
  | "testResults"
  | "kitchen";

export type NotifyPrefs = {
  channels: { telegram: boolean; sms: boolean; web: boolean };
  events: Partial<Record<NotifyKey, boolean>>;
};

export const directorProfile = {
  fullName: "Jasur Toshbekov",
  phone: "+998 90 000 11 22",
  position: "Direktor",
  notify: {
    channels: { telegram: true, sms: false, web: true },
    events: { dailyReport: true, payments: true, aiAlerts: true, dorm: true, attendance: false },
  } satisfies NotifyPrefs,
};

export const zavuchProfile = {
  fullName: "Dilfuza Rahmonova",
  phone: "+998 91 222 33 44",
  position: "O'quv ishlari bo'yicha direktor o'rinbosari",
  notify: {
    channels: { telegram: true, sms: false, web: true },
    events: { attendance: true, lessonChanges: true, academic: true, aiAlerts: true },
  } satisfies NotifyPrefs,
};

const nilufar = teachers[0];
export const teacherProfile = {
  ...nilufar,
  experienceYears: 7,
  certificates: [
    { id: "c1", title: "IELTS 8.0", issuer: "British Council", year: 2024 },
    { id: "c2", title: "CELTA", issuer: "Cambridge English", year: 2022 },
    {
      id: "c3",
      title: "Malaka oshirish: interaktiv darslar",
      issuer: "Xalq ta'limi vazirligi",
      year: 2025,
    },
  ],
  salaryHistory: [
    { month: "Oktabr 2026", amount: nilufar.salary, paidOn: "To'landi: 31.10.2026", done: true },
    { month: "Sentabr 2026", amount: nilufar.salary, paidOn: "To'landi: 30.09.2026", done: true },
  ],
};

const aziza = students.find((s) => s.id === "s-001")!;
export const studentProfile = {
  student: aziza,
  achievements: [
    { id: "a1", title: "English olimpiadasi — viloyat bosqichi, 2-o'rin", date: "Oktabr 2026" },
    { id: "a2", title: "IT: «Mening birinchi saytim» loyihasi", date: "Sentabr 2026" },
    { id: "a3", title: "10 ta testni 85%+ bilan topshirdi", date: "Noyabr 2026" },
  ],
  goal: {
    title: "IELTS 7.0 va Prezident maktabiga tayyorgarlik",
    deadline: "May 2027",
    progress: 46,
    steps: [
      { id: "g1", text: "Haftasiga 2 ta mock test", done: true },
      { id: "g2", text: "Writing: Task 2 — 15 ta insho", done: false },
      { id: "g3", text: "IT: Python asoslari kursini tugatish", done: false },
    ],
  },
};

export const parentProfile = {
  fullName: parentAccount.fullName,
  phone: aziza.parent.phone,
  children: parentAccount.childIds.map((id) => students.find((s) => s.id === id)!).filter(Boolean),
  telegram: { linked: aziza.parent.telegramLinked, username: "@dilnoza_k", since: "02.09.2026" },
  notify: {
    channels: { telegram: true, sms: true, web: false },
    events: {
      weeklyReport: true,
      attendance: true,
      payments: true,
      testResults: true,
      dorm: true,
      kitchen: false,
    },
  } satisfies NotifyPrefs,
};

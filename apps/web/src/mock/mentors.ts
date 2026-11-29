import { mentorChat } from "./ai";
import { students, subjects } from "./data";

/** Direktor → AI Markaz → «AI mentorlar» (maket). Haqiqiy mentorlar 10-bosqichda Claude API bilan. */

export const mentorSafetyRules = [
  "Faqat o'z fani doirasida javob beradi; boshqa mavzuga o'tilsa, muloyim qaytaradi.",
  "Bolalarga mos til: haqorat, zo'ravonlik, kattalar mavzulari yo'q.",
  "Shaxsiy ma'lumot so'ramaydi (manzil, telefon, parol, rasm).",
  "Tayyor javobni ko'chirib berish o'rniga yo'l-yo'riq va savol bilan o'rgatadi.",
  "Xavotirli gap (o'ziga zarar, zo'ravonlik) bo'lsa — suhbatni to'xtatib, psixologga signal yuboradi.",
  "IQ, salomatlik va psixolog yozuvlarini bilmaydi va ishlatmaydi.",
  "Kunlik xabar limiti tugasa — ertaga davom etishni taklif qiladi.",
];

export type Mentor = {
  id: string;
  subject: string;
  group: "asosiy" | "boshlangich";
  enabled: boolean;
  dailyLimit: number;
  students: number;
  sessions: number;
  minutes: number;
  blocked: number;
  topics: string[];
  rules: string[];
};

const TOPICS: Record<string, string[]> = {
  English: ["Present Perfect", "Vocabulary", "Reading"],
  Matematika: ["Kvadrat tenglamalar", "Funksiyalar", "Kasrlar"],
  IT: ["Sikllar", "Shartlar", "range()"],
  SAT: ["Reading & Writing", "Algebra", "Vaqtni boshqarish"],
  Kimyo: ["Mol tushunchasi", "Oksidlanish", "Davriy jadval"],
  Biologiya: ["Hujayra", "Genetika", "Fotosintez"],
  "Rus tili": ["Kelishiklar", "Fe'l zamonlari", "Diktant"],
  "Nemis tili": ["Artikl", "Perfekt", "Wortschatz"],
  "Prezident maktabiga tayyorlov": ["Mantiqiy masalalar", "Tanqidiy o'qish", "Tez hisob"],
};

const RULE: Record<string, string> = {
  English: "Javoblar sodda ingliz tilida, kerak bo'lsa o'zbekcha izoh bilan.",
  Matematika: "Yechimni qadam-baqadam; avval o'quvchining fikrini so'raydi.",
  IT: "Kod misollari qisqa (Python); xavfsiz bo'lmagan kodni yozmaydi.",
  SAT: "Rasmiy SAT formatidagi savollar; vaqt bo'yicha maslahat beradi.",
  Kimyo: "Uyda tajriba qilishni tavsiya qilmaydi; faqat nazariya va masala.",
  Biologiya: "Tibbiy maslahat bermaydi — shifokorga yo'naltiradi.",
  "Rus tili": "Javoblar rus tilida, grammatika izohi o'zbekcha.",
  "Nemis tili": "A1–B1 darajasiga mos; yangi so'zlarni tarjima bilan beradi.",
  "Prezident maktabiga tayyorlov":
    "Boshlang'ich sinf darajasi: o'yin shaklidagi mantiqiy masalalar, qisqa javoblar.",
};

const ALL = [...subjects, "Prezident maktabiga tayyorlov"] as const;

export const mentors: Mentor[] = ALL.map((subject, i) => {
  const count = students.filter((s) => (s.subjects as readonly string[]).includes(subject)).length;
  const n = count || 4;
  return {
    id: `mentor-${i + 1}`,
    subject,
    group: subject === "Prezident maktabiga tayyorlov" ? "boshlangich" : "asosiy",
    enabled: subject !== "Nemis tili",
    dailyLimit: subject === "Prezident maktabiga tayyorlov" ? 20 : 40,
    students: n,
    sessions: n * (3 + (i % 3)),
    minutes: n * (35 + ((i * 7) % 25)),
    blocked: (i * 3) % 5,
    topics: TOPICS[subject],
    rules: [RULE[subject]],
  };
});

export type Conversation = {
  id: string;
  mentorId: string;
  student: string;
  date: string;
  topic: string;
  messages: { from: "mentor" | "student"; text: string; time: string }[];
};

const fallback = (topic: string): Conversation["messages"] => [
  { from: "student", time: "17:10", text: `${topic} mavzusini tushunmadim, yordam bering.` },
  {
    from: "mentor",
    time: "17:10",
    text: `Albatta! Avval o'zingiz bilgan qismini ayting — ${topic} haqida nimani eslaysiz?`,
  },
  { from: "student", time: "17:12", text: "Ta'rifini bilaman, lekin misolda adashaman." },
  {
    from: "mentor",
    time: "17:12",
    text: "Yaxshi boshlanish. Keling, bitta oddiy misolni birga qadam-baqadam yechamiz.",
  },
];

/** Har mentor uchun oxirgi suhbatlar (o'sha fanni tanlagan o'quvchilardan) */
export const conversations: Conversation[] = mentors.flatMap((m) => {
  const learners = students
    .filter((s) => (s.subjects as readonly string[]).includes(m.subject))
    .slice(0, 3);
  const list = learners.length ? learners : students.slice(0, 2);
  return list.map((s, j) => ({
    id: `${m.id}-c${j}`,
    mentorId: m.id,
    student: `${s.fullName} (${s.grade})`,
    date: ["28.11", "27.11", "26.11"][j],
    topic: m.topics[j % m.topics.length],
    messages:
      s.id === "s-001" && mentorChat[m.subject]
        ? mentorChat[m.subject]
        : fallback(m.topics[j % m.topics.length]),
  }));
});

/** «Ko'rildi» jurnali — boshlang'ich yozuvlar */
export const initialViewLog = [
  {
    id: "v1",
    viewer: "Jasur Toshbekov (direktor)",
    at: "26.11 · 19:42",
    conversation: "English — Aziza Karimova (9-A)",
  },
];

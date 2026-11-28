import { students } from "./data";
import type { DeliveryStatus } from "./dorm";

/** Telegram xabar turlari (PLAN 3.9) */
export type MessageKind = "yotoqxona" | "menyu" | "test" | "tolov" | "haftalik" | "direktor";

export type MessageLogRow = {
  id: string;
  /** Sana va vaqt, eng yangisi tepada */
  date: string;
  time: string;
  recipient: string;
  /** Qaysi o'quvchi bo'yicha (direktor hisobotida bo'sh) */
  student?: string;
  kind: MessageKind;
  status: Exclude<DeliveryStatus, "kutilmoqda" | "bekor">;
  attempts: number;
  error?: string;
};

const KINDS: { kind: MessageKind; date: string; time: string }[] = [
  { kind: "haftalik", date: "28.11", time: "18:00" },
  { kind: "test", date: "28.11", time: "15:40" },
  { kind: "yotoqxona", date: "27.11", time: "22:31" },
  { kind: "yotoqxona", date: "27.11", time: "22:18" },
  { kind: "tolov", date: "27.11", time: "10:00" },
  { kind: "menyu", date: "23.11", time: "20:00" },
];

const ERRORS = ["Ota-ona botni bloklagan", "Telegram javob bermadi (timeout)"];

/** Umumiy xabar jurnali — barcha turdagi xabarlar (mock, deterministik) */
const directorRow: MessageLogRow = {
  id: "ml-dir",
  date: "28.11",
  time: "08:00",
  recipient: "Direktor",
  kind: "direktor",
  status: "yetkazildi",
  attempts: 1,
};

export const messageLog: MessageLogRow[] = [
  directorRow,
  ...students.slice(0, 14).map((s, i): MessageLogRow => {
    const k = KINDS[i % KINDS.length];
    const failed = i % 6 === 4;
    const queued = i % 9 === 7;
    return {
      id: `ml-${s.id}-${i}`,
      date: k.date,
      time: k.time,
      recipient: s.parent.fullName,
      student: `${s.fullName} (${s.grade})`,
      kind: k.kind,
      status: failed ? "xato" : queued ? "navbatda" : "yetkazildi",
      attempts: failed ? 3 : queued ? 2 : 1,
      error: failed ? ERRORS[i % ERRORS.length] : undefined,
    };
  }),
].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

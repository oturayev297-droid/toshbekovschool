import {
  Banknote,
  Bot,
  BriefcaseBusiness,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  FileBarChart,
  FileText,
  GraduationCap,
  House,
  LayoutDashboard,
  ListChecks,
  type LucideIcon,
  Moon,
  NotebookPen,
  Settings,
  Star,
  UserCheck,
  UserPlus,
  UserRound,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { t } from "@/i18n";
import { isLive } from "./features";

/** badge: "review" — tasdiq kutayotganlar soni (API'dan) */
export type NavItem = { label: string; href: string; icon: LucideIcon; badge?: "review" };

/** Kabineti bor rollar (barcha 9 rol) */
export const CABINET_ROLES = [
  "direktor",
  "zavuch",
  "admin",
  "oqituvchi",
  "tarbiyachi",
  "oshpaz",
  "psixolog",
  "oquvchi",
  "otaona",
] as const;
export type CabinetRole = (typeof CABINET_ROLES)[number];

const n = t.roleNav;

// Direktor sidebar tartibi — PLAN.md 5-bo'lim (+ Dars jadvali, Profilim)
export const directorNav: NavItem[] = [
  { label: t.nav.items.home, href: "/direktor", icon: LayoutDashboard },
  { label: t.nav.items.students, href: "/direktor/oquvchilar", icon: GraduationCap },
  { label: t.accounts.reviewTitle, href: "/direktor/tasdiq", icon: UserCheck, badge: "review" },
  { label: t.nav.items.teachers, href: "/direktor/oqituvchilar", icon: Users },
  { label: t.nav.items.schedule, href: "/direktor/dars-jadvali", icon: CalendarDays },
  { label: t.nav.items.staff, href: "/direktor/xodimlar", icon: BriefcaseBusiness },
  { label: t.nav.items.finance, href: "/direktor/moliya", icon: Banknote },
  { label: t.nav.items.dorm, href: "/direktor/yotoqxona", icon: Moon },
  { label: t.nav.items.kitchen, href: "/direktor/oshxona", icon: UtensilsCrossed },
  { label: t.nav.items.tests, href: "/direktor/testlar", icon: ClipboardCheck },
  { label: t.nav.items.aiCenter, href: "/direktor/ai-markaz", icon: Bot },
  { label: t.nav.items.aiStaff, href: "/direktor/ai-xodim", icon: FileBarChart },
  { label: t.nav.items.settings, href: "/direktor/sozlamalar", icon: Settings },
  { label: n.profile, href: "/direktor/profil", icon: UserRound },
];

export const zavuchNav: NavItem[] = [
  { label: n.home, href: "/zavuch", icon: LayoutDashboard },
  { label: n.schedule, href: "/zavuch/jadval", icon: CalendarDays },
  { label: n.zAttendance, href: "/zavuch/davomat", icon: ClipboardCheck },
  { label: n.zQuality, href: "/zavuch/sifat", icon: Star },
  { label: n.zAcademic, href: "/zavuch/akademik", icon: GraduationCap },
  { label: t.accounts.zTitle, href: "/zavuch/oquvchilar", icon: UserPlus, badge: "review" },
  { label: n.profile, href: "/zavuch/profil", icon: UserRound },
];

export const teacherNav: NavItem[] = [
  { label: n.today, href: "/oqituvchi", icon: House },
  { label: n.groups, href: "/oqituvchi/guruhlar", icon: Users },
  { label: n.attendance, href: "/oqituvchi/davomat", icon: ClipboardCheck },
  { label: n.tests, href: "/oqituvchi/testlar", icon: NotebookPen },
  { label: n.schedule, href: "/oqituvchi/jadval", icon: CalendarDays },
  { label: n.profile, href: "/oqituvchi/profil", icon: UserRound },
];

/** Buxgalter (admin): moliya va oyliklar */
export const accountantNav: NavItem[] = [
  { label: n.bFinance, href: "/buxgalter", icon: Banknote },
  { label: n.bTeachers, href: "/buxgalter/oqituvchilar", icon: Users },
  { label: n.bStaff, href: "/buxgalter/xodimlar", icon: BriefcaseBusiness },
  { label: n.psStudents, href: "/buxgalter/oquvchilar", icon: GraduationCap },
  { label: n.profile, href: "/buxgalter/profil", icon: UserRound },
];

/** Tarbiyachi: yotoqxona smenasi (belgilar), xabarlar jurnali, smena jadvali */
export const tutorNav: NavItem[] = [
  { label: n.tShift, href: "/tarbiyachi", icon: Moon },
  { label: n.tMessages, href: "/tarbiyachi/xabarlar", icon: FileText },
  { label: n.tSchedule, href: "/tarbiyachi/jadval", icon: CalendarDays },
  { label: n.profile, href: "/tarbiyachi/profil", icon: UserRound },
];

/** Oshpaz: haftalik menyu va ota-onalarga yuborish */
export const cookNav: NavItem[] = [
  { label: n.kMenu, href: "/oshpaz", icon: UtensilsCrossed },
  { label: n.profile, href: "/oshpaz/profil", icon: UserRound },
];

/** Psixolog: AI tahlillar va o'quvchilar (faqat ko'rish) */
export const psychologistNav: NavItem[] = [
  { label: n.psAnalysis, href: "/psixolog", icon: Bot },
  { label: n.psStudents, href: "/psixolog/oquvchilar", icon: GraduationCap },
  { label: n.profile, href: "/psixolog/profil", icon: UserRound },
];

/** O'quvchi: desktopda hammasi, mobil pastki navigatsiyada `studentBottom` dagilar */
export const studentNav: NavItem[] = [
  { label: n.sHome, href: "/oquvchi", icon: House },
  { label: n.sTests, href: "/oquvchi/testlar", icon: NotebookPen },
  { label: n.sPlan, href: "/oquvchi/reja", icon: ListChecks },
  { label: n.sMentor, href: "/oquvchi/mentor", icon: Bot },
  { label: n.sSchedule, href: "/oquvchi/jadval", icon: CalendarDays },
  { label: n.sMenu, href: "/oquvchi/menyu", icon: UtensilsCrossed },
  { label: n.sProfile, href: "/oquvchi/profil", icon: UserRound },
];
export const studentBottom = [
  "/oquvchi",
  "/oquvchi/testlar",
  "/oquvchi/mentor",
  "/oquvchi/jadval",
  "/oquvchi/profil",
];

export const parentNav: NavItem[] = [
  { label: n.pHome, href: "/ota-ona", icon: House },
  { label: n.pReport, href: "/ota-ona/hisobot", icon: FileText },
  { label: n.pPayment, href: "/ota-ona/tolov", icon: CreditCard },
  { label: n.pMenu, href: "/ota-ona/menyu", icon: UtensilsCrossed },
  { label: n.pTests, href: "/ota-ona/testlar", icon: NotebookPen },
  { label: n.pDorm, href: "/ota-ona/yotoqxona", icon: Moon },
  { label: n.pProfile, href: "/ota-ona/profil", icon: UserRound },
];
export const parentBottom = [
  "/ota-ona",
  "/ota-ona/hisobot",
  "/ota-ona/tolov",
  "/ota-ona/menyu",
  "/ota-ona/profil",
];

/** Productionda faqat haqiqiy bo'limlar (config/features.ts); dev'da — hammasi */
const live = (items: NavItem[]) => items.filter((i) => isLive(i.href));

/** Rol → navigatsiya (client qobiqlar rol kaliti bo'yicha oladi: ikonkalar serverdan uzatilmaydi) */
export const ROLE_NAV: Record<CabinetRole, NavItem[]> = {
  direktor: live(directorNav),
  zavuch: live(zavuchNav),
  admin: live(accountantNav),
  oqituvchi: live(teacherNav),
  tarbiyachi: live(tutorNav),
  oshpaz: live(cookNav),
  psixolog: live(psychologistNav),
  oquvchi: live(studentNav),
  otaona: live(parentNav),
};
export const ROLE_BOTTOM: Partial<Record<CabinetRole, string[]>> = {
  oquvchi: studentBottom.filter(isLive),
  otaona: parentBottom.filter(isLive),
};

/**
 * Har rolning kabinet manzili (login/rol shu yerga yo'naltiradi) — menyudagi birinchi bo'lim
 * (productionda kabinet bosh sahifasi hali maket bo'lsa — birinchi haqiqiy bo'lim).
 */
export const ROLE_HOME = Object.fromEntries(
  CABINET_ROLES.map((r) => [r, ROLE_NAV[r][0].href]),
) as Record<CabinetRole, string>;

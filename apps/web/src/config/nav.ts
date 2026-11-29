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

/** Kabineti bor rollar (maket). Qolganlari (admin, tarbiyachi, psixolog, oshpaz) keyingi bosqichlarda. */
export const CABINET_ROLES = ["direktor", "zavuch", "oqituvchi", "oquvchi", "otaona"] as const;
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
  oqituvchi: live(teacherNav),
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

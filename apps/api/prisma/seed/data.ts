// Namunaviy ma'lumot (`pnpm seed:sample`). 1-bosqich maketidagi ismlar va narxlar bilan bir xil,
// shunda sahifalar mock'dan API'ga o'tganda ko'rinish o'zgarmaydi. Ismlar to'qima.

export type Gender = "qiz" | "ogil";
export type PayStatus = "tolangan" | "qisman" | "qarz";

export const SUBJECTS: { name: string; price: number; group: "asosiy" | "boshlangich" }[] = [
  { name: "English", price: 900_000, group: "asosiy" },
  { name: "Matematika", price: 800_000, group: "asosiy" },
  { name: "IT", price: 900_000, group: "asosiy" },
  { name: "SAT", price: 1_200_000, group: "asosiy" },
  { name: "Kimyo", price: 850_000, group: "asosiy" },
  { name: "Biologiya", price: 850_000, group: "asosiy" },
  { name: "Rus tili", price: 800_000, group: "asosiy" },
  { name: "Nemis tili", price: 1_000_000, group: "asosiy" },
  // Boshlang'ich sinflar (1–4) — Prezident maktabiga tayyorlov: shulardan aniq 2 ta tanlanadi
  { name: "Matematika (boshlang'ich)", price: 750_000, group: "boshlangich" },
  { name: "English (boshlang'ich)", price: 750_000, group: "boshlangich" },
  { name: "Tanqidiy fikrlash", price: 750_000, group: "boshlangich" },
  { name: "Mantiqiy fikrlash", price: 750_000, group: "boshlangich" },
];

/** Fan → o'quv xonasi */
export const ROOM_BY_SUBJECT: Record<string, string> = {
  English: "201",
  IT: "302",
  Matematika: "105",
  SAT: "204",
  Kimyo: "Lab-1",
  Biologiya: "Lab-2",
  "Rus tili": "206",
  "Nemis tili": "207",
};

export const TEACHERS = [
  {
    fullName: "Nilufar Hasanova",
    subject: "English",
    groups: ["9-A", "9-B", "10-A"],
    salary: 9_500_000,
    rating: 4.8,
    phone: "+998 90 311 22 41",
  },
  {
    fullName: "Otabek Qodirov",
    subject: "IT",
    groups: ["8-A", "9-A", "10-A", "11-A"],
    salary: 9_000_000,
    rating: 4.6,
    phone: "+998 93 640 18 05",
  },
  {
    fullName: "Farhod Rasulov",
    subject: "Matematika",
    groups: ["7-A", "7-B", "10-B"],
    salary: 10_200_000,
    rating: 4.9,
    phone: "+998 97 102 77 63",
  },
  {
    fullName: "Gulshan Ahmedova",
    subject: "SAT",
    groups: ["10-B", "11-A"],
    salary: 8_400_000,
    rating: 4.7,
    phone: "+998 99 455 30 12",
  },
  {
    fullName: "Dilshod Karimov",
    subject: "Kimyo",
    groups: ["8-A", "8-B", "9-A"],
    salary: 7_800_000,
    rating: 4.4,
    phone: "+998 91 220 64 90",
  },
  {
    fullName: "Zuhra Normatova",
    subject: "Biologiya",
    groups: ["8-B", "9-B"],
    salary: 7_400_000,
    rating: 4.5,
    phone: "+998 94 718 03 37",
  },
  {
    fullName: "Elena Petrova",
    subject: "Rus tili",
    groups: ["6-A", "7-B"],
    salary: 6_900_000,
    rating: 4.6,
    phone: "+998 90 905 41 26",
  },
  {
    fullName: "Kamola Yo'ldosheva",
    subject: "Nemis tili",
    groups: ["9-B", "10-A"],
    salary: 6_600_000,
    rating: 4.3,
    phone: "+998 93 377 59 84",
  },
];

export const STAFF = [
  {
    fullName: "Shoira Xudoyberdiyeva",
    position: "Bosh buxgalter",
    department: "Moliya",
    salary: 8_000_000,
    phone: "+998 90 140 52 77",
  },
  {
    fullName: "Akbar Mahmudov",
    position: "Administrator",
    department: "Ma'muriyat",
    salary: 6_000_000,
    phone: "+998 93 286 91 03",
  },
  {
    fullName: "Malika Sobirova",
    position: "Tarbiyachi",
    department: "Yotoqxona",
    shift: "Tungi, jadval bo'yicha",
    salary: 5_200_000,
    phone: "+998 97 533 20 48",
  },
  {
    fullName: "Feruza Aliyeva",
    position: "Tarbiyachi",
    department: "Yotoqxona",
    shift: "Tungi, jadval bo'yicha",
    salary: 5_400_000,
    phone: "+998 99 610 72 15",
  },
  {
    fullName: "Rahmatullo Ergashev",
    position: "Bosh oshpaz",
    department: "Oshxona",
    salary: 6_500_000,
    phone: "+998 91 404 38 69",
  },
  {
    fullName: "Nodira Qosimova",
    position: "Oshpaz yordamchisi",
    department: "Oshxona",
    salary: 4_200_000,
    phone: "+998 94 152 87 30",
  },
  {
    fullName: "Jamshid To'xtayev",
    position: "Xo'jalik mudiri",
    department: "Xo'jalik",
    salary: 5_000_000,
    phone: "+998 90 771 09 54",
  },
  {
    fullName: "Sanjar Boboyev",
    position: "Qorovul",
    department: "Xo'jalik",
    shift: "Tungi smena",
    salary: 3_800_000,
    phone: "+998 93 822 46 11",
  },
];

export type SampleStudent = {
  key: string;
  fullName: string;
  gender: Gender;
  grade: string;
  subjects: [string, string];
  parents: { fullName: string; phone: string; telegramLinked: boolean }[];
  dorm: boolean;
  status: PayStatus;
  avgScore: number;
  birthDate: string;
  enrolledAt: string;
};

const FEATURED: SampleStudent[] = [
  {
    key: "s-001",
    fullName: "Aziza Karimova",
    gender: "qiz",
    grade: "9-A",
    subjects: ["English", "IT"],
    parents: [{ fullName: "Dilnoza Karimova", phone: "+998901234567", telegramLinked: true }],
    dorm: true,
    status: "tolangan",
    avgScore: 87,
    birthDate: "2011-03-14",
    enrolledAt: "2024-09-02",
  },
  {
    key: "s-002",
    fullName: "Jasur Rahimov",
    gender: "ogil",
    grade: "10-B",
    subjects: ["Matematika", "SAT"],
    parents: [{ fullName: "Bahodir Rahimov", phone: "+998932221008", telegramLinked: true }],
    dorm: true,
    status: "qisman",
    avgScore: 74,
    birthDate: "2010-07-22",
    enrolledAt: "2023-09-04",
  },
  {
    key: "s-003",
    fullName: "Madina Yusupova",
    gender: "qiz",
    grade: "8-A",
    subjects: ["Kimyo", "Biologiya"],
    parents: [{ fullName: "Nodira Yusupova", phone: "+998975553190", telegramLinked: false }],
    dorm: false,
    status: "qarz",
    avgScore: 91,
    birthDate: "2012-01-09",
    enrolledAt: "2025-01-15",
  },
  {
    key: "s-004",
    fullName: "Sardor Toshmatov",
    gender: "ogil",
    grade: "11-A",
    subjects: ["SAT", "English"],
    parents: [{ fullName: "Akmal Toshmatov", phone: "+998998704412", telegramLinked: true }],
    dorm: true,
    status: "tolangan",
    avgScore: 82,
    birthDate: "2009-11-30",
    enrolledAt: "2022-09-01",
  },
  {
    key: "s-005",
    fullName: "Zarina Abdullayeva",
    gender: "qiz",
    grade: "7-B",
    subjects: ["Rus tili", "Matematika"],
    parents: [{ fullName: "Gulnora Abdullayeva", phone: "+998914047721", telegramLinked: true }],
    dorm: false,
    status: "tolangan",
    avgScore: 68,
    birthDate: "2013-05-18",
    enrolledAt: "2024-09-02",
  },
  {
    key: "s-006",
    fullName: "Bekzod Ergashev",
    gender: "ogil",
    grade: "10-A",
    subjects: ["IT", "Nemis tili"],
    parents: [{ fullName: "Shoxrux Ergashev", phone: "+998946100255", telegramLinked: false }],
    dorm: true,
    status: "qarz",
    avgScore: 79,
    birthDate: "2010-02-03",
    enrolledAt: "2023-09-04",
  },
];

const FIRST: [string, boolean][] = [
  ["Diyora", true],
  ["Otabek", false],
  ["Malika", true],
  ["Bobur", false],
  ["Sevara", true],
  ["Ulug'bek", false],
  ["Nilufar", true],
  ["Javohir", false],
  ["Shahzoda", true],
  ["Islom", false],
  ["Mohira", true],
  ["Temur", false],
];
const LAST = [
  "Nazarov",
  "Saidova",
  "Qodirov",
  "Mirzayeva",
  "Xolmatov",
  "Usmonova",
  "Aliyev",
  "Sobirova",
  "Ismoilov",
  "Tursunova",
  "Jo'rayev",
  "Hamidova",
];
const PARENT_FIRST = ["Rustam", "Feruza", "Anvar", "Lola", "Sherali", "Mavluda"];
const GRADES = [
  "5-A",
  "6-A",
  "6-B",
  "7-A",
  "7-B",
  "8-A",
  "8-B",
  "9-A",
  "9-B",
  "10-A",
  "10-B",
  "11-A",
];
const PAIRS: [string, string][] = [
  ["English", "Matematika"],
  ["IT", "English"],
  ["SAT", "Matematika"],
  ["Kimyo", "Biologiya"],
  ["Rus tili", "English"],
  ["Nemis tili", "IT"],
  ["Matematika", "Kimyo"],
  ["Biologiya", "English"],
];
const STATUS: PayStatus[] = ["tolangan", "tolangan", "qisman", "tolangan", "qarz"];

/** 23 ta generatsiya qilingan o'quvchi (maketdagi generator bilan bir xil) */
function generated(count: number): SampleStudent[] {
  return Array.from({ length: count }, (_, i) => {
    const [first, female] = FIRST[i % FIRST.length];
    const lastBase = LAST[(i * 5 + Math.floor(i / FIRST.length)) % LAST.length].replace(/a$/, "");
    const last = female ? `${lastBase}a` : lastBase;
    const parentName = `${PARENT_FIRST[i % PARENT_FIRST.length]} ${lastBase}${i % 2 ? "a" : ""}`;
    const phone = `+9989${i % 10}${String(100 + ((i * 37) % 900))}${String(10 + ((i * 13) % 90))}${String(10 + ((i * 29) % 90))}`;
    const parents = [{ fullName: parentName, phone, telegramLinked: i % 4 !== 0 }];
    // Ba'zi o'quvchilarda ikkala ota-ona ham ro'yxatda
    if (i % 5 === 1) {
      parents.push({
        fullName: `${i % 2 ? "Bahrom" : "Zulfiya"} ${lastBase}${i % 2 ? "" : "a"}`,
        phone: `+9989${(i + 3) % 10}${String(200 + ((i * 41) % 700))}${String(10 + ((i * 7) % 90))}${String(10 + ((i * 11) % 90))}`,
        telegramLinked: true,
      });
    }
    return {
      key: `s-${String(i + 7).padStart(3, "0")}`,
      fullName: `${first} ${last}`,
      gender: female ? "qiz" : "ogil",
      grade: GRADES[(i * 7) % GRADES.length],
      subjects: PAIRS[i % PAIRS.length],
      parents,
      dorm: i % 3 !== 0,
      status: STATUS[i % STATUS.length],
      avgScore: 58 + ((i * 17) % 40),
      birthDate: `${2009 + (i % 6)}-${String(1 + (i % 12)).padStart(2, "0")}-${String(3 + (i % 25)).padStart(2, "0")}`,
      enrolledAt: `${2022 + (i % 4)}-09-0${1 + (i % 5)}`,
    };
  });
}

/** Aziza'ning ukasi — bitta ota-onada ikki farzand (Dilnoza Karimova) */
const SIBLING: SampleStudent = {
  key: "s-031",
  fullName: "Kamron Karimov",
  gender: "ogil",
  grade: "5-A",
  subjects: ["Matematika", "English"],
  parents: [{ fullName: "Dilnoza Karimova", phone: "+998901234567", telegramLinked: true }],
  dorm: false,
  status: "tolangan",
  avgScore: 84,
  birthDate: "2015-06-21",
  enrolledAt: "2025-09-01",
};

/** Boshlang'ich sinf o'quvchilari (Prezident maktabiga tayyorlov fanlari) */
const PRIMARY: SampleStudent[] = [
  {
    key: "s-032",
    fullName: "Laylo Rahimova",
    gender: "qiz",
    grade: "3-A",
    subjects: ["Matematika (boshlang'ich)", "Mantiqiy fikrlash"],
    parents: [{ fullName: "Gulnora Rahimova", phone: "+998935550101", telegramLinked: false }],
    dorm: false,
    status: "tolangan",
    avgScore: 88,
    birthDate: "2017-04-11",
    enrolledAt: "2025-09-01",
  },
  {
    key: "s-033",
    fullName: "Sanjar Qosimov",
    gender: "ogil",
    grade: "4-B",
    subjects: ["English (boshlang'ich)", "Tanqidiy fikrlash"],
    parents: [{ fullName: "Akmal Qosimov", phone: "+998935550202", telegramLinked: true }],
    dorm: false,
    status: "qisman",
    avgScore: 79,
    birthDate: "2016-10-02",
    enrolledAt: "2024-09-02",
  },
];

/** Jami 32 ta faol o'quvchi */
export const STUDENTS: SampleStudent[] = [...FEATURED, ...generated(23), SIBLING, ...PRIMARY];

/** Zavuch yaratgan, direktor ko'rib chiqishini kutayotganlar (va bitta rad etilgan) — 4-bosqich */
export const REVIEW_STUDENTS: (Omit<
  SampleStudent,
  "status" | "avgScore" | "dorm" | "enrolledAt"
> & {
  review: "kutilmoqda" | "rad_etilgan";
  rejectReason?: string;
})[] = [
  {
    key: "r-001",
    fullName: "Bekzod Tursunov",
    gender: "ogil",
    grade: "7-A",
    subjects: ["Matematika", "IT"],
    parents: [{ fullName: "Shavkat Tursunov", phone: "+998935550303", telegramLinked: false }],
    birthDate: "2013-02-17",
    review: "kutilmoqda",
  },
  {
    key: "r-002",
    fullName: "Mohinur Aliyeva",
    gender: "qiz",
    grade: "2-A",
    subjects: ["English (boshlang'ich)", "Mantiqiy fikrlash"],
    parents: [{ fullName: "Feruza Aliyeva", phone: "+998935550404", telegramLinked: false }],
    birthDate: "2018-08-05",
    review: "kutilmoqda",
  },
  {
    key: "r-003",
    fullName: "Doniyor Ergashev",
    gender: "ogil",
    grade: "9-B",
    subjects: ["Kimyo", "Biologiya"],
    parents: [{ fullName: "Ravshan Ergashev", phone: "+998935550505", telegramLinked: false }],
    birthDate: "2011-12-30",
    review: "rad_etilgan",
    rejectReason: "Tug'ilganlik guvohnomasi nusxasi topshirilmagan",
  },
];

/** Har rol uchun bitta foydalanuvchi (dev "rolni almashtirish" va keyingi auth uchun) */
export const USERS: { role: string; fullName: string; login: string }[] = [
  { role: "direktor", fullName: "Maktab direktori", login: "direktor" },
  { role: "zavuch", fullName: "Dilfuza Rahmonova", login: "zavuch" },
  { role: "admin", fullName: "Shoira Xudoyberdiyeva", login: "buxgalter" },
  { role: "oqituvchi", fullName: "Nilufar Hasanova", login: "n.hasanova" },
  { role: "tarbiyachi", fullName: "Malika Sobirova", login: "m.sobirova" },
  { role: "psixolog", fullName: "Nargiza Rashidova", login: "psixolog" },
  { role: "oshpaz", fullName: "Rahmatullo Ergashev", login: "oshpaz" },
  { role: "otaona", fullName: "Dilnoza Karimova", login: "d.karimova" },
  { role: "oquvchi", fullName: "Aziza Karimova", login: "aziza.k" },
];

/** Test mavzulari (natijalar uchun) */
export const TOPICS: Record<string, string[]> = {
  English: ["Present Perfect", "Vocabulary — Unit 6", "Reading: main idea", "Conditionals"],
  Matematika: ["Kvadrat tenglamalar", "Funksiyalar", "Trigonometriya asoslari", "Progressiyalar"],
  IT: ["Sikllar (for, while)", "Shartlar (if/else)", "Massivlar", "Funksiyalar"],
  SAT: ["Reading — Evidence", "Math — Algebra", "Writing — Grammar"],
  Kimyo: ["Mol tushunchasi", "Kimyoviy bog'lanish", "Oksidlanish-qaytarilish"],
  Biologiya: ["Hujayra tuzilishi", "Genetika asoslari", "Fotosintez"],
  "Rus tili": ["Падежи", "Глаголы движения", "Причастие"],
  "Nemis tili": ["Perfekt", "Artikel und Kasus", "Modalverben"],
};

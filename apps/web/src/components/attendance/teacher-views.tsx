"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarX2, ClipboardCheck } from "lucide-react";
import {
  dayIndex,
  LESSONS,
  type ListResponse,
  tashkentToday,
  type TeacherDay,
  type TeacherGroup,
  type TimetableEntry,
} from "@toshbekov/shared";
import { LoadState } from "@/components/api/api-state";
import { WeekGrid } from "@/components/schedule/week-grid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Label, Select } from "@/components/ui/form";
import { t } from "@/i18n";
import { useApi } from "@/lib/api";
import { initials } from "@/lib/format";
import { AttendanceRoster } from "./attendance-roster";

const a = t.attendanceApi;
const s = t.scheduleApi;

/** Toshkent bo'yicha bugun (brauzerda aniqlanadi — SSR bilan farq qilmasligi uchun) */
export function useToday() {
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(tashkentToday()), []);
  return today;
}

function LessonRow({ l, date }: { l: TeacherDay["lessons"][number]; date: string }) {
  const lt = LESSONS[l.lesson - 1];
  const done = l.students > 0 && l.marked >= l.students;
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3">
      <div className="w-20 shrink-0">
        <p className="font-semibold">{s.lesson(l.lesson)}</p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {lt.start}–{lt.end}
        </p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {l.className} · {l.subject}
        </p>
        <p className="text-xs text-muted-foreground">
          {l.room} · {a.students(l.students)}
        </p>
      </div>
      <Badge variant={done ? "success" : l.marked ? "warning" : "default"}>
        {l.marked ? a.marked(l.marked, l.students) : a.notMarked}
      </Badge>
      <Button asChild size="sm" variant={done ? "outline" : "default"}>
        <Link href={`/oqituvchi/davomat?entry=${l.id}&date=${date}`}>
          <ClipboardCheck /> {a.open}
        </Link>
      </Button>
    </li>
  );
}

/** O'qituvchi → Bugun: bugungi darslari va davomat holati */
export function TeacherToday() {
  const today = useToday();
  const q = useApi<TeacherDay>(today ? `/api/teacher/day?date=${today}` : "");
  return (
    <Card>
      <CardHeader title={a.todayTitle} description={today ?? ""} />
      <CardContent className="px-0 pb-2">
        <LoadState
          loading={!today || (q.loading && !q.data)}
          error={q.error}
          empty={q.data?.lessons.length === 0}
          emptyTitle={a.noLessonsToday}
          emptyHint={a.noLessonsHint}
          onRetry={q.reload}
        >
          {q.data && today && (
            <ul className="divide-y">
              {q.data.lessons.map((l) => (
                <LessonRow key={l.id} l={l} date={today} />
              ))}
            </ul>
          )}
        </LoadState>
      </CardContent>
    </Card>
  );
}

/** O'qituvchi → Guruhlarim: jadvaldagi sinf + fan guruhlari va o'quvchilar */
export function TeacherGroups() {
  const q = useApi<{ items: TeacherGroup[] }>("/api/teacher/groups");
  return (
    <LoadState
      loading={q.loading && !q.data}
      error={q.error}
      empty={q.data?.items.length === 0}
      emptyTitle={a.noGroups}
      onRetry={q.reload}
    >
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {q.data?.items.map((g) => (
          <Card key={`${g.classId}|${g.subject}`}>
            <CardHeader
              title={`${g.className} · ${g.subject}`}
              description={`${a.students(g.students.length)} · ${a.perWeek(g.lessonsPerWeek)}`}
            />
            <CardContent>
              <ul className="space-y-2">
                {g.students.map((st) => (
                  <li key={st.id} className="flex items-center gap-2.5 text-sm">
                    <span className="grid size-7 place-items-center rounded-full bg-surface-soft text-[11px] font-bold text-primary">
                      {initials(st.fullName)}
                    </span>
                    {st.fullName}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </LoadState>
  );
}

/** O'qituvchi → Davomat: sana va dars tanlanadi, ro'yxat belgilanadi va saqlanadi */
export function TeacherAttendance() {
  const params = useSearchParams();
  const router = useRouter();
  const today = useToday();
  const [date, setDate] = useState<string>("");
  const [entry, setEntry] = useState<string>("");
  useEffect(() => {
    if (!today) return;
    setDate(params.get("date") ?? today);
    setEntry(params.get("entry") ?? "");
  }, [today, params]);
  const day = useApi<TeacherDay>(date ? `/api/teacher/day?date=${date}` : "");
  // Sana o'zgarsa — shu kunning birinchi darsi
  useEffect(() => {
    const lessons = day.data?.lessons ?? [];
    if (day.data?.date === date && lessons.length && !lessons.some((l) => l.id === entry))
      setEntry(lessons[0].id);
  }, [day.data, date, entry]);
  const future = !!today && date > today;
  const selected = day.data?.lessons.find((l) => l.id === entry);

  const go = (d: string, e: string) => {
    setDate(d);
    setEntry(e);
    router.replace(`/oqituvchi/davomat?date=${d}${e ? `&entry=${e}` : ""}`);
  };

  return (
    <Card>
      <CardHeader title={a.attTitle} description={a.attDesc} />
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="att-date" className="block">
              {a.date}
            </Label>
            <Input
              id="att-date"
              type="date"
              className="mt-1 w-44"
              value={date}
              max={today ?? undefined}
              onChange={(e) => go(e.target.value, "")}
            />
          </div>
          <div>
            <Label htmlFor="att-lesson" className="block">
              {a.pickLesson}
            </Label>
            <Select
              id="att-lesson"
              className="mt-1 w-72"
              value={entry}
              disabled={!day.data?.lessons.length}
              onChange={(e) => go(date, e.target.value)}
            >
              {day.data?.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {s.lesson(l.lesson)} · {l.className} · {l.subject}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {future ? (
          <EmptyState icon={CalendarX2} title={a.futureDate} />
        ) : (
          <LoadState
            loading={!date || (day.loading && !day.data)}
            error={day.error}
            empty={day.data?.lessons.length === 0 || dayIndex(date) === null}
            emptyTitle={a.noLessonsOnDate}
            onRetry={day.reload}
          >
            {selected && (
              <AttendanceRoster
                key={`${selected.id}|${date}`}
                entryId={selected.id}
                date={date}
                onSaved={day.reload}
              />
            )}
          </LoadState>
        )}
      </CardContent>
    </Card>
  );
}

/** Jadval (faqat ko'rish): o'qituvchi yoki o'quvchi — API rol doirasi bilan qaytaradi */
export function MyTimetable({ detail }: { detail: "teacher" | "student" }) {
  const q = useApi<ListResponse<TimetableEntry>>("/api/timetable");
  return (
    <Card>
      <CardHeader title={a.myWeek} />
      <CardContent>
        <LoadState
          loading={q.loading && !q.data}
          error={q.error}
          empty={q.data?.items.length === 0}
          emptyTitle={s.readOnlyEmpty}
          onRetry={q.reload}
        >
          {q.data && (
            <WeekGrid
              entries={q.data.items}
              detail={(e) =>
                detail === "teacher" ? `${e.className} · ${e.room}` : `${e.teacher} · ${e.room}`
              }
            />
          )}
        </LoadState>
      </CardContent>
    </Card>
  );
}

/** O'quvchi: bugungi darslar (o'z sinfi va 2 ta fani) */
export function MyTodayLessons() {
  const today = useToday();
  const q = useApi<ListResponse<TimetableEntry>>("/api/timetable");
  const d = today ? dayIndex(today) : null;
  const lessons = (q.data?.items ?? [])
    .filter((e) => e.day === d)
    .sort((x, y) => x.lesson - y.lesson);
  return (
    <Card>
      <CardHeader title={a.myToday} />
      <CardContent className="px-0 pb-2">
        <LoadState
          loading={!today || (q.loading && !q.data)}
          error={q.error}
          empty={!!q.data && lessons.length === 0}
          emptyTitle={a.noLessonsToday}
          onRetry={q.reload}
        >
          <ul className="divide-y">
            {lessons.map((l) => (
              <li key={l.id} className="flex items-center gap-4 px-5 py-3">
                <span className="w-12 text-sm font-bold tabular-nums">
                  {LESSONS[l.lesson - 1].start}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold">{l.subject}</p>
                  <p className="text-xs text-muted-foreground">
                    {l.teacher} · {l.room}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </LoadState>
      </CardContent>
    </Card>
  );
}

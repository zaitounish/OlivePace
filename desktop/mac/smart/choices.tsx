import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  BookOpen, Calendar, CalendarClock, Check, CheckCheck, ChevronLeft, ChevronRight, ChevronsUpDown, CircleDashed, Flag, Footprints,
  Hourglass, Leaf, Lightbulb, Play, RotateCcwClock, Tag, Target,
} from "lucide-react";
import { activeCategories } from "@/features/planning/categories";
import { categoryLabel, symbols } from "../shared/features/planning/category-symbols";
import { forToday } from "@/features/planning/planning";
import { weekFor } from "@/features/progress/progress";
import { playSound, soundIds, unlockSound, type Sound, type SoundPreferences } from "@/features/focus/sounds";
import { soundNames } from "../shared/features/focus/sound-names";
import { localDay, nameOf, shiftDay, type Category, type Data, type HabitSchedule, type Named, type Profile, type Task } from "@/features/workspace/model";
import type { Locale } from "@/lib/preferences";
import { targetText } from "../parts/habit-count";
import { clockText, dateText, dayText, minutesText, numerals, timeText, words } from "../text";
import { Choice, ChoiceAmong, ChoiceMany, type Driven, type Group, type Option } from "./choice";
import { parse, parseDate, parseMinutes, parseTime, type Kind } from "./parse";
import { nextTasks, suggestMinutes, usedMost } from "./suggest";

type Common = {
  locale: Locale;
  align?: "start" | "end";
  held?: boolean;
  query?: string;
  label?: string;
  button?: ReactNode;
} & Driven;

export const habitIcons = [Leaf, BookOpen, Footprints];
const lengths = [15, 25, 45, 60, 90];
const longest = 24 * 60;

export function Pill({ children, menu }: { children: ReactNode; menu?: boolean }) {
  return <span className="pu num" style={menu ? undefined : { padding: "0 9px" }}>{children}{menu ? <ChevronsUpDown className="i" /> : null}</span>;
}

export function CategoryChoice({ data, now, value, onChange, create, none, pending, without, ...p }: Common & {
  data: Data;
  now: number;
  none?: boolean;
  // A typed name that is not a category yet.
  pending?: string;
  without?: string;
  value: string | undefined;
  onChange: (id: string) => void;
  create?: (name: string) => void;
}) {
  const t = words(p.locale);
  const option = (category: Category): Option<string> => {
    const [Icon] = symbols[category.icon];
    const open = data.tasks.filter((task) => task.categoryId === category.id && !task.done && !task.archived).length;
    return {
      value: category.id,
      label: category.name,
      detail: open ? numerals(t(`${open} open`, `${open} مفتوحة`), p.locale) : t("No open tasks", "مفيش مهام مفتوحة"),
      color: category.color,
      icon: <span className="gm" style={{ ["--c" as string]: category.color }}><Icon className="i" /></span>,
    };
  };
  const active = activeCategories(data).filter((category) => category.id !== without);
  const most = usedMost(data, now);
  const suggested = most?.id === without ? null : most;
  const groups: Group<string>[] = suggested
    ? [
        { label: t("Suggested", "مقترح"), options: [option(suggested)] },
        { label: t("All categories", "كل التصنيفات"), options: active.filter((category) => category !== suggested).map(option) },
      ]
    : [{ options: active.map(option) }];
  if (none) groups.push({ options: [{ value: "", label: t("Uncategorized", "من غير تصنيف") }] });
  const current = data.categories?.find((category) => category.id === value);
  return (
    <Choice
      {...p}
      label={t("Category", "التصنيف")}
      value={value}
      groups={groups}
      onChange={onChange}
      search={create ? t("Find or create a category", "دوّر على تصنيف أو اعمل واحد جديد") : t("Find a category", "دوّر على تصنيف")}
      create={create}
      createLabel={(name) => t(`Create category “${name}”`, `اعمل تصنيف “${name}”`)}
      button={p.button ?? (
        <Pill menu>
          {current ? <span className="cat" style={{ ["--c" as string]: current.color, color: "inherit", fontSize: 13 }}><i /><span className="name">{current.name}</span></span>
            : pending ? <span className="name">{t(`New: ${pending}`, `جديد: ${pending}`)}</span> : t("Uncategorized", "من غير تصنيف")}
        </Pill>
      )}
    />
  );
}

export function TaskChoice({ data, now, value, onChange, create, none, all, ...p }: Common & {
  data: Data;
  now: number;
  none?: string;
  // A past session can also belong to a finished task.
  all?: boolean;
  value: string | null | undefined;
  onChange: (id: string | null) => void;
  create?: (name: string) => void;
}) {
  const t = words(p.locale);
  const today = localDay(now);
  const color = (task?: Task) => data.categories?.find((category) => category.id === task?.categoryId)?.color ?? "var(--quiet)";
  const option = (task: Task, detail?: string): Option<string | null> => ({
    value: task.id,
    label: nameOf(task, p.locale),
    detail,
    color: color(task),
    icon: <span className="cd" style={{ ["--c" as string]: color(task) }} />,
  });
  const due = (task: Task) => task.date === today
    ? task.dueTime && timeText(task.dueTime, p.locale)
    : task.date ? dateText(task.date, p.locale, { day: "numeric", month: "long" }) : undefined;
  const { next, block } = nextTasks(data, now);
  const rest = data.tasks.filter((task) => !task.done && !task.archived && task !== next && task !== block);
  const current = rest.filter((task) => forToday(task, today));
  const later = rest.filter((task) => !current.includes(task) && task.date).sort((a, b) => a.date.localeCompare(b.date));
  const groups: Group<string | null>[] = [
    {
      label: t("Suggested", "مقترح"),
      options: [...(next ? [option(next, t("Up next", "اللي بعده"))] : []), ...(block ? [option(block, t("In your calendar now", "في التقويم دلوقتي"))] : [])],
    },
    { label: t("Today", "النهارده"), options: current.map((task) => option(task, due(task))) },
    { label: t("Later", "بعدين"), options: later.map((task) => option(task, due(task))) },
    { label: t("No date", "من غير تاريخ"), options: rest.filter((task) => !current.includes(task) && !task.date).map((task) => option(task)) },
    { label: t("Done", "خلصت"), options: all ? data.tasks.filter((task) => (task.done && !task.archived) || (task.archived && task.id === value)).map((task) => option(task)) : [] },
    { options: [{ value: null, label: none ?? t("Focus without a task", "ركّز من غير مهمة") }] },
  ];
  const chosen = data.tasks.find((task) => task.id === value);
  return (
    <Choice
      {...p}
      label={t("Task", "المهمة")}
      value={value}
      groups={groups}
      onChange={onChange}
      search={t("Find a task", "دوّر على مهمة")}
      create={create}
      createLabel={(name) => t(`Create task “${name}”`, `اعمل مهمة “${name}”`)}
      button={p.button ?? <Pill menu><span className="name" dir="auto">{chosen ? nameOf(chosen, p.locale) : none ?? t("Focus without a task", "ركّز من غير مهمة")}</span></Pill>}
    />
  );
}

function shiftMonth(month: string, by: number) {
  return localDay(new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1, 12).getTime()).slice(0, 7);
}

function Month({ data, now, value, locale, weekLocale, pick }: {
  data: Data;
  now: number;
  value: string;
  locale: Locale;
  weekLocale: Locale;
  pick: (date: string) => void;
}) {
  const t = words(locale);
  const [day, setDay] = useState(value || localDay(now));
  const [month, setMonth] = useState(day.slice(0, 7));
  const grid = useRef<HTMLDivElement>(null);
  const first = `${month}-01`;
  const final = weekFor(shiftDay(`${shiftMonth(month, 1)}-01`, -1), weekLocale)[6]!;
  const days = weekFor(first, weekLocale);
  while (days.at(-1)! < final) days.push(shiftDay(days.at(-1)!, 1));
  const busy = new Set(data.tasks.filter((task) => !task.done && !task.archived).map((task) => task.date));
  const stop = days.includes(day) ? day : first;
  const rtl = locale === "ar-EG";
  const Before = rtl ? ChevronRight : ChevronLeft;
  const After = rtl ? ChevronLeft : ChevronRight;
  const keys = (event: KeyboardEvent) => {
    const by = ({ ArrowUp: -7, ArrowDown: 7, ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 } as Record<string, number>)[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    const next = shiftDay(stop, by);
    setDay(next);
    setMonth(next.slice(0, 7));
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus());
  };
  return (
    <>
      <hr />
      <div className="row" style={{ padding: "2px 4px 2px 9px" }}>
        <b style={{ fontWeight: 600 }}>{dateText(first, locale, { month: "long", year: "numeric" })}</b>
        <span className="sp" />
        <button type="button" className="ib" aria-label={t("Previous month", "الشهر اللي فات")} onClick={() => setMonth(shiftMonth(month, -1))}><Before className="i" style={{ width: 14, height: 14 }} /></button>
        <button type="button" className="ib" aria-label={t("Next month", "الشهر الجاي")} onClick={() => setMonth(shiftMonth(month, 1))}><After className="i" style={{ width: 14, height: 14 }} /></button>
      </div>
      <div ref={grid} className="mon num" onKeyDown={keys}>
        {days.slice(0, 7).map((date) => <span key={date} className="cap" aria-hidden="true">{dateText(date, locale, { weekday: "narrow" })}</span>)}
        {days.map((date) => (
          <button
            key={date}
            type="button"
            data-day={date}
            tabIndex={date === stop ? 0 : -1}
            aria-pressed={date === value}
            aria-label={dateText(date, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + (busy.has(date) ? t(", has tasks", "، فيه مهام") : "")}
            className={[date === value && "on", !date.startsWith(month) && "o2", busy.has(date) && "has"].filter(Boolean).join(" ")}
            onClick={() => pick(date)}
          >
            {numerals(String(Number(date.slice(8))), locale)}
          </button>
        ))}
      </div>
    </>
  );
}

export function DateChoice({ data, now, value, time, onChange, must, ...p }: Common & {
  // There is always a date, so "No date" is not offered.
  must?: boolean;
  data: Data;
  now: number;
  value: string | undefined;
  time?: string;
  onChange: (date: string, time?: string) => void;
}) {
  const t = words(p.locale);
  const today = localDay(now);
  const weekLocale = data.weekLocale ?? p.locale;
  const quick = (date: string, label: string): Option<string> => ({ value: date, label, detail: dateText(date, p.locale, { weekday: "short", day: "numeric" }) });
  // A typed time travels with its date as "2027-01-05T15:00".
  const pick = (chosen: string) => {
    const [date, at] = chosen.split("T");
    onChange(date!, at);
  };
  const pressed = value || undefined;
  return (
    <Choice
      {...p}
      label={p.label ?? t("Date", "التاريخ")}
      value={value}
      groups={[{
        options: [
          quick(today, t("Today", "النهارده")),
          quick(shiftDay(today, 1), t("Tomorrow", "بكره")),
          quick(shiftDay(weekFor(today, weekLocale)[0]!, 7), t("Next week", "الأسبوع الجاي")),
          ...(must ? [] : [{ value: "", label: t("No date", "من غير تاريخ") }]),
        ],
      }]}
      onChange={pick}
      search={t("Try “next fri” or “5 jan 3pm”", "جرّب “يوم الأحد” أو “بكره الساعة ٣ العصر”")}
      parse={(text) => {
        const found = parseDate(text, { now, weekLocale });
        return found ? {
          value: found.time ? `${found.date}T${found.time}` : found.date,
          label: dayText(found.date, now, p.locale, found.time),
          detail: dateText(found.date, p.locale, { day: "numeric", month: "long" }),
          icon: <Calendar className="i" />,
        } : undefined;
      }}
      empty={t("Not a date yet. Try “tomorrow” or “5 jan”.", "لسه مش تاريخ. جرّب “بكره” أو “يوم الأحد”.")}
      after={(choose) => <Month data={data} now={now} value={pressed ?? ""} locale={p.locale} weekLocale={weekLocale} pick={choose} />}
      button={p.button ?? (
        <Pill>
          {pressed ? dateText(pressed, p.locale, { day: "numeric", month: "short", year: "numeric" }) + (time ? `${t(",", "،")} ${timeText(time, p.locale)}` : "") : t("No date", "من غير تاريخ")}
        </Pill>
      )}
    />
  );
}

export function TimeChoice({ now, value, onChange, none, ...p }: Common & { now: number; none?: boolean; value: string; onChange: (time: string) => void }) {
  const t = words(p.locale);
  const hours = Array.from({ length: 18 }, (_, index) => `${String(index + 6).padStart(2, "0")}:00`);
  const times = [...new Set([...hours, ...(value ? [value] : [])])].sort();
  return (
    <Choice
      {...p}
      label={p.label ?? t("Time", "الوقت")}
      value={value}
      groups={[
        { options: none ? [{ value: "", label: t("No time", "من غير وقت") }] : [] },
        { options: times.map((time) => ({ value: time, label: timeText(time, p.locale) })) },
      ]}
      onChange={onChange}
      search={t("Try “3pm” or “15:30”", "جرّب “الساعة ٣ العصر” أو “١٥:٣٠”")}
      parse={(text) => {
        const time = parseTime(text, now);
        return time ? { value: time, label: timeText(time, p.locale) } : undefined;
      }}
      empty={t("Not a time yet. Try “3pm”.", "لسه مش وقت. جرّب “الساعة ٣ العصر”.")}
      button={p.button ?? <Pill>{value ? timeText(value, p.locale) : t("No time", "من غير وقت")}</Pill>}
    />
  );
}

export function LengthChoice({ data, title, value, onChange, none, most = longest, ...p }: Common & {
  // Offers "None", which is saved as 0.
  none?: boolean;
  most?: number;
  data: Data;
  title?: string;
  value: number | undefined;
  onChange: (minutes: number) => void;
}) {
  const t = words(p.locale);
  const last = title ? suggestMinutes(title, data) : null;
  const common = [...new Set([...lengths, ...(value ? [value] : [])])].filter((minutes) => minutes !== last).sort((a, b) => a - b);
  return (
    <Choice
      {...p}
      label={p.label ?? t("Length", "المدة")}
      value={value}
      groups={[
        { label: t("Suggested", "مقترح"), options: last ? [{ value: last, label: minutesText(last, p.locale), detail: t("Last time you did this", "آخر مرة عملتها") }] : [] },
        { options: [...(none ? [{ value: 0, label: t("None", "مفيش") }] : []), ...common.map((minutes) => ({ value: minutes, label: minutesText(minutes, p.locale) }))] },
      ]}
      onChange={onChange}
      search={t("Try “45” or “1h 30”", "جرّب “٤٥” أو “ساعة ونص”")}
      parse={(text) => {
        const minutes = parseMinutes(text);
        return minutes && minutes <= most ? { value: minutes, label: minutesText(minutes, p.locale), icon: <Hourglass className="i" /> } : undefined;
      }}
      empty={t("Type minutes, or “1h 30”.", "اكتب الدقايق، أو “ساعة ونص”.")}
      button={p.button ?? <Pill>{value ? minutesText(value, p.locale) : t("None", "مفيش")}</Pill>}
    />
  );
}

export function LinksChoice({ data, values, inherited, onChange, ...p }: Common & {
  data: Data;
  values: string[];
  inherited?: { habits: string[]; goals: string[] };
  onChange: (ids: string[]) => void;
}) {
  const t = words(p.locale);
  const linked = (item: Named) => values.includes(item.id);
  const via = t("Via category", "من التصنيف");
  const goals = [...data.goals].sort((a, b) => Number(a.done) - Number(b.done));
  const habits = data.habits.filter((habit) => !habit.archived || linked(habit));
  return (
    <ChoiceMany
      {...p}
      label={t("Links", "الروابط")}
      values={values}
      groups={[
        { label: t("Goals", "الأهداف"), options: goals.map((goal) => ({
          value: goal.id, label: nameOf(goal, p.locale), icon: <Target className="i" />,
          detail: [goal.done ? t("Reached", "اتحقّقت") : "", inherited?.goals.includes(goal.id) ? via : ""].filter(Boolean).join(" · ") || undefined,
        })) },
        { label: t("Habits", "العادات"), options: habits.map((habit, index) => {
          const Icon = habitIcons[index % habitIcons.length]!;
          return {
            value: habit.id, label: nameOf(habit, p.locale), icon: <Icon className="i" />,
            detail: inherited?.habits.includes(habit.id) ? via : undefined,
          };
        }) },
      ]}
      onChange={onChange}
      search={t("Find a goal or habit", "دوّر على هدف أو عادة")}
      button={p.button ?? <Pill menu>{values.length ? numerals(t(`${values.length} linked`, `${values.length} مرتبطين`), p.locale) : t("None", "مفيش")}</Pill>}
    />
  );
}

export function ActivityChoice({ activities, value, onChange, ...p }: Common & {
  activities: string[];
  value: string;
  onChange: (activity: string) => void;
}) {
  const t = words(p.locale);
  const unique = [...new Set([...activities, ...(value ? [value] : [])].map((name) => name.trim()).filter(Boolean))];
  return (
    <Choice
      {...p}
      label={p.label ?? t("Activity category", "تصنيف النشاط")}
      value={value}
      groups={[
        { options: [{ value: "", label: t("No activity category", "من غير تصنيف نشاط"), icon: <CircleDashed className="i" /> }] },
        { options: unique.map((name) => ({ value: name, label: name, icon: <Tag className="i" /> })) },
      ]}
      onChange={onChange}
      search={t("Find or create an activity", "دوّر على نشاط أو اعمل واحد جديد")}
      create={(name) => onChange(name.slice(0, 60))}
      createLabel={(name) => t(`Create activity “${name}”`, `اعمل نشاط “${name}”`)}
      button={p.button ?? <Pill menu><span className="name" dir="auto">{value || t("None", "مفيش")}</span></Pill>}
    />
  );
}

export function SoundChoice({ value, onChange, audio, ...p }: Common & { value: Sound; onChange: (value: Sound) => void; audio: SoundPreferences }) {
  const t = words(p.locale);
  return (
    <Choice
      {...p}
      label={p.label ?? t("Sound", "الصوت")}
      value={value}
      groups={[{ options: soundIds.map((sound) => ({
        value: sound,
        label: t(...soundNames[sound]),
        action: sound === "silent" ? undefined : (
          <button type="button" className="ib" aria-label={`${t("Preview sound", "جرّب الصوت")} · ${t(...soundNames[sound])}`}
            onClick={() => void unlockSound(audio).then((ready) => { if (ready) playSound(sound); })}>
            <Play className="i" style={{ width: 14, height: 14 }} />
          </button>
        ),
      })) }]}
      onChange={onChange}
      button={p.button ?? <Pill menu>{t(...soundNames[value])}</Pill>}
    />
  );
}

export function ProfileChoice({ data, value, title, onChange, create, ...p }: Common & {
  data: Data;
  value: string;
  title?: string;
  onChange: (id: string) => void;
  create?: (name: string) => void;
}) {
  const t = words(p.locale);
  const profiles = [data.defaults ?? data.profile, ...data.profiles];
  const unique = profiles.filter((profile, index) => profiles.findIndex((item) => item.id === profile.id) === index);
  const current = unique.find((profile) => profile.id === value);
  return (
    <Choice
      {...p}
      label={t("Profile", "البروفايل")}
      value={value}
      groups={[{ options: unique.map((profile) => ({ value: profile.id, label: nameOf(profile, p.locale) })) }]}
      onChange={onChange}
      search={create ? t("Find or create a profile", "دوّر على بروفايل أو اعمل واحد جديد") : t("Find a profile", "دوّر على بروفايل")}
      create={create}
      createLabel={(name) => t(`Create profile “${name}”`, `اعمل بروفايل “${name}”`)}
      button={p.button ?? <Pill menu><span className="name" dir="auto">{current ? nameOf(current, p.locale) : title || t("New profile", "بروفايل جديد")}</span></Pill>}
    />
  );
}

export function PriorityChoice({ value, onChange, ...p }: Common & { value: 0 | 1 | 2 | undefined; onChange: (value: 0 | 1 | 2) => void }) {
  const t = words(p.locale);
  const names = [t("Low", "قليلة"), t("Medium", "متوسطة"), t("High", "عالية")];
  return (
    <Choice
      {...p}
      label={t("Priority", "الأولوية")}
      value={value}
      groups={[{ options: ([2, 1, 0] as const).map((priority) => ({
        value: priority,
        label: names[priority]!,
        icon: priority === 2 ? <Flag className="i" /> : undefined,
      })) }]}
      onChange={onChange}
      button={p.button ?? <Pill menu>{value === undefined ? t("Priority", "الأولوية") : names[value]}</Pill>}
    />
  );
}


export function RepeatChoice({ value, onChange, ...p }: Common & { value: Repeat; onChange: (value: Repeat) => void }) {
  const t = words(p.locale);
  const names = { never: t("Never", "من غير تكرار"), daily: t("Every day", "كل يوم"), weekly: t("Every week", "كل أسبوع") };
  return (
    <Choice
      {...p}
      label={t("Repeat", "التكرار")}
      value={value}
      groups={[{ options: [
        { value: null, label: names.never },
        { value: "daily", label: names.daily },
        { value: "weekly", label: names.weekly, detail: t("on the due day", "في نفس اليوم") },
      ] }]}
      onChange={onChange}
      button={p.button ?? <Pill menu>{names[value ?? "never"]}</Pill>}
    />
  );
}
type Repeat = "daily" | "weekly" | null;

// A monthly habit, or one with its own run of days, comes from the web and can have a higher target.
export function TargetChoice({ value, onChange, rule = {}, limit = 7, ...p }: Common & {
  value: number;
  onChange: (value: number) => void;
  rule?: Pick<HabitSchedule, "period" | "every">;
  limit?: number;
}) {
  const t = words(p.locale);
  const step = Math.ceil(limit / 31);
  const targets = Array.from({ length: limit }, (_, index) => index + 1).filter((days) => days % step === 0 || days === limit || days === value);
  return (
    <Choice
      {...p}
      label={rule.period && rule.period !== "week" ? t("Target", "الهدف") : t("Weekly target", "الهدف الأسبوعي")}
      value={value}
      groups={[{ options: targets.map((days) => ({ value: days, label: targetText(days, rule, p.locale) })) }]}
      onChange={onChange}
      button={p.button ?? <Pill menu>{targetText(value, rule, p.locale)}</Pill>}
    />
  );
}

export function spanText(from: number, to: number, locale: Locale) {
  return `${clockText(from, locale)} – ${clockText(to, locale)}`;
}

function localTime(ms: number) {
  return new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

// A start and a length, typed as "2-3:30pm" or picked.
export function SpanChoice({ now, from, to, past, free, onChange, ...p }: Common & {
  now: number;
  from?: number;
  to?: number;
  past?: boolean;
  free: (minutes: number) => number;
  onChange: (time: string, minutes: number) => void;
}) {
  const t = words(p.locale);
  type Span = { time: string; minutes: number };
  const option = (start: number, minutes: number, detail: string): Option<Span> => ({
    value: { time: localTime(start), minutes },
    label: spanText(start, start + minutes * 60_000, p.locale),
    detail,
  });
  const held = from !== undefined && to !== undefined ? (to - from) / 60_000 : 60;
  const next = free(held);
  const spans = [...new Set([...lengths, held])].sort((a, b) => a - b);
  return (
    <Choice<Span>
      {...p}
      label={t("Time", "الوقت")}
      value={from === undefined || to === undefined ? undefined : { time: localTime(from), minutes: held }}
      groups={past
        ? [{ options: spans.map((minutes) => option(free(minutes) - minutes * 60_000, minutes, minutesText(minutes, p.locale))) }]
        : [
            { label: t("Suggested", "مقترح"), options: next === from ? [] : [option(next, held, t("Next free time today", "أقرب وقت فاضي النهارده"))] },
            { options: spans.map((minutes) => option(from ?? next, minutes, minutesText(minutes, p.locale))) },
          ]}
      onChange={(span) => onChange(span.time, span.minutes)}
      search={t("Try “2-3:30pm”", "جرّب “١٤:٠٠ - ١٥:٣٠”")}
      parse={(text) => {
        const found = parse(text, { kind: "session", now, weekLocale: p.locale, categories: [] });
        const start = found.range?.from ?? found.time;
        if (!start) return undefined;
        const day = localDay(now);
        const begins = Date.parse(`${day}T${start}`);
        const minutes = found.range ? (Date.parse(`${day}T${found.range.to}`) - begins) / 60_000 : found.minutes ?? held;
        return minutes > 0 ? option(begins, minutes, minutesText(minutes, p.locale)) : undefined;
      }}
      empty={t("Not a time yet. Try “2-3:30pm”.", "لسه مش وقت. جرّب “١٤:٠٠ - ١٥:٣٠”.")}
      button={p.button ?? <Pill>{from === undefined || to === undefined ? t("None", "مفيش") : spanText(from, to, p.locale)}</Pill>}
    />
  );
}

export function CategoriesChoice({ data, values, onChange, ...p }: Common & { data: Data; values: string[]; onChange: (ids: string[]) => void }) {
  const t = words(p.locale);
  return (
    <ChoiceMany {...p} label={t("Linked categories", "التصنيفات المرتبطة")} values={values}
      groups={[{ options: (data.categories ?? []).filter(item => item.status === "active" || values.includes(item.id)).map(item => ({
        value: item.id, label: item.name,
        icon: <span className="cd" style={{ ["--c" as string]: item.color ?? "var(--quiet)" }} />,
      })) }]}
      onChange={onChange} search={t("Find a category", "دوّر على تصنيف")}
      button={<Pill menu>{values.length ? numerals(t(`${values.length} linked`, `${values.length} مرتبطين`), p.locale) : t("None", "مفيش")}</Pill>} />
  );
}

export function TasksChoice({ data, values, onChange, ...p }: Common & { data: Data; values: string[]; onChange: (ids: string[]) => void }) {
  const t = words(p.locale);
  const color = (task: Task) => data.categories?.find((category) => category.id === task.categoryId)?.color ?? "var(--quiet)";
  return (
    <ChoiceMany
      {...p}
      label={t("Linked tasks", "المهام المرتبطة")}
      values={values}
      groups={[{ options: data.tasks.filter((task) => !task.archived || values.includes(task.id)).map((task) => ({
        value: task.id,
        label: nameOf(task, p.locale),
        icon: <span className="cd" style={{ ["--c" as string]: color(task) }} />,
      })) }]}
      onChange={onChange}
      search={t("Find a task", "دوّر على مهمة")}
      button={p.button ?? <Pill menu>{values.length ? numerals(t(`${values.length} linked`, `${values.length} مرتبطين`), p.locale) : t("None", "مفيش")}</Pill>}
    />
  );
}

export function KindChoice({ value, onChange, ...p }: Common & { value: Kind; onChange: (value: Kind) => void }) {
  const t = words(p.locale);
  const kinds: [Kind, typeof Check, string][] = [
    ["task", Check, t("Task", "مهمة")],
    ["idea", Lightbulb, t("Idea", "فكرة")],
    ["habit", CheckCheck, t("Habit", "عادة")],
    ["goal", Target, t("Goal", "هدف")],
    ["block", CalendarClock, t("Time block", "فترة في التقويم")],
    ["session", RotateCcwClock, t("Past session", "جلسة فاتت")],
  ];
  const [, Icon, name] = kinds.find(([kind]) => kind === value)!;
  return (
    <Choice
      {...p}
      label={t("Kind", "النوع")}
      value={value}
      groups={[{ options: kinds.map(([kind, Symbol, label]) => ({ value: kind, label, icon: <Symbol className="i" /> })) }]}
      onChange={onChange}
      button={p.button ?? <><Icon className="i" />{name}<ChevronsUpDown className="i" /></>}
    />
  );
}

export function RoundsChoice({ value, onChange, ...p }: Common & { value: number; onChange: (value: number) => void }) {
  const t = words(p.locale);
  return (
    <Choice
      {...p}
      label={t("Rounds before a long break", "الجولات قبل الراحة الطويلة")}
      value={value}
      groups={[{ options: Array.from({ length: 12 }, (_, index) => ({ value: index + 1, label: numerals(index + 1, p.locale) })) }]}
      onChange={onChange}
      button={p.button ?? <Pill menu>{numerals(value, p.locale)}</Pill>}
    />
  );
}

export function RatingChoice({ value, onChange, ...p }: Common & { value: number; onChange: (value: number) => void }) {
  const t = words(p.locale);
  const name = (rating: number) => rating ? numerals(t(`${rating} of 5`, `${rating} من ٥`), p.locale) : t("Unrated", "من غير تقييم");
  return (
    <Choice
      {...p}
      label={t("Focus quality", "جودة التركيز")}
      value={value}
      groups={[{ options: [5, 4, 3, 2, 1, 0].map((rating) => ({ value: rating, label: name(rating) })) }]}
      onChange={onChange}
      button={p.button ?? <Pill menu>{name(value)}</Pill>}
    />
  );
}

export function AmbientChoice({ value, onChange, ...p }: Common & { value: Ambient; onChange: (value: Ambient) => void }) {
  const t = words(p.locale);
  const names: Record<Ambient, string> = { off: t("Off", "مقفول"), rain: t("Soft noise", "صوت هادي"), brown: t("Brown noise", "ضوضاء بنية") };
  return (
    <Choice
      {...p}
      label={t("Ambient sound", "صوت الخلفية")}
      value={value}
      groups={[{ options: (["off", "rain", "brown"] as const).map((sound) => ({ value: sound, label: names[sound] })) }]}
      onChange={onChange}
      button={p.button ?? <Pill menu>{names[value]}</Pill>}
    />
  );
}
type Ambient = Profile["sound"];

export function ParentChoice({ tasks, value, onChange, ...p }: Common & { tasks: Task[]; value: string | undefined; onChange: (id: string | undefined) => void }) {
  const t = words(p.locale);
  const chosen = tasks.find((task) => task.id === value);
  return (
    <Choice
      {...p}
      label={t("Parent task", "المهمة الأساسية")}
      value={value ?? ""}
      groups={[{ options: [{ value: "", label: t("None", "مفيش") }] }, { options: tasks.map((task) => ({ value: task.id, label: nameOf(task, p.locale) })) }]}
      onChange={(id) => onChange(id || undefined)}
      search={t("Find a task", "دوّر على مهمة")}
      button={p.button ?? <Pill menu><span className="name" dir="auto">{chosen ? nameOf(chosen, p.locale) : t("None", "مفيش")}</span></Pill>}
    />
  );
}

type Status = "all" | "open" | "done" | "archived" | "removed";
export const statusNames = (locale: Locale): Record<Status, string> => {
  const t = words(locale);
  return {
    all: t("All tasks", "كل المهام"), open: t("Open", "مفتوحة"), done: t("Done", "خلصت"),
    archived: t("Archived", "الأرشيف"), removed: t("Removed", "المحذوفات"),
  };
};

// "status:open" or "category:ID", where an empty ID is Uncategorized.
export function FilterChoice({ status, category, categories, onStatus, onCategory, ...p }: Common & {
  status: Status;
  category: string;
  categories: Category[];
  onStatus: (status: Status) => void;
  onCategory: (id: string) => void;
}) {
  const t = words(p.locale);
  const names = statusNames(p.locale);
  return (
    <ChoiceAmong
      {...p}
      label={t("Filter", "فلتر")}
      values={[`status:${status}`, `category:${category}`]}
      groups={[
        { label: t("Task status", "حالة المهمة"), options: (Object.keys(names) as Status[]).map((key) => ({ value: `status:${key}`, label: names[key] })) },
        { label: t("Category", "التصنيف"), options: [
          { value: "category:all", label: t("All categories", "كل التصنيفات") },
          ...categories.map((item) => ({ value: `category:${item.id}`, label: categoryLabel(t, item), icon: <span className="cd" style={{ ["--c" as string]: item.color }} /> })),
          { value: "category:", label: t("Uncategorized", "من غير تصنيف") },
        ] },
      ]}
      onPick={(picked) => {
        const [facet, key] = [picked.slice(0, picked.indexOf(":")), picked.slice(picked.indexOf(":") + 1)];
        if (facet === "status") onStatus(key as Status);
        else onCategory(key);
      }}
      search={t("Find a category", "دوّر على تصنيف")}
      button={p.button}
    />
  );
}

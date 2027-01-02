import type { SoundPreferences } from "../focus/sounds";
import type { Display } from "../focus/companion-window";
import { type Clock, type Interval, type Mode, minute, pauseClock, totalTime } from "../focus/clock";
import type { Locale, Palette, Theme } from "@/lib/preferences";

export const pages = [
  "today",
  "focus",
  "plan",
  "habits",
  "goals",
  "insights",
  "garden",
  "settings",
] as const;
export type Page = (typeof pages)[number];
export type Translate = (en: string, ar: string) => string;
export type Named = { id: string; title: string; ar?: string };
export const categoryIcons = ["folder", "book", "briefcase", "code", "heart", "leaf", "home", "star", "palette", "coffee"] as const;
export type Category = {
  id: string;
  name: string;
  description?: string;
  color: string;
  icon: (typeof categoryIcons)[number];
  createdAt: number;
  updatedAt: number;
  status: "active" | "archived" | "removed";
};
export type InsightGroup = "tasks" | "categories" | "activities";
export type InsightChart = "bars" | "donut" | "table";
export type Task = Named & {
  done: boolean;
  date: string;
  pinnedOn?: string;
  minutes: number;
  priority: number;
  category: string;
  categoryId?: string;
  completedCategoryId?: string | null;
  archivedBy?: string;
  removed?: boolean;
  parent?: string;
  habits?: string[];
  goals?: string[];
  completed?: string;
  repeat?: "daily" | "weekly";
  template?: string;
  occurrence?: string;
  queued?: boolean;
  archived?: boolean;
  dueTime?: string;
};
export type HabitSchedule = {
  days: number[];
  target: number;
  period?: "week" | "month" | "custom";
  every?: number;
};
export type Habit = Named & HabitSchedule & {
  previous?: (HabitSchedule & { until: string })[];
  categoryIds?: string[];
  checks: string[];
  rest: string[];
  archived?: boolean;
  since: string;
};
export type Goal = Named & {
  due: string;
  milestones: (Named & { done: boolean })[];
  categoryIds?: string[];
  done: boolean;
};
export type Entry = {
  id: string;
  mode: Mode | "manual";
  intervals: Interval[];
  note?: string;
  rating?: number;
  activity?: string;
  finished: number;
  habitIds?: string[];
  day: string;
};
export type Profile = Named & {
  mode: Mode;
  duration: number;
  short: number;
  long: number;
  rounds: number;
  autoBreak: boolean;
  autoFocus: boolean;
  activity: string;
  style: "circular" | "digital" | "minimal" | "bar";
  accent: string;
  background: "plain" | "morning" | "evening";
  sound: "off" | "rain" | "brown";
};
export type Block = Named & { from: number; to: number; taskId?: string };
export type Widget = {
  id: "timer" | "daily" | "tasks" | "habits" | "goals";
  hidden: boolean;
  large: boolean;
};
export type Data = {
  language?: Locale;
  theme?: "light" | "dark" | "system";
  palette?: Palette;
  floatingDisplay?: Display;
  zone?: string;
  layouts?: Partial<Record<"desktop" | "phone", Widget[]>>;
  categories?: Category[];
  planView?: "list" | "categories";
  insightGroup?: InsightGroup;
  insightChart?: InsightChart;
  tasks: Task[];
  habits: Habit[];
  goals: Goal[];
  history: Entry[];
  clock: Clock | null;
  rounds: number;
  selected: string | null;
  suggestion: number;
  breakProfile?: Profile;
  daily: number;
  oneOff?: Profile;
  defaults?: Profile;
  profile: Profile;
  profiles: Profile[];
  blocks: Block[];
  inbox: Named[];
  reviews: Record<string, string>;
  home: "today" | "focus";
  rewards: "off" | "minimal" | "full";
  companion: string;
  pot?: string;
  weekLocale?: Locale;
  dismissedDay?: string;
  inventory: string[];
  notifications: boolean;
  alertDevice?: string;
  audio?: SoundPreferences;
  shortcuts?: boolean;
};
export type Update = (changes: Partial<Data>) => void;
export type Screen = {
  data: Data;
  update: Update;
  now: number;
  t: Translate;
  locale: Locale;
  floatTimer: () => void;
  detached: boolean;
  device: string;
  palette: Palette;
  theme: Theme;
  go: (page: Page) => void;
};

export function localDay(ms: number) {
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset() * minute).toISOString().slice(0, 10);
}

export function dayStart(date: string) {
  return new Date(date + "T00:00:00").getTime();
}

export function shiftDay(day: string, offset: number) {
  const date = new Date(day + "T12:00:00");
  date.setDate(date.getDate() + offset);
  return localDay(date.getTime());
}

export function nameOf(item: Named, locale: Locale) {
  return locale === "ar-EG" && item.ar ? item.ar : item.title;
}

export function timeOf(ms: number, locale: Locale) {
  return new Date(ms).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
}

export function within(intervals: Interval[], from: number, to: number) {
  return intervals.reduce((sum, i) => sum + Math.max(0, Math.min(i.to, to) - Math.max(i.from, from)), 0);
}

export function allIntervals(data: Data, now: number) {
  const saved = data.history.flatMap((item) => item.intervals);
  return data.clock?.phase === "focus" ? saved.concat(pauseClock(data.clock, now).intervals) : saved;
}

export function minutesOn(data: Data, day: string, now: number) {
  return within(allIntervals(data, now), dayStart(day), dayStart(shiftDay(day, 1))) / minute;
}

export function habitDone(data: Data, habit: Habit, day: string) {
  return (
    habit.checks.includes(day) ||
    data.history.some((entry) => entry.day === day && entry.habitIds?.includes(habit.id))
  );
}

export function habitDates(entries: Entry[], habit: Habit) {
  return new Set([...habit.checks, ...entries.filter(e => e.habitIds?.includes(habit.id)).map(e => e.day)]);
}

export function goalTasks(data: Data, goal: Goal) {
  const categories = new Set(goal.categoryIds);
  return data.tasks.filter(task => {
    if (task.archived && !task.done) return false;
    const category = task.done && task.completedCategoryId !== undefined ? task.completedCategoryId : task.categoryId;
    return task.goals?.includes(goal.id) || (!!category && categories.has(category));
  });
}

export function goalProgress(data: Data, goal: Goal) {
  const items = goal.milestones.length ? goal.milestones : goalTasks(data, goal);
  return items.length ? items.filter((item) => item.done).length / items.length : Number(goal.done);
}

export function habitSources(tasks: Task[], intervals: Interval[], habits?: Habit[]) {
  const ids = new Set(intervals.map((i) => i.taskId));
  const links = new Set(tasks.filter((task) => ids.has(task.id)).flatMap((task) => task.habits ?? []));
  if (!habits) return [...links];
  // Each allocation carries its own category, even after a task moves mid-session.
  const categories = new Set(intervals.map(i => i.categoryId));
  return habits.filter(h => !h.archived &&
    (links.has(h.id) || h.categoryIds?.some(id => categories.has(id)))).map(h => h.id);
}

export function savedHabitSources(data: Data, intervals: Interval[], saved?: Pick<Entry, "intervals" | "habitIds">) {
  if (saved) {
    // Time corrections and splits with the same assignments must not re-link past work.
    const key = (i: Interval) => (i.taskId ?? "") + "/" + (i.categoryId ?? "");
    const before = new Set(saved.intervals.map(key));
    const after = new Set(intervals.map(key));
    if (before.size === after.size && [...after].every(k => before.has(k))) return saved.habitIds;
  }
  return habitSources(data.tasks, intervals, data.habits);
}

export function entryFrom(clock: Clock, tasks: Task[], now: number, habits: Habit[]): Entry | null {
  const { intervals } = pauseClock(clock, now);
  if (clock.phase === "break" || !totalTime(intervals)) return null;
  const finished = intervals.at(-1)!.to;
  return {
    id: clock.id,
    mode: clock.mode,
    intervals,
    activity: clock.activity,
    day: localDay(finished - 1),
    finished,
    habitIds: habitSources(tasks, intervals, habits),
  };
}

export function newTask(title: string, date: string): Task {
  return { id: crypto.randomUUID(), title, date, done: false, minutes: 0, category: "", priority: 0 };
}

export function emptyData(): Data {
  return {
    tasks: [],
    habits: [],
    goals: [],
    history: [],
    clock: null,
    rounds: 0,
    selected: null,
    suggestion: 0,
    daily: 90,
    blocks: [],
    inbox: [],
    reviews: {},
    profiles: [],
    home: "today",
    rewards: "minimal",
    companion: "Oli",
    inventory: [],
    notifications: false,
    profile: {
      id: "default",
      title: "Default",
      ar: "الأساسي",
      mode: "pomodoro",
      duration: 25,
      short: 5,
      long: 15,
      rounds: 4,
      autoBreak: false,
      autoFocus: false,
      activity: "",
      style: "circular",
      accent: "",
      background: "morning",
      sound: "off",
    },
  };
}

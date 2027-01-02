import { minute, pauseClock, type Interval } from "@/features/focus/clock";
import { assignCategory, resolveTaskCategory, taskChanges } from "@/features/planning/categories";
import { recurring } from "@/features/planning/planning";
import { linkTasks, targetLimit } from "@/features/progress/progress";
import {
  habitSources, localDay, newTask, shiftDay,
  type Block, type Category, type Data, type Entry, type Habit, type HabitSchedule, type Task,
} from "@/features/workspace/model";
import type { Shown } from "../sheets/open";
import type { Kind, Parsed } from "./parse";
import { fold } from "./suggest";

export type Problem = "name" | "long" | "days" | "block" | "session" | "category";
export type Overrides = {
  date?: string;
  time?: string | null;
  minutes?: number | null;
  priority?: 0 | 1 | 2 | null;
  repeat?: "daily" | "weekly" | null;
  category?: { id: string } | { name: string } | null;
  period?: HabitSchedule["period"];
  every?: number;
  categoryIds?: string[];
  days?: number[];
  target?: number;
  taskId?: string | null;
  milestones?: string[];
  links?: string[];
  idea?: string;
  preset?: Partial<Task>;
};
export type Values = {
  title: string;
  // "auto" is the day a task gets when nobody chose one.
  date: string;
  auto?: boolean;
  time?: string;
  minutes?: number;
  priority?: 0 | 1 | 2;
  repeat?: "daily" | "weekly";
  category?: { id: string } | { name: string };
  period?: HabitSchedule["period"];
  every?: number;
  categoryIds?: string[];
  links?: string[];
  days: number[];
  target: number;
  from?: number;
  to?: number;
  proposed?: boolean;
  overlap?: Block;
  taskId?: string;
};

export const mostLines = 50;
const longest: Record<Kind, number> = { task: 180, idea: 180, habit: 120, goal: 140, block: 180, session: 1000 };
const quarter = 15 * minute;

function chosen<T>(override: T | null | undefined, typed: T | undefined) {
  return override === undefined ? typed : override ?? undefined;
}

function at(day: string, time: string) {
  return +new Date(`${day}T${time}`);
}

function length(range: { from: string; to: string }) {
  const [from, to] = [range.from, range.to].map((time) => at("2000-01-03", time));
  return (to! - from!) / minute;
}

export function nextFree(blocks: Block[], from: number, minutes: number) {
  const snap = (ms: number) => Math.ceil(ms / quarter) * quarter;
  let start = snap(from);
  for (const block of [...blocks].sort((a, b) => a.from - b.from))
    if (block.from < start + minutes * minute && block.to > start) start = snap(block.to);
  return start;
}

function recorded(data: Data, now: number): Interval[] {
  const running = data.clock?.phase === "focus" ? pauseClock(data.clock, now).intervals : [];
  return [...data.history.flatMap((entry) => entry.intervals), ...running];
}

export function lastFree(data: Data, now: number, minutes: number) {
  let end = now;
  for (const span of recorded(data, now).sort((a, b) => b.to - a.to))
    if (span.to > end - minutes * minute && span.from < end) end = span.from;
  return end;
}

function named(title: string, tasks: Task[]) {
  const name = fold(title);
  if (name.length < 4) return undefined;
  const names = (task: Task) => [task.title, task.ar ?? ""].map(fold);
  return tasks.find((task) => names(task).includes(name)) ?? tasks.find((task) => names(task).some((item) => item.includes(name)));
}

// What the chips show and what adding saves both come from here.
export function resolve(kind: Kind, parsed: Parsed, overrides: Overrides, data: Data, now: number): Values {
  const today = localDay(now);
  const { preset } = overrides;
  const title = parsed.title.trim();
  const typed = new Set(parsed.spans.map((span) => span.field));
  const category = chosen(overrides.category, parsed.category ?? (preset?.categoryId ? { id: preset.categoryId } : undefined));
  const days = overrides.days ?? parsed.days ?? [0, 1, 2, 3, 4, 5, 6];
  const target = overrides.target ?? (typed.has("target") ? parsed.target! : days.length);
  const values: Values = { title, date: "", category, days, target };

  if (kind === "task") {
    const repeat = chosen(overrides.repeat, parsed.repeat);
    const picked = overrides.date ?? parsed.date;
    const date = (picked ?? preset?.date ?? today) || (repeat ? today : "");
    return {
      ...values,
      date,
      auto: picked === undefined,
      time: date ? chosen(overrides.time, parsed.time) : undefined,
      minutes: chosen(overrides.minutes, parsed.minutes),
      priority: chosen(overrides.priority, parsed.priority),
      repeat,
    };
  }
  if (kind === "habit" || kind === "goal") {
    const { categoryIds, links, period } = overrides;
    const linked = { ...values, categoryIds: categoryIds?.length ? categoryIds : undefined, links };
    if (kind === "goal") return { ...linked, date: overrides.date ?? parsed.date ?? "" };
    const every = period === "custom" ? overrides.every : undefined;
    // Only clamp after a schedule edit. Impossible typed weekly targets still need feedback.
    const edited = period !== undefined || overrides.days !== undefined || overrides.every !== undefined;
    const limit = targetLimit(period, days, every);
    return { ...linked, period, every, target: edited && limit > 0 ? Math.min(target, limit) : target };
  }
  if (kind !== "block" && kind !== "session") return values;

  // The parser moves a passed time to tomorrow, which is wrong for a past session.
  const dated = overrides.date || (typed.has("date") ? parsed.date : undefined);
  const start = chosen(overrides.time, parsed.range?.from ?? parsed.time);
  const minutes = chosen(overrides.minutes, parsed.range ? length(parsed.range) : parsed.minutes);
  const open = data.tasks.filter((task) => !task.archived && (kind === "session" || !task.done));
  const taskId = overrides.taskId === undefined ? named(title, open)?.id : overrides.taskId ?? undefined;
  if (kind === "session") {
    let from: number | undefined;
    let to: number | undefined;
    if (start) {
      from = at(dated ?? today, start);
      if (minutes) to = from + minutes * minute;
    } else if (minutes && (!dated || dated === today)) {
      to = lastFree(data, now, minutes);
      from = to - minutes * minute;
    }
    return { ...values, taskId, minutes, from, to, date: dated ?? today, auto: !dated };
  }
  const span = (minutes ?? 60) * minute;
  let from = start ? at(dated ?? today, start) : nextFree(data.blocks, dated && dated !== today ? at(dated, "09:00") : now, span / minute);
  if (start && !dated && from < now) from = at(shiftDay(today, 1), start);
  const to = from + span;
  return {
    ...values,
    taskId,
    minutes: span / minute,
    from,
    to,
    date: localDay(from),
    auto: !dated,
    proposed: !start,
    overlap: data.blocks.find((block) => block.from < to && block.to > from),
  };
}

function categoryFor(data: Data, wanted: Values["category"], now: number): { category?: Category; patch: Partial<Data> } | null {
  if (!wanted) return { patch: {} };
  if ("name" in wanted) return resolveTaskCategory(data, wanted.name, now);
  const category = data.categories?.find((item) => item.id === wanted.id && item.status === "active");
  return category ? { category, patch: {} } : null;
}

function habitItem(id: string, values: Values, now: number): Habit | null {
  const { title, days, target, period, every, categoryIds } = values;
  if (!days.length || !Number.isInteger(target) || target < 1 || target > targetLimit(period, days, every)
    || (period === "custom" && (!every || !Number.isInteger(every) || every < 1 || every > 3650))) return null;
  return {
    id, title, days, target, period: period === "week" ? undefined : period, every, categoryIds,
    checks: [], rest: [], since: localDay(now),
  };
}

export function toPatch(kind: Kind, parsed: Parsed, overrides: Overrides, data: Data, now: number): Partial<Data> | { error: Problem } {
  const values = resolve(kind, parsed, overrides, data, now);
  const { title } = values;
  const id = crypto.randomUUID();
  const inbox = overrides.idea ? { inbox: data.inbox.filter((item) => item.id !== overrides.idea) } : {};
  if (!title && kind !== "session" && kind !== "block") return { error: "name" };
  if (title.length > longest[kind]) return { error: "long" };

  if (kind === "idea") return { inbox: [{ id, title }, ...data.inbox] };

  if (kind === "habit") {
    const item = habitItem(id, values, now);
    if (!item) return { error: "days" };
    return {
      habits: [...data.habits, item],
      ...(overrides.links?.length ? { tasks: linkTasks(data.tasks, "habits", id, overrides.links) } : {}),
    };
  }

  if (kind === "goal") {
    const names = (overrides.milestones ?? []).map((name) => name.trim()).filter(Boolean);
    if (names.some((name) => name.length > 120)) return { error: "long" };
    const milestones = names.map((name) => ({ id: crypto.randomUUID(), title: name, done: false }));
    return {
      goals: [...data.goals, { id, title, due: values.date, milestones, done: false, categoryIds: values.categoryIds }],
      ...(overrides.links?.length ? { tasks: linkTasks(data.tasks, "goals", id, overrides.links) } : {}),
    };
  }

  const task = data.tasks.find((item) => item.id === values.taskId);
  if (kind === "block") {
    const name = title || task?.title;
    const { from = 0, to = 0 } = values;
    if (!name || from < 0 || !(to > from)) return { error: "block" };
    return { blocks: [...data.blocks, { id, title: name, from, to, taskId: task?.id }] };
  }

  const choice = categoryFor(data, values.category ?? (kind === "session" && task?.categoryId ? { id: task.categoryId } : undefined), now);
  if (!choice) return { error: "category" };

  if (kind === "session") {
    const { from, to } = values;
    if (from === undefined || to === undefined || from < 0 || !(to > from) || to > now
      || recorded(data, now).some((span) => span.from < to && from < span.to)) return { error: "session" };
    const intervals: Interval[] = [{ from, to, taskId: task?.id ?? null, ...assignCategory(choice.category) }];
    const entry: Entry = {
      id, mode: "manual", intervals, finished: to, day: localDay(to - 1),
      note: task ? undefined : title || undefined,
      habitIds: habitSources(data.tasks, intervals, data.habits),
    };
    return { ...choice.patch, history: [...data.history, entry].sort((a, b) => b.finished - a.finished) };
  }

  const added: Task = {
    ...newTask(title, values.date),
    ...overrides.preset,
    title,
    date: values.date,
    dueTime: values.time,
    minutes: values.minutes ?? overrides.preset?.minutes ?? 0,
    priority: values.priority ?? overrides.preset?.priority ?? 0,
    repeat: values.repeat,
    ...assignCategory(choice.category),
  };
  const tasks = recurring([added, ...data.tasks], localDay(now));
  return { ...choice.patch, ...taskChanges(data, tasks, now), ...inbox };
}

// The last line goes in first, so the list keeps the pasted order.
export function manyPatch(lines: Parsed[], overrides: Overrides, data: Data, now: number): Partial<Data> | { error: Problem } {
  let patch: Partial<Data> = {};
  for (const line of lines.slice(0, mostLines).reverse()) {
    const next = toPatch("task", line, overrides, { ...data, ...patch }, now);
    if ("error" in next) return next;
    patch = { ...patch, ...next };
  }
  return patch;
}

export function cleanLines(text: string) {
  return text.split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•–·]|[\d٠-٩]+[.)])(?:\s+|$)/, "").replace(/^\[[ xX]?\]\s+/, "").trim())
    .filter(Boolean);
}

// Everything the panel understood, carried over to the full sheet. Nothing is saved yet.
export function toSheet(kind: Kind, parsed: Parsed, overrides: Overrides, data: Data, now: number): (Shown & { links?: string[] }) | { error: Problem } | null {
  const values = resolve(kind, parsed, overrides, data, now);
  const { title } = values;
  const id = crypto.randomUUID();
  if (title.length > longest[kind]) return { error: "long" };
  const { category } = values;
  const known = category && "id" in category ? data.categories?.find((item) => item.id === category.id) : undefined;
  const labelled = { ...assignCategory(known), ...(category && "name" in category ? { category: category.name } : {}) };
  if (kind === "task") return {
    kind, idea: overrides.idea,
    item: {
      ...newTask(title, values.date), ...overrides.preset, title, date: values.date, dueTime: values.time,
      minutes: values.minutes ?? overrides.preset?.minutes ?? 0, priority: values.priority ?? overrides.preset?.priority ?? 0,
      repeat: values.repeat, ...labelled,
    },
  };
  if (kind === "habit") {
    const item = habitItem(id, values, now);
    return item ? { kind, item, links: values.links } : { error: "days" };
  }
  if (kind === "goal") {
    const milestones = (overrides.milestones ?? []).filter((name) => name.trim())
      .map((name) => ({ id: crypto.randomUUID(), title: name.trim().slice(0, 120), done: false }));
    return { kind, links: overrides.links, item: { id, title, due: values.date, milestones, done: false, categoryIds: values.categoryIds } };
  }
  const { from = now - quarter, to = from + (values.minutes ?? 15) * minute, taskId } = values;
  if (kind === "block") return { kind, item: { id, title, from, to, taskId } };
  if (kind === "session") return {
    kind,
    item: {
      id, mode: "manual", day: localDay(now), finished: to, note: taskId ? undefined : title || undefined,
      intervals: [{ from, to, taskId: taskId ?? null, ...(category ? labelled : assignCategory(data.categories?.find((item) => item.id === data.tasks.find((task) => task.id === taskId)?.categoryId))) }],
    },
  };
  return null;
}

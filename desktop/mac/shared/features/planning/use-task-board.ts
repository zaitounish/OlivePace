import { useDeferredValue, useMemo, useState } from "react";
import { minute, pauseClock, type Interval } from "@/features/focus/clock";
import { currentTime } from "@/features/sync/clock-source";
import { nameOf, type Category, type Data, type Screen, type Task } from "@/features/workspace/model";
import { moveCategory, moveTasks, nameKey, reorderTasks, tasksByCategory } from "@/features/planning/categories";
import { categoryLabel } from "./category-symbols";

export type Status = "all" | "open" | "done" | "archived" | "removed";
export type Group = {
  id: string;
  category?: Category;
  name: string;
  rows: Task[];
  total: number;
  done: number;
  planned: number;
  focused: number;
};
// Saves a change that can be taken back.
type Commit = (patch: Partial<Data>, message: string) => void;

function sums(spans: Interval[]) {
  const tasks = new Map<string, number>();
  const categories = new Map<string, number>();
  for (const span of spans) {
    const time = span.to - span.from;
    if (span.taskId) tasks.set(span.taskId, (tasks.get(span.taskId) ?? 0) + time);
    categories.set(span.categoryId ?? "", (categories.get(span.categoryId ?? "") ?? 0) + time);
  }
  return { tasks, categories };
}

export function useTaskBoard({ data, update, t, locale, now, commit }: Screen & { commit: Commit }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [selection, setSelection] = useState<Set<string>>();
  const [destination, setDestination] = useState("");
  const typed = useDeferredValue(query);
  const grouped = data.planView === "categories";
  const inactive = status === "archived" || status === "removed";
  const categories = (data.categories ?? []).filter((c) => c.status === "active" || (inactive && c.status === "archived"));
  const filtered = categoryFilter === "" || categories.some((c) => c.id === categoryFilter) ? categoryFilter : "all";
  const text = nameKey(typed);
  const matches = (value?: string) => nameKey(value ?? "").includes(text);
  const matchesCategory = (c?: Category) => matches(categoryLabel(t, c)) || (!!c?.description && matches(c.description));
  const byId = new Map(categories.map((c) => [c.id, c]));
  const all = data.tasks.filter((task) =>
    status === "removed" ? task.removed : status === "archived" ? task.archived && !task.removed : !task.archived);
  const tasks = all.filter((task) =>
    (filtered === "all" || (task.categoryId ?? "") === filtered) &&
    (status !== "open" || !task.done) &&
    (status !== "done" || task.done) &&
    (!text || matches(nameOf(task, locale)) || matches(task.title) || matchesCategory(byId.get(task.categoryId ?? ""))));
  const selected = tasks.filter((task) => selection?.has(task.id)).map((task) => task.id);

  // Only the running session changes from one tick to the next.
  const saved = useMemo(() => sums(data.history.flatMap((entry) => entry.intervals)), [data.history]);
  const running = sums(data.clock?.phase === "focus" ? pauseClock(data.clock, now).intervals : []);
  const spent = (key: "tasks" | "categories", id: string) =>
    Math.floor(((saved[key].get(id) ?? 0) + (running[key].get(id) ?? 0)) / minute);

  const visible = tasksByCategory(tasks);
  const totals = tasksByCategory(all);
  const groups: Group[] = [...categories, undefined].filter((c) => {
    const id = c?.id ?? "";
    if (filtered !== "all" && filtered !== id) return false;
    if (visible.has(id)) return true;
    // Without tasks there is nothing to show for the built-in one.
    if (!c) return false;
    if (inactive && !(status === "archived" && c.status === "archived")) return false;
    return (inactive || status === "all") && matchesCategory(c);
  }).map((category) => {
    const id = category?.id ?? "";
    const total = totals.get(id) ?? [];
    return {
      id, category, name: categoryLabel(t, category), rows: visible.get(id) ?? [], total: total.length,
      done: total.filter((task) => task.done).length,
      planned: total.reduce((sum, task) => sum + task.minutes, 0),
      focused: spent("categories", id),
    };
  });
  const locked = inactive || !!selection;
  return {
    query, status, filtered, grouped, inactive, tasks, groups, categories: byId, selection, selected, destination, locked,
    filtering: !!text || status !== "all" || filtered !== "all",
    focusedOn: (id: string) => spent("tasks", id),
    isOpen: (id: string) => !collapsed.includes(id),
    collapse: (id: string) => setCollapsed(collapsed.includes(id) ? collapsed.filter((key) => key !== id) : [...collapsed, id]),
    search: (value: string) => { setQuery(value); setSelection(undefined); },
    show: (next: Status) => { setStatus(next); setSelection(undefined); setCategoryFilter("all"); },
    showCategory: (id: string) => { setCategoryFilter(id); setSelection(undefined); },
    clear: () => { setQuery(""); setStatus("all"); setCategoryFilter("all"); setSelection(undefined); },
    select: (on: boolean) => { setSelection(on ? new Set() : undefined); setDestination(""); },
    selectAll: () => setSelection(new Set(selected.length === tasks.length ? [] : tasks.map((task) => task.id))),
    toggle: (id: string) => {
      const next = new Set(selection);
      if (!next.delete(id)) next.add(id);
      setSelection(next);
    },
    setDestination,
    canMove: !!selected.length && (!destination || byId.get(destination)?.status === "active"),
    moveSelected: (message: string) => {
      commit(moveTasks(data, selected, destination, currentTime()), message);
      setSelection(undefined);
    },
    moveTo: (id: string, group: string, message: string) => {
      if (!locked && tasks.some((row) => row.id === id && (row.categoryId ?? "") !== group))
        commit(moveTasks(data, [id], group, currentTime()), message);
    },
    order: (rows: Task[], id: string, target: string) => {
      if (!locked && id !== target && rows.some((row) => row.id === id)) update(reorderTasks(data, rows, id, target));
    },
    orderCategory: (id: string, target: string) => {
      if (!locked && target && id !== target && byId.has(id)) update(moveCategory(data, id, target, currentTime()));
    },
  };
}
export type Board = ReturnType<typeof useTaskBoard>;

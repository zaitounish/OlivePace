import { useEffect, useRef, useState, type MouseEvent } from "react";
import { activeCategories, archiveCategory, duplicateTask, moveCategory, moveTasks, reorderTasks, taskChanges, taskState, toggleDone } from "@/features/planning/categories";
import { forToday, pinForToday } from "@/features/planning/planning";
import { startFocus } from "@/features/focus/actions";
import type { Interval } from "@/features/focus/clock";
import { currentTime } from "@/features/sync/clock-source";
import { habitDone, localDay, nameOf, type Block, type Category, type Data, type Entry, type Habit, type Task } from "@/features/workspace/model";
import { desktopHost } from "@/lib/desktop";
import { popup } from "./popup";
import { macHost } from "./host";
import { Confirm } from "./sheets/confirm";
import type { MacScreen } from "./shell";

type Item = { id: string; label: string; enabled?: boolean; checked?: boolean; separator?: boolean };
export const line: Item = { id: "", label: "", separator: true };

// The menu stays open for a while, so the choice is applied to the data as it is by then.
export function useNativeMenu(screen: MacScreen) {
  const latest = useRef(screen);
  useEffect(() => { latest.current = screen; });
  const ask = async (items: Item[], point?: { x: number; y: number }) => {
    const clean = items.map((item) => ({ ...item, label: item.label.slice(0, 120) }));
    const native = macHost()?.popup ?? desktopHost()?.popup;
    if (!native) return popup(items, point);
    return native(clean).catch(() => null);
  };
  const open = (event: MouseEvent, items: Item[], pick: (id: string, now: MacScreen) => void) => {
    event.preventDefault();
    event.stopPropagation();
    void ask(items, event.detail || event.clientX ? { x: event.clientX, y: event.clientY } : undefined).then((id) => { if (id) pick(id, latest.current); });
  };
  return { open, ask, latest };
}

type Removal = { id: string; state: "archive" | "remove" };

export function useTaskMenu(screen: MacScreen) {
  const { t, locale } = screen;
  const { open, ask, latest } = useNativeMenu(screen);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const change = (id: string, make: (data: Data, task: Task) => Partial<Data>, message?: string) => {
    const { data, update, commit } = latest.current;
    const task = data.tasks.find((item) => item.id === id && !item.archived);
    if (!task) return;
    const patch = make(data, task);
    if (!Object.keys(patch).length) return;
    if (message) commit(patch, message);
    else update(patch);
  };
  const edit = (id: string) => {
    const item = latest.current.data.tasks.find((task) => task.id === id && !task.archived);
    if (item) latest.current.open({ kind: "task", item });
  };
  const move = async (task: Task) => {
    const { data } = latest.current;
    const chosen = await ask([
      ...activeCategories(data).slice(0, 39).map((category) => ({ id: category.id, label: category.name, checked: category.id === task.categoryId })),
      { id: "none", label: t("Uncategorized", "من غير تصنيف"), checked: !task.categoryId },
    ]);
    if (chosen) change(task.id, (now) => moveTasks(now, [task.id], chosen === "none" ? "" : chosen, currentTime()), t("Task moved", "المهمة اتنقلت"));
  };
  const show = (event: MouseEvent, task: Task, rows: Task[]) => {
    const { data } = screen;
    const at = rows.indexOf(task);
    const today = localDay(screen.now);
    const pinned = task.pinnedOn === today;
    const live = data.clock?.phase === "focus" && data.clock.taskId === task.id;
    open(event, [
      { id: "focus", label: t("Start focus", "ابدأ التركيز"), enabled: !task.done && !live },
      { id: "pin", label: pinned ? t("Unpin from Today", "شيل التثبيت من النهارده") : t("Pin to Today", "ثبّت في النهارده"),
        enabled: pinned || (!task.done && !forToday(task, today)) },
      { id: "queue", label: t("In focus queue", "في طابور التركيز"), checked: !!task.queued, enabled: !task.done },
      { id: "done", label: t("Done", "خلصت"), checked: task.done },
      line,
      { id: "edit", label: t("Edit task", "عدّل المهمة") },
      { id: "copy", label: t("Duplicate", "اعمل نسخة") },
      { id: "sub", label: t("Add subtask", "ضيف مهمة فرعية"), enabled: !task.parent },
      { id: "move", label: t("Move to category", "انقل لتصنيف") + "…" },
      line,
      { id: "up", label: t("Move up", "طلّع لفوق"), enabled: at > 0 },
      { id: "down", label: t("Move down", "نزّل لتحت"), enabled: at < rows.length - 1 },
      line,
      { id: "archive", label: t("Archive", "أرشفة") + "…" },
      { id: "remove", label: t("Remove task", "امسح المهمة") + "…" },
    ], (id) => {
      const now = currentTime();
      if (id === "focus") change(task.id, (data) => startFocus(data, task.id, now));
      if (id === "edit") edit(task.id);
      if (id === "pin") change(task.id, (data, latest) =>
        localDay(now) !== today || (latest.pinnedOn === today) !== pinned ? {} :
          { tasks: pinForToday(data.tasks, [task.id], pinned ? null : today) });
      if (id === "queue") change(task.id, (data) => ({ tasks: data.tasks.map((item) => item.id === task.id ? { ...item, queued: !item.queued } : item) }));
      if (id === "done") change(task.id, (data) => toggleDone(data, task.id, localDay(now)));
      if (id === "copy") change(task.id, (data, original) => taskChanges(data, [duplicateTask(original), ...data.tasks], now),
        `${t("Added", "اتضافت")}: ${nameOf(task, locale)}`);
      if (id === "sub") latest.current.add("task", { parent: task.id, categoryId: task.categoryId });
      if (id === "move") void move(task);
      if (id === "up" || id === "down") {
        const target = rows[at + (id === "up" ? -1 : 1)];
        if (target) change(task.id, (data) => {
          const visible = rows.flatMap((row) => data.tasks.find((item) => item.id === row.id) ?? []);
          return reorderTasks(data, visible, task.id, target.id);
        });
      }
      if (id === "archive" || id === "remove") setRemoval({ id: task.id, state: id });
    });
  };
  const doomed = screen.data.tasks.find((task) => task.id === removal?.id && !task.archived);
  const confirm = removal && doomed ? (
    <Confirm
      t={t}
      title={nameOf(doomed, locale)}
      action={removal.state === "remove" ? t("Remove task", "امسح المهمة") : t("Archive", "أرشفة")}
      close={() => setRemoval(null)}
      confirm={() => change(removal.id, (data) => taskState(data, removal.id, removal.state),
        removal.state === "remove" ? t("Task removed", "المهمة اتمسحت") : t("Task archived", "المهمة اتأرشفت"))}
    >
      {t("Focus history, linked work and subtasks are kept. You can restore the task in Plan.",
        "سجل التركيز والروابط والمهام الفرعية هيفضلوا موجودين. تقدر ترجّع المهمة من الخطة.")}
    </Confirm>
  ) : null;
  return { show, edit, archive: (task: Task) => setRemoval({ id: task.id, state: "archive" }), confirm };
}

export function useHabitMenu(screen: MacScreen) {
  const { t, locale } = screen;
  const { open, latest } = useNativeMenu(screen);
  const [archive, setArchive] = useState<string | null>(null);
  const change = (id: string, make: (habit: Habit) => Habit, message?: string) => {
    const { data, update, commit } = latest.current;
    const patch = { habits: data.habits.map((habit) => habit.id === id && !habit.archived ? make(habit) : habit) };
    if (message) commit(patch, message);
    else update(patch);
  };
  const edit = (id: string) => {
    const item = latest.current.data.habits.find((habit) => habit.id === id && !habit.archived);
    if (item) latest.current.open({ kind: "habit", item });
  };
  const show = (event: MouseEvent, habit: Habit) => {
    const day = localDay(screen.now);
    const resting = habit.rest.includes(day);
    open(event, [
      { id: "edit", label: t("Edit habit", "عدّل العادة") },
      { id: "rest", label: resting ? t("Undo rest day", "إلغاء الراحة") : t("Rest today", "راحة النهارده"), enabled: !habitDone(screen.data, habit, day) },
      line,
      { id: "archive", label: t("Archive", "أرشفة") + "…" },
    ], (id) => {
      if (id === "edit") edit(habit.id);
      if (id === "rest") change(habit.id, (item) => ({ ...item, rest: resting ? item.rest.filter((date) => date !== day) : [...new Set([...item.rest, day])] }),
        resting ? t("Rest day undone", "يوم الراحة اتلغى") : t("Rest day", "يوم راحة"));
      if (id === "archive") setArchive(habit.id);
    });
  };
  const doomed = screen.data.habits.find((habit) => habit.id === archive && !habit.archived);
  const confirm = doomed ? (
    <Confirm t={t} title={nameOf(doomed, locale)} action={t("Archive", "أرشفة")} close={() => setArchive(null)}
      confirm={() => change(doomed.id, (habit) => ({ ...habit, archived: true }), t("Habit archived", "العادة اتأرشفت"))}>
      {t("This pauses new check-ins. Your history and task links stay available when you restore the habit.",
        "هنوقّف التسجيلات الجديدة. السجل والمهام المرتبطة هيفضلوا موجودين لما ترجّع العادة.")}
    </Confirm>
  ) : null;
  return { show, edit, archive: (habit: Habit) => setArchive(habit.id), confirm };
}

export function useSessionMenu(screen: MacScreen) {
  const { t } = screen;
  const { open, latest } = useNativeMenu(screen);
  const [removal, setRemoval] = useState<string | null>(null);
  const show = (event: MouseEvent, entry: Entry) => open(event, [
    { id: "edit", label: t("Edit focus session", "عدّل الجلسة") },
    line,
    { id: "remove", label: t("Remove session", "امسح الجلسة") + "…" },
  ], (id) => {
    const item = latest.current.data.history.find((other) => other.id === entry.id);
    if (!item) return;
    if (id === "edit") latest.current.open({ kind: "session", item });
    if (id === "remove") setRemoval(item.id);
  });
  const doomed = screen.data.history.find((entry) => entry.id === removal);
  const confirm = doomed ? (
    <Confirm t={t} title={sessionTitle(screen, doomed.intervals) || doomed.note || t("Open focus", "تركيز حر")} action={t("Remove session", "امسح الجلسة")} close={() => setRemoval(null)}
      confirm={() => {
        const { data, commit } = latest.current;
        commit({ history: data.history.filter((entry) => entry.id !== doomed.id) }, t("Session removed", "الجلسة اتمسحت"));
      }}>
      {t("Its time will no longer count in your insights, habits or garden.", "وقتها مش هيتحسب في التقارير أو العادات أو الجنينة.")}
    </Confirm>
  ) : null;
  return { show, remove: (id: string) => setRemoval(id), confirm };
}

export function sessionTitle({ data, locale }: MacScreen, spans: Interval[]) {
  return [...new Set(spans.map((span) => span.taskId))].flatMap((id) => data.tasks.find((task) => task.id === id) ?? []).map((task) => nameOf(task, locale)).join(" · ");
}

export function useCategoryMenu(screen: MacScreen) {
  const { t } = screen;
  const { open, latest } = useNativeMenu(screen);
  return (event: MouseEvent, category: Category) => {
    const active = activeCategories(screen.data);
    const at = active.findIndex((item) => item.id === category.id);
    const archived = category.status === "archived";
    open(event, [
      { id: "edit", label: t("Edit category", "عدّل التصنيف") },
      ...(archived ? [] : [
        line,
        { id: "up", label: t("Move category up", "طلّع التصنيف لفوق"), enabled: at > 0 },
        { id: "down", label: t("Move category down", "نزّل التصنيف لتحت"), enabled: at < active.length - 1 },
      ]),
      line,
      archived ? { id: "restore", label: t("Restore category", "رجّع التصنيف") } : { id: "archive", label: t("Archive category", "أرشف التصنيف") + "…" },
      { id: "remove", label: t("Remove category", "امسح التصنيف") + "…" },
    ], (id) => {
      const { data, update, commit, open: show } = latest.current;
      const item = data.categories?.find((other) => other.id === category.id && other.status === category.status);
      if (!item) return;
      const now = currentTime();
      if (id === "edit") show({ kind: "category", item });
      if (id === "archive" || id === "remove") show({ kind: "category", item, mode: id });
      if (id === "restore") commit(archiveCategory(data, item.id, false, now), t("Category restored", "التصنيف رجع"));
      if (id === "up" || id === "down") {
        const target = activeCategories(data)[activeCategories(data).findIndex((other) => other.id === item.id) + (id === "up" ? -1 : 1)];
        if (target) update(moveCategory(data, item.id, target.id, now));
      }
    });
  };
}

export function startBlock({ data, update, go }: MacScreen, block: Block) {
  update(startFocus(data, block.taskId ?? null, currentTime()));
  go("focus");
}

export function useBlockMenu(screen: MacScreen) {
  const { t } = screen;
  const { open, latest } = useNativeMenu(screen);
  return (event: MouseEvent, block: Block) => open(event, [
    { id: "focus", label: t("Start focus", "ابدأ التركيز"), enabled: !screen.data.tasks.some((task) => task.id === block.taskId && task.archived) },
    { id: "edit", label: t("Edit time block", "عدّل الفترة") },
    line,
    { id: "remove", label: t("Remove", "امسح") },
  ], (id) => {
    const { data, commit, open: show } = latest.current;
    const item = data.blocks.find((other) => other.id === block.id);
    if (!item) return;
    if (id === "focus") startBlock(latest.current, item);
    if (id === "edit") show({ kind: "block", item });
    if (id === "remove") commit({ blocks: data.blocks.filter((other) => other !== item) }, t("Time block removed", "الفترة اتمسحت"));
  });
}

import { useState } from "react";
import { useDraft } from "@/features/workspace/use-draft";
import { localDay, nameOf, type Data, type Habit, type Screen } from "@/features/workspace/model";
import { changeSchedule, habitPeriod, targetLimit } from "@/features/progress/progress";
import { hasStaleCategories, saveLinks, shownLinks } from "./task-links";

// These make one rule together: a half from each device would be a rule nobody chose.
const scheduleKeys = ["days", "period", "target", "every", "previous", "since"] as const;

type HabitProblem = "name" | "days" | "every" | "target" | "category";

export function useHabitDraft({ data, t, locale, now }: Screen, habit: Habit, linked?: string[]) {
  const { existing, merge, canRemove, conflict } = useDraft(habit, data.habits, t);
  const [openedTasks] = useState(data.tasks);
  const [problem, setProblem] = useState<HabitProblem | null>(null);
  const [draft, setDraft] = useState(() => ({
    period: habit.period, every: habit.every, categoryIds: habit.categoryIds ?? [],
    title: nameOf(habit, locale), days: habit.days, target: habit.target, links: linked ?? shownLinks(data.tasks, "habits", habit.id),
  }));
  const { days, target, links, period, every, categoryIds } = draft;
  const title = draft.title.trim();
  const staleCategories = hasStaleCategories(data, categoryIds, habit.categoryIds);
  const limit = targetLimit(period, days, every);
  const invalid: HabitProblem | null = staleCategories ? "category"
    : !title ? "name"
    : !days.length ? "days"
    : period === "custom" && (!every || !Number.isInteger(every) || every < 1 || every > 3650) ? "every"
    : !Number.isInteger(target) || target < 1 || target > limit ? "target" : null;
  const today = localDay(now);
  const rule = { days, target, period, every: period === "custom" ? every : undefined };
  const preview = invalid ? null : changeSchedule(habit, rule, today);
  return {
    draft, problem, error: problem !== null, existing, conflict, limit, staleCategories, valid: !invalid,
    samplePeriod: preview ? habitPeriod(preview, today, data.weekLocale ?? locale) : null,
    scheduleChanged: existing && !!preview && preview !== habit,
    set: (change: Partial<typeof draft>) => {
      setDraft((before) => {
        const next = { ...before, ...change };
        if ("period" in change || "days" in change || "every" in change) {
          const max = targetLimit(next.period, next.days, next.every);
          if (max > 0 && next.target > max) next.target = max;
        }
        return next;
      });
      setProblem(null);
    },
    save: (): Partial<Data> | null => {
      if (invalid) {
        setProblem(invalid);
        return null;
      }
      const next = merge({
        // A new rule counts from today. What was reached under the old one stays.
        ...changeSchedule(existing ? habit : { ...habit, since: today }, rule, today),
        categoryIds: categoryIds.length ? categoryIds : undefined,
        ...(title !== nameOf(habit, locale) ? { title, ar: undefined } : {}),
      }, scheduleKeys);
      return next && {
        habits: existing ? data.habits.map((item) => (item.id === habit.id ? next : item)) : [...data.habits, next],
        tasks: saveLinks(data.tasks, "habits", habit.id, links, openedTasks),
      };
    },
    archive: (): Partial<Data> | null => canRemove()
      ? { habits: data.habits.map((item) => (item.id === habit.id ? { ...item, archived: true } : item)) } : null,
  };
}

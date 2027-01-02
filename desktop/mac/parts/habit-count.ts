import { habitPeriod } from "@/features/progress/progress";
import { habitDates, type Data, type Habit, type HabitSchedule } from "@/features/workspace/model";
import type { Locale } from "@/lib/preferences";
import { countText, numerals, words } from "../text";

// How far a habit is in the week, month or run of days this day belongs to.
export function habitCount(data: Data, habit: Habit, day: string, locale: Locale) {
  const { first, until, period, target, requested, every } = habitPeriod(habit, day, data.weekLocale ?? locale);
  const count = [...habitDates(data.history, habit)].filter((date) => date >= first && date < until).length;
  return { count, target, requested, first, until, period, every };
}

const run = (every: number, locale: Locale) => countText(every, locale, ["day", "days"], ["يوم", "يومين", "أيام", "يوم"]);

// Nothing for a weekly habit: the page already says so.
export function repeatText({ period, every }: Pick<HabitSchedule, "period" | "every">, locale: Locale) {
  const t = words(locale);
  if (period === "month") return t("Monthly", "شهري");
  if (period === "custom") return `${t("Every", "كل")} ${run(every!, locale)}`;
}

export function targetText(target: number, { period, every }: Pick<HabitSchedule, "period" | "every">, locale: Locale) {
  const t = words(locale);
  if (period === "month") return numerals(t(`${target} a month`, `${target} في الشهر`), locale);
  if (period === "custom") return `${numerals(target, locale)} ${t("in", "في")} ${run(every!, locale)}`;
  return numerals(t(`${target} a week`, `${target} في الأسبوع`), locale);
}

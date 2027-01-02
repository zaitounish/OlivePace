import { useMemo, useState } from "react";
import { useFormVersion } from "@/features/workspace/use-draft";
import { habitDates, localDay, shiftDay, type InsightGroup, type Screen } from "@/features/workspace/model";
import { metricAllowed, type Metric } from "@/features/reports/breakdown";
import { explore, namedRows, type Filters } from "./explore";
import { reportPeriod, reportWindow, summarize, type ReportRange, type Window } from "@/features/reports/metrics";

export function rangeNames(t: Screen["t"]): Record<ReportRange, string> {
  return {
    today: t("Today", "النهارده"),
    yesterday: t("Yesterday", "امبارح"),
    week: t("This week", "الأسبوع ده"),
    lastWeek: t("Last week", "الأسبوع اللي فات"),
    month: t("This month", "الشهر ده"),
    lastMonth: t("Last month", "الشهر اللي فات"),
    year: t("This year", "السنة دي"),
    custom: t("Custom range", "فترة محددة"),
  };
}

// Which days a report covers and what it counts.
export function useReport(screen: Screen) {
  const { data, locale, now, update } = screen;
  const today = localDay(now);
  const weekLocale = data.weekLocale ?? locale;
  const [range, setRange] = useState<ReportRange>("week");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  // The two date fields show only once somebody asked for them.
  const [picking, setPicking] = useState(false);
  const [choice, chooseMetric] = useState<Metric>("ms");
  const [selection, chooseCategories] = useState<string[]>([]);
  const group = data.insightGroup ?? "tasks";
  const metric = metricAllowed(group, choice) ? choice : "ms";
  const selected = useMemo(
    () => selection.filter((id) => !id || data.categories?.some((c) => c.id === id)),
    [selection, data.categories],
  );
  const filters = useMemo<Filters>(() => ({ group, metric, selected }), [group, metric, selected]);
  const period = useMemo(
    () => reportWindow(today, range, weekLocale, start, end),
    [today, range, weekLocale, start, end],
  );
  const week = reportPeriod(period?.first ?? today, false, weekLocale);
  const month = reportPeriod(period?.first ?? today, true, weekLocale);
  const isWeek = period?.first === week.first && period.until === week.until;
  const isMonth = period?.first === month.first && period.until === month.until;
  const review: "week" | "month" | null = isWeek ? "week" : isMonth ? "month" : null;
  const span = isMonth ? month : week;
  const showPeriod = (day: string, monthly: boolean) => {
    const next = reportPeriod(day, monthly, weekLocale);
    const current = reportPeriod(today, monthly, weekLocale);
    setPicking(false);
    if (next.first === current.first) setRange(monthly ? "month" : "week");
    else if (next.first === current.previous) setRange(monthly ? "lastMonth" : "lastWeek");
    else {
      setRange("custom");
      setStart(next.first);
      setEnd(shiftDay(next.until, -1));
    }
  };
  const chooseRange = (next: ReportRange) => {
    if (next === "custom" && period) {
      setStart(period.first);
      setEnd(shiftDay(period.until, -1));
    }
    setPicking(next === "custom");
    setRange(next);
  };
  return {
    today, range, chooseRange, period, review, showPeriod, start, setStart, end, setEnd, picking, weekLocale,
    filters, chooseMetric, chooseCategories,
    chooseGroup: (next: InsightGroup) => {
      if (!metricAllowed(next, metric)) chooseMetric("ms");
      if (group !== next) update({ insightGroup: next });
    },
    previous: review && span.previous >= "1900-01-01" ? () => showPeriod(span.previous, isMonth) : undefined,
    next: review && span.until <= today ? () => showPeriod(span.until, isMonth) : undefined,
  };
}

// What was opened: rows of the breakdown one inside the other, or one day or hour.
type Opened = { path: string[]; day?: string; hour?: number };

export function useBreakdown(screen: Screen, period: Window, filters: Filters) {
  const { first, until } = period;
  const { tasks, history } = screen.data;
  const { group, metric, selected } = filters;
  const key = JSON.stringify([first, until, group, metric, selected]);
  const [stored, setStored] = useState<Opened & { key: string }>({ key, path: [] });
  const opened: Opened = stored.key === key ? stored : { path: [] };
  const { path, day, hour } = opened;
  const depth = JSON.stringify(path);
  const view = useMemo(
    () => explore({ tasks, history }, { first, until }, { group, selected, metric }, JSON.parse(depth) as string[]),
    [tasks, history, first, until, group, selected, metric, depth],
  );
  const { metrics } = view.root;
  const detail = useMemo(
    () => day !== undefined || hour !== undefined ? summarize(history, first, until, { categories: selected, day, hour }) : view.metrics,
    [day, hour, history, first, until, selected, view],
  );
  const trail = view.trail.map((entry) => ({ ...namedRows([entry.row], entry.group, screen)[0]!, group: entry.group }));
  return {
    metrics, detail, trail, leaf: view.leaf, group: view.group, day, hour,
    rows: namedRows(view.rows, view.group, screen),
    open: (id: string) => setStored({ key, path: [...view.trail.map((entry) => entry.row.id), id] }),
    back: () => setStored({ key, path: view.trail.slice(0, -1).map((entry) => entry.row.id) }),
    show: (part: { day?: string; hour?: number }) => setStored({ key, path: [], ...part }),
    clear: () => setStored({ key, path: [] }),
  };
}

export function checkIns(screen: Screen, { first, until }: Window) {
  const { habits, history } = screen.data;
  return habits.filter((habit) => !habit.archived).map((habit) => ({
    habit,
    days: [...habitDates(history, habit)].filter((day) => day >= first && day < until).length,
  }));
}

export function useReview(screen: Screen, first: string, month: boolean) {
  const { data, update, t } = screen;
  const key = (month ? "month" : "week") + "-" + first;
  const reflection = data.reviews[key] ?? "";
  const next = data.reviews[key + "-next"] ?? "";
  const draft = useFormVersion([key, data.reviews[key], data.reviews[key + "-next"]], t);
  const save = (values: { reflection: string; next: string }) => {
    if (draft.stale || !values.reflection.trim()) return false;
    update({
      reviews: { ...data.reviews, [key]: values.reflection.trim(), [key + "-next"]: values.next.trim() },
    });
    draft.reset();
    return true;
  };
  return { reflection, next, draft, save };
}

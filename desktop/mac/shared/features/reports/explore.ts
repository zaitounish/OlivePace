import { categoryColors } from "@/features/planning/categories";
import { categoryLabel } from "../planning/category-symbols";
import { nameOf, type Data, type InsightGroup, type Screen } from "@/features/workspace/model";
import { breakdown, filterRow, type BreakdownRow, type Metric } from "@/features/reports/breakdown";
import { summarize, type Scope, type Window } from "@/features/reports/metrics";
import type { ChartRow } from "./report-words";

export type Filters = {
  group: InsightGroup;
  metric: Metric;
  selected: string[];
};

export function namedRows(rows: BreakdownRow[], group: InsightGroup, screen: Screen): ChartRow[] {
  const { data, locale, t } = screen;
  const tasks = new Map(data.tasks.map((task) => [task.id, task]));
  const categories = new Map(data.categories?.map((c) => [c.id, c]));
  return rows.map((row, index) => {
    const task = tasks.get(row.id);
    const category = categories.get(row.id);
    const name =
      group === "categories"
        ? categoryLabel(t, category)
        : group === "tasks"
          ? task
            ? nameOf(task, locale)
            : t("Unassigned", "من غير مهمة")
          : row.id || t("No activity", "من غير نشاط");
    const color =
      group === "categories"
        ? (category?.color ?? "var(--color-secondary)")
        : categoryColors[index % categoryColors.length]!;
    return { ...row, name, color };
  });
}

// Recompute each level from the current records, including after a remote
// rename or correction. A path stores identifiers, never cached totals.
export function explore(data: Pick<Data, "history" | "tasks">, period: Window, filters: Filters, path: string[]) {
  const { first, until } = period;
  let group = filters.group;
  let scope: Scope = { categories: filters.selected };
  const root = breakdown(data, first, until, group, scope);
  let result = root;
  const trail: { row: BreakdownRow; group: InsightGroup }[] = [];
  for (const id of path) {
    const row = result.rows.find((item) => item.id === id);
    if (!row) break;
    trail.push({ group, row });
    scope = filterRow(scope, group, row, filters.metric);
    if (group === "tasks") break;
    group = "tasks";
    result = breakdown(data, first, until, group, scope);
  }
  const leaf = trail.at(-1)?.group === "tasks";
  const metrics = leaf ? summarize(data.history, first, until, scope) : result.metrics;
  return { root, rows: result.rows, group, trail, leaf, metrics };
}

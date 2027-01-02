import type { Locale } from "@/lib/preferences";
import type { Translate } from "@/features/workspace/model";
import type { BreakdownRow, Metric, NumericColumn } from "@/features/reports/breakdown";

export type ChartRow = BreakdownRow & { name: string; color: string };
export type Column = NumericColumn | "name";

export function percent(share: number, locale: Locale) {
  return share.toLocaleString(locale, { style: "percent", maximumFractionDigits: 1 });
}

export function metricLabel(metric: Metric, t: Translate) {
  if (metric === "completed") return t("Completed tasks", "المهام اللي خلصت");
  if (metric === "primary") return t("Focus sessions", "جلسات التركيز");
  return t("Focused time", "وقت التركيز");
}

export function columnNames(t: Translate, taskStats: boolean): [Column, string][] {
  return [
    ["name", t("Name", "الاسم")],
    ["ms", t("Actual focus", "التركيز الفعلي")],
    ["share", t("Time share", "نسبة الوقت")],
    ["primary", t("Primary sessions", "جلسات أساسية")],
    ["sessions", t("Sessions involved", "جلسات ساهمت")],
    ["average", t("Avg. focus", "متوسط التركيز")],
    ...(taskStats ? [
      ["completed", t("Completed", "خلصت")],
      ["remaining", t("Open now", "مفتوحة دلوقتي")],
      ["estimate", t("Estimate", "المتوقع")],
    ] satisfies [Column, string][] : []),
  ];
}

export function zeroText(metric: Metric, t: Translate) {
  return metric === "completed"
    ? t("No tasks were completed in this selection.", "مفيش مهام خلصت في الاختيار ده.")
    : t("No recorded focus in this selection.", "مفيش تركيز متسجّل في الاختيار ده.");
}

export function countingNote(t: Translate) {
  return t(
    "Each session counts once under its longest matching contribution. A tie goes to the first interval.",
    "كل جلسة بتتحسب مرة واحدة مع أطول وقت مطابق. لو الوقت متساوي بنحسب أول فترة.",
  );
}

export function tableNote(t: Translate) {
  return t(
    "Open tasks are current. Estimates cover tasks due, completed or worked on in this period. A dash means no estimate or no sessions.",
    "المفتوحة هي المهام الحالية. التقدير للمهام اللي ميعادها أو إنجازها أو الشغل عليها في الفترة دي. الشرطة معناها مفيش تقدير أو جلسات.",
  );
}

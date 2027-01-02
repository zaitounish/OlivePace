import { useState } from "react";
import type { Category, Data } from "@/features/workspace/model";
import type { Locale } from "@/lib/preferences";
import { taskCount, words } from "../text";
import { cleanLines, manyPatch, mostLines, resolve, toPatch, toSheet, type Overrides, type Problem } from "./entry";
import { parse, type Field, type Kind, type Parsed } from "./parse";
import { duplicate, suggestCategory } from "./suggest";

export type Draft = {
  kind: Kind;
  text: string;
  ignored?: Field[];
  overrides?: Overrides;
  lines?: { text: string; on: boolean }[];
  pasted?: number;
};
type Choice = keyof Pick<Overrides,
  "date" | "time" | "minutes" | "priority" | "repeat" | "category" |
  "period" | "every" | "categoryIds" | "links" | "days" | "target"
>;

const joined: Partial<Record<Choice, Field[]>> = { date: ["date", "time"], time: ["time", "range"] };

export function useEntry({ data, now, locale, draft }: { data: Data; now: number; locale: Locale; draft: Draft }) {
  const t = words(locale);
  const [state, setState] = useState(draft);
  const [problem, setProblem] = useState<Problem | null>(null);
  const { kind, text, ignored = [], overrides = {}, lines } = state;
  const read = (value: string, skip?: Field[], as = kind): Parsed =>
    parse(value, { kind: as, now, weekLocale: data.weekLocale ?? locale, categories: data.categories ?? [], ignored: skip });
  const parsed = read(text, ignored);
  const values = resolve(kind, parsed, overrides, data, now);
  const change = (next: Partial<Draft>) => {
    setState((before) => ({ ...before, ...next }));
    setProblem(null);
  };
  const guess: Category | null = kind === "task" && overrides.category === undefined && !values.category && !ignored.includes("category")
    ? suggestCategory(values.title, data, now) : null;

  return {
    ...state, ignored, overrides, lines, parsed, values, guess, problem, locale, now, data,
    duplicate: kind === "task" ? duplicate(values.title, data) : null,
    monthly: kind === "task" && /(?<!\S)(?:every (?:month|year)|monthly|yearly|كل (?:شهر|سنة))(?!\S)/iu.test(text),
    rows: lines?.map((line) => {
      const row = read(line.text, undefined, "task");
      return { ...line, values: resolve("task", row, { preset: overrides.preset }, data, now) };
    }),
    draft: state,
    write(value: string) {
      // A removed chip stays removed only while its words are still there.
      const found = new Set(read(value).spans.map((span) => span.field));
      change({ text: value, ignored: ignored.filter((field) => found.has(field)) });
    },
    choose: (next: Overrides) => change({ overrides: { ...overrides, ...next } }),
    // Typed words go back into the name. A picked value is simply dropped.
    remove(field: Choice) {
      const next = { ...overrides };
      const fields: (Choice | Field)[] = joined[field] ?? [field];
      for (const key of field === "date" ? ["date", "time"] as const : [field]) delete next[key];
      if (field === "period") delete next.every;
      if (field === "category" && next.preset?.categoryId) next.category = null;
      const typed = parsed.spans.map((span) => span.field).filter((item) => fields.includes(item));
      change({ overrides: next, ignored: [...ignored, ...typed] });
    },
    setKind: (next: Kind) => change({ kind: next, ignored: [], overrides: { preset: overrides.preset }, lines: undefined }),
    paste(value: string) {
      const found = cleanLines(value);
      if (found.length < 2) return false;
      if (kind === "goal") {
        change({ overrides: { ...overrides, milestones: [...(overrides.milestones ?? []), ...found].slice(0, mostLines) } });
        return true;
      }
      if (kind !== "task") return false;
      const all = text.trim() ? [text.trim(), ...found] : found;
      change({ text: "", ignored: [], lines: all.slice(0, mostLines).map((line) => ({ text: line, on: true })), pasted: all.length });
      return true;
    },
    tick: (index: number) => change({ lines: lines?.map((line, at) => at === index ? { ...line, on: !line.on } : line) }),
    clearLines: () => change({ lines: undefined, pasted: undefined }),
    details(at: number) {
      const sheet = toSheet(kind, parsed, overrides, data, at);
      if (!sheet || !("error" in sheet)) return sheet;
      setProblem(sheet.error);
      return null;
    },
    // Hands back what to save and what to say, or shows why it cannot be saved.
    clearIf(draft: Draft) {
      setState((current) => current === draft ? { kind, text: "" } : current);
    },
    submit(at: number, clear = true): { patch: Partial<Data>; message: string } | null {
      const picked = lines?.filter((line) => line.on);
      if (picked && !picked.length) return null;
      if (!picked && !text.trim() && !values.taskId && kind !== "session") return null;
      const patch = picked
        ? manyPatch(picked.map((line) => read(line.text, undefined, "task")), { preset: overrides.preset }, data, at)
        : toPatch(kind, parsed, overrides, data, at);
      if ("error" in patch) {
        setProblem(patch.error);
        return null;
      }
      const name = values.title || data.tasks.find((task) => task.id === values.taskId)?.title;
      const message = picked
        ? t(`${taskCount(picked.length, locale)} added`, `اتضافت ${taskCount(picked.length, locale)}`)
        : t("Added", "اتضافت") + (name ? `: ${name}` : "");
      if (clear) setState({ kind, text: "", overrides: { preset: overrides.preset } });
      setProblem(null);
      return { patch, message };
    },
  };
}
export type EntryState = ReturnType<typeof useEntry>;

export function problemText(problem: Problem, locale: Locale) {
  const t = words(locale);
  return {
    name: t("Give it a name first.", "اكتب اسم الأول."),
    long: t("That name is too long.", "الاسم ده طويل زيادة."),
    days: t("Enter a name and select enough days to meet your target.", "اكتب اسم واختار أيام كفاية للهدف."),
    block: t("Give the block a name or task and choose a later end.", "سمّي الفترة أو اختار مهمة وحدد نهاية بعد البداية."),
    session: t("Choose past, non-overlapping times with the end after the start.", "اختار أوقات فاتت من غير تداخل، والنهاية بعد البداية."),
    category: t("This category changed or is archived. Pick another or restore it in Plan.", "التصنيف اتغيّر أو اتأرشف. اختار غيره أو رجّعه من الخطة."),
  }[problem];
}

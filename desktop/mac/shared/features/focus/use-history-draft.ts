import { useState } from "react";
import { currentTime } from "@/features/sync/clock-source";
import { useDraft } from "@/features/workspace/use-draft";
import { localDay, savedHabitSources, type Entry, type Screen } from "@/features/workspace/model";
import { pauseClock, type Interval } from "@/features/focus/clock";

function overlaps(a: Interval, b: Interval) {
  return a.from < b.to && b.from < a.to;
}

export function useHistoryDraft(screen: Screen, entry: Entry) {
  const { t, data, update } = screen;
  const [rows, setRows] = useState(entry.intervals);
  const [error, setError] = useState("");
  const { existing, merge, conflict, canRemove } = useDraft(entry, data.history, t);
  const others = data.history.filter((item) => item.id !== entry.id);
  const apply = (index: number, change: Partial<Interval>) =>
    setRows(before => before.map((r, i) => (i === index ? { ...r, ...change } : r)));
  return {
    rows, error, existing, conflict, apply,
    chooseTask: (index: number, id: string | null) => {
      if (rows[index]?.taskId === id) return;
      const task = data.tasks.find(item => item.id === id);
      apply(index, { taskId: task?.id ?? null, category: task?.category, categoryId: task?.categoryId });
    },
    split: (index: number) => {
      const row = rows[index]!;
      const mid = Math.round((row.from + row.to) / 2000) * 1000;
      setRows([...rows.slice(0, index), { ...row, to: mid }, { ...row, from: mid }, ...rows.slice(index + 1)]);
    },
    drop: (index: number) => setRows(rows.filter((_, i) => i !== index)),
    save: (fields: { note: string; activity: string; rating: number }) => {
      const intervals = [...rows].sort((a, b) => a.from - b.from);
      const otherIntervals = others.flatMap((i) => i.intervals);
      if (data.clock?.phase === "focus")
        otherIntervals.push(...pauseClock(data.clock, currentTime()).intervals);
      if (
        intervals.some(
          (r, i) =>
            r.from < 0 ||
            !(r.to > r.from) ||
            r.to > currentTime() ||
            (i > 0 && overlaps(intervals[i - 1]!, r)) ||
            otherIntervals.some((r2) => overlaps(r, r2)),
        )
      ) {
        setError(
          t(
            "Choose past, non-overlapping times with the end after the start.",
            "اختار أوقات فاتت من غير تداخل، والنهاية بعد البداية.",
          ),
        );
        return false;
      }
      const finished = intervals.at(-1)!.to;
      const changed = merge({
        ...entry,
        intervals,
        finished,
        day: existing && finished === entry.finished ? entry.day : localDay(finished - 1),
        note: fields.note.trim(),
        activity: fields.activity.trim(),
        rating: fields.rating || undefined,
        habitIds: savedHabitSources(data, intervals, existing ? entry : undefined),
      });
      if (!changed) return false;
      update({ history: [...others, changed].sort((a, b) => b.finished - a.finished) });
      return true;
    },
    remove: () => {
      if (!canRemove()) return false;
      update({ history: others });
      return true;
    },
  };
}

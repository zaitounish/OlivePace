import { createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { minute } from "@/features/focus/clock";
import { newTask, type Data, type Entry, type Screen } from "@/features/workspace/model";
import { fixture } from "./design/fixture";
import { habitCount } from "./parts/habit-count";
import { useHistoryDraft } from "./shared/features/focus/use-history-draft";
import { useBlockDraft } from "./shared/features/planning/use-block-draft";
import { useTaskDraft } from "./shared/features/planning/use-task-draft";
import { useGoalDraft } from "./shared/features/progress/use-goal-draft";
import { useHabitDraft } from "./shared/features/progress/use-habit-draft";

const now = +new Date("2026-12-31T12:00");
const data = fixture("en");
const categoryIds = [data.categories![0]!.id];
const habit = data.habits[0]!;
const goal = data.goals[0]!;

function screen(changes: Partial<Data> = {}): Screen {
  return {
    data: { ...data, ...changes }, now, t: (en) => en, locale: "en", update: vi.fn(),
    floatTimer: vi.fn(), detached: false, device: "test", palette: "classic", theme: "light", go: vi.fn(),
  };
}

// Each render-phase update runs the next step with React's actual hook state.
function exercise<T>(useEditor: (step: number) => T, ...steps: ((editor: T) => void)[]) {
  function Probe() {
    const [step, advance] = useState(0);
    const editor = useEditor(step);
    steps[step]?.(editor);
    if (step + 1 < steps.length) advance(step + 1);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
}

describe("task drafts", () => {
  it("styles an inline category without treating the fallback as new", () => {
    const task = newTask("Plan", "");
    exercise(() => useTaskDraft(screen(), task),
      e => {
        expect(e.fields.categoryStyle).toEqual({ icon: "folder", color: "#bd587d" });
        expect(e.save()?.tasks?.[0]?.habits).toBeUndefined();
        e.set({ category: "Uncategorized" });
      },
      e => {
        expect(e.isNewCategory).toBe(false);
        e.set({ category: "Hiking", categoryStyle: { icon: "leaf", color: "#288c9e" } });
      },
      e => {
        expect(e.isNewCategory).toBe(true);
        expect(e.inheritedLinks).toEqual({ habits: [], goals: [] });
        expect(e.save()?.categories?.at(-1)).toMatchObject({ name: "Hiking", icon: "leaf", color: "#288c9e" });
      });
  });

  it("previews only active inherited links and retains hidden direct links", () => {
    const task = { ...data.tasks[0]!, habits: ["practice", "old-a"] };
    const s = screen({
      tasks: [task], habits: [{ ...habit, categoryIds }, { ...data.habits[4]!, categoryIds }],
      goals: [{ ...goal, categoryIds }],
    });
    exercise(() => useTaskDraft(s, task),
      e => {
        expect(e.inheritedLinks).toEqual({ habits: ["practice"], goals: ["portfolio"] });
        expect(e.isNewCategory).toBe(false);
        expect(e.save()?.tasks?.[0]?.habits).toEqual(task.habits);
        e.set({ links: [], category: "Design" });
      },
      e => {
        expect(e.inheritedLinks).toEqual({ habits: [], goals: [] });
        expect(e.save()?.tasks?.[0]).toMatchObject({ habits: ["old-a"], goals: [] });
      });
  });
});

describe("block drafts", () => {
  const block = { id: "b", title: "Read", from: now, to: now + 30 * minute };
  it.each([15, 30, 45, 60] as const)("moves a %i minute block and keeps the end on switching to custom", length => {
    const from = +new Date("2026-12-31T23:50");
    exercise(() => useBlockDraft(screen(), block),
      e => {
        expect(e.presets).toEqual([15, 30, 45, 60]);
        expect(e.preset).toBe(30);
        e.setPreset(length);
      },
      e => { expect(e.durationMinutes).toBe(length); e.set({ from }); },
      e => {
        expect(e.preset).toBe(length);
        expect(e.validTime && e.overnight).toBe(true);
        expect(e.save()?.blocks?.at(-1)?.to).toBe(from + length * minute);
        e.setPreset("");
      },
      e => {
        expect(e.preset).toBe("");
        expect(e.draft.to).toBe(from + length * minute);
        e.set({ from: now });
      },
      e => expect(e.draft.to).toBe(from + length * minute));
  });

  it("refuses an archived preselection for a new block but preserves an existing assignment", () => {
    const linked = { ...block, taskId: "intro" };
    const tasks = [{ ...data.tasks[0]!, archived: true }];
    exercise(() => useBlockDraft(screen({ tasks }), linked),
      e => expect(e.save()).toBeNull(),
      e => expect(e.problem).toBe("title"));
    exercise(() => useBlockDraft(screen({ tasks, blocks: [linked] }), linked),
      e => expect(e.save()?.blocks).toEqual([linked]));
  });

  it("keeps a manual end independent and rejects times beyond the supported range", () => {
    exercise(() => useBlockDraft(screen(), block),
      e => e.set({ to: now + 12 * minute }),
      e => { expect(e.preset).toBe(""); e.set({ from: now + minute }); },
      e => { expect(e.durationMinutes).toBe(11); e.set({ to: +new Date("9999-01-01T00:00") }); },
      e => { expect(e.validTime).toBe(false); expect(e.overnight).toBe(false); expect(e.save()).toBeNull(); },
      e => expect(e.problem).toBe("time"));
  });

  it("separates time failures from missing names and unavailable tasks", () => {
    const s = screen({ tasks: [{ ...data.tasks[0]!, archived: true }] });
    exercise(() => useBlockDraft(s, { ...block, to: now, title: "" }),
      e => { expect(e.preset).toBe(""); expect(e.validTime).toBe(false); expect(e.save()).toBeNull(); },
      e => { expect(e.problem).toBe("time"); expect(e.error).toBe(true); e.setPreset(15); },
      e => { expect(e.problem).toBeNull(); expect(e.save()).toBeNull(); },
      e => { expect(e.problem).toBe("title"); e.set({ title: "Named", taskId: "intro" }); },
      e => { expect(e.error).toBe(false); expect(e.save()).toBeNull(); },
      e => expect(e.problem).toBe("title"));
  });
});

describe("habit drafts", () => {
  it("clamps changes to period, days and interval and previews the new schedule", () => {
    exercise(() => useHabitDraft(screen(), habit),
      e => {
        expect(e.valid).toBe(true);
        expect(e.scheduleChanged).toBe(false);
        expect(e.samplePeriod).toMatchObject({ first: "2026-12-27", until: "2027-01-03" });
        e.set({ period: "month", target: 30 });
      },
      e => {
        expect(e.scheduleChanged).toBe(true);
        expect(e.samplePeriod).toMatchObject({ first: "2026-12-31", until: "2027-01-01", requested: 30 });
        e.set({ period: "week" });
      },
      e => { expect(e.draft.target).toBe(7); e.set({ days: [1, 2] }); },
      e => { expect(e.draft.target).toBe(2); e.set({ period: "custom", every: 14, target: 4 }); },
      e => { expect(e.draft.target).toBe(4); e.set({ every: 1 }); },
      e => { expect(e.draft.target).toBe(1); expect(e.samplePeriod?.every).toBe(1); });
  });

  it.each([
    ["name", { title: " " }], ["days", { days: [] as number[] }], ["every", { period: "custom", every: 3651 }],
    ["target", { target: 0 }],
  ] as const)("identifies an invalid %s", (problem, change) => {
    exercise(() => useHabitDraft(screen(), habit),
      e => e.set(change),
      e => { expect(e.valid).toBe(false); expect(e.samplePeriod).toBeNull(); expect(e.save()).toBeNull(); },
      e => { expect(e.error).toBe(true); expect(e.problem).toBe(problem); });
  });

  it("accepts task links handed off by quick-add and uses the saved week locale", () => {
    const s = screen({ weekLocale: "ar-EG" });
    const fresh = { ...habit, id: "fresh" };
    exercise(() => useHabitDraft(s, fresh, ["draft"]), e => {
      expect(e.draft.links).toEqual(["draft"]);
      expect(e.save()?.tasks?.find(task => task.id === "draft")?.habits).toContain(fresh.id);
      expect(e.samplePeriod?.first).toBe("2026-12-26");
      expect(e.scheduleChanged).toBe(false);
    });
  });

  it("blocks stale categories, normalizes cleared IDs and keeps a concurrently restored task", () => {
    const task = { ...data.tasks[0]!, habits: [habit.id] };
    exercise(step => useHabitDraft(screen({
      tasks: [{ ...task, archived: step === 0 }], categories: step ? [] : data.categories,
    }), habit),
      e => { expect(e.draft.categoryIds).toEqual([]); e.set({ categoryIds }); },
      e => { expect(e.staleCategories).toBe(true); expect(e.save()).toBeNull(); },
      e => { expect(e.problem).toBe("category"); e.set({ categoryIds: [] }); },
      e => {
        const patch = e.save();
        expect(patch?.habits?.[0]).toBeDefined();
        expect(patch?.habits?.[0]?.categoryIds).toBeUndefined();
        expect(patch?.tasks?.[0]?.habits).toEqual([habit.id]);
      });
  });
});

it("keeps an original archived category but refuses newly archived goal selections", () => {
  const archived = screen({ categories: [{ ...data.categories![0]!, status: "archived" }] });
  exercise(() => useGoalDraft(archived, { ...goal, categoryIds }),
    e => expect(e.staleCategories).toBe(false));
  exercise(step => useGoalDraft(step ? archived : screen(), goal, undefined, categoryIds),
    e => { expect(e.draft.categoryIds).toEqual(categoryIds); expect(e.save()?.goals?.[0]?.categoryIds).toEqual(categoryIds); },
    e => { expect(e.staleCategories).toBe(true); expect(e.save()).toBeNull(); },
    e => { expect(e.error).toBe(true); e.set({ categoryIds: [] }); },
    e => { expect(e.save()?.goals?.[0]).toBeDefined(); expect(e.save()?.goals?.[0]?.categoryIds).toBeUndefined(); });
});

it("keeps recorded credit on reselection and uses the new task's category on reassignment", () => {
  const entry: Entry = {
    id: "session", mode: "manual", finished: 120000, day: "1970-01-01", habitIds: ["read"],
    intervals: [{ from: 60000, to: 120000, taskId: "intro", category: "Learning", categoryId: data.categories![2]!.id }],
  };
  const s = screen({ history: [entry], clock: null });
  exercise(() => useHistoryDraft(s, entry),
    e => e.chooseTask(0, "intro"),
    e => {
      expect(e.rows).toBe(entry.intervals);
      expect(e.save({ note: "", activity: "", rating: 0 })).toBe(true);
      expect(s.update).toHaveBeenCalledWith({ history: [expect.objectContaining({ habitIds: ["read"] })] });
      e.chooseTask(0, "images");
    },
    e => {
      expect(e.rows[0]).toMatchObject({ taskId: "images", category: "Design", categoryId: data.categories![1]!.id });
      e.chooseTask(0, null);
    },
    e => expect(e.rows[0]).toMatchObject({ taskId: null, category: undefined, categoryId: undefined }));
});

it("shows the requested goal and exclusive period end in a short month", () => {
  expect(habitCount(data, { ...habit, period: "month", target: 31 }, "2027-02-14", "en"))
    .toMatchObject({ requested: 31, target: 28, first: "2027-02-01", until: "2027-03-01" });
});

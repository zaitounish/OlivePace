import { useState } from "react";
import { useDraft } from "@/features/workspace/use-draft";
import { nameOf, type Data, type Goal, type Screen } from "@/features/workspace/model";
import { hasStaleCategories, saveLinks, shownLinks } from "./task-links";

export function useGoalDraft({ data, t, locale }: Screen, goal: Goal, linked?: string[], initialCategories?: string[]) {
  const { existing, merge, conflict } = useDraft(goal, data.goals, t);
  const [openedTasks] = useState(data.tasks);
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState(() => ({
    title: nameOf(goal, locale), categoryIds: initialCategories ?? goal.categoryIds ?? [], due: goal.due, milestones: goal.milestones,
    links: linked ?? shownLinks(data.tasks, "goals", goal.id),
  }));
  const staleCategories = hasStaleCategories(data, draft.categoryIds, goal.categoryIds);
  const set = (change: Partial<typeof draft>) => {
    setDraft((before) => ({ ...before, ...change }));
    setError(false);
  };
  return {
    draft, error, staleCategories, existing, conflict, set,
    rename: (id: string, title: string) => set({
      milestones: draft.milestones.map((item) => (item.id === id ? { ...item, title, ar: undefined } : item)),
    }),
    drop: (id: string) => set({ milestones: draft.milestones.filter((item) => item.id !== id) }),
    append: (title: string) => set({ milestones: [...draft.milestones, { id: crypto.randomUUID(), title, done: false }] }),
    // "also" is a milestone that was typed but not added yet.
    save: (also = ""): Partial<Data> | null => {
      const title = draft.title.trim();
      if (!title || staleCategories) {
        setError(true);
        return null;
      }
      const next = merge({
        ...goal, categoryIds: draft.categoryIds.length ? draft.categoryIds : undefined,
        ...(title !== nameOf(goal, locale) ? { title, ar: undefined } : {}), due: draft.due,
        milestones: [...draft.milestones, { id: crypto.randomUUID(), title: also, done: false }]
          .map((item) => ({ ...item, title: item.title.trim() })).filter((item) => item.title),
      });
      return next && {
        goals: existing ? data.goals.map((item) => (item.id === goal.id ? next : item)) : [...data.goals, next],
        tasks: saveLinks(data.tasks, "goals", goal.id, draft.links, openedTasks),
      };
    },
  };
}

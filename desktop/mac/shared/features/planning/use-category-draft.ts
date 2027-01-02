import { useState } from "react";
import { currentTime } from "@/features/sync/clock-source";
import { equivalent } from "@/features/workspace/changes";
import type { Category, Data, Screen } from "@/features/workspace/model";
import { activeCategories, archiveCategory, createCategory, removeCategory, saveCategory } from "@/features/planning/categories";

export type CategoryMode = "edit" | "archive" | "remove";

export function useCategoryDraft({ data }: Screen, original?: Category, start: CategoryMode = "edit") {
  const [draft, setDraft] = useState(() => original ?? createCategory("", currentTime(), data.categories?.length));
  const [mode, setMode] = useState(start);
  const [destination, setDestination] = useState("");
  const [error, setError] = useState(false);
  const tasks = data.tasks.filter((task) => task.categoryId === draft.id);
  const [initialTasks] = useState(tasks);
  const stale = !equivalent(original, data.categories?.find((c) => c.id === draft.id))
    || (mode !== "edit" && !equivalent(initialTasks, tasks));
  const lost = !!destination && !activeCategories(data).some((c) => c.id === destination);
  const guard = (make: () => Partial<Data>) => stale || lost ? null : make();
  return {
    draft, mode, setMode, destination, setDestination, error, stale, lost, tasks,
    archived: original?.status === "archived",
    set: (change: Partial<Category>) => {
      setDraft((before) => ({ ...before, ...change }));
      setError(false);
    },
    save: () => {
      if (stale) return null;
      const patch = saveCategory(data, draft, currentTime());
      if (!patch) setError(true);
      return patch;
    },
    archive: () => guard(() => archiveCategory(data, draft.id, true, currentTime())),
    restore: () => guard(() => archiveCategory(data, draft.id, false, currentTime())),
    remove: () => guard(() => removeCategory(data, draft.id, destination, currentTime())),
  };
}

import type { Data, Task } from "@/features/workspace/model";
import { linkTasks } from "@/features/progress/progress";

type Kind = "habits" | "goals";

// Existing links survive archival, but newly selected categories must still be active.
export function hasStaleCategories(data: Data, ids: string[], original?: string[]) {
  return ids.some(id => !data.categories?.some(c => c.id === id && (c.status === "active" || original?.includes(id))));
}

export const shownLinks = (tasks: Task[], kind: Kind, id: string) =>
  tasks.filter((task) => !task.archived && task[kind]?.includes(id)).map((task) => task.id);

// An archived task is not shown, but it keeps its link when another device restores it meanwhile.
export function saveLinks(tasks: Task[], kind: Kind, id: string, chosen: string[], opened: Task[]) {
  const hidden = opened.filter((task) => task.archived && task[kind]?.includes(id)).map((task) => task.id);
  return linkTasks(tasks, kind, id, [...chosen, ...hidden], opened);
}

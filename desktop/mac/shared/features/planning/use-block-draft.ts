import { useState } from "react";
import { minute } from "@/features/focus/clock";
import { equivalent } from "@/features/workspace/changes";
import { localDay, nameOf, type Block, type Data, type Screen } from "@/features/workspace/model";

export const blockPresets = [15, 30, 45, 60] as const;
export type BlockPreset = "" | typeof blockPresets[number];

const last = "9998-12-31T23:59";

export function useBlockDraft({ data, locale }: Screen, block: Block) {
  const [{ draft, preset }, setState] = useState(() => ({
    draft: { title: nameOf(block, locale), taskId: block.taskId, from: block.from, to: block.to },
    preset: blockPresets.find(value => value === (block.to - block.from) / minute) ?? ("" as const),
  }));
  const [problem, setProblem] = useState<"time" | "title" | null>(null);
  const validTime = draft.from >= 0 && draft.to > draft.from && draft.to <= +new Date(last);
  const saved = data.blocks.find((item) => item.id === block.id);
  const [existing] = useState(!!saved);
  const stale = existing && !equivalent(block, saved);
  return {
    draft, existing, stale, problem, error: problem !== null,
    presets: blockPresets, preset, durationMinutes: (draft.to - draft.from) / minute, validTime,
    overnight: validTime && localDay(draft.from) !== localDay(draft.to),
    setPreset: (next: BlockPreset) => {
      setState(({ draft }) => ({
        preset: next, draft: next === "" ? draft : { ...draft, to: draft.from + next * minute },
      }));
      setProblem(null);
    },
    set: (change: Partial<typeof draft>) => {
      setState(({ draft, preset }) => {
        const next = { ...draft, ...change };
        if (preset && change.from !== undefined && change.to === undefined) next.to = next.from + preset * minute;
        return { draft: next, preset: preset && next.to - next.from === preset * minute ? preset : "" };
      });
      setProblem(null);
    },
    save: (): Partial<Data> | null => {
      if (stale) return null;
      const { from, to, taskId } = draft;
      const task = data.tasks.find((item) => item.id === taskId);
      const title = draft.title.trim() || (task ? nameOf(task, locale) : "");
      if (!validTime || !title
        || (taskId && (!task || (task.archived && (!existing || block.taskId !== taskId))))) {
        setProblem(validTime ? "title" : "time");
        return null;
      }
      const next: Block = { ...block, ...(title !== nameOf(block, locale) ? { title, ar: undefined } : {}), taskId, from, to };
      return { blocks: [...data.blocks.filter((item) => item.id !== block.id), next] };
    },
    remove: (): Partial<Data> | null => stale ? null : { blocks: data.blocks.filter((item) => item.id !== block.id) },
  };
}

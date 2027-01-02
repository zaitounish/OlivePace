import { useMemo, useState } from "react";
import type { Data, Screen } from "@/features/workspace/model";
import { equivalent } from "@/features/workspace/changes";
import { decodeBackup, restorableItems } from "@/features/data/backup";

export function useRestore({ data }: Screen, replace: (record: Data) => void) {
  const [preview, setPreview] = useState<{ file: Data; before: Data } | null>(null);
  const file = preview?.file;
  const stale = useMemo(() => !!preview && !equivalent(preview.before, data), [preview, data]);
  const [failed, setFailed] = useState(false);
  const inventory = useMemo(() => file ? restorableItems(file, data.inventory) : [], [file, data.inventory]);
  return {
    file, stale, failed,
    // Some looks cost more than the restored XP allows.
    short: !!file && inventory.length < file.inventory.length,
    blocked: stale || !!data.clock,
    open: async (source: File | undefined) => {
      if (!source || data.clock) return;
      setFailed(false);
      try {
        if (source.size > 20 * 1024 * 1024) throw new Error();
        setPreview({ file: decodeBackup(await source.text()), before: data });
      } catch {
        setFailed(true);
      }
    },
    close: () => setPreview(null),
    confirm: () => {
      if (!file || stale || data.clock) return false;
      replace({ ...file, inventory, pot: file.pot && inventory.includes(file.pot) ? file.pot : undefined });
      setPreview(null);
      return true;
    },
  };
}

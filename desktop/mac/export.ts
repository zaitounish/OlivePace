import { encodeBackup, historyCsv } from "@/features/data/backup";
import { localDay, type Data, type Translate } from "@/features/workspace/model";
import { macHost } from "./host";

// Asks where the file goes. Tells how it went, and nothing when the person changed their mind.
export async function exportFile(name: string, contents: string, t: Translate, tell: (text: string) => void) {
  try {
    const host = macHost();
    if (!host) {
      const link = document.createElement("a");
      link.download = name;
      link.href = URL.createObjectURL(new Blob([contents], { type: name.endsWith(".csv") ? "text/csv;charset=utf-8" : "application/json" }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      return;
    }
    const saved = await host.save(name, contents);
    if (saved) tell(t("Saved", "اتحفظ"));
  } catch {
    tell(t("Couldn’t save the file. Try another folder.", "ماقدرناش نحفظ الملف. جرّب مكان تاني."));
  }
}

const dated = (now: number) => "olivepace-" + localDay(now);
export const historyFile = (data: Data, now: number) => [dated(now) + ".csv", historyCsv(data)] as const;
export const backupFile = (data: Data, now: number, note = "") => [dated(now) + note + ".json", encodeBackup(data)] as const;

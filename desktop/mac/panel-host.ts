import { useEffect, useEffectEvent, useRef } from "react";
import { floatingChannel, type CompanionMessage } from "./shared/features/focus/native-timer";
import { forToday } from "@/features/planning/planning";
import { currentTime } from "@/features/sync/clock-source";
import { localDay, nameOf, type Data } from "@/features/workspace/model";
import { desktopHost, desktopOptions } from "@/lib/desktop";
import type { Locale } from "@/lib/preferences";
import { macHost } from "./host";
import { panelDay, checkDay } from "./panels/day";
import { markDraft } from "./sheets/open";
import type { MacScreen } from "./shell";
import { liveLook } from "./scenes/scenes";
import { options } from "./shortcut";
import { toPatch } from "./smart/entry";
import { parse } from "./smart/parse";
import { problemText, type Draft } from "./smart/use-entry";

// Up to five open tasks for today, the selected one first whatever its date.
export function panelTasks(data: Data, now: number, locale: Locale) {
  const today = localDay(now);
  const open = data.tasks.filter((task) => !task.done && !task.archived && !task.removed);
  const chosen = open.filter((task) => task.id === data.selected);
  const due = open.filter((task) => task.id !== data.selected && forToday(task, today));
  return [...chosen, ...due].slice(0, 5).map((task) => ({ id: task.id, title: nameOf(task, locale) }));
}

// The page's half of the menu bar panel: its task list and its add field.
export function usePanelHost(screen: MacScreen) {
  const { data, locale, now, t } = screen;
  const channel = useRef<BroadcastChannel | null>(null);
  const draft = useRef<Draft | undefined>(undefined);
  // Kept for the next time the panel opens, which this page has to live to see.
  const keep = (next: Draft | undefined) => {
    draft.current = next;
    markDraft(draft, !!next?.text.trim());
  };
  const retained = useRef(new Set<string>());
  const asked = useRef(false);
  const post = (message: CompanionMessage) => channel.current?.postMessage(message);
  // Nothing is sent before a panel was opened for the first time.
  const today = useEffectEvent(() => {
    if (asked.current) post({
      type: "today", scene: liveLook(data, now).scene, day: panelDay(data, now, locale, retained.current), draft: draft.current, tasks: panelTasks(data, now, locale), selected: data.selected, shortcut: macHost() ? options().toggle : desktopOptions().toggle,
      record: { tasks: data.tasks.filter((task) => !task.archived), categories: data.categories, weekLocale: data.weekLocale },
    });
  });
  const receive = useEffectEvent((message: CompanionMessage) => {
    if (message.type === "panelOpened") retained.current.clear();
    if (message.type === "openToday") screen.go("today");
    if (message.type === "check") {
      const patch = checkDay(data, message, currentTime());
      if (patch) {
        if (message.kind === "task") retained.current.add(message.id);
        screen.commit(patch, message.done ? t("Completed", "خلصت") : t("Reopened", "اتفتحت تاني"));
      }
    }
    if (message.type === "ready") {
      asked.current = true;
      today();
    }
    if (message.type === "panelDraft") keep(message.draft);
    if (message.type !== "add") return;
    const at = currentTime();
    const parsed = parse(message.text.slice(0, 1000), {
      kind: "task", now: at, weekLocale: data.weekLocale ?? locale, categories: data.categories ?? [], ignored: message.ignored,
    });
    const patch = toPatch("task", parsed, { ...message.overrides, preset: undefined }, data, at);
    if ("error" in patch) return post({ type: "added", id: message.id, message: problemText(patch.error, locale) });
    const text = `${t("Added", "اتضافت")}: ${parsed.title}`;
    screen.commit(patch, text);
    keep(undefined);
    post({ type: "added", id: message.id, saved: true, message: text });
  });
  useEffect(() => {
    if (!(macHost() || desktopHost()) || !window.BroadcastChannel) return;
    const port = new BroadcastChannel(floatingChannel);
    channel.current = port;
    port.onmessage = ({ data }: MessageEvent<CompanionMessage>) => receive(data);
    return () => {
      port.close();
      channel.current = null;
      markDraft(draft, false);
    };
  }, []);
  const day = localDay(now);
  const block = data.blocks.find(b => b.from <= now && b.to > now)?.id;
  useEffect(() => { today(); }, [data, locale, day, block]);
}

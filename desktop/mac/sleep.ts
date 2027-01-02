import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { floatingChannel } from "./shared/features/focus/native-timer";
import { timerCommand, timerView } from "./shared/features/focus/companion-window";
import { currentTime } from "@/features/sync/clock-source";
import type { Status } from "@/features/sync/controller";
import type { Page } from "@/features/workspace/model";
import { macHost, type PanelSnapshot } from "./host";
import { panelDay } from "./panels/day";
import { panelTasks } from "./panel-host";
import { liveLook } from "./scenes/scenes";
import type { MacScreen } from "./shell";
import { useDrafting, useSheetOpen } from "./sheets/open";

export type Rest = {
  hidden: boolean; companion: boolean; clock: boolean; sync: Status; pending: boolean; sheet: boolean; draft: boolean; saveMemory: boolean;
};

// The page may be unloaded only when nobody sees it and nothing in it would be lost.
export function canSleep(s: Rest) {
  return s.hidden && !s.companion && !s.clock && s.sync === "synced" && !s.pending && !s.sheet && !s.draft && s.saveMemory;
}

// How long a held action waits for the first sync, which may show that another device was
// faster. A slow connection does not keep anyone from starting.
const patience = 3000;

// Tells the native side when the page could go, answers when it asks, and takes over what
// was asked for while there was no page.
export function useSleep(screen: MacScreen, page: Page) {
  const { data, locale, theme, palette, now, sync } = screen;
  const sheet = useSheetOpen();
  const draft = useDrafting();
  const profile = data.oneOff ?? data.profile;
  const here = { clock: !!data.clock, sync: sync.status, pending: sync.pending, sheet, draft };
  const kept: PanelSnapshot | null = canSleep({ ...here, hidden: true, companion: false, saveMemory: true }) ? {
    day: panelDay(data, now, locale), scene: liveLook(data, now).scene, locale, theme, palette, selected: data.selected, mode: profile.mode, minutes: profile.duration,
    tasks: panelTasks(data, now, locale).map((task) => ({ ...task, title: task.title.slice(0, 240) })),
  } : null;
  const text = JSON.stringify(kept);
  useEffect(() => { macHost()?.idle(JSON.parse(text) as PanelSnapshot | null); }, [text]);
  useEffect(() => () => macHost()?.idle(null), []);

  const latest = useRef({ here, page, settled: sync.settled });
  useLayoutEffect(() => { latest.current = { here, page, settled: sync.settled }; });
  useEffect(() => macHost()?.onSleep(async (facts) => {
    const able = () => canSleep({ ...latest.current.here, ...facts });
    // Everything has to be written to this Mac and sent, whatever the screen last heard.
    if (!able() || await latest.current.settled?.() === false) return null;
    return able() ? latest.current.page : null;
  }), []);

  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), patience);
    return () => clearTimeout(id);
  }, []);
  // The keys were pressed while no session showed, so they can only mean a start.
  const start = useEffectEvent(() => {
    if (data.clock) return;
    const at = currentTime();
    screen.update(timerCommand(data, timerView(data, at, { locale, theme, palette }).revision, "start", at)!);
  });
  const asked = useRef(false);
  const ready = waited || !["loading", "syncing"].includes(sync.status);
  useEffect(() => {
    const host = macHost();
    if (!host || !ready || asked.current) return;
    asked.current = true;
    void host.ready().then(({ held, draft }) => {
      // The page's own listeners hear these like anything the panel says.
      const port = new BroadcastChannel(floatingChannel);
      if (draft) port.postMessage(JSON.parse(draft));
      if (held?.event === "companion") port.postMessage(JSON.parse(held.value));
      else if (held?.event === "shortcut" && held.value === "toggle") start();
      else if (held) host.replay(held);
      port.close();
    });
  }, [ready]);
}

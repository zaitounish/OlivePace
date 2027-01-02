import { useEffect, useEffectEvent, useRef } from "react";
import { desktopHost, type Shortcut } from "@/lib/desktop";
import type { Data, Screen } from "@/features/workspace/model";
import { currentTime } from "@/features/sync/clock-source";
import { minute } from "@/features/focus/clock";
import { beginHeld, timerCommand, windowSizes, type Begin, type Display, type TaskChoice, type TimerCommand, type TimerView } from "./companion-window";
import { macHost } from "../../../host";
import { restore } from "../../../shortcut";
import { timerState } from "../../../timer-items";
import type { Draft } from "../../../smart/use-entry";

export const floatingChannel = "olivepace:companion:v1";
export type CompanionMessage =
  | { type: "snapshot"; view: TimerView; display: Display }
  | ({ type: "check" } & import("../../../panels/day").DayCheck)
  | { type: "openToday" }
  | { type: "panelOpened" }
  | { type: "today"; scene: import("../../../scenes/scenes").SceneId; day: import("../../../panels/day").PanelDay; draft?: Draft; tasks: { id: string; title: string }[]; selected: string | null; shortcut: string; record: Pick<Data, "tasks" | "categories" | "weekLocale"> }
  | { type: "signedOut" }
  | { type: "ready" }
  | { type: "panelDraft"; draft: Draft }
  | { type: "add"; id: number; text: string; ignored?: Draft["ignored"]; overrides?: Draft["overrides"] }
  | { type: "added"; id: number; saved?: boolean; message: string }
  | { type: "display"; display: Display }
  | Begin
  | { type: "command"; revision: string; value: TimerCommand | TaskChoice };

// Answers the menu bar panel while there is only a sign-in form.
export function answerSignedOut() {
  if (!window.BroadcastChannel) return;
  const port = new BroadcastChannel(floatingChannel);
  const answer = () => port.postMessage({ type: "signedOut" } satisfies CompanionMessage);
  port.onmessage = ({ data }: MessageEvent<CompanionMessage>) => { if (data.type === "ready") answer(); };
  answer();
  return () => port.close();
}

export function useNativeTimer(
  screen: Pick<Screen, "update" | "go" | "data">,
  view: TimerView,
  display: Display,
  open: () => void,
  change: (mode: Display) => void,
) {
  const channel = useRef<BroadcastChannel | null>(null);
  const send = useEffectEvent(() => {
    channel.current?.postMessage({ type: "snapshot", view, display } satisfies CompanionMessage);
  });
  const command = useEffectEvent((message: CompanionMessage) => {
    if (message.type === "ready") send();
    if (message.type === "command") {
      const patch = timerCommand(screen.data, message.revision, message.value, currentTime());
      if (patch) screen.update(patch);
      // The button was drawn for a timer that has moved on, so show the one there is.
      else send();
    }
    if (message.type === "begin") {
      const patch = beginHeld(screen.data, message, currentTime());
      if (patch) return screen.update(patch);
      send();
      // With a session on, from this Mac or another, there is nothing left to start.
      if (!screen.data.clock) macHost()?.refused();
    }
    if (message.type === "display" && Object.hasOwn(windowSizes, message.display)) {
      change(message.display);
    }
  });
  // Works everywhere, also while a sheet is open in a window behind another app.
  const shortcut = useEffectEvent((name: Shortcut) => {
    if (name === "focus") return screen.go("focus");
    if (name === "floating") return open();
    if (name !== "toggle") return;
    const value = view.status === "idle" ? "start" : view.status === "running" ? "pause" : "resume";
    command({ type: "command", revision: view.revision, value });
  });
  useEffect(() => {
    const host = desktopHost();
    if (!host || !window.BroadcastChannel) return;
    const port = new BroadcastChannel(floatingChannel);
    channel.current = port;
    port.onmessage = (event: MessageEvent<CompanionMessage>) => command(event.data);
    const off = host.onShortcut((name) => shortcut(name));
    return () => {
      off();
      port.close();
      channel.current = null;
      host.closeTimer();
      macHost()?.timer({ active: false, running: false, countdown: false, ms: 0, at: currentTime(), label: "" });
    };
  }, []);
  useEffect(() => { void restore(view.locale); }, [view.locale]);
  const label = `OlivePace · ${timerState(view)}${view.task ? ` · ${view.task}` : ""}`;
  // The menu bar counts by itself. A new reading each minute keeps it on the page's time.
  const read = useEffectEvent(() => {
    macHost()?.timer({
      active: view.status !== "idle", running: view.status === "running", countdown: view.timed, ms: view.ms, at: view.at, label,
    });
  });
  const minutes = Math.floor(view.ms / minute);
  useEffect(() => { read(); }, [view.revision, view.status, view.timed, label, minutes]);
  useEffect(() => { send(); }, [view, display]);
}

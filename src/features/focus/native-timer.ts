import { useEffect, useEffectEvent, useRef } from "react";
import { desktopHost, restoreDesktop, type Shortcut } from "@/lib/desktop";
import type { Screen } from "../workspace/model";
import { currentTime } from "../sync/clock-source";
import { timerCommand, windowSizes, type Display, type TimerCommand, type TimerView } from "./companion-window";
import type { TaskChoice } from "./timer-protocol";

export const floatingChannel = "olivepace:companion:v1";
export type CompanionMessage =
  | { type: "snapshot"; view: TimerView; display: Display }
  | { type: "ready" | "close" }
  | { type: "display"; display: Display }
  | { type: "command"; revision: string; value: TimerCommand | TaskChoice };

export function useNativeTimer(
  screen: Pick<Screen, "update" | "go" | "data" | "t">,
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
    if (message.type === "close") desktopHost()?.closeTimer();
    if (message.type === "command") {
      const patch = timerCommand(screen.data, message.revision, message.value, currentTime());
      if (patch) screen.update(patch);
    }
    if (message.type === "display" && Object.hasOwn(windowSizes, message.display)) {
      change(message.display);
    }
  });
  const shortcut = useEffectEvent((name: Shortcut) => {
    if (name === "focus") return screen.go("focus");
    if (name === "floating") return open();
    if (name === "add") {
      void desktopHost()?.openPanel?.(true);
      return;
    }
    if (name !== "toggle" || document.querySelector("dialog[open]")) return;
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
      host.status("OlivePace");
      host.timerState?.({ active: false, running: false, paused: false, progress: -1, label: "OlivePace" });
    };
  }, []);
  useEffect(() => { void restoreDesktop(view.locale); }, [view.locale]);
  const { t } = screen;
  const state = view.status === "paused" ? t("Paused", "متوقّف مؤقتًا")
    : view.status === "reached" ? t("Time’s up", "الوقت خلص")
    : view.phase === "break" ? t("Break", "راحة") : t("Focus", "تركيز");
  const title = view.status === "idle" ? "OlivePace" : `OlivePace · ${state} ${view.time}`;
  const active = view.status !== "idle";
  const running = view.status === "running";
  const paused = view.status === "paused";
  const progress = !active ? -1 : view.status === "reached" ? 1 : view.timed ? Math.max(0.01, Math.min(1, view.progress)) : 2;
  const bucketed = view.timed ? Math.round(progress * 100) / 100 : progress;
  useEffect(() => { desktopHost()?.status(title); }, [title]);
  useEffect(() => {
    desktopHost()?.timerState?.({ active, running, paused, progress: bucketed, label: title });
  }, [active, running, paused, bucketed, title]);
  useEffect(() => { send(); }, [view, display]);
}

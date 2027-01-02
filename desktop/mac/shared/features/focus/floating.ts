import { useLayoutEffect } from "react";
import { currentTime } from "@/features/sync/clock-source";
import { desktopHost } from "@/lib/desktop";
import type { Screen } from "@/features/workspace/model";
import { timerView, type Display } from "./companion-window";
import { useNativeTimer } from "./native-timer";

// The Mac app always has a native window for the timer, so nothing floats inside the page.
export function useFloating(screen: Omit<Screen, "floatTimer" | "detached">, refresh?: (now: number) => void) {
  useLayoutEffect(() => {
    if (!refresh) return;
    const tick = () => refresh(currentTime());
    window.addEventListener("focus", tick);
    return () => window.removeEventListener("focus", tick);
  }, [refresh]);
  const { data, locale, theme, palette, now, update } = screen;
  const display = data.floatingDisplay ?? "compact";
  useLayoutEffect(() => {
    // A change from another device must never open or focus a closed timer.
    void desktopHost()?.openTimer(display, true).catch(() => {});
  }, [display]);
  const open = () => { void desktopHost()?.openTimer(display).catch(() => {}); };
  const change = (value: Display) => {
    if (value !== data.floatingDisplay) update({ floatingDisplay: value });
  };
  useNativeTimer(screen, timerView(data, now, { locale, theme, palette }), display, open, change);
  return { open, content: null, detached: false };
}

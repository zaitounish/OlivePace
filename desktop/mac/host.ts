import type { TimerView } from "./shared/features/focus/companion-window";
import type { Page } from "@/features/workspace/model";
import type { Locale, Palette, Theme } from "@/lib/preferences";

// What only the Mac app can do. The shared part of the host stays window.oliveDesktop.
export type MacHost = {
  timer: (value: { active: boolean; running: boolean; countdown: boolean; ms: number; at: number; label: string }) => void;
  // What the panel needs if the page goes, or null while the page has something to finish.
  idle: (keep: PanelSnapshot | null) => void;
  // Asked after two quiet minutes. The answer is the page to come back to, or null to stay.
  onSleep: (answer: (facts: { hidden: boolean; companion: boolean; saveMemory: boolean }) => Promise<Page | null>) => () => void;
  // The page can take actions from now on. Gives what was asked for before that, once.
  ready: () => Promise<{ held: Held | null; draft: string | null }>;
  // Passes a held shortcut or menu command to whoever listens for those.
  replay: (held: Held) => void;
  // The held action no longer fits, which the panel says.
  refused: () => void;
  popup: (items: { id: string; label: string; enabled?: boolean; checked?: boolean; separator?: boolean }[]) => Promise<string | null>;
  menu: (state: { locale: Locale; page: Page; clock: "idle" | "running" | "paused" | "reached"; sheet: boolean }) => void;
  onMenu: (handle: (id: string) => void) => () => void;
  theme: (theme: Theme) => void;
  save: (name: string, contents: string) => Promise<boolean>;
  // While a new shortcut is recorded, the ones in use stay quiet.
  record: (on: boolean) => Promise<void>;
  settings: () => Promise<MacSettings>;
  configure: (next: MacSettings) => Promise<MacSettings>;
};
type Held = { event: "shortcut" | "menu" | "companion"; value: string };
// "item" keeps the leaf and the timer in the menu bar, "menuTime" the digits beside it.
export const panelStyles = ["calm", "scenery", "dial", "day", "mini"] as const;
export type PanelStyle = (typeof panelStyles)[number];
export type MacSettings = { panel: PanelStyle; saveMemory: boolean; menuTime: boolean; add: string; item: boolean };
export type PanelSnapshot = { scene: import("./scenes/scenes").SceneId; day: import("./panels/day").PanelDay; locale: Locale; theme: Theme; palette: Palette; selected: string | null; mode: TimerView["mode"]; minutes: number; tasks: { id: string; title: string }[] };

declare global {
  interface Window {
    oliveMac?: MacHost;
  }
}

export function macHost() {
  return typeof window !== "undefined" ? window.oliveMac : undefined;
}

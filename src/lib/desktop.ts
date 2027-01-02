import type { Display } from "@/features/focus/companion-window";
import type { Locale, Theme } from "./preferences";
import type { UpdateHost } from "./update-types";

export const panelStyles = ["day", "calm", "scenery", "dial", "mini"] as const;
export type DesktopPanelStyle = (typeof panelStyles)[number];
export const shortcuts = ["toggle", "focus", "floating", "add"] as const;
export type Shortcut = (typeof shortcuts)[number];
export type DesktopOptions = Record<Shortcut, string> & {
  tray: boolean;
  startup: boolean;
  panelStyle?: DesktopPanelStyle;
};
export const initialDesktop: DesktopOptions = {
  tray: false, startup: false, toggle: "", focus: "", floating: "", add: "",
};

const validCombo = /^(?:Control\+Alt\+Shift|Control\+Alt|Control\+Shift|Alt\+Shift)\+[A-Z0-9]$/;
export function validPanelStyle(value: unknown): value is DesktopPanelStyle {
  return typeof value === "string" && (panelStyles as readonly string[]).includes(value);
}

export function validDesktop(value: DesktopOptions) {
  if (typeof value?.tray !== "boolean" || typeof value?.startup !== "boolean") return false;
  if (value.panelStyle !== undefined && !validPanelStyle(value.panelStyle)) return false;
  const keys = shortcuts.map((name) => value[name]).filter((key) => key !== "");
  return shortcuts.every((name) => typeof value[name] === "string") &&
    keys.every((key) => key === "" || validCombo.test(key)) &&
    new Set(keys).size === keys.length;
}

export type DesktopPopupItem = {
  id: string;
  label: string;
  enabled?: boolean;
  checked?: boolean;
  separator?: boolean;
};

// The packaged host owns OS privileges. No filesystem, command execution,
// arbitrary IPC or unrestricted URL opener is available to the React app.
export type DesktopHost = {
  platform?: "win32" | "linux" | "darwin";
  backdrop?: "mica" | "none";
  updates?: UpdateHost;
  configure: (options: DesktopOptions, save: boolean, locale: Locale) => Promise<boolean>;
  openTimer: (display: Display, resizeOnly?: boolean) => Promise<void>;
  closeTimer: () => void;
  status: (text: string) => void;
  onShortcut: (handle: (name: Shortcut) => void) => () => void;
  onQuit: (flush: () => Promise<boolean>) => () => void;
  permission: () => Promise<boolean>;
  notify: (message: string) => Promise<void>;
  callback: (project: string) => Promise<string>;
  authorize: (url: string) => Promise<string>;
  read: (key: string) => Promise<string | null>;
  write: (key: string, value: string | null) => Promise<void>;
  theme?: (state: { theme: Theme; surface: string; ink: string }) => void;
  popup?: (items: DesktopPopupItem[]) => Promise<string | null>;
  onMenu?: (handle: (id: string) => void) => () => void;
  record?: (on: boolean) => Promise<void>;
  timerState?: (state: { active: boolean; running: boolean; paused: boolean; progress: number; label: string }) => void;
  panelStyle?: (style: DesktopPanelStyle) => Promise<void>;
  openPanel?: (add?: boolean) => Promise<void>;
};

declare global {
  interface Window {
    oliveDesktop?: DesktopHost;
  }
}

export function desktopHost() {
  return typeof window !== "undefined" ? window.oliveDesktop : undefined;
}

export function navigate(path: "/today" | "/sign-in") {
  location.replace(desktopHost() ? "/index.html" : path);
}

const key = "olivepace:desktop:v1";
export function desktopOptions(): DesktopOptions {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<DesktopOptions> | null;
    if (raw && typeof raw === "object") {
      const candidate: DesktopOptions = {
        ...initialDesktop,
        ...raw,
        add: typeof raw.add === "string" ? raw.add : "",
        panelStyle: validPanelStyle(raw.panelStyle) ? raw.panelStyle : "day",
      };
      if (validDesktop(candidate)) return candidate;
    }
  } catch { /* Use inactive OS hooks by default. */ }
  const host = desktopHost();
  return host && host.panelStyle ? { ...initialDesktop, tray: true, panelStyle: "day" } : initialDesktop;
}

let trayLocale: Locale | undefined;
let settingsUnavailable = false;

export function desktopSettingsUnavailable() {
  return settingsUnavailable;
}

export async function restoreDesktop(locale: Locale) {
  if (!desktopHost() || locale === trayLocale) return;
  try {
    await configureDesktop(locale);
  } catch {
    // An unavailable shortcut must not lock the owner out of the app.
    settingsUnavailable = true;
  }
}

export async function configureDesktop(locale: Locale, next?: DesktopOptions) {
  const host = desktopHost();
  if (!host) return;
  const settings = next ?? desktopOptions();
  if (!validDesktop(settings)) throw new Error("Invalid shortcut");
  const startup = await host.configure(settings, !!next, locale);
  localStorage.setItem(key, JSON.stringify({ ...settings, startup }));
  trayLocale = locale;
  settingsUnavailable = false;
}

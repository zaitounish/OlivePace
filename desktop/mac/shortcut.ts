import { desktopHost, initialDesktop, type DesktopOptions } from "@/lib/desktop";
import type { Locale } from "@/lib/preferences";
import { macHost } from "./host";

export const defaultToggle = "Control+Alt+Command+P";
const key = "olivepace:desktop:v1";
const macShortcuts = ["toggle", "focus", "floating"] as const;

// ⌘ combinations are for the Mac only, so src/lib/desktop.ts does not know them.
function validShortcut(value: string) {
  if (typeof value !== "string") return false;
  const keys = value.split("+");
  return value === "" || (/^((Control|Alt|Shift|Command)\+){2,4}[A-Z0-9]$/.test(value) && new Set(keys).size === keys.length);
}

export function validOptions(value: DesktopOptions) {
  if (typeof value?.tray !== "boolean" || typeof value?.startup !== "boolean") return false;
  const keys = macShortcuts.map((name) => value[name]).filter((name) => name !== "");
  return keys.every(validShortcut) && new Set(keys).size === keys.length;
}

function saved() {
  try {
    const loaded: DesktopOptions = JSON.parse(localStorage.getItem(key) ?? "null");
    if (validOptions(loaded)) return loaded;
  } catch { /* Use inactive OS hooks by default. */ }
}

export function options() {
  return saved() ?? initialDesktop;
}

let applied: Locale | undefined;
let failed = false;

export function shortcutsUnavailable() {
  return failed;
}

export async function configure(locale: Locale, next?: DesktopOptions) {
  const host = desktopHost();
  if (!host) return;
  const settings = next ?? options();
  if (!validOptions(settings)) throw new Error("Invalid shortcut");
  const startup = await host.configure(settings, !!next, locale);
  localStorage.setItem(key, JSON.stringify({ ...settings, startup }));
  applied = locale;
  failed = false;
}

export async function restore(locale: Locale) {
  if (!desktopHost() || locale === applied) return;
  try {
    await configure(locale);
  } catch {
    // An unavailable shortcut must not lock the owner out of the app.
    failed = true;
  }
}

const offered = "olivepace:mac-toggle:v1";

// The default is saved like any other choice, once, so clearing it later keeps it off.
export async function restoreShortcuts(locale: Locale) {
  if (localStorage.getItem(offered) !== null) return restore(locale);
  localStorage.setItem(offered, "1");
  const current = options();
  if (current.toggle) return restore(locale);
  try {
    await configure(locale, { ...current, toggle: defaultToggle });
  } catch {
    // Another app has the combination.
    await restore(locale);
  }
}

let quiet = false;
let turn: Promise<unknown> = Promise.resolve();

// The keys being recorded must reach the page and set nothing off. One call waits for the
// other, and whoever saves the new keys waits for the old ones to be back.
export function recording(on: boolean) {
  if (on !== quiet) {
    quiet = on;
    turn = turn.then(() => {
      const mac = macHost();
      if (mac) return mac.record(on);
      return desktopHost()?.record?.(on);
    }).catch(() => undefined);
  }
  return turn;
}

import { useState } from "react";
import { configureDesktop, desktopOptions, desktopSettingsUnavailable, type DesktopOptions } from "@/lib/desktop";
import type { Locale } from "@/lib/preferences";
import { macHost } from "../../../host";
import { configure, options, shortcutsUnavailable } from "../../../shortcut";

// Each native host validates its own shortcuts before saving.
export function useDesktopOptions(locale: Locale) {
  const nativeMac = !!macHost();
  const read = nativeMac ? options : desktopOptions;
  const [current, set] = useState(read);
  const [status, report] = useState<"ready" | "busy" | "error">(() => (nativeMac ? shortcutsUnavailable() : desktopSettingsUnavailable()) ? "error" : "ready");
  return {
    current, status,
    change: async (patch: Partial<DesktopOptions>) => {
      report("busy");
      try {
        const save = nativeMac ? configure : configureDesktop;
        await save(locale, { ...read(), ...patch });
        report("ready");
        return true;
      } catch {
        report("error");
        return false;
      } finally {
        set(read());
      }
    },
  };
}

// The keys of a new shortcut, "" to clear it, or nothing while they are not one yet.
export function recordKeys(event: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">) {
  if (event.key === "Backspace" || event.key === "Delete") return "";
  const modifiers = [event.ctrlKey && "Control", event.altKey && "Alt", event.shiftKey && "Shift", event.metaKey && "Command"].filter(Boolean);
  const letter = /^(?:Key|Digit)([A-Z0-9])$/.exec(event.code)?.[1];
  return letter && modifiers.length >= 2 ? [...modifiers, letter].join("+") : undefined;
}

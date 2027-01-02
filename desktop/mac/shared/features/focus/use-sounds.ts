import { useState, useSyncExternalStore } from "react";
import type { Screen } from "@/features/workspace/model";
import { allowNotifications } from "@/features/focus/alerts";
import { audible, observeSound, playSound, quiet, setVolume, soundReady, unlockSound, type SoundPreferences } from "@/features/focus/sounds";

export type Phase = "focus" | "short" | "long";

export function useSounds({ data, device, update }: Screen) {
  const prefs = data.audio ?? quiet;
  const [denied, setDenied] = useState(false);
  const [restricted, setRestricted] = useState(false);
  const ready = useSyncExternalStore(observeSound, soundReady, () => false);
  return {
    prefs,
    denied,
    blocked: restricted && !ready,
    local: data.alertDevice === device,
    silent: (phase: Phase) => !audible(prefs) || prefs[phase] === "silent",
    save: (patch: Partial<SoundPreferences>) => {
      const audio = { ...prefs, ...patch };
      setVolume(audio);
      if (audible(audio)) void unlockSound(audio);
      update({ audio, alertDevice: data.alertDevice ?? device });
    },
    preview: async (phase: Phase) => {
      const ok = await unlockSound(prefs);
      setRestricted(!ok);
      if (ok) playSound(prefs[phase]);
    },
    // Without a chosen device, a workspace with notifications on would choose this one again.
    elect: (on: boolean) => {
      if (on && audible(prefs)) void unlockSound(prefs);
      update(on ? { alertDevice: device } : { alertDevice: undefined, notifications: false });
    },
    alert: async (on: boolean) => {
      if (!on) return update({ notifications: false });
      const ok = await allowNotifications();
      setDenied(!ok);
      if (ok) update({ notifications: true, alertDevice: device });
    },
  };
}

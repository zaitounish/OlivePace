import { desktopHost } from "@/lib/desktop";
import { currentTime } from "@/features/sync/clock-source";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { type Screen } from "@/features/workspace/model";
import { pauseClock, readClock, resumeClock, totalTime } from "@/features/focus/clock";
import { autoAdvance, startFocus } from "@/features/focus/actions";

import { boundaryKey, claimBoundary, notify, phaseSound } from "@/features/focus/alerts";
import {
  audible, closeSound, observeSound, playAmbient, playSound, quiet, setVolume, soundReady, unlockSound,
} from "@/features/focus/sounds";

export function useFocusEffects({ data, device, detached, update, t, go, now: renderTime }: Screen) {
  const { clock, shortcuts } = data;
  const sound = clock?.phase === "focus" ? (clock.settings ?? data.profile).sound : "off";
  const audio = data.audio ?? quiet;
  const ready = useSyncExternalStore(observeSound, soundReady, () => false);
  const due =
    clock && clock.since !== null && clock.target !== null
      ? clock.since + clock.target - totalTime(clock.intervals)
      : null;
  const onBoundary = useEffectEvent((time: number) => {
    if (!clock || !readClock(clock, currentTime()).reached) return;
    const now = currentTime();
    if (now - time > 2000) return;
    const key = boundaryKey(clock, device);
    const cue = phaseSound(clock, audio);
    const canPlay = audible(audio) && cue !== "silent" && soundReady();
    if (key && (data.notifications || canPlay)) {
      void claimBoundary(key).then((won) => {
        if (!won || currentTime() - time > 2000) return;
        if (canPlay) playSound(cue);
        if (data.notifications) {
          const message = clock.phase === "focus"
            ? t("Focus time is up.", "وقت التركيز خلص.")
            : t("Break is over.", "الراحة خلصت.");
          void notify(message, clock.id);
        }
      });
    }
    const changes = autoAdvance(data, now);
    if (changes && (detached || desktopHost() || !document.hidden)) update(changes);
  });

  useEffect(() => {
    if (due === null || due < currentTime()) return;
    // A Supabase clock correction can move the deadline after this timeout
    // was armed. Check the corrected clock before attempting delivery.
    let id: number;
    const schedule = () => {
      const remaining = due - currentTime();
      if (remaining <= 0) return onBoundary(due);
      // A sleeping Mac stops its timers but not its clock. Looking every second keeps the
      // end of a session that comes soon after waking from being missed.
      id = window.setTimeout(schedule, Math.min(remaining + 25, 1000));
    };
    schedule();
    return () => clearTimeout(id);
  }, [due, clock?.id]);

  const hotkey = useEffectEvent((event: KeyboardEvent) => {
    if (
      !event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.repeat ||
      document.querySelector("dialog[open]") ||
      (event.target instanceof Element &&
        event.target.closest("input,textarea,select,[contenteditable=true]"))
    )
      return;
    if (event.code === "KeyF") {
      event.preventDefault();
      go("focus");
    }
    if (event.code !== "KeyP") return;
    event.preventDefault();
    const now = currentTime();
    if (!clock) update(startFocus(data, data.selected, now));
    else if (!readClock(clock, now).reached)
      update({ clock: clock.since === null ? resumeClock(clock, now) : pauseClock(clock, now) });
  });
  useEffect(() => {
    if (!shortcuts) return;
    const handle = (e: KeyboardEvent) => hotkey(e);
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [shortcuts]);

  const playing = !!clock && readClock(clock, renderTime).running;
  const selected = clock?.alertDevice === device;
  const enabled = audible(audio);
  const needed = enabled && (sound !== "off" || (data.alertDevice === device || selected) &&
    (audio.ticking || [audio.focus, audio.short, audio.long].some((cue) => cue !== "silent")));
  const unlock = useEffectEvent(() => { void unlockSound(audio); });
  useEffect(() => {
    if (!needed || ready) return;
    const activate = () => unlock();
    window.addEventListener("pointerdown", activate);
    window.addEventListener("keydown", activate);
    window.addEventListener("click", activate);
    return () => {
      window.removeEventListener("pointerdown", activate);
      window.removeEventListener("keydown", activate);
      window.removeEventListener("click", activate);
    };
  }, [needed, ready]);
  useEffect(() => { setVolume(audio); }, [audio]);
  useEffect(() => () => closeSound(), []);

  const ticking = selected && audio.ticking;
  const id = clock?.id;
  const tick = useEffectEvent(() => {
    if (clock && readClock(clock, currentTime()).running) playSound("tick");
  });
  useEffect(() => {
    if (!playing || !enabled || !ready || (!ticking && sound === "off")) return;
    const play = () => {
      const stop = sound === "off" ? undefined : playAmbient(sound);
      const pulse = ticking ? window.setInterval(() => tick(), 1000) : undefined;
      return () => {
        stop?.();
        window.clearInterval(pulse);
      };
    };
    // Only one audible tab per timer. Queued tabs take over on close.
    if (!navigator.locks) return play();
    const controller = new AbortController();
    const { signal } = controller;
    void navigator.locks.request("olivepace:audio:" + id, { signal }, async () => {
      if (signal.aborted) return;
      const stop = play();
      await new Promise<void>((done) => signal.addEventListener("abort", () => done(), { once: true }));
      stop();
    }).catch(() => {});
    return () => controller.abort();
  }, [playing, id, sound, enabled, ready, ticking]);
}
export function FocusEffects({ screen }: { screen: Screen }) {
  useFocusEffects(screen);
  return null;
}

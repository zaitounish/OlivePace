import { currentTime } from "@/features/sync/clock-source";
import { useState } from "react";
import { tasksByCategory } from "@/features/planning/categories";
import { nameOf, type Screen } from "@/features/workspace/model";
import { changeTarget, digits, minute, pauseClock, readClock, resumeClock } from "@/features/focus/clock";
import { extend, finishFocus, overtime, startFocus, takeSuggestion } from "@/features/focus/actions";

export function useTimer(screen: Screen) {
  const { data, update, now, t, locale } = screen;
  const { clock, selected, suggestion } = data;
  const profile = clock?.settings ?? data.oneOff ?? data.profile;
  const mode = clock?.mode ?? profile.mode;
  const rest = clock?.phase === "break";
  const [edit, setEdit] = useState<{ id: string; target: number } | null>(null);
  const stale = !!edit && (clock?.id !== edit.id || clock?.target !== edit.target);
  const state = clock ? readClock(clock, now) : null;
  const countdown = (mode === "pomodoro" && !clock?.overtime) || rest;
  const target = clock?.target ?? profile.duration * minute;
  const shown = state ? (state.remaining ?? state.elapsed) : countdown ? target : 0;
  const reached = state?.reached;
  const finishAt = state ? state.finishAt : countdown ? now + shown : null;
  const modes = {
    pomodoro: t("Pomodoro", "بومودورو"),
    stopwatch: t("Stopwatch", "ساعة إيقاف"),
    flowtime: t("Flowtime", "تدفّق"),
  };
  const active = tasksByCategory(data.tasks.filter((task) => task.id === selected || (!task.archived && !task.done)));
  const start = () => {
    const at = currentTime();
    if (!clock) update(startFocus(data, selected, at));
    else update({ clock: state?.running ? pauseClock(clock, at) : resumeClock(clock, at) });
  };
  const label =
    clock && clock.since === null
      ? t("Paused", "متوقّف مؤقتًا")
      : rest
        ? t("Break", "راحة")
        : clock?.overtime
          ? t("Overtime", "وقت إضافي")
          : t("Focus", "تركيز");
  const fraction = countdown ? Math.min(1, shown / target) : (shown % minute) / minute;
  const status = !clock
    ? t("Start focus", "ابدأ التركيز")
    : state?.running
      ? t("Pause", "وقّف مؤقتًا")
      : t("Resume", "كمّل");
  return {
    profile,
    mode,
    rest,
    state,
    countdown,
    target,
    shown,
    reached,
    finishAt,
    fraction,
    label,
    modes,
    active,
    start,
    status,
    digits: digits(shown, countdown),
    suggestion,
    selected,
    clock,
    locale,
    nameOf,
    edit,
    stale,
    setEdit,
    setMode: (key: typeof mode) => {
      if (clock || mode === key) return;
      const changed = { ...profile, mode: key };
      update({
        ...(data.oneOff ? { oneOff: changed } : { profile: changed }),
        suggestion: 0,
        breakProfile: undefined,
      });
    },
    chooseTask: (id: string | null) => {
      update(clock ? startFocus(data, id, currentTime()) : { selected: id });
    },
    startBreak: () => update(finishFocus(data, currentTime(), true)),
    finish: () => update(finishFocus(data, currentTime())),
    addFive: () => update(extend(data, 5, currentTime())),
    startOvertime: () => update(overtime(data, currentTime())),
    takeBreak: () => update(takeSuggestion(data, currentTime())),
    skipSuggestion: () => update({ suggestion: 0, breakProfile: undefined }),
    saveTarget: (minutes: number) => {
      if (stale || !clock?.target) return;
      update({ clock: changeTarget(clock, minutes, currentTime()) });
    },
  };
}

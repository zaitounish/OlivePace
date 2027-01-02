import type { Locale, Palette, Theme } from "../../lib/preferences";
import { nameOf, type Data } from "../workspace/model";
import { extend, finishFocus, overtime, startFocus } from "./actions";
import { breakMinutes, digits, minute, pauseClock, readClock, resumeClock } from "./clock";

export const windowSizes = {
  minimal: { width: 190, height: 60 },
  compact: { width: 284, height: 92 },
  expanded: { width: 330, height: 192 },
};
export type Display = keyof typeof windowSizes;
export type TimerCommand = "start" | "pause" | "resume" | "finish" | "extend" | "break" | "overtime" | "endBreak";
export type TaskChoice = { type: "select"; taskId: string | null };
export type Appearance = { locale: Locale; theme: Theme; palette: Palette };

function revision(data: Data) {
  const clock = data.clock;
  return clock
    ? [clock.id, clock.since, clock.target, clock.taskId].join(":")
    : "idle:" + (data.selected ?? "");
}

export function timerView(data: Data, now: number, appearance: Appearance) {
  const { clock } = data;
  const profile = clock?.settings ?? data.oneOff ?? data.profile;
  const reading = clock && readClock(clock, now);
  const target = clock ? clock.target : profile.mode === "pomodoro" ? profile.duration * minute : null;
  const ms = reading ? reading.remaining ?? reading.elapsed : target ?? 0;
  const task = data.tasks.find((entry) => entry.id === (clock?.taskId ?? data.selected));
  return {
    ...appearance,
    revision: revision(data),
    mode: clock?.mode ?? profile.mode,
    phase: clock?.phase ?? "focus",
    status: !reading ? "idle" : reading.reached ? "reached" : reading.running ? "running" : "paused",
    time: digits(ms, target !== null),
    progress: target ? 1 - ms / target : (ms % minute) / minute,
    timed: target !== null,
    overtime: !!clock?.overtime,
    task: task && clock?.phase !== "break" ? nameOf(task, appearance.locale) : "",
    accent: profile.accent,
    ms,
    at: now,
    ends: reading ? reading.finishAt : target === null ? null : now + target,
    minutes: profile.duration,
    worked: Math.round((reading?.elapsed ?? 0) / minute),
    rest: breakMinutes(clock?.mode ?? profile.mode, reading?.elapsed ?? 0, data.rounds + 1, profile.short, profile.long, profile.rounds),
    round: data.rounds % profile.rounds,
    rounds: profile.rounds,
  } as const;
}
export type TimerView = ReturnType<typeof timerView>;

// Receivers only submit intentions. Check the owner’s live state, including
// the pause point, before sending a single patch through the normal sync path.
function chosen(data: Data, taskId: string | null) {
  if (taskId === null) return true;
  const task = data.tasks.find((entry) => entry.id === taskId);
  return !!task && !task.archived && !task.removed;
}

// Pressed in the panel before the page was there to answer: a task, and maybe a start with it.
export type Begin = { type: "begin"; revision: string; taskId: string | null; start: boolean };
export function beginHeld(data: Data, { revision: expected, taskId, start }: Begin, now: number): Partial<Data> | undefined {
  if (data.clock || revision(data) !== expected || !chosen(data, taskId)) return;
  return start ? startFocus(data, taskId, now) : { selected: taskId };
}

export function timerCommand(data: Data, expected: string, action: TimerCommand | TaskChoice, now: number) {
  if (revision(data) !== expected) return;
  if (typeof action === "object") {
    if (action.type !== "select" || !chosen(data, action.taskId)) return;
    if (!data.clock) return { selected: action.taskId };
    return startFocus(data, action.taskId, now);
  }
  const { clock } = data;
  if (!clock) return action === "start" ? startFocus(data, data.selected, now) : undefined;
  if (action === "finish") return finishFocus(data, now);
  if (action === "endBreak") return clock.phase === "break" ? finishFocus(data, now) : undefined;
  const state = readClock(clock, now);
  if (action === "extend") {
    if (!clock.target) return;
    const patch = extend(data, 5, now);
    return patch.clock ? patch : undefined;
  }
  if (action === "break") return state.reached && clock.phase !== "break" ? finishFocus(data, now, true) : undefined;
  if (action === "overtime") return state.reached && clock.phase !== "break" ? overtime(data, now) : undefined;
  if (action === "start") return state.reached && clock.phase === "break" ? startFocus(data, data.selected, now) : undefined;
  if (state.reached) return;
  if (action === "pause" && state.running) return { clock: pauseClock(clock, now) };
  if (action === "resume" && !state.running) return { clock: resumeClock(clock, now) };
}

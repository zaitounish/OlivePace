import type { TimerCommand, TimerView } from "./shared/features/focus/companion-window";
import { words } from "./text";

export function timerState(view: TimerView) {
  const t = words(view.locale);
  if (view.status === "reached") return t("Time’s up", "الوقت خلص");
  if (view.status === "paused") return t("Paused", "متوقّف مؤقتًا");
  if (view.phase === "break") return t("Break", "راحة");
  return view.overtime ? t("Overtime", "وقت إضافي") : t("Focus", "تركيز");
}

// What a right click offers for the timer as it stands.
export function timerItems(view: TimerView): { id: TimerCommand; label: string }[] {
  const t = words(view.locale);
  const { status } = view;
  const rest = view.phase === "break";
  const items = {
    idle: [{ id: "start" as const, label: t("Start focus", "ابدأ التركيز") }],
    running: [{ id: "pause" as const, label: t("Pause", "وقّف مؤقتًا") }],
    paused: [{ id: "resume" as const, label: t("Resume", "كمّل") }],
    reached: rest ? [{ id: "endBreak" as const, label: t("End break", "انهي الراحة") }]
      : [{ id: "break" as const, label: t("Start break", "ابدأ الراحة") }, { id: "overtime" as const, label: t("Keep going", "كمّل شوية") }],
  }[status];
  return [
    ...items,
    ...(status !== "idle" && view.timed ? [{ id: "extend" as const, label: t("Add 5 minutes", "زوّد ٥ دقايق") }] : []),
    ...(status !== "idle" && !(rest && status === "reached")
      ? [{ id: "finish" as const, label: rest ? t("Skip break", "تخطّى الراحة") : t("Finish", "إنهاء") }] : []),
  ];
}

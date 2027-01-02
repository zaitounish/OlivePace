import { Check, Coffee, Pause, Play, SkipForward } from "lucide-react";
import type { TimerCommand, TimerView } from "./shared/features/focus/companion-window";
import { numerals, words } from "./text";

// The one thing to do next, for the panel and every size of the floating timer.
export function mainAction(view: TimerView) {
  const t = words(view.locale);
  const start = { value: "start" as const, label: t("Start focus", "ابدأ التركيز"), icon: <Play className="i" /> };
  if (view.status === "idle") return start;
  if (view.status === "running") return { value: "pause" as const, label: t("Pause", "وقّف مؤقتًا"), icon: <Pause className="i" /> };
  if (view.status === "paused") return { value: "resume" as const, label: t("Resume", "كمّل"), icon: <Play className="i" /> };
  if (view.phase === "break") return start;
  return {
    value: "break" as const, icon: <Coffee className="i" />,
    label: numerals(t(`Start ${view.rest} min break`, `ابدأ راحة ${view.rest} د`), view.locale),
  };
}

export function Actions({ view, act, wide }: { view: TimerView; act: (value: TimerCommand) => void; wide?: boolean }) {
  const t = words(view.locale);
  const { status } = view;
  const rest = view.phase === "break";
  const main = mainAction(view);
  const five = t("Add 5 minutes", "زوّد ٥ دقايق");
  return (
    <>
      <button type="button" className={`btn p${wide ? " wide" : ""}`} onClick={() => act(main.value)}>{main.icon}{main.label}</button>
      {view.timed && (status === "running" || status === "paused")
        ? <button type="button" className="btn" dir="ltr" title={five} aria-label={five} onClick={() => act("extend")}>+5</button> : null}
      {status === "idle" ? null : rest && status === "reached"
        ? <button type="button" className="btn" onClick={() => act("endBreak")}>{t("End break", "انهي الراحة")}</button>
        : (
          <button type="button" className="btn" onClick={() => act("finish")}>
            {status === "reached" ? null : rest ? <SkipForward className="i" /> : <Check className="i" />}
            {rest ? t("Skip break", "تخطّى الراحة") : t("Finish", "إنهاء")}
          </button>
        )}
    </>
  );
}

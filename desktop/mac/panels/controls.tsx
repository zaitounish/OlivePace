import { Check, SkipForward } from "lucide-react";
import type { TimerCommand, TaskChoice, TimerView } from "../shared/features/focus/companion-window";
import type { Today } from "../panel";
import { mainAction } from "../companion-parts";
import { countText, numerals, words } from "../text";

export type TimerProps = { view: TimerView; today: Today | null; act: (value: TimerCommand | TaskChoice) => void };
export function labels({ view, today }: TimerProps) {
  const t = words(view.locale);
  const reached = view.status === "reached";
  const rest = view.phase === "break";
  const title = rest ? t("Take a breath", "خد نَفَس") : view.task || today?.tasks.find(task => task.id === today.selected)?.title || t("Focus without a task", "ركّز من غير مهمة");
  const round = numerals(t(`Round ${view.round + 1} of ${view.rounds}`, `جولة ${view.round + 1} من ${view.rounds}`), view.locale);
  const roundDone = numerals(t(`Round ${view.round + 1} of ${view.rounds} done`, `خلصت جولة ${view.round + 1} من ${view.rounds}`), view.locale);
  const reachedLabel = rest ? t("Break is over", "الراحة خلصت") : t("Time for a break", "وقت الراحة");
  const spent = countText(view.worked, view.locale, ["minute", "minutes"], ["دقيقة", "دقيقتين", "دقايق", "دقيقة"]);
  return { title, round, roundDone, reached, reachedLabel, rest, spent, t };
}
export function Ring({ view, size }: { view: TimerView; size: number }) {
  const stroke = size === 184 ? 7 : 4;
  const r = (size - stroke) / 2;
  const fraction = view.status === "idle" ? 0 : view.status === "reached" ? 1 : view.timed ? 1 - view.progress : view.progress;
  return <svg className="panel-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
    <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke}/>
    {fraction > 0 && <circle className="value" key={view.timed ? 0 : Math.floor(view.ms / 60000)} cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} pathLength="1" strokeDasharray={`${fraction} 1`} transform={`rotate(-90 ${size / 2} ${size / 2})`}/>}
  </svg>;
}
export function Primary({ view, act, text }: TimerProps & { text?: string }) {
  const main = mainAction(view);
  return <button type="button" className={text ? "btn p" : "circle p"} aria-label={main.label} title={main.label} onClick={() => act(main.value)}>{main.icon}{text}</button>;
}
export function Extend({ view, act }: TimerProps) {
  const label = words(view.locale)("Add 5 minutes", "زوّد ٥ دقايق");
  return view.timed && (view.status === "running" || view.status === "paused") ?
    <button type="button" className="circle" dir="ltr" aria-label={label} title={label} onClick={() => act("extend")}>+5</button> : null;
}
export function Finish({ view, act }: TimerProps) {
  const t = words(view.locale);
  const end = view.phase === "break" && view.status === "reached";
  const label = end ? t("End break", "انهي الراحة") : view.phase === "break" ? t("Skip break", "تخطّى الراحة") : t("Finish", "إنهاء");
  return view.status !== "idle" && <button type="button" className="circle" title={label} aria-label={label} onClick={() => act(end ? "endBreak" : "finish")}>{view.phase === "break" && !end ? <SkipForward className="i"/> : <Check className="i"/>}</button>;
}
export function Keep({ view, act }: TimerProps) {
  return view.status === "reached" && view.phase !== "break" && <button type="button" className="keep" onClick={() => act("overtime")}>{words(view.locale)("Keep going", "كمّل شوية")}</button>;
}

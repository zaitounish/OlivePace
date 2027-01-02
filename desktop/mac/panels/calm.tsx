import { Check, Coffee, Leaf } from "lucide-react";
import type { TimerCommand, TaskChoice, TimerView } from "../shared/features/focus/companion-window";
import type { ReactNode } from "react";
import { Actions } from "../companion-parts";
import { Dial } from "../parts/dial";
import { Pips } from "../parts/pips";
import { countText, numerals, words } from "../text";
import { timerState } from "../timer-items";
import type { Today } from "../panel";
type Act = (value: TimerCommand | TaskChoice) => void;

export function Head({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return <div className="row"><span className="mark">{icon}</span><b>{title}</b><span className="sp" />{children}</div>;
}

function Session({ view, act }: { view: TimerView; act: Act }) {
  const t = words(view.locale);
  const rest = view.phase === "break";
  return (
    <>
      <Head icon={rest ? <Coffee className="i" /> : <Leaf className="i" />} title={timerState(view)}>
        {view.mode === "pomodoro" && !rest ? <Pips locale={view.locale} done={view.round} rounds={view.rounds} fraction={view.timed ? view.progress : 1} /> : null}
      </Head>
      <div className="row clock">
        <Dial size={64} stroke={5} fraction={view.timed ? 1 - view.progress : view.progress} paused={view.status === "paused"}
          turn={view.timed ? undefined : Math.floor(view.ms / 60_000)} />
        <div className="tx">
          <span className="big" dir="ltr" role="timer" style={{ color: view.accent || undefined }}>{view.time}</span>
          <div className="sub line1" dir="auto">{view.task || (rest ? t("Take a breath", "خد نَفَس") : t("Focus without a task", "ركّز من غير مهمة"))}</div>
        </div>
      </div>
      <div className="row acts"><Actions view={view} act={act} wide /></div>
    </>
  );
}

function Ready({ view, today, act }: { view: TimerView; today: Today | null; act: Act }) {
  const { locale } = view;
  const t = words(locale);
  const mode = view.mode === "stopwatch" ? t("Stopwatch", "ساعة إيقاف") : view.mode === "flowtime" ? t("Flowtime", "تدفّق")
    : numerals(t(`${view.minutes} min`, `${view.minutes} دقيقة`), locale);
  return (
    <>
      <Head icon={<Leaf className="i" />} title={t("Ready to focus", "جاهز للتركيز")}><span className="cap">{mode}</span></Head>
      <div className="list" role="group" aria-label={t("Tasks for today", "مهام النهارده")}>
        {today?.tasks.map((task) => (
          <button key={task.id} type="button" className="li" aria-pressed={task.id === today.selected} onClick={() => act({ type: "select", taskId: task.id })}>
            <span className="t line1" dir="auto">{task.title}</span>
            {task.id === today.selected ? <Check className="i" /> : null}
          </button>
        ))}
        {today && !today.tasks.length ? <div className="li sub">{t("Focus without a task", "ركّز من غير مهمة")}</div> : null}
      </div>
      <div className="row"><Actions view={view} act={act} wide /></div>
    </>
  );
}

function Reached({ view, today, act }: { view: TimerView; today: Today | null; act: Act }) {
  const { locale, round, rounds, task } = view;
  const t = words(locale);
  const free = t("Focus without a task", "ركّز من غير مهمة");
  if (view.phase === "break") return (
    <>
      <Head icon={<Leaf className="i" />} title={t("Break is over", "الراحة خلصت")} />
      <div className="done line2" dir="auto">{today?.tasks.find((item) => item.id === today.selected)?.title ?? free}</div>
      {view.mode === "pomodoro" ? <div className="sub">{numerals(t(`Round ${round + 1} of ${rounds}`, `جولة ${round + 1} من ${rounds}`), locale)}</div> : null}
      <div className="row acts"><Actions view={view} act={act} wide /></div>
    </>
  );
  const spent = countText(view.worked, locale, ["minute", "minutes"], ["دقيقة", "دقيقتين", "دقايق", "دقيقة"]);
  return (
    <>
      <Head icon={<Coffee className="i" />} title={t("Time for a break", "وقت الراحة")} />
      <div className="done line2">
        {task ? <>{spent}{t(" on ", " على ")}<bdi>{task}</bdi></> : t(`${spent} of focus`, `${spent} تركيز`)}
      </div>
      <div className="sub">{numerals(t(`Round ${round + 1} of ${rounds} done`, `خلصت جولة ${round + 1} من ${rounds}`), locale)}</div>
      <div className="row acts"><Actions view={view} act={act} wide /></div>
      <button type="button" className="btn g" onClick={() => act("overtime")}>{t("Keep going", "كمّل شوية")}</button>
    </>
  );
}

export function Calm(p: { view: TimerView; today: Today | null; act: Act }) {
  return p.view.status === "idle" ? <Ready {...p}/> : p.view.status === "reached" ? <Reached {...p}/> : <Session {...p}/>;
}

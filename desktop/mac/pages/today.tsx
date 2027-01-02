import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { Check, Coffee, Flag, Leaf, ListPlus, Pause, Pin, Play, SkipForward } from "lucide-react";
import { startFocus } from "@/features/focus/actions";
import { readClock } from "@/features/focus/clock";
import { timerCommand, timerView, type TimerCommand } from "../shared/features/focus/companion-window";
import { useTimer } from "../shared/features/focus/use-timer";
import { toggleDone } from "@/features/planning/categories";
import { forToday, pinForToday } from "@/features/planning/planning";
import { scheduled } from "@/features/progress/progress";
import { currentTime } from "@/features/sync/clock-source";
import { dashboardColumns, type Column } from "@/features/workspace/layout";
import { goalProgress, habitDone, localDay, minutesOn, nameOf, newTask, type Task } from "@/features/workspace/model";
import { useHabitMenu, useNativeMenu, useTaskMenu, line } from "../menus";
import { Dial } from "../parts/dial";
import { habitCount, repeatText } from "../parts/habit-count";
import { Meter } from "../parts/meter";
import { Segmented } from "../parts/segmented";
import { AddRow } from "../smart/add-row";
import { habitIcons, TaskChoice } from "../smart/choices";
import type { MacScreen } from "../shell";
import { clockText, dateText, numerals, timeText } from "../text";
import { timerItems } from "../timer-items";

type Timer = ReturnType<typeof useTimer>;

export function useCreateTask(screen: MacScreen) {
  return (name: string) => {
    const { data, update, now } = screen;
    const task = newTask(name.slice(0, 180), localDay(now));
    const tasks = [task, ...data.tasks];
    update({ tasks, ...(data.clock ? startFocus({ ...data, tasks }, task.id, currentTime()) : { selected: task.id }) });
  };
}

export function TimerButtons({ screen, timer, clear }: { screen: MacScreen; timer: Timer; clear?: boolean }) {
  const { t } = screen;
  const { clock, reached, rest, state, countdown } = timer;
  const plain = clear ? { background: "none", boxShadow: "none" } : undefined;
  const five = t("Add 5 minutes", "زوّد ٥ دقايق");
  const finish = rest ? t("Skip break", "تخطّى الراحة") : t("Finish", "إنهاء");
  const main = reached
    ? rest
      ? { icon: <Check className="i" />, label: t("End break", "انهي الراحة"), run: timer.finish }
      : { icon: <Coffee className="i" />, label: t("Start break", "ابدأ الراحة"), run: timer.startBreak }
    : { icon: state?.running ? <Pause className="i" /> : <Play className="i" />, label: timer.status, run: timer.start };
  return (
    <>
      {clock && countdown ? <button type="button" className="rd" style={plain} title={five} aria-label={five} dir="ltr" onClick={timer.addFive}>+5</button> : null}
      <button type="button" className="btn p lg" onClick={main.run}>{main.icon}{main.label}</button>
      {clock && !(rest && reached) ? (
        <button type="button" className="rd" style={plain} title={finish} aria-label={finish} onClick={timer.finish}>
          {rest ? <SkipForward className="i" /> : <Check className="i" />}
        </button>
      ) : null}
    </>
  );
}

// What can follow: overtime after a finished round, or a break that was suggested.
export function TimerExtras({ screen, timer }: { screen: MacScreen; timer: Timer }) {
  const { t, locale } = screen;
  if (timer.reached && !timer.rest) return (
    <div className="row"><button type="button" className="btn g" onClick={timer.startOvertime}>{t("Keep going", "كمّل شوية")}</button></div>
  );
  if (timer.clock || !timer.suggestion) return null;
  return (
    <div className="row">
      <button type="button" className="btn g" onClick={timer.takeBreak}>
        <Coffee className="i" />{t("Take a break", "خد راحة")} · {numerals(t(`${timer.suggestion} min`, `${timer.suggestion} د`), locale)}
      </button>
      <button type="button" className="btn g" style={{ color: "var(--secondary)" }} onClick={timer.skipSuggestion}>{t("Skip", "تخطّى")}</button>
    </div>
  );
}

export function useTimerMenu(screen: MacScreen, preferences?: () => void) {
  const { t, locale, theme, palette, data, now } = screen;
  const { open } = useNativeMenu(screen);
  const view = timerView(data, now, { locale, theme, palette });
  return (event: MouseEvent) => open(event, [
    ...timerItems(view),
    line,
    { id: "float", label: t("Floating timer", "المؤقت العايم") },
    preferences ? { id: "profile", label: t("Profile and appearance", "البروفايل والشكل") + "…" } : { id: "page", label: t("Focus", "التركيز") },
  ], (id, latest) => {
    if (id === "profile") return preferences?.();
    if (id === "float") return latest.floatTimer();
    if (id === "page") return latest.go("focus");
    // Ignored when the timer moved on while the menu was open.
    const patch = timerCommand(latest.data, view.revision, id as TimerCommand, currentTime());
    if (patch) latest.update(patch);
  });
}

function Stage({ screen }: { screen: MacScreen }) {
  const { data, t, locale, now } = screen;
  const timer = useTimer(screen);
  const create = useCreateTask(screen);
  const menu = useTimerMenu(screen);
  const { mode, modes, clock, rest, reached, shown, finishAt, profile, state } = timer;
  const task = data.tasks.find((item) => item.id === data.selected);
  const category = data.categories?.find((item) => item.id === task?.categoryId)?.name ?? task?.category;
  const round = mode === "pomodoro"
    ? numerals(t(`Round ${(data.rounds % profile.rounds) + 1} of ${profile.rounds}`, `جولة ${(data.rounds % profile.rounds) + 1} من ${profile.rounds}`), locale)
    : "";
  return (
    <section className="stage" aria-label={t("Timer", "المؤقت")} onContextMenu={menu}>
      <Segmented
        label={t("Timer mode", "طريقة التركيز")}
        value={mode}
        options={(["pomodoro", "stopwatch", "flowtime"] as const).map((value) => ({ value, label: modes[value], disabled: !!clock && value !== mode }))}
        onChange={timer.setMode}
      />
      <Dial size={236} stroke={5} fraction={!clock ? null : reached ? 1 : timer.fraction} paused={!!state && !state.running && !reached}
        turn={timer.countdown ? undefined : Math.floor(shown / 60_000)}>
        <span className="sub" role="status">{reached ? t("Time’s up", "الوقت خلص") : timer.label}</span>
        <span className={`big${shown >= 3_600_000 ? " long" : ""}`} dir="ltr" role="timer" style={{ color: profile.accent || undefined }}>{timer.digits}</span>
        <span className="cap">{finishAt === null ? "\u00a0" : `${t("Ends at", "هيخلص")} ${clockText(finishAt, locale)}`}</span>
      </Dial>
      <div className="what">
        {rest ? <div className="name">{t("Take a breath", "خد نَفَس")}</div> : (
          <TaskChoice locale={locale} data={data} now={now} value={data.selected} onChange={timer.chooseTask} create={create}
            button={<span className="name" dir="auto">{task ? nameOf(task, locale) : t("Focus without a task", "ركّز من غير مهمة")}</span>} />
        )}
        <div className="cap under">
          {!rest && task && category ? <span className="line1" dir="auto">{category}</span> : null}
          <span>{rest ? "\u00a0" : (task && category && round ? " · " : "") + round || "\u00a0"}</span>
        </div>
        {reached && !rest ? (
          <div className="cap">{t("Choose another task to save this round and begin the next.", "اختار مهمة تانية عشان تحفظ الجولة وتبدأ اللي بعدها.")}</div>
        ) : null}
      </div>
      <div className="row" style={{ gap: 12 }}><TimerButtons screen={screen} timer={timer} /></div>
      <TimerExtras screen={screen} timer={timer} />
    </section>
  );
}

function Daily({ screen }: { screen: MacScreen }) {
  const { data, now, t, locale } = screen;
  const minutes = Math.floor(minutesOn(data, localDay(now), now));
  const label = t("Daily focus", "تركيز النهارده");
  return (
    <section className="daily" aria-label={label}>
      <div className="row">
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span className="sp" />
        <span className="sub num">
          {numerals(data.daily ? t(`${minutes} of ${data.daily} min`, `${minutes} من ${data.daily} دقيقة`) : t(`${minutes} min`, `${minutes} دقيقة`), locale)}
        </span>
      </div>
      {data.daily > 0 ? <Meter value={Math.min(minutes, data.daily)} max={data.daily} label={label} /> : null}
    </section>
  );
}

// Up and Down move between rows, Return opens one, Delete asks before archiving.
export function listKeys(event: KeyboardEvent<HTMLElement>, remove?: (id: string) => void, open?: (id: string) => void) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.target instanceof HTMLInputElement) return;
  const row = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-row]") : null;
  if (!row) return;
  // A checkbox answers to Space, so Return is free for the task itself.
  if (event.key === "Enter" && open && event.target instanceof Element && event.target.matches("[role=checkbox]")) {
    event.preventDefault();
    return open(row.dataset.row!);
  }
  if ((event.key === "Backspace" || event.key === "Delete") && remove) {
    event.preventDefault();
    return remove(row.dataset.row!);
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-row]")];
  const next = rows[rows.indexOf(row) + (event.key === "ArrowDown" ? 1 : -1)];
  event.preventDefault();
  (next?.matches("button") ? next : next?.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
}

export function liveText({ data: { clock }, now, t }: MacScreen) {
  return clock && readClock(clock, now).reached ? t("Time’s up", "الوقت خلص")
    : clock?.since === null ? t("Paused", "متوقّف مؤقتًا") : t("Focusing", "شغّال");
}

function Live({ screen }: { screen: MacScreen }) {
  const paused = screen.data.clock?.since === null;
  return (
    <span className={`live${paused ? " paused" : ""}`}>
      <span className="eq" aria-hidden="true"><i style={{ height: 5 }} /><i style={{ height: 10 }} /><i style={{ height: 7 }} /></span>
      <span>{liveText(screen)}</span>
    </span>
  );
}

function Tasks({ screen }: { screen: MacScreen }) {
  const { data, t, locale, now, update } = screen;
  const day = localDay(now);
  const menu = useTaskMenu(screen);
  const rows = data.tasks.filter((task) => forToday(task, day));
  const done = rows.filter((task) => task.done).length;
  const categories = new Map(data.categories?.map((category) => [category.id, category]));
  const live = data.clock?.phase === "focus" ? data.clock.taskId : null;
  const row = (task: Task) => {
    const title = nameOf(task, locale);
    const category = categories.get(task.categoryId ?? "");
    const playing = task.id === live;
    const late = !task.done && !!task.date && task.date < day;
    const pinned = task.pinnedOn === day && task.date !== day;
    return (
      <div key={task.id} role="listitem" data-row={task.id} className={`li${task.done ? " done" : ""}${playing ? " sel" : ""}`}
        onContextMenu={(event) => menu.show(event, task, rows)}>
        <button type="button" role="checkbox" aria-checked={task.done} aria-label={title} className={`ck${task.done ? " on" : ""}`}
          onClick={() => update(toggleDone(data, task.id, localDay(currentTime())))}>
          {task.done ? <Check className="i" /> : null}
        </button>
        <button type="button" className="t line1" dir="auto" title={[title, task.dueTime && timeText(task.dueTime, locale)].filter(Boolean).join(" · ")} onClick={() => menu.edit(task.id)}>{title}</button>
        {pinned ? (
          <button type="button" className="ib pin-btn" aria-label={t("Unpin ", "شيل التثبيت ") + title} title={t("Unpin from Today", "شيل التثبيت من النهارده")}
            onClick={() => update({ tasks: pinForToday(data.tasks, [task.id], null) })}>
            <Pin className="i" />
          </button>
        ) : null}
        {task.priority === 2 && !task.done ? <Flag className="i flag" role="img" aria-label={t("High priority", "أولوية عالية")} aria-hidden={false} /> : null}
        {late ? <span className="cap num late">{t("Due", "ميعاد")} {dateText(task.date, locale, { day: "numeric", month: "short" })}</span>
          : task.date > day ? <span className="cap num">{dateText(task.date, locale, { day: "numeric", month: "short" })}</span> : null}
        {playing ? <Live screen={screen} /> : null}
        <span className="cat mt" title={category?.name} style={{ ["--c" as string]: category?.color ?? "transparent" }}><i /><span>{category?.name}</span></span>
        <span className="cap num mm">{task.minutes ? numerals(t(`${task.minutes} min`, `${task.minutes} د`), locale) : ""}</span>
        <button type="button" className="play" style={playing || task.done ? { visibility: "hidden" } : undefined}
          aria-label={t("Focus on ", "ركّز على ") + title} title={t("Start focus", "ابدأ التركيز")}
          onClick={() => {
            update(startFocus(data, task.id, currentTime()));
            if (data.layouts?.[screen.phone ? "phone" : "desktop"]?.some((widget) => widget.id === "timer" && widget.hidden)) screen.go("focus");
          }}>
          <Play className="i" />
        </button>
      </div>
    );
  };
  return (
    <section aria-labelledby="today-tasks">
      <div className="sec">
        <h2 id="today-tasks">{t("Tasks", "المهام")}</h2>
        {rows.length ? <span className="sub">{numerals(t(`${done} of ${rows.length} done`, `خلصت ${done} من ${rows.length}`), locale)}</span> : null}
        <span className="sp" />
        <button type="button" className="btn g choose-existing" onClick={() => screen.open({ kind: "pin" })}>
          <ListPlus className="i" />{t("Choose existing", "اختار من مهامك")}
        </button>
      </div>
      <div role="list" aria-labelledby="today-tasks" onKeyDown={(event) => listKeys(event, (id) => {
        const task = rows.find((item) => item.id === id);
        if (task) menu.archive(task);
      }, menu.edit)}>
        {rows.map(row)}
      </div>
      {rows.length ? null : <p className="sub none">{t("Nothing planned for today yet.", "لسه مفيش حاجة للنهارده.")}</p>}
      <AddRow screen={screen} hint={t("Add a task", "ضيف مهمة")} className={`li add${rows.length ? " after" : ""}`} />
      {menu.confirm}
    </section>
  );
}

function Habits({ screen }: { screen: MacScreen }) {
  const { data, t, locale, now, update } = screen;
  const day = localDay(now);
  const menu = useHabitMenu(screen);
  const habits = data.habits.filter((habit) => scheduled(habit, day));
  const done = habits.filter((habit) => habitDone(data, habit, day)).length;
  return (
    <section aria-labelledby="today-habits">
      <div className="sec">
        <h2 id="today-habits">{t("Habits", "العادات")}</h2>
        {habits.length ? <span className="sub">{numerals(t(`${done} of ${habits.length} today`, `${done} من ${habits.length} النهارده`), locale)}</span> : null}
      </div>
      {habits.length ? null : (
        <p className="sub none">
          {t("No habits for today.", "مفيش عادات للنهارده.")}
          <button type="button" className="btn g" onClick={() => screen.add("habit")}>{t("Add a habit", "ضيف عادة")}</button>
        </p>
      )}
      <div className="tiles">
        {habits.map((habit, index) => {
          const Icon = habitIcons[index % habitIcons.length]!;
          const title = nameOf(habit, locale);
          const on = habitDone(data, habit, day);
          const linked = on && !habit.checks.includes(day);
          const { count, target, ...rule } = habitCount(data, habit, day, locale);
          const repeat = repeatText(rule, locale);
          return (
            <div key={habit.id} className="tile" onContextMenu={(event) => menu.show(event, habit)}>
              <div className="row">
                <Icon className="i" style={{ width: 18, height: 18, color: "var(--primary)" }} />
                <span className="sp" />
                <button type="button" role="checkbox" aria-checked={on} aria-label={title} disabled={linked}
                  title={linked ? t("From focus", "من التركيز") : undefined} className={`o${linked ? " f" : on ? " d" : ""}`}
                  onClick={() => update({ habits: data.habits.map((item) => item.id !== habit.id ? item
                    : { ...item, checks: on ? item.checks.filter((date) => date !== day) : [...item.checks, day] }) })}>
                  {linked ? <Leaf className="i" /> : on ? <Check className="i" /> : null}
                </button>
              </div>
              <span className="sp" />
              <div>
                <b className="line2" dir="auto" title={title}>{title}</b>
                <div className="cap" style={{ marginTop: 3 }}>
                  {numerals(linked ? `${t("From focus", "من التركيز")} · ${t(`${count} of ${target}`, `${count} من ${target}`)}`
                    : repeat ? `${t(`${count} of ${target}`, `${count} من ${target}`)} · ${repeat}`
                    : t(`${count} of ${target} this week`, `${count} من ${target} الأسبوع ده`), locale)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {menu.confirm}
    </section>
  );
}

export function GoalList({ screen }: { screen: MacScreen }) {
  const { data, t, locale } = screen;
  return (
    <section aria-labelledby="today-goals">
      <div className="sec"><h2 id="today-goals">{t("Goals", "الأهداف")}</h2></div>
      {data.goals.length ? null : (
        <p className="sub none">
          {t("No goals yet.", "لسه مفيش أهداف.")}
          <button type="button" className="btn g" onClick={() => screen.add("goal")}>{t("Add a goal", "ضيف هدف")}</button>
        </p>
      )}
      {data.goals.map((goal) => {
        const percent = Math.round(goalProgress(data, goal) * 100);
        const title = nameOf(goal, locale);
        return (
          <div key={goal.id} className={`li goalrow${goal.done ? " done" : ""}`}>
            <span className="t line1" dir="auto" title={title}>{title}</span>
            <Meter value={percent} max={100} label={title} />
            <span className="cap num mm">{numerals(t(`${percent}%`, `${percent}٪`), locale)}</span>
          </div>
        );
      })}
    </section>
  );
}

// Columns come in pairs. A wide widget has a row to itself.
function rowsOf(columns: Column[]) {
  const rows: Column[][] = [];
  for (const column of columns) {
    const last = rows.at(-1);
    if (column.wide || !last || last[0]!.wide || last.length === 2) rows.push([column]);
    else last.push(column);
  }
  return rows;
}

export function Today({ screen }: { screen: MacScreen }) {
  const parts: Record<Column["widgets"][number]["id"], () => ReactNode> = {
    timer: () => <Stage screen={screen} />,
    daily: () => <Daily screen={screen} />,
    tasks: () => <Tasks screen={screen} />,
    habits: () => <Habits screen={screen} />,
    goals: () => <GoalList screen={screen} />,
  };
  const narrow = (column: Column) => column.widgets.some((widget) => widget.id === "timer");
  return (
    <div className="body">
      {rowsOf(dashboardColumns(screen.data.layouts?.[screen.phone ? "phone" : "desktop"], screen.phone)).map((row) => (
        <div key={row[0]!.widgets[0]!.id} className="today"
          style={{ gridTemplateColumns: row[0]!.wide || row.length === 1 && !narrow(row[0]!) ? "minmax(0,1fr)"
            : row.length === 1 ? "332px" : row.some(narrow) ? row.map((column) => narrow(column) ? "332px" : "minmax(0,1fr)").join(" ") : "repeat(2,minmax(0,1fr))" }}>
          {row.map((column) => (
            <div key={column.widgets[0]!.id} className={column.wide ? "col1 wide" : "col1"}>
              {column.widgets.map((widget) => <div key={widget.id} data-widget={widget.id}>{parts[widget.id]()}</div>)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

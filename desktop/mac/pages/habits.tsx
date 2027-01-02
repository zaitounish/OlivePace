import { useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Leaf, Minus, Plus } from "lucide-react";
import { scheduled, weekFor } from "@/features/progress/progress";
import { habitDone, localDay, nameOf, shiftDay, type Habit } from "@/features/workspace/model";
import { useHabitMenu } from "../menus";
import { Dial } from "../parts/dial";
import { habitCount, repeatText } from "../parts/habit-count";
import { IconButton } from "../parts/icon-button";
import { Toolbar } from "../parts/toolbar";
import type { MacScreen } from "../shell";
import { habitIcons } from "../smart/choices";
import { dateText, numerals } from "../text";

// Arrow keys walk over the days that can be ticked, up and down on the same day.
function weekKeys(event: KeyboardEvent<HTMLElement>, rtl: boolean) {
  const cell = event.target instanceof HTMLElement && event.target.dataset.day ? event.target : null;
  if (!cell || event.metaKey || event.ctrlKey || event.altKey) return;
  const all = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-day]")];
  const along = event.key === "ArrowLeft" || event.key === "ArrowRight"
    ? all.filter((item) => item.dataset.habit === cell.dataset.habit)
    : event.key === "ArrowUp" || event.key === "ArrowDown" ? all.filter((item) => item.dataset.day === cell.dataset.day) : [];
  if (!along.length) return;
  event.preventDefault();
  const forward = event.key === "ArrowDown" || event.key === (rtl ? "ArrowLeft" : "ArrowRight");
  const usable = along.filter((item) => item === cell || !item.disabled);
  usable[usable.indexOf(cell as HTMLButtonElement) + (forward ? 1 : -1)]?.focus();
}

export function Habits({ screen, title }: { screen: MacScreen; title: string }) {
  const { data, t, locale, now, update } = screen;
  const [offset, setOffset] = useState(0);
  const [showing, setShowing] = useState(false);
  const menu = useHabitMenu(screen);
  const rtl = locale === "ar-EG";
  const today = localDay(now);
  const week = weekFor(shiftDay(today, offset), data.weekLocale ?? locale);
  const habits = data.habits.filter((habit) => !habit.archived);
  const archived = data.habits.filter((habit) => habit.archived);
  const [Before, After] = rtl ? [ChevronRight, ChevronLeft] : [ChevronLeft, ChevronRight];
  // The year only when it could be mistaken for the coming one.
  const day = (date: string) => dateText(date, locale, { day: "numeric", month: "long", ...(offset < -300 ? { year: "numeric" } : {}) });
  const change = (habit: Habit) => data.habits.map((item) => (item.id === habit.id ? habit : item));

  const mark = (habit: Habit, date: string, first: boolean) => {
    const manual = habit.checks.includes(date);
    const linked = data.history.some((entry) => entry.day === date && entry.habitIds?.includes(habit.id));
    const done = manual || linked;
    const open = scheduled(habit, date);
    const ahead = date > today;
    const state = ahead ? t("Not yet", "لسه مجاش")
      : linked ? manual
        ? t("Focus and manual check-in. Remove manual check-in.", "تركيز وتسجيل يدوي. شيل التسجيل اليدوي.")
        : t("From focus. Add manual check-in.", "من التركيز. ضيف تسجيل يدوي.")
      : manual ? t("Checked in", "اتسجّلت") : open ? t("Not checked in", "ما اتسجّلتش") : t("Rest day", "يوم راحة");
    return (
      <span key={date} role="cell">
        <button type="button" role="checkbox" aria-checked={done} data-day={date} data-habit={habit.id} disabled={ahead || (!open && !done)} tabIndex={first ? 0 : -1}
          className={`o${ahead ? " u" : manual ? " d" : linked ? " f" : open ? "" : " r"}`} title={state}
          aria-label={`${nameOf(habit, locale)}${t(",", "،")} ${dateText(date, locale, { weekday: "long", day: "numeric", month: "long" })}${t(",", "،")} ${state}`}
          onClick={() => update({ habits: change({ ...habit, checks: manual ? habit.checks.filter((other) => other !== date) : [...habit.checks, date] }) })}>
          {ahead ? null : manual ? <Check className="i" /> : linked ? <Leaf className="i" /> : open ? null : <Minus className="i" />}
          {!ahead && manual && linked ? <span className="too"><Leaf className="i" /></span> : null}
        </button>
      </span>
    );
  };

  const row = (habit: Habit, index: number) => {
    const Icon = habitIcons[index % habitIcons.length]!;
    const name = nameOf(habit, locale);
    // A week that is over shows how it, or its month, stood at its end.
    const { count, target, requested, first, until, ...rule } = habitCount(data, habit, week[6]! < today ? week[6]! : today, locale);
    const repeat = repeatText(rule, locale);
    const adjusted = target < requested;
    const span = rule.period && rule.period !== "week"
      ? `${day(first)} – ${day(shiftDay(until, -1))}` : undefined;
    const usable = week.filter((date) => date <= today && (scheduled(habit, date) || habitDone(data, habit, date)));
    const stop = usable.at(-1);
    return (
      <div key={habit.id} role="row" onContextMenu={(event) => menu.show(event, habit)}>
        <span className="ln" role="presentation" />
        <span className="nm" role="rowheader">
          <span className="hi"><Icon className="i" /></span>
          <button type="button" className="t line2" dir="auto" title={name} onClick={() => menu.edit(habit.id)}>{name}</button>
          <span className="hov">
            <button type="button" className="ib" aria-label={t("Habit options for ", "اختيارات عادة ") + name} title={t("More", "المزيد")} onClick={(event) => menu.show(event, habit)}><Ellipsis className="i" /></button>
          </span>
        </span>
        {week.map((date) => mark(habit, date, date === stop))}
        <span role="cell" className="num aim" title={[span, adjusted ? t("Adjusted for scheduled days", "حسب الأيام المحددة") : ""].filter(Boolean).join(" · ") || undefined}>
          <Dial size={24} stroke={3} fraction={target ? Math.min(1, count / target) : 0} />
          <span><b>{numerals(count, locale)}</b> <span className="sub">{numerals(t(`of ${target}`, `من ${target}`), locale)}</span>{repeat ? <span className="cap" style={{ display: "block" }}>{repeat}{adjusted ? ` · ${t("Adjusted", "متعدّل")}` : ""}</span> : adjusted ? <span className="cap" style={{ display: "block" }}>{t("Adjusted", "متعدّل")}</span> : null}</span>
        </span>
      </div>
    );
  };

  const at = week.indexOf(today);
  const Fold = showing ? ChevronDown : After;
  const shelf = archived.length ? (
    <button type="button" className="row cap" aria-expanded={showing} onClick={() => setShowing(!showing)}>
      {numerals(t(`${archived.length} archived`, `${archived.length} في الأرشيف`), locale)}<Fold className="i" />
    </button>
  ) : null;
  return (
    <>
      <Toolbar title={title} context={`${day(week[0]!)} – ${day(week[6]!)}`}>
        <IconButton label={t("Previous week", "الأسبوع اللي فات")} onClick={() => setOffset(offset - 7)}><Before className="i" /></IconButton>
        <button type="button" className="btn" aria-current={offset === 0 ? "date" : undefined} onClick={() => setOffset(0)}>{t("This week", "الأسبوع ده")}</button>
        <button type="button" className="ib" aria-label={t("Next week", "الأسبوع الجاي")} title={t("Next week", "الأسبوع الجاي")} disabled={offset === 0} onClick={() => setOffset(offset + 7)}><After className="i" /></button>
        <button type="button" className="btn p" style={{ marginInlineStart: 6 }} onClick={() => screen.add("habit")}><Plus className="i" />{t("New habit", "عادة جديدة")}</button>
      </Toolbar>
      <div className="body">
        {habits.length ? (
          <>
            <div className="hg" role="table" aria-label={title} onKeyDown={(event) => weekKeys(event, rtl)}>
              {at < 0 ? null : <span className="col" role="presentation" style={{ ["--after" as string]: 6 - at }} />}
              <div role="row">
                <span className="hd" role="columnheader"><span className="spoken">{t("Habit", "عادة")}</span></span>
                {week.map((date) => (
                  <span key={date} role="columnheader" className="hd num" aria-current={date === today ? "date" : undefined}>
                    <span className="cap">{dateText(date, locale, { weekday: "short" })}</span><b>{numerals(Number(date.slice(8)), locale)}</b>
                  </span>
                ))}
                <span className="hd cap" role="columnheader">{habits.some((habit) => habit.period && habit.period !== "week") ? t("Target", "الهدف") : t("Weekly target", "الهدف الأسبوعي")}</span>
              </div>
              {habits.map(row)}
              <span className="ln" role="presentation" />
            </div>
            <div className="row cap key">
              <span className="row"><span className="o d"><Check className="i" /></span>{t("Checked in", "اتسجّلت")}</span>
              <span className="row"><span className="o f"><Leaf className="i" /></span>{t("From a focus session", "من جلسة تركيز")}</span>
              <span className="row"><span className="o r"><Minus className="i" /></span>{t("Rest day", "يوم راحة")}</span>
              <span className="sp" />
              {shelf}
            </div>
          </>
        ) : (
          <p className="sub none">
            {t("No habits yet.", "لسه مفيش عادات.")}
            <button type="button" className="btn g" onClick={() => screen.add("habit")}>{t("Add a habit", "ضيف عادة")}</button>
          </p>
        )}
        {shelf && !habits.length ? <div className="row cap key">{shelf}</div> : null}
        {showing && archived.length ? (
          <div className="shelf" role="list" aria-label={t("Archived habits", "العادات في الأرشيف")}>
            {archived.map((habit) => (
              <div key={habit.id} role="listitem" className="li">
                <span className="t line1" dir="auto" title={nameOf(habit, locale)}>{nameOf(habit, locale)}</span>
                <button type="button" className="btn g" aria-label={`${t("Restore habit", "رجّع العادة")} · ${nameOf(habit, locale)}`}
                  onClick={() => screen.commit({ habits: change({ ...habit, archived: false }) }, t("Habit restored", "العادة رجعت"))}>{t("Restore", "رجّع")}</button>
              </div>
            ))}
          </div>
        ) : null}
        {menu.confirm}
      </div>
    </>
  );
}

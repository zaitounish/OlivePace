import type { ReactNode, RefObject } from "react";
import { Calendar, Clock, Flag, Folder, Hourglass, Link, Repeat, Tag, Target, X } from "lucide-react";
import { targetLimit, weekFor } from "@/features/progress/progress";
import { localDay, nameOf } from "@/features/workspace/model";
import { targetText } from "../parts/habit-count";
import { dateText, dayText, minutesText, numerals, words } from "../text";
import { Choice } from "./choice";
import {
  CategoriesChoice, CategoryChoice, DateChoice, LengthChoice, PriorityChoice, RepeatChoice, spanText, SpanChoice, TargetChoice, TaskChoice,
  TasksChoice,
} from "./choices";
import { lastFree, nextFree } from "./entry";
import type { EntryState } from "./use-entry";

type Props = { entry: EntryState; field: RefObject<HTMLInputElement | null> };
type Removable = Parameters<EntryState["remove"]>[0];

function Chip({ entry, name, set, remove, label, children }: {
  entry: EntryState;
  name: string;
  set: boolean;
  remove?: Removable;
  label: string;
  children: ReactNode;
}) {
  const t = words(entry.locale);
  return (
    <span className={`chip${name === "span" ? " num" : ""}${set ? " set" : ""}`} data-chip={name}>
      {children}
      {set && remove ? (
        <button type="button" className="x" aria-label={`${t("Remove", "امسح")} ${label}`}
          onMouseDown={(event) => event.preventDefault()} onClick={() => entry.remove(remove)}>
          <X className="i" />
        </button>
      ) : null}
    </span>
  );
}

function Dot({ color }: { color?: string }) {
  return <i className="c" style={{ ["--c" as string]: color ?? "var(--quiet)" }} />;
}

function CategoryChip({ entry, field }: Props) {
  const { data, values, guess, locale, now } = entry;
  const t = words(locale);
  if (guess) return (
    <button type="button" className="chip sug" data-chip="category" onMouseDown={(event) => event.preventDefault()}
      onClick={() => entry.choose({ category: { id: guess.id } })}>
      <Dot color={guess.color} />{guess.name}<kbd>Tab</kbd>
    </button>
  );
  const wanted = values.category;
  const known = wanted && "id" in wanted ? data.categories?.find((category) => category.id === wanted.id) : undefined;
  const fresh = wanted && "name" in wanted ? wanted.name : undefined;
  return (
    <Chip entry={entry} name="category" set={!!wanted} remove="category" label={t("Category", "التصنيف")}>
      <CategoryChoice locale={locale} data={data} now={now} field={field} value={known?.id}
        onChange={(id) => entry.choose({ category: { id } })} create={(name) => entry.choose({ category: { name } })}
        button={<>{known ? <Dot color={known.color} /> : <Tag className="i" />}
          <span className="name">{known?.name ?? (fresh ? t(`New: ${fresh}`, `جديد: ${fresh}`) : t("Category", "التصنيف"))}</span></>} />
    </Chip>
  );
}

function DateChip({ entry, field, label, plain }: Props & { label: string; plain?: boolean }) {
  const { data, values, locale, now } = entry;
  const { date, time, auto } = values;
  return (
    <Chip entry={entry} name="date" set={!!date} remove={auto || plain ? undefined : "date"} label={label}>
      <DateChoice locale={locale} data={data} now={now} field={field} value={date} time={time}
        onChange={(day, at) => entry.choose({ date: day, ...(at ? { time: at } : {}) })}
        button={<><Calendar className="i" />{date ? dayText(date, now, locale, plain ? undefined : time) : label}</>} />
    </Chip>
  );
}

function LengthChip({ entry, field }: Props) {
  const { data, values, locale } = entry;
  const t = words(locale);
  return (
    <Chip entry={entry} name="minutes" set={!!values.minutes} remove="minutes" label={t("Estimate", "المدة")}>
      <LengthChoice locale={locale} data={data} title={values.title} field={field} value={values.minutes}
        onChange={(minutes) => entry.choose({ minutes })}
        button={<><Hourglass className="i" />{values.minutes ? minutesText(values.minutes, locale) : t("Estimate", "المدة")}</>} />
    </Chip>
  );
}

function PriorityChip({ entry, field }: Props) {
  const { values: { priority }, locale } = entry;
  const t = words(locale);
  return (
    <Chip entry={entry} name="priority" set={priority !== undefined} remove="priority" label={t("Priority", "الأولوية")}>
      <PriorityChoice locale={locale} field={field} value={priority} onChange={(next) => entry.choose({ priority: next })}
        button={<><Flag className="i" />{priority === undefined ? t("Priority", "الأولوية")
          : [t("Low", "قليلة"), t("Medium", "متوسطة"), t("High", "عالية")][priority]}</>} />
    </Chip>
  );
}

function RepeatChip({ entry, field }: Props) {
  const { values: { repeat, date }, locale } = entry;
  const t = words(locale);
  const name = !repeat ? t("Repeat", "التكرار") : repeat === "daily" ? t("Every day", "كل يوم")
    : `${t("Every", "كل")} ${dateText(date, locale, { weekday: "long" })}`;
  return (
    <Chip entry={entry} name="repeat" set={!!repeat} remove="repeat" label={t("Repeat", "التكرار")}>
      <RepeatChoice locale={locale} field={field} value={repeat ?? null} onChange={(next) => entry.choose({ repeat: next })}
        button={<><Repeat className="i" />{name}</>} />
    </Chip>
  );
}

function SpanChip({ entry, field }: Props) {
  const { values: { from, to }, kind, data, locale, now } = entry;
  const t = words(locale);
  const past = kind === "session";
  const known = from !== undefined && to !== undefined;
  return (
    <Chip entry={entry} name="span" set={known} label={t("Time", "الوقت")}>
      <SpanChoice locale={locale} now={now} field={field} from={from} to={to} past={past}
        free={(minutes) => past ? lastFree(data, now, minutes) : nextFree(data.blocks, now, minutes)}
        onChange={(time, minutes) => entry.choose({ time, minutes })}
        button={<><Clock className="i" />{known ? spanText(from, to, locale) : t("How long", "قد إيه")}</>} />
    </Chip>
  );
}

function TaskChip({ entry, field }: Props) {
  const { values: { taskId }, data, locale, now } = entry;
  const t = words(locale);
  const task = data.tasks.find((item) => item.id === taskId);
  const color = data.categories?.find((category) => category.id === task?.categoryId)?.color;
  return (
    <Chip entry={entry} name="task" set={!!task} label={t("Task", "المهمة")}>
      <TaskChoice locale={locale} data={data} now={now} field={field} value={taskId ?? null} none={t("No task", "من غير مهمة")}
        onChange={(id) => entry.choose({ taskId: id })}
        button={<>{task ? <Dot color={color} /> : <Link className="i" />}
          <span className="name">{task ? nameOf(task, locale) : t("Link a task", "اربط مهمة")}</span></>} />
    </Chip>
  );
}

export function DayChips({ days, locale, weekLocale, now, onChange }: {
  days: number[];
  locale: EntryState["locale"];
  weekLocale: EntryState["locale"];
  now: number;
  onChange: (days: number[]) => void;
}) {
  return (
    <span className="row" style={{ gap: 4 }}>
      {weekFor(localDay(now), weekLocale).map((date) => {
        const day = new Date(date + "T12:00").getDay();
        const on = days.includes(day);
        return (
          <button key={date} type="button" className={`chip day${on ? " set" : ""}`} aria-pressed={on}
            aria-label={dateText(date, locale, { weekday: "long" })} onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChange(on ? days.filter((item) => item !== day) : [...days, day].sort())}>
            {dateText(date, locale, { weekday: "narrow" })}
          </button>
        );
      })}
    </span>
  );
}

function HabitLinks({ entry, field }: Props) {
  const { data, locale, values } = entry;
  const t = words(locale);
  const links = values.links ?? [];
  const cats = values.categoryIds ?? [];
  const text = (many: number, name: string) => many ? `${name} · ${numerals(many, locale)}` : name;
  return (
    <>
      <Chip entry={entry} name="links" set={links.length > 0} label="">
        <TasksChoice locale={locale} data={data} field={field} values={links} onChange={(ids) => entry.choose({ links: ids })}
          button={<><Link className="i" />{text(links.length, t("Link tasks", "اربط مهام"))}</>} />
      </Chip>
      <Chip entry={entry} name="categoryIds" set={cats.length > 0} label="">
        <CategoriesChoice locale={locale} data={data} field={field} values={cats} onChange={(ids) => entry.choose({ categoryIds: ids })}
          button={<><Folder className="i" />{text(cats.length, t("Categories", "التصنيفات"))}</>} />
      </Chip>
    </>
  );
}

function Days({ entry, field }: Props) {
  const { values: { days, target, period, every }, data, locale, now } = entry;
  const t = words(locale);
  const rule = period ?? "week";
  const everyDays = every ?? 14;
  const limit = targetLimit(rule, days, everyDays);
  const names = { week: t("Weekly", "أسبوعي"), month: t("Monthly", "شهري"), custom: t("Custom", "مخصص") };
  return (
    <>
      <DayChips days={days} locale={locale} weekLocale={data.weekLocale ?? locale} now={now} onChange={(next) => entry.choose({ days: next })} />
      <Chip entry={entry} name="period" set={rule !== "week"} label={t("Repeat", "التكرار")}>
        <Choice locale={locale} field={field} label={t("Repeat", "التكرار")} value={rule}
          groups={[{ options: (["week", "month", "custom"] as const).map((value) => ({ value, label: names[value] })) }]}
          onChange={(next) => entry.choose({ period: next, every: next === "custom" ? everyDays : undefined })}
          button={<><Repeat className="i" />{rule === "custom" ? numerals(t(`Every ${everyDays}d`, `كل ${everyDays} يوم`), locale) : names[rule]}</>} />
      </Chip>
      {rule === "custom" ? (
        <input type="number" min={1} max={3650} inputMode="numeric" className="chip num chip-every"
          aria-label={t("Every (days)", "كل كام يوم")} value={everyDays || ""}
          onChange={(event) => {
            const raw = Math.trunc(Number(event.target.value));
            entry.choose({ every: Number.isFinite(raw) ? Math.min(3650, Math.max(1, raw)) : 1 });
          }} />
      ) : null}
      <Chip entry={entry} name="target" set label="">
        <TargetChoice locale={locale} field={field} rule={{ period: rule, every: everyDays }} limit={limit || 1} value={target} onChange={(next) => entry.choose({ target: next })}
          button={<><Target className="i" />{targetText(target, { period: rule, every: everyDays }, locale)}</>} />
      </Chip>
      <HabitLinks entry={entry} field={field} />
    </>
  );
}

function GoalLinks({ entry, field, milestones }: Props & { milestones: () => void }) {
  const { data, locale, overrides } = entry;
  const t = words(locale);
  const count = overrides.milestones?.length ?? 0;
  const links = overrides.links ?? [];
  const cats = overrides.categoryIds ?? [];
  const text = (many: number, name: string) => many ? `${name} · ${numerals(many, locale)}` : name;
  return (
    <>
      <button type="button" className={`chip${count ? " set" : ""}`} onMouseDown={(event) => event.preventDefault()} onClick={milestones}>
        <Flag className="i" />{text(count, t("Milestones", "المراحل"))}
      </button>
      <Chip entry={entry} name="links" set={links.length > 0} label="">
        <TasksChoice locale={locale} data={data} field={field} values={links} onChange={(ids) => entry.choose({ links: ids })}
          button={<><Link className="i" />{text(links.length, t("Link tasks", "اربط مهام"))}</>} />
      </Chip>
      <Chip entry={entry} name="categoryIds" set={cats.length > 0} label="">
        <CategoriesChoice locale={locale} data={data} field={field} values={cats} onChange={(ids) => entry.choose({ categoryIds: ids })}
          button={<><Folder className="i" />{text(cats.length, t("Categories", "التصنيفات"))}</>} />
      </Chip>
    </>
  );
}

export function Chips({ entry, field, milestones }: Props & { milestones: () => void }) {
  const t = words(entry.locale);
  const chip = { entry, field };
  return (
    <div className="chips">
      {entry.kind === "task" ? <>
        <CategoryChip {...chip} /><DateChip {...chip} label={t("Date", "التاريخ")} /><LengthChip {...chip} />
        <PriorityChip {...chip} /><RepeatChip {...chip} />
      </> : null}
      {entry.kind === "habit" ? <Days {...chip} /> : null}
      {entry.kind === "goal" ? <>
        <DateChip {...chip} label={t("Target date", "تاريخ الهدف")} /><GoalLinks {...chip} milestones={milestones} />
      </> : null}
      {entry.kind === "block" ? <><DateChip {...chip} plain label="" /><SpanChip {...chip} /><TaskChip {...chip} /></> : null}
      {entry.kind === "session" ? <>
        <DateChip {...chip} plain label="" /><SpanChip {...chip} /><TaskChip {...chip} /><CategoryChip {...chip} />
      </> : null}
    </div>
  );
}

// Under a row, only what was typed or picked is shown.
export function Recognised({ entry, field }: Props) {
  const { values, overrides, parsed } = entry;
  const chip = { entry, field };
  const typed = new Set(parsed.spans.map((span) => span.field));
  const date = !values.auto && !!values.date;
  const shown = typed.size > 0 || Object.keys(overrides).some((key) => key !== "preset");
  if (!shown) return null;
  return (
    <div className="chips under">
      {values.category && (typed.has("category") || overrides.category) ? <CategoryChip {...chip} /> : null}
      {date || typed.has("repeat") ? <DateChip {...chip} label="" /> : null}
      {values.minutes ? <LengthChip {...chip} /> : null}
      {values.priority !== undefined ? <PriorityChip {...chip} /> : null}
      {values.repeat ? <RepeatChip {...chip} /> : null}
    </div>
  );
}

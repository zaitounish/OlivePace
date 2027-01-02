import { useLayoutEffect, useRef, useState } from "react";
import { CalendarClock, Check, Clock, CornerDownLeft, Repeat, RotateCcwClock, TriangleAlert, X } from "lucide-react";
import { currentTime } from "@/features/sync/clock-source";
import { localDay, nameOf, type Task } from "@/features/workspace/model";
import { useOpenSheet, type Shown } from "../sheets/open";
import type { MacScreen } from "../shell";
import { dayText, lineCount, minutesText, numerals, taskCount, words } from "../text";
import { Chips } from "./chips";
import { KindChoice, spanText } from "./choices";
import { Line } from "./line";
import type { Kind } from "./parse";
import { problemText, useEntry, type Draft, type EntryState } from "./use-entry";

function kindHint(kind: Kind, locale: EntryState["locale"]) {
  const t = words(locale);
  return {
    task: t("Add a task", "ضيف مهمة"),
    idea: t("Save a thought for later", "احفظ فكرة لبعدين"),
    habit: t("Add a habit", "ضيف عادة"),
    goal: t("Add a goal", "ضيف هدف"),
    block: t("Plan a time block", "حدّد فترة في التقويم"),
    session: t("Log a past session", "سجّل جلسة فاتت"),
  }[kind];
}

function Note({ entry, reveal }: { entry: EntryState; reveal: (task: Task) => (() => void) | undefined }) {
  const { kind, values, problem, locale, now } = entry;
  const t = words(locale);
  if (problem) return <div className="note w" role="alert"><TriangleAlert className="i" />{problemText(problem, locale)}</div>;
  if (kind === "idea") return (
    <div className="note" style={{ marginTop: 12 }}>
      {t("Kept exactly as you type it. Turn it into a task any time.", "هتتحفظ زي ما كتبتها. حوّلها لمهمة في أي وقت.")}
    </div>
  );
  if (entry.duplicate) {
    const { date, dueTime } = entry.duplicate;
    const open = reveal(entry.duplicate);
    return (
      <div className="note w" role="status">
        <RotateCcwClock className="i" />
        <span>
          {t("Already on your list", "موجودة عندك في المهام")}: <b>{nameOf(entry.duplicate, locale)}</b>
          {date ? `${t(",", "،")} ${dayText(date, now, locale, dueTime, true)}` : ""}
        </span>
        <span className="sp" />
        {open ? <button type="button" className="btn g" style={{ height: 20 }} onClick={open}>{t("Open it", "افتحها")}</button> : null}
      </div>
    );
  }
  if (entry.monthly) return (
    <div className="note" role="status"><Repeat className="i" />{t("Tasks can repeat daily or weekly.", "المهام بتتكرر كل يوم أو كل أسبوع بس.")}</div>
  );
  if (kind !== "block") return null;
  if (values.proposed) return (
    <div className="note" role="status">
      <Clock className="i" />
      {values.date === localDay(now) ? t("Next free time today", "أقرب وقت فاضي النهارده") : t("Next free time", "أقرب وقت فاضي")}
      {t(". Type a time to change it.", ". اكتب وقت علشان تغيّره.")}
    </div>
  );
  if (values.overlap) return (
    <div className="note w" role="status">
      <CalendarClock className="i" />
      <span>{t("Overlaps", "متداخلة مع")} <b>{nameOf(values.overlap, locale)}</b>{t(",", "،")} {spanText(values.overlap.from, values.overlap.to, locale)}</span>
    </div>
  );
  return null;
}

function Pasted({ entry }: { entry: EntryState }) {
  const { locale, now, data } = entry;
  const t = words(locale);
  return (
    <div className="many" style={{ paddingTop: 12 }}>
      {entry.rows!.map((line, index) => {
        const { title, date, time, minutes, category } = line.values;
        const known = category && "id" in category ? data.categories?.find((item) => item.id === category.id) : undefined;
        const name = known?.name ?? (category && "name" in category ? category.name : undefined);
        return (
          <div key={index} className="li">
            <button type="button" role="checkbox" aria-checked={line.on} aria-label={title} className={`bx${line.on ? " on" : ""}`}
              onClick={() => entry.tick(index)}>{line.on ? <Check className="i" /> : null}</button>
            <span className="t line1" dir="auto" title={title}>{title}</span>
            {name ? <span className="cat" style={{ ["--c" as string]: known?.color ?? "var(--primary)" }}><i />{name}</span> : null}
            <span className="cap num" style={{ width: 96, textAlign: "end" }}>{date ? dayText(date, now, locale, time) : t("No date", "من غير تاريخ")}</span>
            <span className="cap num mm">{minutes ? minutesText(minutes, locale) : ""}</span>
          </div>
        );
      })}
    </div>
  );
}

function Milestones({ entry }: { entry: EntryState }) {
  const t = words(entry.locale);
  const items = entry.overrides.milestones ?? [];
  const save = (milestones: string[]) => entry.choose({ milestones });
  return (
    <div className="many">
      <p className="cap adder-milestone-explain">
        {t("A milestone is a checkpoint you mark complete, like finishing a first draft.",
          "المرحلة خطوة بتعلّم عليها لما تخلصها، زي إنك تكتب أول مسودة.")}
      </p>
      {items.map((item, index) => (
        <div key={index} className="li">
          <span className="ck" />
          <input className="t" aria-label={t("Milestone", "مرحلة")} maxLength={120} value={item} dir="auto"
            onChange={(event) => save(items.map((other, at) => at === index ? event.target.value : other))} />
          <button type="button" className="ib" aria-label={t("Remove milestone", "امسح المرحلة")}
            onClick={() => save(items.filter((_, at) => at !== index))}><X className="i" /></button>
        </div>
      ))}
      <div className="li add">
        <span className="ck" />
        <input className="t" aria-label={t("Add milestone", "ضيف مرحلة")} placeholder={t("Add milestone", "ضيف مرحلة")} maxLength={120}
          onKeyDown={(event) => {
            const { value } = event.currentTarget;
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (!value.trim()) return;
            save([...items, value.trim()]);
            event.currentTarget.value = "";
          }} />
      </div>
    </div>
  );
}

export function Adder({ screen, draft, close, reveal, details }: {
  screen: MacScreen;
  draft: Draft;
  close: (left: Draft) => void;
  reveal: (task: Task) => (() => void) | undefined;
  details: (sheet: Shown, left: Draft) => void;
}) {
  const { data, now, locale, t } = screen;
  const entry = useEntry({ data, now, locale, draft });
  const field = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [milestones, showMilestones] = useState(false);
  const { kind, lines, pasted } = entry;
  useOpenSheet();
  useLayoutEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    field.current?.focus();
    return () => before?.focus();
  }, []);
  const add = () => {
    const done = entry.submit(currentTime());
    if (done) screen.commit(done.patch, done.message);
    field.current?.focus();
  };
  const leave = () => close(entry.draft);
  const ticked = lines?.filter((line) => line.on).length ?? 0;
  const ready = lines ? ticked > 0 : !!entry.values.title || !!entry.values.taskId || kind === "session";
  const hint = lines
    ? pasted! > lines.length ? numerals(t(`${lines.length} of ${pasted} lines pasted`, `${lines.length} من ${pasted} سطر`), locale)
      : t(`${lineCount(lines.length, locale)} pasted`, lineCount(lines.length, locale))
    : kindHint(kind, locale);
  return (
    <dialog
      open
      className="dim top"
      aria-modal="true"
      aria-label={t("Add", "ضيف")}
      onMouseDown={(event) => { if (event.target === event.currentTarget) leave(); }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        leave();
      }}
    >
      <section ref={panel} className="adder">
        <Line entry={entry} field={field} className="in" label={kindHint(kind, locale)} placeholder={hint} readOnly={!!lines} enter={add}
          anchor={() => panel.current?.querySelector("[data-chip=category]") ?? null}
          pasted={(text) => {
            const taken = entry.paste(text);
            if (taken && kind === "goal") showMilestones(true);
            return taken;
          }} />
        {lines ? <Pasted entry={entry} /> : (
          <>
            {kind === "idea" ? null : <Chips entry={entry} field={field} milestones={() => showMilestones(!milestones)} />}
            {kind === "goal" && milestones ? <Milestones entry={entry} /> : null}
          </>
        )}
        {lines && !entry.problem ? null : <Note entry={entry} reveal={reveal} />}
        <div className="ft">
          <span className="chip kind">
            <KindChoice locale={locale} field={field} value={kind} onChange={(next) => { entry.setKind(next); showMilestones(false); }} />
          </span>
          <span className="sp" />
          {lines || kind === "idea" ? null : (
            <button type="button" className="btn g" style={{ color: "var(--secondary)" }} onClick={() => {
              const sheet = entry.details(currentTime());
              if (sheet) details(sheet, entry.draft);
            }}>{t("All details", "كل التفاصيل")}</button>
          )}
          <button type="button" className="btn p" style={ready ? undefined : { opacity: 0.45 }} aria-disabled={!ready}
            onMouseDown={(event) => event.preventDefault()} onClick={add}>
            {lines ? ticked ? `${t("Add", "ضيف")} ${taskCount(ticked, locale)}` : t("Add", "ضيف") : t("Add", "ضيف")}
            <CornerDownLeft className="i" />
          </button>
        </div>
      </section>
    </dialog>
  );
}

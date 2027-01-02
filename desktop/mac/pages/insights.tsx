import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis, ListFilter, Table2, X } from "lucide-react";
import { minute, totalTime, type Interval } from "@/features/focus/clock";
import { categoryLabel } from "../shared/features/planning/category-symbols";
import { metricAllowed, type Metric } from "@/features/reports/breakdown";
import { ranges, type ReportRange, type Window } from "@/features/reports/metrics";
import { countingNote, metricLabel, tableNote, zeroText } from "../shared/features/reports/report-words";
import { checkIns, rangeNames, useBreakdown, useReport, useReview } from "../shared/features/reports/use-report";
import { localDay, nameOf, shiftDay, type Entry, type InsightChart, type InsightGroup } from "@/features/workspace/model";
import { line, sessionTitle, useNativeMenu, useSessionMenu } from "../menus";
import { amount, Breakdown, BreakdownTable, DayColumns, HourColumns, MonthMap, RowFacts, YearMap } from "../parts/charts";
import { IconButton } from "../parts/icon-button";
import { Toolbar } from "../parts/toolbar";
import { useDraft } from "../sheets/open";
import { Sheet } from "../sheets/sheet";
import type { MacScreen } from "../shell";
import { Choice, ChoiceMany } from "../smart/choice";
import { DateChoice, Pill } from "../smart/choices";
import { clockText, countText, dateText, dayText, exactText, hourText, numerals, periodText, spanText } from "../text";
import { GoalList, listKeys } from "./today";

const others = ranges.filter((range) => range !== "week" && range !== "month");

function CategoryFilter({ screen, values, onChange }: { screen: MacScreen; values: string[]; onChange: (ids: string[]) => void }) {
  const { data, t, locale } = screen;
  const all = "*";
  const only = values.length === 1 ? categoryLabel(t, data.categories?.find((item) => item.id === values[0])) : "";
  return (
    <ChoiceMany locale={locale} align="end" label={t("Filter categories", "فلتر التصنيفات")} search={t("Find a category", "دوّر على تصنيف")}
      values={values.length ? values : [all]}
      onChange={(next) => onChange(next.includes(all) && values.length ? [] : next.filter((id) => id !== all))}
      groups={[
        { options: [{ value: all, label: t("All categories", "كل التصنيفات") }] },
        { options: [
          ...(data.categories ?? []).map((item) => ({ value: item.id, label: categoryLabel(t, item), icon: <span className="cd" style={{ ["--c" as string]: item.color }} /> })),
          { value: "", label: t("Uncategorized", "من غير تصنيف") },
        ] },
      ]}
      button={<span className={`btn${values.length ? " set" : ""}`}><ListFilter className="i" /><span className="name" dir="auto">{
        only || (values.length ? countText(values.length, locale, ["category", "categories"], ["تصنيف", "تصنيفين", "تصنيفات", "تصنيف"]) : t("All categories", "كل التصنيفات"))
      }</span></span>} />
  );
}

export function Insights({ screen, title }: { screen: MacScreen; title: string }) {
  const { data, t, locale, now } = screen;
  const report = useReport(screen);
  const { today, range, period, review } = report;
  const names = rangeNames(t);
  const [Before, After] = locale === "ar-EG" ? [ChevronRight, ChevronLeft] : [ChevronLeft, ChevronRight];
  const label = { previous: t("Previous period", "الفترة اللي فاتت"), next: t("Next period", "الفترة الجاية") };
  return (
    <>
      <Toolbar title={title} context={period ? periodText(period.first, shiftDay(period.until, -1), today, locale) : undefined}>
        {review ? (
          <>
            <button type="button" className="ib" aria-label={label.previous} title={label.previous} disabled={!report.previous} onClick={report.previous}><Before className="i" /></button>
            <button type="button" className="ib" aria-label={label.next} title={label.next} disabled={!report.next} onClick={report.next}><After className="i" /></button>
          </>
        ) : null}
        <div className="seg" role="group" aria-label={t("Date range", "الفترة")}>
          <button type="button" aria-pressed={review === "week"} onClick={() => report.showPeriod(today, false)}>{t("Week", "أسبوع")}</button>
          <button type="button" aria-pressed={review === "month"} onClick={() => report.showPeriod(today, true)}>{t("Month", "شهر")}</button>
          <span className={review ? undefined : "on"}>
            <Choice<ReportRange> locale={locale} align="end" label={t("More date ranges", "فترات تانية")} value={range} onChange={report.chooseRange}
              groups={[{ options: others.filter((key) => key !== "custom").map((key) => ({ value: key, label: names[key] })) }, { options: [{ value: "custom", label: names.custom }] }]}
              button={<>{review ? t("More", "المزيد") : names[range]}<ChevronDown className="i" style={{ width: 11, height: 11 }} /></>} />
          </span>
        </div>
        <CategoryFilter screen={screen} values={report.filters.selected} onChange={report.chooseCategories} />
      </Toolbar>
      <div className="body">
        {report.picking ? (
          <div className="row between">
            <span className="sub">{t("From", "من")}</span>
            <DateChoice must locale={locale} data={data} now={now} label={t("From", "من")} value={report.start} onChange={report.setStart} />
            <span className="sub">{t("Through", "لحد")}</span>
            <DateChoice must locale={locale} data={data} now={now} label={t("Through", "لحد")} value={report.end} onChange={report.setEnd} />
          </div>
        ) : null}
        {period
          ? <Report key={period.first + period.until} screen={screen} period={period} report={report} />
          : <p role="alert" className="sub none">{t("Choose a start and an end on or after that date.", "اختار بداية ونهاية في نفس اليوم أو بعده.")}</p>}
      </div>
    </>
  );
}

function Report({ screen, period, report }: { screen: MacScreen; period: Window; report: ReturnType<typeof useReport> }) {
  const { data, t, locale } = screen;
  const { today, filters, review, weekLocale } = report;
  const { first, until } = period;
  const view = useBreakdown(screen, period, filters);
  const { metrics } = view;
  const [dayRead, readDay] = useState("");
  const [hourRead, readHour] = useState("");
  const [table, showTable] = useState(false);
  const sessions = useRef<HTMLElement>(null);
  const reveal = () => requestAnimationFrame(() => sessions.current?.querySelector(".sec")?.scrollIntoView({ block: "nearest" }));
  const show = (part: { day?: string; hour?: number }) => {
    if (part.day === view.day && part.hour === view.hour) return view.clear();
    view.show(part);
    reveal();
  };
  const days: string[] = [];
  for (let day = first; day < until && days.length <= 42; day = shiftDay(day, 1)) days.push(day);
  const minutes = Math.round(metrics.total / minute);
  const hours = Math.floor(minutes / 60);
  const best = [...metrics.hours].reduce<[string, number] | null>((top, [hour, { ms }]) => !top || ms > top[1] ? [hour, ms] : top, null);
  const count = (value: number) => numerals(value.toLocaleString("en"), locale);
  const dayChart = { locale, label: t("Daily focus", "التركيز كل يوم"), buckets: metrics.days, chosen: view.day, pick: (day: string) => show({ day }), read: readDay };
  const wide = (data.insightChart ?? "bars") === "table" && !view.leaf;
  return (
    <>
      <div className="hero">
        <div>
          <div className="n">
            {metrics.total > 0 && metrics.total < minute ? spanText(metrics.total, locale) : (
              <>
                {hours ? <>{count(hours)}<small>{t("h", "س")}</small></> : null}
                {minutes % 60 || !hours ? <>{count(minutes % 60)}<small>{t("min", "د")}</small></> : null}
              </>
            )}
          </div>
          <div className="sub">{t("Active focus", "وقت التركيز")}</div>
        </div>
        <div><div className="m">{count(metrics.entries.length)}</div><div className="sub">{t("Sessions", "الجلسات")}</div></div>
        <div>
          <div className="m">{metrics.quality === null ? "—" : <>{numerals(metrics.quality.toFixed(1), locale)} <span className="sub outof">{numerals(t("/ 5", "من 5"), locale)}</span></>}</div>
          <div className="sub">{t("Self-rated quality", "تقييمك للتركيز")}</div>
        </div>
      </div>
      <div className="two report">
        <section aria-labelledby="daily-focus">
          <div className="sec">
            <h2 id="daily-focus">{t("Daily focus", "التركيز كل يوم")}</h2>
            <span className="cap num line1">{dayRead || t("minutes", "بالدقايق")}</span>
            <span className="sp" />
            <span className="hov"><IconButton label={t("View data table", "اعرض الجدول")} onClick={() => showTable(true)}><Table2 className="i" /></IconButton></span>
          </div>
          {days.length <= 14 ? <DayColumns {...dayChart} days={days} today={today} target={data.daily} />
            : days.length <= 42 ? <MonthMap {...dayChart} days={days} today={today} weekLocale={weekLocale} />
            : <YearMap {...dayChart} first={first} until={until} weekLocale={weekLocale} />}
        </section>
        <Where screen={screen} report={report} view={view} wide={wide} />
        <section aria-labelledby="time-of-day">
          <div className="sec">
            <h2 id="time-of-day">{t("Time of day", "ساعات اليوم")}</h2>
            <span className="cap line1">{hourRead || (best ? t(`Most focused around ${hourText(Number(best[0]), locale)}`, `أكتر تركيزك حوالين ${hourText(Number(best[0]), locale)}`) : "")}</span>
          </div>
          <HourColumns locale={locale} label={t("Time of day", "ساعات اليوم")} buckets={metrics.hours} chosen={view.hour} pick={(hour) => show({ hour })} read={readHour} />
        </section>
        {review ? <Review screen={screen} first={first} month={review === "month"} /> : null}
        <Sessions area={sessions} screen={screen} view={view} filtered={!!filters.selected.length} />
        <div className="aside">
          <section aria-labelledby="check-ins">
            <div className="sec"><h2 id="check-ins">{t("Habit check-ins", "أيام العادات")}</h2></div>
            {checkIns(screen, period).map(({ habit, days }) => (
              <div key={habit.id} className="row checkin">
                <span className="sp line1" dir="auto" title={nameOf(habit, locale)}>{nameOf(habit, locale)}</span>
                <b className="num">{countText(days, locale, ["day", "days"], ["يوم", "يومين", "أيام", "يوم"])}</b>
              </div>
            ))}
            {data.habits.some((habit) => !habit.archived) ? null : (
              <p className="sub none">{t("No habits yet.", "لسه مفيش عادات.")}<button type="button" className="btn g" onClick={() => screen.add("habit")}>{t("Add a habit", "ضيف عادة")}</button></p>
            )}
          </section>
          <GoalList screen={screen} />
        </div>
      </div>
      {table ? (
        <DataTable screen={screen} days={days.length <= 42 ? days : [...metrics.days.keys()].sort()} metrics={metrics} close={() => showTable(false)} pick={(part) => { showTable(false); view.show(part); reveal(); }} />
      ) : null}
    </>
  );
}

type View = ReturnType<typeof useBreakdown>;

function Where({ screen, report, view, wide }: { screen: MacScreen; report: ReturnType<typeof useReport>; view: View; wide: boolean }) {
  const { data, t, locale, update } = screen;
  const { group, metric } = report.filters;
  const chart = data.insightChart ?? "bars";
  const [read, setRead] = useState("");
  const { open } = useNativeMenu(screen);
  const Back = locale === "ar-EG" ? ChevronRight : ChevronLeft;
  const back = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const depth = view.trail.length;
  const before = useRef(depth);
  // The pressed row is gone after drilling in, so the focus moves to the way back.
  useEffect(() => {
    if (depth !== before.current) (back.current ?? heading.current)?.focus();
    before.current = depth;
  }, [depth]);
  const groups: Record<InsightGroup, string> = { categories: t("Category", "التصنيف"), tasks: t("Task", "المهمة"), activities: t("Activity", "النشاط") };
  const charts: Record<InsightChart, string> = { bars: t("Bars", "شرايط"), donut: t("Donut", "دائرة"), table: t("Table", "جدول") };
  const taskStats = group !== "activities";
  const total = view.rows.reduce((sum, row) => sum + row[metric], 0);
  const options = (event: MouseEvent) => open(event, [
    { id: "metric", label: t("Metric", "المقياس"), enabled: false },
    ...(["ms", "completed", "primary"] as Metric[]).filter((key) => metricAllowed(group, key)).map((key) => ({ id: key, label: metricLabel(key, t), checked: metric === key })),
    line,
    { id: "chart", label: t("Visualization", "طريقة العرض"), enabled: false },
    ...(Object.keys(charts) as InsightChart[]).map((key) => ({ id: key, label: charts[key], checked: chart === key })),
  ], (id) => {
    if (id in charts) { if (id !== chart) update({ insightChart: id as InsightChart }); }
    else report.chooseMetric(id as Metric);
  });
  const row = view.trail.at(-1);
  const go = (id: string) => { setRead(""); view.open(id); };
  // A task has the colour of its category here as in Sessions. Only the slices of the donut need one each.
  const paint = <T extends { id: string; color: string }>(item: T, of: InsightGroup): T => of !== "tasks" ? item : {
    ...item, color: data.categories?.find((other) => other.id === data.tasks.find((task) => task.id === item.id)?.categoryId)?.color ?? "var(--quiet)",
  };
  const rows = chart === "donut" ? view.rows : view.rows.map((item) => paint(item, view.group));
  const shared = { rows, metric, locale, open: (item: { id: string }) => go(item.id) };
  const key = JSON.stringify([group, metric, chart, view.trail.map((item) => item.id)]);
  return (
    <section aria-labelledby="where" className={wide ? "whole-row" : undefined}>
      <div className="sec">
        <h2 id="where" ref={heading} tabIndex={-1}>{t("Where it went", "وقتك راح فين")}</h2>
        <span className="cap num line1">{read || (metric !== "ms" && !view.leaf ? `${metricLabel(metric, t)} · ${amount(total, metric, locale)}` : "")}</span>
        <span className="sp" />
        <Choice<InsightGroup> locale={locale} align="end" label={t("Group by", "جمّع حسب")} value={group} onChange={report.chooseGroup}
          groups={[{ options: (["categories", "tasks", "activities"] as const).map((value) => ({ value, label: groups[value] })) }]} button={<Pill menu>{groups[group]}</Pill>} />
        <IconButton label={t("Breakdown options", "اختيارات التوزيع")} onClick={options}><Ellipsis className="i" /></IconButton>
      </div>
      {row ? (
        <>
          <div className="row trail">
            <button ref={back} type="button" className="btn g" onClick={view.back}><Back className="i" />{t("Back", "رجوع")}</button>
            {view.trail.map((item) => paint(item, item.group)).map((item) => <span key={item.group} className="cat" style={{ ["--c" as string]: item.color }}><i /><b className="line1" dir="auto" title={item.name}>{item.name}</b></span>)}
          </div>
          <RowFacts row={row} locale={locale} taskStats={taskStats} />
        </>
      ) : null}
      {view.leaf ? null : (
        <>
          {row ? <h3 className="part-of">{t("Tasks", "المهام")}</h3> : null}
          {chart === "table" && view.rows.length ? <BreakdownTable key={key} {...shared} taskStats={taskStats} />
            : total ? <Breakdown key={key} {...shared} read={setRead} donut={chart === "donut"} />
            : <p className="sub none">{zeroText(metric, t)}{metric === "ms" ? <button type="button" className="btn g" onClick={() => screen.add("session")}>{t("Log time", "سجّل وقت")}</button> : null}</p>}
          {metric === "primary" || chart === "table" ? <p className="cap foot-note">{countingNote(t)}</p> : null}
          {chart === "table" && taskStats ? <p className="cap foot-note">{tableNote(t)}</p> : null}
        </>
      )}
    </section>
  );
}

function Review({ screen, first, month }: { screen: MacScreen; first: string; month: boolean }) {
  const { t } = screen;
  const { reflection, next, draft, save } = useReview(screen, first, month);
  const [saved, setSaved] = useState(false);
  return (
    <ReviewForm key={draft.key} title={month ? t("Monthly review", "مراجعة الشهر") : t("Weekly review", "مراجعة الأسبوع")} t={t} saved={saved} stale={draft.stale} conflict={draft.conflict}
      values={{ reflection, next }} begin={() => { draft.begin(); setSaved(false); }} save={(values) => setSaved(save(values))} />
  );
}

type Values = { reflection: string; next: string };

function Answer({ label, hint, value, most, onChange }: { label: string; hint: string; value: string; most: number; onChange: (value: string) => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const node = field.current!;
    const fit = () => { node.style.height = "auto"; node.style.height = `${node.scrollHeight}px`; };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(node.parentElement!);
    return () => watch.disconnect();
  }, [value]);
  return (
    <label>
      <span className="cap">{label}</span>
      <textarea ref={field} rows={1} dir={value ? "auto" : undefined} placeholder={hint} maxLength={most} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function ReviewForm({ title, t, values, saved, stale, conflict, begin, save }: {
  title: string; t: MacScreen["t"]; values: Values; saved: boolean; stale: boolean; conflict: React.ReactNode; begin: () => void; save: (values: Values) => void;
}) {
  const [draft, setDraft] = useState(values);
  const changed = draft.reflection !== values.reflection || draft.next !== values.next;
  useDraft(changed);
  const hint = t("Write it here", "اكتبها هنا");
  const change = (part: Partial<Values>) => { begin(); setDraft({ ...draft, ...part }); };
  return (
    <section aria-labelledby="review">
      <form onSubmit={(event) => { event.preventDefault(); save(draft); }}
        onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); event.stopPropagation(); event.currentTarget.requestSubmit(); } }}>
        <div className="sec">
          <h2 id="review">{title}</h2>
          <span className="sp" />
          <span role="status" className="cap">{saved && !changed ? t("Review added", "المراجعة اتضافت") : ""}</span>
          {changed || stale ? <button type="submit" className="btn g" disabled={stale || !draft.reflection.trim()}>{t("Save review", "احفظ المراجعة")}</button> : null}
        </div>
        <div className="answers">
          <Answer hint={hint} label={t("What worked for you?", "إيه اللي نفع معاك؟")} most={2000} value={draft.reflection} onChange={(reflection) => change({ reflection })} />
          <Answer hint={hint} label={t("Next step", "الخطوة الجاية")} most={240} value={draft.next} onChange={(next) => change({ next: next.replace(/\s*\n\s*/g, " ") })} />
        </div>
        {conflict ? <div className="note w">{conflict}</div> : null}
      </form>
    </section>
  );
}

const batch = 50;

function Sessions({ screen, view, filtered, area }: { screen: MacScreen; view: View; filtered: boolean; area: React.RefObject<HTMLElement | null> }) {
  const { data, t, locale, now } = screen;
  const menu = useSessionMenu(screen);
  const [most, setMost] = useState(batch);
  const { entries, portions } = view.detail;
  const chosen = view.day !== undefined ? dayText(view.day, now, locale) : view.hour !== undefined ? hourText(view.hour, locale) : view.trail.map((row) => row.name).join(" · ");
  const partial = entries.some((entry) => totalTime(portions.get(entry.id)!) !== totalTime(entry.intervals));
  const when = (spans: Interval[], entry: Entry) => {
    const from = spans[0]?.from ?? entry.finished;
    const to = spans.at(-1)?.to ?? entry.finished;
    return [dayText(localDay(from), now, locale), `${t(",", "،")} ${clockText(from, locale, true)} – ${clockText(to, locale, true)}`] as const;
  };
  return (
    <section ref={area} aria-labelledby="sessions" className="log">
      <div className="sec">
        <h2 id="sessions">{t("Sessions", "الجلسات")}</h2>
        <span className="sub" role="status">{numerals(entries.length.toLocaleString("en"), locale)}</span>
        {chosen ? (
          <button type="button" className="btn g only" title={t("Show all sessions", "كل الجلسات")} onClick={view.clear}>
            <span className="line1" dir="auto">{chosen}</span><X className="i" /><span className="spoken">{t("Show all sessions", "كل الجلسات")}</span>
          </button>
        ) : null}
        <span className="sp" />
        <button type="button" className="btn g" style={{ marginInlineEnd: -8 }} onClick={() => screen.add("session")}>{t("Log time", "سجّل وقت")}</button>
      </div>
      {entries.length && (partial || filtered || chosen) ? (
        <p className="cap">{t("Only matching time is shown. Open a session to edit the full record.", "بنعرض الوقت المطابق بس. افتح الجلسة علشان تعدّل السجل كله.")}</p>
      ) : null}
      {entries.length ? null : <p className="sub none">{data.history.length ? t("No focus sessions in this selection.", "مفيش جلسات تركيز في الاختيار ده.") : t("No focus sessions yet.", "لسه مفيش جلسات تركيز.")}</p>}
      <div role="list" aria-labelledby="sessions" onKeyDown={(event) => listKeys(event, menu.remove)}>
        {entries.slice(0, most).map((entry) => {
          const spans = portions.get(entry.id)!;
          const categories = [...new Set(spans.map((span) => span.categoryId))].map((id) => data.categories?.find((item) => item.id === id));
          const name = sessionTitle(screen, spans) || entry.note || t("Open focus", "تركيز حر");
          const time = when(spans, entry);
          const more = [name, `${time.join("")} · ${exactText(totalTime(spans), locale)}`, categories.map((item) => categoryLabel(t, item)).join(" · "), entry.activity, entry.rating ? numerals(`${entry.rating}/5`, locale) : "", entry.note].filter(Boolean);
          return (
            <div role="listitem" key={entry.id} data-row={entry.id}>
              <button type="button" className="li" style={{ ["--c" as string]: categories[0]?.color ?? "var(--quiet)" }} title={more.join("\n")}
                onContextMenu={(event) => menu.show(event, entry)} onClick={() => screen.open({ kind: "session", item: entry })}>
                <span className="cd" />
                <span className="t line1" dir="auto">{name}</span>
                <span className="cap num">{time[0]}<span className="hours-too">{time[1]}</span></span>
                <span className="num took">{spanText(totalTime(spans), locale)}</span>
              </button>
            </div>
          );
        })}
      </div>
      {entries.length > most ? <button type="button" className="btn g" onClick={() => setMost(most + batch)}>{t("Show more", "اعرض أكتر")}</button> : null}
      {menu.confirm}
    </section>
  );
}

function DataTable({ screen, days, metrics, close, pick }: { screen: MacScreen; days: string[]; metrics: View["metrics"]; close: () => void; pick: (part: { day?: string; hour?: number }) => void }) {
  const { t, locale } = screen;
  const rows = [
    ...days.map((day) => ({ key: day, label: dateText(day, locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" }), bucket: metrics.days.get(day), part: { day } })),
    ...[...metrics.hours].sort(([a], [b]) => Number(a) - Number(b)).map(([hour, bucket]) => ({ key: hour, label: hourText(Number(hour), locale), bucket, part: { hour: Number(hour) } })),
  ];
  return (
    <Sheet title={t("Daily focus", "التركيز كل يوم")} width={420} close={close} footer={<><span className="sp" /><button type="button" className="btn" onClick={close}>{t("Close", "اقفل")}</button></>}>
      <div className="form-body tbl plain">
        <table className="num">
          <thead><tr><th scope="col">{t("Day or hour", "اليوم أو الساعة")}</th><th scope="col">{t("Focus", "التركيز")}</th></tr></thead>
          <tbody>
            {rows.map(({ key, label, bucket, part }) => (
              <tr key={key}><td>{bucket ? <button type="button" onClick={() => pick(part)}>{label}</button> : <span className="sub">{label}</span>}</td><td>{exactText(bucket?.ms ?? 0, locale)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </Sheet>
  );
}

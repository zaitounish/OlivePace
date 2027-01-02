import { useState, type CSSProperties, type ReactNode } from "react";
import type { Metric } from "@/features/reports/breakdown";
import { sortRows, type Direction } from "@/features/reports/breakdown";
import type { Bucket } from "@/features/reports/metrics";
import { columnNames, metricLabel, percent, type ChartRow, type Column } from "../shared/features/reports/report-words";
import { weekFor } from "@/features/progress/progress";
import { localDay, shiftDay } from "@/features/workspace/model";
import type { Locale } from "@/lib/preferences";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from "lucide-react";
import { dateText, exactText, hourText, numerals, spanText, words } from "../text";
import { Marks } from "./marks";

const minute = 60_000;
const paint = (color: string) => ({ ["--c" as string]: color }) as CSSProperties;
// The exact value of a mark is shown beside the heading while it is pointed at or focused.
type Read = (text: string) => void;
const reading = (read: Read, text: string) => ({
  title: text, onMouseEnter: () => read(text), onMouseLeave: () => read(""), onFocus: () => read(text), onBlur: () => read(""),
});

type Days = { locale: Locale; label: string; buckets: Map<string, Bucket>; chosen?: string; pick: (day: string) => void; read: Read };
const dayName = (day: string, locale: Locale) => dateText(day, locale, { weekday: "short", day: "numeric", month: "short" });

const tallest = 126.5;

export function DayColumns({ days, today, target, locale, label, buckets, chosen, pick, read }: Days & { days: string[]; today: string; target: number }) {
  const t = words(locale);
  const value = (day: string) => (buckets.get(day)?.ms ?? 0) / minute;
  const most = Math.max(...days.map(value), target, 1);
  const height = (minutes: number) => (minutes / most) * tallest;
  const top = days.reduce((best, day) => value(day) > value(best) ? day : best, days[0]!);
  const labelled = (day: string) => value(day) > 0 && (day === top || day === today);
  // The target is named above its line, at the end without a column in the way.
  const wide = Math.ceil((days.length * 66) / 310);
  const clear = (part: string[]) => part.every((day) => height(value(day)) + (labelled(day) ? 20 : 2) < height(target) || !value(day));
  const side = !target ? undefined : clear(days.slice(-wide)) ? "end" : clear(days.slice(0, wide)) ? "start" : undefined;
  const text = t(`Target ${target}`, `الهدف ${target}`);
  return (
    <>
      <Marks label={label} className="cols" across={1} down={0} rtl={locale === "ar-EG"}>
        {target ? <span className={`tgt ${side ?? ""}`} style={{ bottom: height(target) }}>{side ? <span className="cap">{numerals(text, locale)}</span> : null}</span> : null}
        {days.map((day, index) => {
          const ms = buckets.get(day)?.ms ?? 0;
          const name = `${dayName(day, locale)} · ${exactText(ms, locale)}`;
          return (
            <button key={day} type="button" data-at={index} disabled={!ms} aria-pressed={chosen === undefined ? undefined : chosen === day} aria-label={name} {...reading(read, name)} onClick={() => pick(day)}>
              {labelled(day) ? <em data-value={numerals(Math.max(1, Math.round(value(day))), locale)} /> : null}
              <i style={{ height: ms ? Math.max(2, height(value(day))) : 0 }} />
            </button>
          );
        })}
      </Marks>
      <div className="ax cap num" aria-hidden="true">
        {days.map((day) => <span key={day} className={day === today ? "now-day" : undefined}>{days.length > 7 ? numerals(Number(day.slice(8)), locale) : dateText(day, locale, { weekday: "short" })}</span>)}
      </div>
    </>
  );
}

const shade = (share: number) => ({
  background: `color-mix(in srgb,var(--primary) ${share > 0.75 ? 100 : Math.round(8 + share * 34)}%,var(--tint))`,
  color: share > 0.75 ? "var(--on-primary)" : "var(--ink)",
});

// Up to six weeks: a calendar with its day numbers.
export function MonthMap({ days, today, weekLocale, locale, label, buckets, chosen, pick, read }: Days & { days: string[]; today: string; weekLocale: Locale }) {
  const week = weekFor(days[0]!, weekLocale);
  const most = Math.max(...days.map((day) => buckets.get(day)?.ms ?? 0), minute);
  return (
    <Marks label={label} className="month num" across={1} down={7} rtl={locale === "ar-EG"}>
      {week.map((day) => <span key={day} className="cap" aria-hidden="true">{dateText(day, locale, { weekday: "short" })}</span>)}
      {days.map((day, index) => {
        const ms = buckets.get(day)?.ms ?? 0;
        const name = `${dayName(day, locale)} · ${exactText(ms, locale)}`;
        return (
          <button key={day} type="button" data-at={index} disabled={!ms} aria-pressed={chosen === undefined ? undefined : chosen === day} aria-label={name} {...reading(read, name)}
            className={day === today ? "now-day" : undefined}
            style={{ ...(ms ? shade(ms / most) : {}), gridColumnStart: index ? undefined : week.indexOf(day) + 1 }} onClick={() => pick(day)}>
            {numerals(Number(day.slice(8)), locale)}
          </button>
        );
      })}
    </Marks>
  );
}

const apart = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

// Longer: one narrow column for each week. Only days with focus are marks, so ten years stay light.
export function YearMap({ first, until, weekLocale, locale, label, buckets, chosen, pick, read }: Days & { first: string; until: string; weekLocale: Locale }) {
  const known = [...buckets.keys()].sort();
  const long = apart(first, until) > 372;
  const from = weekFor(long ? known[0] ?? shiftDay(until, -7) : first, weekLocale)[0]!;
  const last = long ? known.at(-1) ?? shiftDay(until, -1) : shiftDay(until, -1);
  const weeks = Math.floor(apart(from, last) / 7) + 1;
  const most = Math.max(...known.map((day) => buckets.get(day)!.ms), minute);
  const names: { at: number; text: string }[] = [];
  for (let date = new Date(`${from.slice(0, 7)}-01T12:00`); localDay(date.getTime()) <= last; date.setMonth(date.getMonth() + 1)) {
    const day = localDay(date.getTime());
    const month = date.getMonth();
    if (day < (long ? from : first) || (weeks > 60 ? month : month % 2)) continue;
    names.push({ at: Math.floor(apart(from, day) / 7), text: weeks > 60 ? numerals(day.slice(0, 4), locale) : dateText(day, locale, { month: "short" }) });
  }
  return (
    <div className="year" style={{ ["--weeks" as string]: weeks }} tabIndex={-1}>
      <Marks label={label} className="weeks" across={7} down={1} rtl={locale === "ar-EG"}>
        {names.map(({ at, text }) => <span key={at} className="cap" style={{ gridColumn: `${at + 1} / span ${Math.min(6, Math.max(1, weeks - at))}` }} aria-hidden="true">{text}</span>)}
        <span className="tiles-behind" aria-hidden="true" />
        {known.map((day) => {
          const place = apart(from, day);
          const { ms } = buckets.get(day)!;
          const name = `${dateText(day, locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · ${exactText(ms, locale)}`;
          return (
            <button key={day} type="button" data-at={place} aria-pressed={chosen === undefined ? undefined : chosen === day} aria-label={name} {...reading(read, name)}
              style={{ background: shade(ms / most).background, gridColumn: Math.floor(place / 7) + 1, gridRow: (place % 7) + 2 }} onClick={() => pick(day)} />
          );
        })}
      </Marks>
    </div>
  );
}

export function HourColumns({ locale, label, buckets, chosen, pick, read }: { locale: Locale; label: string; buckets: Map<string, Bucket>; chosen?: number; pick: (hour: number) => void; read: Read }) {
  const most = Math.max(...Array.from(buckets.values(), (bucket) => bucket.ms), minute);
  return (
    <div dir="ltr">
      <Marks label={label} className="cols hourly" across={1} down={0}>
        {Array.from({ length: 24 }, (_, hour) => {
          const ms = buckets.get(String(hour))?.ms ?? 0;
          const name = `${hourText(hour, locale)} · ${exactText(ms, locale)}`;
          return (
            <button key={hour} type="button" data-at={hour} className="hrs" disabled={!ms} aria-pressed={chosen === undefined ? undefined : chosen === hour} aria-label={name} {...reading(read, name)} onClick={() => pick(hour)}>
              <i style={{ height: ms ? Math.max(2, (ms / most) * 74) : 0 }} />
            </button>
          );
        })}
      </Marks>
      <div className="ax cap num" style={{ textAlign: "start" }} aria-hidden="true">{[0, 4, 8, 12, 16, 20].map((hour) => <span key={hour}>{hourText(hour, locale)}</span>)}</div>
    </div>
  );
}

type Rows = { rows: ChartRow[]; metric: Metric; locale: Locale; open: (row: ChartRow) => void; read: Read };
const few = 5;

export function amount(value: number, metric: Metric, locale: Locale) {
  return metric === "ms" ? spanText(value, locale) : numerals(value.toLocaleString("en"), locale);
}

export function Breakdown({ rows, metric, locale, open, read, donut }: Rows & { donut: boolean }) {
  const t = words(locale);
  const [all, setAll] = useState(false);
  const [lit, setLit] = useState<string | null>(null);
  const After = locale === "ar-EG" ? ChevronLeft : ChevronRight;
  const visible = sortRows(rows.filter((row) => row[metric] > 0), metric, "desc");
  const total = visible.reduce((sum, row) => sum + row[metric], 0);
  const listed = all || visible.length <= few ? visible : visible.slice(0, few - 1);
  const list = (
    <Marks label={metricLabel(metric, t)} className={donut ? "legend" : "bars"} across={0} down={1}>
      {listed.map((row, index) => {
        const exact = metric === "ms" ? exactText(row.ms, locale) : amount(row[metric], metric, locale);
        const share = percent(row[metric] / total, locale);
        const look = reading(read, `${exact} · ${share}`);
        return (
          <button key={row.id} type="button" className="bk" data-at={index} data-part={row.id} style={paint(row.color)} aria-label={donut ? `${row.name} · ${share} · ${exact}` : `${row.name} · ${exact} · ${share}`}
            {...look} title={`${row.name} · ${exact} · ${share}`} onClick={() => open(row)}
            onMouseEnter={() => { look.onMouseEnter(); setLit(row.id); }} onMouseLeave={() => { look.onMouseLeave(); setLit(null); }}
            onFocus={() => { look.onFocus(); setLit(row.id); }} onBlur={() => { look.onBlur(); setLit(null); }}>
            <span className="row"><span className="cd" /><span className="line1" dir="auto">{row.name}</span></span>{" "}
            {donut ? <span className="cap num">{share}</span> : <span><span className="b" style={{ width: `${(row[metric] / visible[0]![metric]) * 100}%` }} /></span>}{" "}
            <span className="num">{amount(row[metric], metric, locale)}</span>
            <After className="i" />
          </button>
        );
      })}
    </Marks>
  );
  const more = listed.length < visible.length ? <button type="button" className="btn g" onClick={() => setAll(true)}>{t("Show more", "اعرض أكتر")}</button> : null;
  if (!donut) return <div style={{ paddingTop: 14 }}>{list}{more}</div>;
  // A thin gap keeps neighbours apart even in the same colour.
  const gap = visible.length > 1 ? 0.7 : 0;
  const starts = [0];
  for (const row of visible) starts.push(starts.at(-1)! + (row[metric] / total) * 100);
  return (
    <div className="round">
      <div>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {visible.map((row, index) => {
            const share = (row[metric] / total) * 100;
            return (
              <circle key={row.id} cx="60" cy="60" r="50" pathLength="100" transform="rotate(-90 60 60)" strokeDasharray={`${Math.max(0.3, share - gap)} 100`} strokeDashoffset={-starts[index]!}
                style={paint(row.color)} opacity={lit !== null && lit !== row.id ? 0.35 : 1} onMouseEnter={() => { setLit(row.id); read(`${row.name} · ${amount(row[metric], metric, locale)}`); }}
                onMouseLeave={() => { setLit(null); read(""); }} onClick={() => open(row)} />
            );
          })}
        </svg>
        <b className="num">{amount(total, metric, locale)}</b>
      </div>
      <div>{list}{more}</div>
    </div>
  );
}

export function BreakdownTable({ rows, metric, locale, open, taskStats }: Omit<Rows, "read"> & { taskStats: boolean }) {
  const t = words(locale);
  const [sort, setSort] = useState<{ key: Column; order: Direction }>({ key: metric, order: "desc" });
  const ordered = sort.key === "name"
    ? rows.slice().sort((a, b) => a.name.localeCompare(b.name, locale) * (sort.order === "asc" ? 1 : -1))
    : sortRows(rows, sort.key, sort.order);
  const cell = (row: ChartRow, key: Column): ReactNode => {
    if (key === "name") return (
      <button type="button" data-part={row.id} style={paint(row.color)} title={row.name} onClick={() => open(row)}><span className="cd" /><span className="line1" dir="auto">{row.name}</span></button>
    );
    if (key === "share") return percent(row.share, locale);
    if ((key === "average" && !row.sessions) || (key === "estimate" && !row.estimate)) return "—";
    if (key === "ms" || key === "average" || key === "estimate") return spanText(row[key], locale);
    return amount(row[key], "primary", locale);
  };
  return (
    <div role="region" tabIndex={0} className="tbl" aria-label={t("Sortable breakdown", "جدول التوزيع القابل للترتيب")}>
      <table className="num">
        <caption className="spoken">{metricLabel(metric, t)}</caption>
        <thead>
          <tr>
            {columnNames(t, taskStats).map(([key, label]) => {
              const active = sort.key === key;
              const Icon = active ? (sort.order === "asc" ? ArrowUp : ArrowDown) : ChevronsUpDown;
              return (
                <th key={key} scope="col" data-sort={key} aria-sort={active ? (sort.order === "asc" ? "ascending" : "descending") : undefined}>
                  <button type="button" onClick={() => setSort({ key, order: active && sort.order === "desc" ? "asc" : "desc" })}>{label}<Icon className="i" /></button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {ordered.map((row) => <tr key={row.id}>{columnNames(t, taskStats).map(([key]) => <td key={key}>{cell(row, key)}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

export function RowFacts({ row, locale, taskStats }: { row: ChartRow; locale: Locale; taskStats: boolean }) {
  const t = words(locale);
  const count = (value: number) => amount(value, "primary", locale);
  const facts = [
    [t("Focused time", "وقت التركيز"), spanText(row.ms, locale)],
    [t("Time share", "نسبة الوقت"), percent(row.share, locale)],
    [t("Sessions involved", "جلسات ساهمت"), count(row.sessions)],
    [t("Avg. per session", "المتوسط لكل جلسة"), row.sessions ? spanText(row.average, locale) : "—"],
    ...(taskStats ? [
      [t("Completed", "خلصت"), count(row.completed)],
      [t("Open now", "مفتوحة دلوقتي"), count(row.remaining)],
      [t("Estimate", "المتوقع"), row.estimate ? spanText(row.estimate, locale) : "—"],
    ] : []),
  ];
  return <dl className="facts num">{facts.map(([name, value]) => <div key={name}><dt className="cap">{name}</dt><dd>{value}</dd></div>)}</dl>;
}

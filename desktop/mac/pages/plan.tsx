import { memo, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type HTMLAttributes, type MouseEvent } from "react";
import { Check, ChevronDown, ChevronRight, ChevronLeft, Ellipsis, Flag, Inbox, ListFilter, PanelRight, Play, Plus, Repeat, Search, X } from "lucide-react";
import { startFocus } from "@/features/focus/actions";
import { assignCategory, taskState, toggleDone } from "@/features/planning/categories";
import { useTaskBoard, type Board, type Group } from "../shared/features/planning/use-task-board";
import { currentTime } from "@/features/sync/clock-source";
import { localDay, nameOf, shiftDay, type Task } from "@/features/workspace/model";
import type { Locale } from "@/lib/preferences";
import { line, useCategoryMenu, useNativeMenu, useTaskMenu } from "../menus";
import { IconButton } from "../parts/icon-button";
import { Segmented } from "../parts/segmented";
import { Toolbar } from "../parts/toolbar";
import { CategoryMark } from "../sheets/category";
import { useDraft } from "../sheets/open";
import type { MacScreen } from "../shell";
import { AddRow } from "../smart/add-row";
import { CategoryChoice, FilterChoice, statusNames } from "../smart/choices";
import { dateText, minutesText, numerals, taskCount, timeText, words } from "../text";
import { Calendar } from "./calendar";
import { useSlim } from "./focus";
import { listKeys, liveText } from "./today";

const taskDrag = "application/x-olivepace-task";
const categoryDrag = "application/x-olivepace-category";
type Drag = { kind: "task" | "category"; id: string; group: string };
type Mark = "above" | "below" | "into";
type Action = "tick" | "open" | "focus" | "menu" | "restore";

// "Today, 11:00", then plain dates, with the year only when it is not the coming one.
function dueText(task: Task, today: string, locale: Locale) {
  const t = words(locale);
  if (!task.date) return task.dueTime ? timeText(task.dueTime, locale) : "";
  const near = Math.abs(Date.parse(task.date) - Date.parse(today)) < 300 * 86_400_000;
  const day = task.date === today ? t("Today", "النهارده")
    : task.date === shiftDay(today, 1) ? t("Tomorrow", "بكره")
    : task.date === shiftDay(today, -1) ? t("Yesterday", "امبارح")
    : dateText(task.date, locale, near ? { day: "numeric", month: "long" } : { day: "numeric", month: "short", year: "numeric" });
  return task.dueTime ? `${day}${t(",", "،")} ${timeText(task.dueTime, locale)}` : day;
}

type RowProps = {
  task: Task;
  today: string;
  locale: Locale;
  // Only while this task is being focused on.
  live?: string;
  paused?: boolean;
  parent?: string;
  focused: number;
  // Shown in the list, where no heading says it.
  category?: { name: string; color?: string };
  picked?: boolean;
  shelved?: "free" | "with category";
  drag: boolean;
  mark?: Mark;
  act: (action: Action, task: Task, event: MouseEvent) => void;
};

// The clock redraws the page several times a second. A row is redrawn only when it changes.
const Row = memo(function Row({ task, today, locale, live, paused, parent, focused, category, picked, shelved, drag, mark, act }: RowProps) {
  const t = words(locale);
  const title = nameOf(task, locale);
  const on = (action: Action) => (event: MouseEvent) => act(action, task, event);
  const late = !task.done && !shelved && !!task.date && task.date < today;
  const more = [
    title, parent && `${t("Part of", "جزء من")}: ${parent}`,
    focused ? numerals(t(`${focused} min focused`, `${focused} د تركيز`), locale) : "",
  ].filter(Boolean).join("\n");
  return (
    <div role="listitem" data-row={task.id} data-mark={mark} draggable={drag} className={`li${task.done ? " done" : ""}${live ? " sel" : ""}`}
      onContextMenu={shelved || picked !== undefined ? undefined : on("menu")}>
      {picked !== undefined ? (
        <span className="ckbox">
          <button type="button" role="checkbox" aria-checked={picked} aria-label={`${t("Select", "اختار")} ${title}`} className={`bx${picked ? " on" : ""}`} onClick={on("tick")}>
            {picked ? <Check className="i" /> : null}
          </button>
        </span>
      ) : shelved ? <span className="ckbox"><i className="cd" style={{ ["--c" as string]: "var(--quiet)" }} /></span> : (
        <button type="button" role="checkbox" aria-checked={task.done} aria-label={title} className={`ck${task.done ? " on" : ""}`} onClick={on("tick")}>
          {task.done ? <Check className="i" /> : null}
        </button>
      )}
      {shelved ? <span className="t line1" dir="auto" title={more}>{title}</span> : (
        <button type="button" className="t line1" dir="auto" title={more} onClick={on(picked === undefined ? "open" : "tick")}>{title}</button>
      )}
      {picked === undefined && !shelved ? (
        <span className="hov">
          {live || task.done ? null : (
            <button type="button" className="ib" aria-label={t("Focus on ", "ركّز على ") + title} title={t("Start focus", "ابدأ التركيز")} onClick={on("focus")}><Play className="i" /></button>
          )}
          <button type="button" className="ib" aria-label={t("Task options for ", "اختيارات مهمة ") + title} title={t("More", "المزيد")} onClick={on("menu")}><Ellipsis className="i" /></button>
        </span>
      ) : null}
      {task.priority === 2 && !task.done ? <Flag className="i flag" role="img" aria-label={t("High priority", "أولوية عالية")} aria-hidden={false} /> : null}
      {live ? (
        <span className={`live${paused ? " paused" : ""}`} role="img" aria-label={live} title={live}>
          <span className="eq"><i style={{ height: 5 }} /><i style={{ height: 10 }} /><i style={{ height: 7 }} /></span>
        </span>
      ) : null}
      {task.repeat ? (
        <Repeat className="i sub" style={{ width: 13, height: 13 }} role="img" aria-hidden={false}
          aria-label={task.repeat === "daily" ? t("Every day", "كل يوم") : t("Every week", "كل أسبوع")} />
      ) : null}
      {category ? <span className="cat mt" title={category.name} style={{ ["--c" as string]: category.color ?? "transparent" }}><i /><span>{category.name}</span></span> : null}
      <span className={`cap num due${late ? " late" : ""}`}>{dueText(task, today, locale)}</span>
      <span className="cap num mm">{task.minutes ? numerals(t(`${task.minutes} min`, `${task.minutes} د`), locale) : ""}</span>
      {shelved === "free" ? <button type="button" className="btn g" onClick={on("restore")}>{t("Restore", "رجّع")}</button>
        : shelved ? <span className="cap">{t("Restore category first", "رجّع التصنيف الأول")}</span> : null}
    </div>
  );
});

function Ideas({ screen, board }: { screen: MacScreen; board: Board }) {
  const { data, t, locale, commit } = screen;
  const text = board.query.trim().toLowerCase();
  const ideas = data.inbox.filter((idea) => !text || nameOf(idea, locale).toLowerCase().includes(text));
  if (board.status !== "all" || board.filtered !== "all" || (text && !ideas.length)) return null;
  return (
    <section className="grp" aria-labelledby="ideas" style={{ ["--c" as string]: "var(--secondary)" }}>
      <div className="gh">
        <span className="gm" aria-hidden="true"><Inbox className="i" /></span><h2 id="ideas">{t("Ideas", "أفكار")}</h2>
        {ideas.length ? <span className="cap">{numerals(t(`${ideas.length} to sort`, `${ideas.length} لسه ما اترتبتش`), locale)}</span> : null}
      </div>
      <div role="list" aria-labelledby="ideas" onKeyDown={(event) => listKeys(event)}>
        {ideas.map((idea) => {
          const title = nameOf(idea, locale);
          const remove = t("Remove idea", "امسح الفكرة");
          return (
            <div key={idea.id} role="listitem" data-row={idea.id} className="li">
              <span className="ckbox"><i className="cd" /></span>
              <span className="t line2" dir="auto" title={title}>{title}</span>
              <span className="hov">
                <button type="button" className="ib" aria-label={`${remove} · ${title}`} title={remove}
                  onClick={() => commit({ inbox: data.inbox.filter((item) => item.id !== idea.id) }, t("Idea removed", "الفكرة اتمسحت"))}><X className="i" /></button>
              </span>
              <button type="button" className="btn g" aria-label={`${t("Make task", "حوّل لمهمة")} · ${title}`}
                onClick={() => screen.add("task", undefined, { text: title, idea: idea.id })}>{t("Make task", "حوّل لمهمة")}</button>
            </div>
          );
        })}
      </div>
      {text ? null : <AddRow screen={screen} kind="idea" hint={t("Save a thought for later", "احفظ فكرة لبعدين")} className={`li add${ideas.length ? " after" : ""}`} />}
    </section>
  );
}

function Picking({ screen, board }: { screen: MacScreen; board: Board }) {
  const { t, locale } = screen;
  const { selected, tasks, destination } = board;
  return (
    <section className="picking" aria-label={t("Selected tasks", "المهام المحددة")}>
      <b className="num" role="status">{numerals(t(`${selected.length} selected`, `${selected.length} محددة`), locale)}</b>
      <button type="button" className="btn g" onClick={board.selectAll}>
        {selected.length === tasks.length && tasks.length ? t("Clear selection", "شيل التحديد") : t("Select all", "اختار الكل")}
      </button>
      <span className="sp" />
      <CategoryChoice locale={locale} align="end" data={screen.data} now={screen.now} none value={destination} onChange={board.setDestination} />
      <button type="button" className="btn" disabled={!board.canMove}
        onClick={() => board.moveSelected(t(`${taskCount(selected.length, locale)} moved`, `اتنقلت ${taskCount(selected.length, locale)}`))}>{t("Move", "انقل")}</button>
      <button type="button" className="btn" onClick={() => board.select(false)}>{t("Done", "تمام")}</button>
    </section>
  );
}

function List({ screen, board }: { screen: MacScreen; board: Board }) {
  const { data, t, locale, now, update } = screen;
  const today = localDay(now);
  const menu = useTaskMenu(screen);
  const categoryMenu = useCategoryMenu(screen);
  const [adding, setAdding] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [mark, setMark] = useState<{ id: string; at: Mark } | null>(null);
  const { groups, grouped, tasks, inactive, locked } = board;
  const names = new Map(data.tasks.map((task) => [task.id, task]));
  const clock = data.clock?.phase === "focus" ? data.clock : null;
  const rowsOf = (task: Task) => grouped ? groups.find((group) => group.id === (task.categoryId ?? ""))?.rows ?? [] : tasks;

  const handle = (action: Action, task: Task, event: MouseEvent) => {
    if (action === "menu") return menu.show(event, task, rowsOf(task));
    if (action === "tick") return board.selection ? board.toggle(task.id) : update(toggleDone(data, task.id, localDay(currentTime())));
    if (action === "open") return menu.edit(task.id);
    if (action === "restore") return screen.commit(taskState(data, task.id, "restore"), t("Task restored", "المهمة رجعت"));
    update(startFocus(data, task.id, currentTime()));
    screen.go("focus");
  };
  const latest = useRef(handle);
  useLayoutEffect(() => { latest.current = handle; });
  const [act] = useState((): RowProps["act"] => (action, task, event) => latest.current(action, task, event));

  const row = (task: Task) => {
    const category = board.categories.get(task.categoryId ?? "");
    const live = clock?.taskId === task.id;
    const parent = task.parent && names.get(task.parent);
    return (
      <Row key={task.id} task={task} today={today} locale={locale} act={act} drag={!locked} live={live ? liveText(screen) : undefined} paused={live && clock.since === null}
        parent={parent ? nameOf(parent, locale) : undefined} focused={board.focusedOn(task.id)}
        category={grouped ? undefined : category ? named(category) : blank} picked={board.selection?.has(task.id)}
        shelved={inactive ? category?.status === "archived" ? "with category" : "free" : undefined} mark={mark?.id === task.id ? mark.at : undefined} />
    );
  };

  // What dropping here would do: reorder beside this row or heading, or move into this category.
  const target = (event: DragEvent<HTMLElement>): { id: string; at: Mark; apply: () => void } | null => {
    if (!drag || !(event.target instanceof Element)) return null;
    const over = event.target.closest<HTMLElement>("[data-row]")?.dataset.row;
    const group = event.target.closest<HTMLElement>("[data-group]")?.dataset.group;
    if (drag.kind === "category") {
      const order = groups.map((item) => item.id);
      if (!group || group === drag.id) return null;
      return { id: `group ${group}`, at: order.indexOf(drag.id) < order.indexOf(group) ? "below" : "above", apply: () => board.orderCategory(drag.id, group) };
    }
    const rows = rowsOf(names.get(drag.id)!);
    const [from, to] = [drag.id, over].map((id) => rows.findIndex((item) => item.id === id));
    if (to! >= 0) return from === to ? null : { id: over!, at: from! < to! ? "below" : "above", apply: () => board.order(rows, drag.id, over!) };
    if (group === undefined || group === drag.group) return null;
    return { id: `group ${group}`, at: "into", apply: () => board.moveTo(drag.id, group, t("Task moved", "المهمة اتنقلت")) };
  };
  const events: HTMLAttributes<HTMLElement> = locked ? {} : {
    onDragStart: (event: DragEvent<HTMLElement>) => {
      if (!(event.target instanceof HTMLElement)) return;
      const { row: id, heading } = event.target.dataset;
      if (id === undefined && heading === undefined) return event.preventDefault();
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(id === undefined ? categoryDrag : taskDrag, id ?? heading!);
      setDrag(id === undefined ? { kind: "category", id: heading!, group: heading! } : { kind: "task", id, group: names.get(id)?.categoryId ?? "" });
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      const found = target(event);
      if (found) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }
      if (found?.id !== mark?.id || found?.at !== mark?.at) setMark(found && { id: found.id, at: found.at });
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMark(null); },
    onDrop: (event: DragEvent<HTMLElement>) => {
      const found = target(event);
      setDrag(null);
      setMark(null);
      if (!found) return;
      event.preventDefault();
      found.apply();
    },
    onDragEnd: () => { setDrag(null); setMark(null); },
  };
  const keys = (event: Parameters<typeof listKeys>[0]) => listKeys(event, locked ? undefined : (id) => {
    const task = names.get(id);
    if (task) menu.archive(task);
  }, locked ? undefined : menu.edit);

  const heading = (group: Group) => {
    const { id, category, name, rows, total, done, planned, focused } = group;
    const open = board.isOpen(id);
    const Fold = open ? ChevronDown : locale === "ar-EG" ? ChevronLeft : ChevronRight;
    const facts = [
      total ? numerals(t(`${done} of ${total} done`, `خلصت ${done} من ${total}`), locale) : t("No tasks yet", "لسه مفيش مهام"),
      planned ? numerals(t(`${planned} min planned`, `${planned} د متخططة`), locale) : "",
      focused ? t(`${minutesText(focused, locale)} focused`, `${minutesText(focused, locale)} تركيز`) : "",
    ].filter(Boolean).join(" · ");
    return (
      <section key={id} className="grp" data-group={id} aria-labelledby={`group-${id}`}
        data-mark={mark?.id === `group ${id}` ? mark.at : undefined} style={{ ["--c" as string]: category?.color ?? "var(--secondary)" }}>
        <div className="gh" draggable={!!category && !locked} data-heading={id} onContextMenu={category ? (event) => categoryMenu(event, category) : undefined}>
          <CategoryMark category={category} />
          <h2 id={`group-${id}`} className="line1" dir="auto" title={[name, category?.description].filter(Boolean).join("\n")}>{name}</h2>
          <span className="cap facts">{facts}</span>
          <span className="sp" />
          {category ? (
            <span className="hov">
              <button type="button" className="ib" aria-label={t("Category options for ", "اختيارات تصنيف ") + name} title={t("More", "المزيد")} onClick={(event) => categoryMenu(event, category)}><Ellipsis className="i" /></button>
            </span>
          ) : null}
          {inactive ? null : (
            <button type="button" className="gb" aria-label={t("Add task to ", "ضيف مهمة لـ ") + name} title={t("Add a task", "ضيف مهمة")}
              onClick={() => { if (!open) board.collapse(id); setAdding(id); }}><Plus className="i" /></button>
          )}
          <button type="button" className="gb" aria-expanded={open} aria-label={`${open ? t("Hide tasks of", "اخفي مهام") : t("Show tasks of", "اعرض مهام")} ${name}`} onClick={() => board.collapse(id)}><Fold className="i" /></button>
        </div>
        {open ? (
          <>
            {adding === id ? (
              <AddRow screen={screen} hint={t("Add a task", "ضيف مهمة")} preset={category ? { categoryId: id, category: category.name } : undefined} leave={() => setAdding(null)} />
            ) : null}
            <div role="list" aria-labelledby={`group-${id}`} onKeyDown={keys}>{rows.map(row)}</div>
          </>
        ) : null}
      </section>
    );
  };
  const nothing = grouped ? !groups.length : !tasks.length;
  return (
    <div className="todo" data-picking={board.selection ? true : undefined} {...events}>
      {nothing ? (
        <p className="sub none">
          {board.filtering ? t("Nothing matches.", "مفيش حاجة مطابقة.") : t("No tasks here yet.", "مفيش مهام هنا لسه.")}
          {board.filtering
            ? <button type="button" className="btn g" onClick={board.clear}>{t("Show all tasks", "اعرض كل المهام")}</button>
            : <button type="button" className="btn g" onClick={() => screen.add("task")}>{t("Add a task", "ضيف مهمة")}</button>}
        </p>
      ) : grouped ? groups.map(heading) : <div className="grp" role="list" aria-label={t("Tasks", "المهام")} onKeyDown={keys}>{tasks.map(row)}</div>}
      <Ideas screen={screen} board={board} />
      {menu.confirm}
    </div>
  );
}

const blank = { name: "" };
// The same object for the same category, so rows are not redrawn for it.
const known = new WeakMap<object, { name: string; color?: string }>();
function named(category: { name: string; color?: string }) {
  if (!known.has(category)) known.set(category, { name: category.name, color: category.color });
  return known.get(category)!;
}

export function Plan({ screen, title, finding, found }: { screen: MacScreen; title: string; finding: boolean; found: () => void }) {
  const { t, locale, update } = screen;
  const board = useTaskBoard(screen);
  const menu = useNativeMenu(screen);
  const narrow = useSlim();
  const [over, setOver] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const { status, filtered, categories, inactive, selection } = board;
  useDraft(!!selection?.size);
  useEffect(() => {
    if (!finding) return;
    field.current?.focus();
    field.current?.select();
    found();
  }, [finding, found]);
  const chosen = categories.get(filtered);
  const filters = [
    status === "all" ? "" : statusNames(locale)[status],
    filtered === "all" ? "" : chosen?.name ?? t("Uncategorized", "من غير تصنيف"),
  ].filter(Boolean).join(" · ");
  const search = t("Search tasks and categories", "دوّر في المهام والتصنيفات");
  const calendar = over ? t("Hide calendar", "اخفي التقويم") : t("Show calendar", "اعرض التقويم");
  const more = (event: MouseEvent) => menu.open(event, [
    { id: "select", label: t("Select tasks", "اختار مهام"), checked: !!selection, enabled: !inactive && board.tasks.length > 0 },
    line,
    { id: "category", label: t("New category", "تصنيف جديد") + "…" },
    { id: "manage", label: t("Manage categories", "نظّم التصنيفات") + "…" },
  ], (id) => {
    if (id === "select") board.select(!selection);
    if (id === "manage") screen.open({ kind: "categories" });
    if (id !== "category") return;
    board.clear();
    screen.open({ kind: "category" });
  });
  return (
    <>
      <Toolbar title={title} context={filters || undefined}>
        <label className="field find">
          <Search className="i" style={{ width: 14, height: 14 }} />
          <input ref={field} type="search" dir="auto" maxLength={180} autoComplete="off" spellCheck={false} aria-label={search} title={search} placeholder={t("Search", "دوّر")} value={board.query}
            onChange={(event) => board.search(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || !board.query) return;
              event.preventDefault();
              board.search("");
            }} />
        </label>
        <Segmented label={t("View", "العرض")} value={board.grouped ? "categories" : "list"} onChange={(planView) => update({ planView })}
          options={[{ value: "list", label: t("List", "قائمة") }, { value: "categories", label: t("Categories", "التصنيفات") }]} />
        <FilterChoice locale={locale} align="end" status={status} category={filtered} categories={[...categories.values()]} onStatus={board.show} onCategory={board.showCategory}
          button={<span className={`ib${filters ? " on" : ""}`}><ListFilter className="i" /></span>} />
        <IconButton label={t("More", "المزيد")} onClick={more}><Ellipsis className="i" /></IconButton>
        {narrow ? (
          <button type="button" className="ib" aria-label={calendar} title={calendar} aria-expanded={over} onClick={() => setOver(!over)}><PanelRight className="i" /></button>
        ) : null}
        <button type="button" className="btn p" onClick={() => screen.add("task", chosen?.status === "active" ? assignCategory(chosen) : undefined)}>
          <Plus className="i" />{t("New task", "مهمة جديدة")}
        </button>
      </Toolbar>
      <div className="plan" onKeyDown={(event) => { if (event.key === "Escape" && narrow && over && !event.defaultPrevented) setOver(false); }}>
        <List screen={screen} board={board} />
        {selection ? <Picking screen={screen} board={board} /> : null}
        {!narrow || over ? <Calendar screen={screen} /> : null}
      </div>
    </>
  );
}

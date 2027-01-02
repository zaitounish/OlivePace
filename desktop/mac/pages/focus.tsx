import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Image, ListPlus, PanelRight, PictureInPicture2, Play, Plus, SlidersHorizontal, X } from "lucide-react";
import { startFocus } from "@/features/focus/actions";
import { digits, minute, totalTime } from "@/features/focus/clock";
import { useTimer } from "../shared/features/focus/use-timer";
import { Companion } from "../shared/features/garden/garden";
import { toggleDone } from "@/features/planning/categories";
import { currentTime } from "@/features/sync/clock-source";
import { localDay, nameOf, type Entry, type Task } from "@/features/workspace/model";
import { useTaskMenu } from "../menus";
import { Dial } from "../parts/dial";
import { Pips } from "../parts/pips";
import { SegmentedTabs } from "../parts/segmented-tabs";
import { Toolbar } from "../parts/toolbar";
import { useDraft } from "../sheets/open";
import { ProfileSheet } from "../sheets/profile";
import { SessionSheet } from "../sheets/session";
import type { MacScreen } from "../shell";
import { TaskChoice } from "../smart/choices";
import { Paint, usePainting, useReadyPick } from "../scenes/paint";
import { ScenePicker } from "../scenes/picker";
import { liveLook, liveProfile, paint, pageTheme, type SceneId } from "../scenes/scenes";
import { useFocusScene } from "../scenes/use-scene";
import { clockText, dayText, minutesText, numerals } from "../text";
import { listKeys, TimerButtons, TimerExtras, useCreateTask, useTimerMenu } from "./today";

const slim = typeof window === "undefined" ? null : window.matchMedia("(max-width:1079px)");
export function useSlim() {
  return useSyncExternalStore((change) => {
    if (!slim) return () => {};
    slim.addEventListener("change", change);
    return () => slim.removeEventListener("change", change);
  }, () => !!slim?.matches, () => false);
}

function Center({ screen, preferences }: { screen: MacScreen; preferences: () => void }) {
  const { data, now, t, locale } = screen;
  const timer = useTimer(screen);
  const create = useCreateTask(screen);
  const menu = useTimerMenu(screen, preferences);
  const { profile, clock, rest, reached, state, shown, finishAt, mode } = timer;
  const task = data.tasks.find((item) => item.id === data.selected);
  const status = reached ? t("Time’s up", "الوقت خلص") : timer.label;
  const paused = !!state && !state.running && !reached;
  const alone = profile.style === "digital" || profile.style === "minimal";
  const big = <span className="big" data-long={shown >= 3_600_000 || undefined} dir="ltr" role="timer" style={{ color: profile.accent || undefined }}>{timer.digits}</span>;
  const label = <span className={alone ? "spoken" : "sub state"} role="status">{status}</span>;
  const ends = <span className="sub">{finishAt === null ? "\u00a0" : `${t("Ends at", "هيخلص")} ${clockText(finishAt, locale)}`}</span>;
  const other = t("Profile and appearance", "البروفايل والشكل");
  const float = t("Floating timer", "المؤقت العايم");
  return (
    <section className="center" aria-label={t("Timer", "المؤقت")} onContextMenu={menu}>
      <div className="title">
        {rest ? <span>{t("Take a breath", "خد نَفَس")}</span> : (
          <TaskChoice locale={locale} data={data} now={now} value={data.selected} onChange={timer.chooseTask} create={create}
            button={<span className="line2" dir="auto">{task ? nameOf(task, locale) : t("Focus without a task", "ركّز من غير مهمة")}</span>} />
        )}
      </div>
      <div className="face" data-style={profile.style}>
        {profile.style === "circular" ? (
          <Dial size={312} stroke={5} fraction={!clock ? null : reached ? 1 : timer.fraction} paused={paused}
            turn={timer.countdown ? undefined : Math.floor(shown / minute)}>{label}{big}{ends}</Dial>
        ) : <>
          {label}{big}
          {profile.style === "bar" ? <>
            <div className="meter" role="meter" aria-label={t("Session progress", "تقدّم الجلسة")} aria-valuemin={0} aria-valuemax={100}
              aria-valuenow={clock ? Math.round(timer.fraction * 100) : 0}>
              <i style={{ width: `${!clock ? 0 : reached ? 100 : timer.fraction * 100}%`, opacity: paused ? 0.45 : undefined }} />
            </div>
            {ends}
          </> : null}
        </>}
      </div>
      {mode === "pomodoro" && !rest ? <Pips locale={locale} done={data.rounds % profile.rounds} rounds={profile.rounds} fraction={clock?.target ? 1 - shown / clock.target : 0} /> : null}
      {reached && !rest ? (
        <div className="glass tell">{t("Choose another task to save this round and begin the next.", "اختار مهمة تانية عشان تحفظ الجولة وتبدأ اللي بعدها.")}</div>
      ) : data.rewards === "full" ? <div className="glass tell"><Companion screen={screen} small /></div> : null}
      <div className="glass row tools">
        <TimerButtons screen={screen} timer={timer} clear />
        <TimerExtras screen={screen} timer={timer} />
        <span className="cut" />
        <button type="button" className="rd" title={other} aria-label={other} onClick={preferences}><SlidersHorizontal className="i" /></button>
        <button type="button" className="rd" title={float} aria-label={float} onClick={screen.floatTimer}><PictureInPicture2 className="i" /></button>
      </div>
    </section>
  );
}

function Queue({ screen }: { screen: MacScreen }) {
  const { data, t, locale, update } = screen;
  const menu = useTaskMenu(screen);
  const rows = data.tasks.filter((task) => task.queued && !task.done && !task.archived);
  const live = data.clock?.phase === "focus" ? data.clock.taskId : null;
  const row = (task: Task) => {
    const title = nameOf(task, locale);
    const category = data.categories?.find((item) => item.id === task.categoryId);
    return (
      <div key={task.id} role="listitem" data-row={task.id} className={`li${task.id === live ? " sel" : ""}`} onContextMenu={(event) => menu.show(event, task, rows)}>
        <button type="button" role="checkbox" aria-checked={task.done} aria-label={title} className="ck"
          onClick={() => update(toggleDone(data, task.id, localDay(currentTime())))} />
        <div className="t">
          <div className="line1" dir="auto" title={title}>{title}</div>
          {category ? <span className="cat" style={{ ["--c" as string]: category.color }}><i /><span className="line1" dir="auto">{category.name}</span></span> : null}
        </div>
        {task.id === live ? null : (
          <button type="button" className="play" aria-label={t("Focus on ", "ركّز على ") + title} title={t("Start focus", "ابدأ التركيز")}
            onClick={() => update(startFocus(data, task.id, currentTime()))}><Play className="i" /></button>
        )}
      </div>
    );
  };
  return (
    <div className="list" role={rows.length ? "list" : undefined} aria-label={t("Up next", "اللي بعده")} onKeyDown={(event) => listKeys(event, (id) => {
      const task = rows.find((item) => item.id === id);
      if (task) menu.archive(task);
    }, menu.edit)}>
      {rows.length ? rows.map(row) : (
        <p className="sub">{t("Nothing up next. Right-click a task and choose “In focus queue”.", "مفيش حاجة في الطابور. دوس كليك يمين على مهمة واختار “في طابور التركيز”.")}</p>
      )}
      {menu.confirm}
    </div>
  );
}

function Ideas({ screen }: { screen: MacScreen }) {
  const { data, t, locale, commit } = screen;
  return (
    <div className="list" role={data.inbox.length ? "list" : undefined} aria-label={t("Ideas", "أفكار")} onKeyDown={(event) => listKeys(event)}>
      {data.inbox.length ? null : <p className="sub">{t("No ideas saved yet.", "لسه مفيش أفكار.")}</p>}
      {data.inbox.map((idea) => {
        const title = nameOf(idea, locale);
        const make = `${t("Make task", "حوّل لمهمة")} · ${title}`;
        const remove = `${t("Remove idea", "امسح الفكرة")} · ${title}`;
        return (
          <div key={idea.id} role="listitem" data-row={idea.id} className="li idea">
            <div className="t line2" dir="auto" title={title}>{title}</div>
            <button type="button" className="ib" aria-label={make} title={t("Make task", "حوّل لمهمة")}
              onClick={() => screen.add("task", undefined, { text: title, idea: idea.id })}><ListPlus className="i" /></button>
            <button type="button" className="ib" aria-label={remove} title={t("Remove idea", "امسح الفكرة")}
              onClick={() => commit({ inbox: data.inbox.filter((item) => item.id !== idea.id) }, t("Idea removed", "الفكرة اتمسحت"))}><X className="i" /></button>
          </div>
        );
      })}
    </div>
  );
}

const batch = 50;

function Sessions({ screen, edit }: { screen: MacScreen; edit: (entry: Entry) => void }) {
  const { data, t, locale, now } = screen;
  const [most, setMost] = useState(batch);
  return (
    <div className="list" role="group" aria-label={t("Sessions", "الجلسات")} onKeyDown={(event) => listKeys(event)}>
      <button type="button" className="li add log" data-row="" onClick={() => edit({
        id: crypto.randomUUID(), mode: "manual", day: localDay(now), finished: now, intervals: [{ from: now - 15 * minute, to: now, taskId: null }],
      })}>
        <span className="plus"><Plus className="i" /></span>{t("Log time", "سجّل وقت")}
      </button>
      {data.history.length ? null : <p className="sub">{t("No focus sessions yet.", "لسه مفيش جلسات تركيز.")}</p>}
      {data.history.slice(0, most).map((entry) => {
        const tasks = [...new Set(entry.intervals.map((span) => span.taskId))].flatMap((id) => data.tasks.find((task) => task.id === id) ?? []);
        const title = tasks.map((task) => nameOf(task, locale)).join(" · ") || entry.note || t("Open focus", "تركيز حر");
        const categories = [...new Set(entry.intervals.map((span) => span.categoryId))].flatMap((id) => data.categories?.find((item) => item.id === id) ?? []);
        const time = totalTime(entry.intervals);
        const detail = `${dayText(entry.day, now, locale)} · ${clockText(entry.finished, locale)}${entry.rating ? numerals(` · ${entry.rating}/5`, locale) : ""}`;
        return (
          <button key={entry.id} type="button" className="li" data-row={entry.id} title={[title, entry.activity, categories.map((item) => item.name).join("، "), entry.note].filter(Boolean).join("\n")}
            onClick={() => edit(entry)}>
            <span className="t">
              <span className="line1" dir="auto">{title}</span>
              <span className="cat" style={{ ["--c" as string]: categories[0]?.color ?? "var(--quiet)" }}><i /><span className="line1 num">{detail}</span></span>
            </span>
            <span className="cap num">{time < minute ? digits(time) : minutesText(Math.round(time / minute), locale)}</span>
          </button>
        );
      })}
      {data.history.length > most ? <button type="button" className="btn g" onClick={() => setMost(most + batch)}>{t("Show more", "اعرض أكتر")}</button> : null}
    </div>
  );
}

function Side({ screen, edit }: { screen: MacScreen; edit: (entry: Entry) => void }) {
  const { data, t, commit } = screen;
  const [tab, setTab] = useState<"next" | "ideas" | "sessions">("next");
  const [typed, setTyped] = useState(false);
  useDraft(typed);
  const hint = t("Save a thought for later", "احفظ فكرة لبعدين");
  return (
    <aside className="side glass" aria-label={t("Up next, ideas and sessions", "اللي بعده والأفكار والجلسات")}>
      <SegmentedTabs label={t("Panel", "اللوحة")} value={tab} onChange={setTab} options={[
        { value: "next", label: t("Up next", "اللي بعده") },
        { value: "ideas", label: t("Ideas", "أفكار") },
        { value: "sessions", label: t("Sessions", "الجلسات") },
      ]} />
      {tab === "next" ? <Queue screen={screen} /> : tab === "ideas" ? <Ideas screen={screen} /> : <Sessions screen={screen} edit={edit} />}
      <form className="qa" onSubmit={(event) => {
        event.preventDefault();
        const field = event.currentTarget.elements.namedItem("idea") as HTMLInputElement;
        const title = field.value.trim();
        if (!title) return;
        commit({ inbox: [{ id: crypto.randomUUID(), title }, ...data.inbox] }, `${t("Added", "اتضافت")}: ${title}`);
        field.value = "";
        setTyped(false);
      }}>
        <Plus className="i" />
        <input name="idea" onInput={(event) => setTyped(!!event.currentTarget.value.trim())} maxLength={180} autoComplete="off" dir="auto" aria-label={hint} placeholder={hint} />
      </form>
    </aside>
  );
}

const key = "olivepace:focus-panel:v1";
function savedPanel() {
  try { return localStorage.getItem(key) !== "hidden"; } catch { return true; }
}

export function Focus({ screen, title }: { screen: MacScreen; title: string }) {
  const { t, locale } = screen;
  const [panel, setPanel] = useState(savedPanel);
  const [over, setOver] = useState(false);
  const [profile, openProfile] = useState(false);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [picker, setPicker] = useState(false);
  const [failed, setFailed] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const narrow = useSlim();
  const open = narrow ? over : panel;
  const { scene, follow, setPreview } = useFocusScene(screen.data, screen.now);
  const painting = usePainting(scene);
  const { shown } = painting;
  useEffect(() => {
    try { localStorage.setItem(key, panel ? "shown" : "hidden"); } catch { /* The panel then starts open. */ }
  }, [panel]);
  const toggle = open ? t("Hide panel", "اخفي اللوحة") : t("Show panel", "اعرض اللوحة");
  const background = t("Background", "الخلفية");
  const choose = (id: SceneId, on: boolean) => screen.update(paint(screen.data, liveProfile(screen.data).id, { scene: id, follow: on }));
  const closePicker = () => { setPreview(null); setPicker(false); setFailed(false); opener.current?.focus({ preventScroll: true }); };
  const pick = useReadyPick(picker, (id) => { choose(id, false); closePicker(); }, () => setFailed(true));
  return (
    <>
      <div className="scene-page" data-theme={pageTheme(shown)} data-scene={shown} data-panel={open || undefined}
        onKeyDown={(event) => { if (event.key === "Escape" && picker && !event.defaultPrevented) closePicker(); else if (event.key === "Escape" && narrow && over && !event.defaultPrevented) setOver(false); }}>
        <div className="focus" data-scene={shown}>
          <Paint {...painting} />
          <Center screen={screen} preferences={() => openProfile(true)} />
          {open ? <Side screen={screen} edit={setEntry} /> : null}
        </div>
        <Toolbar title={title}>
          <button ref={opener} type="button" className="ib" aria-label={background} title={background} aria-expanded={picker} aria-controls="picker"
            onClick={() => picker ? closePicker() : (setFailed(false), setPicker(true))}>
            <Image className="i" />
          </button>
          <button type="button" className="ib" aria-label={toggle} title={toggle} aria-expanded={open} onClick={() => narrow ? setOver(!over) : setPanel(!panel)}>
            <PanelRight className="i" />
          </button>
        </Toolbar>
        <ScenePicker open={picker} locale={locale} t={t} selected={liveLook(screen.data, screen.now).scene} follow={follow} failed={failed || painting.failed}
          onPreview={setPreview}
          onPick={pick}
          onFollow={(on) => choose(scene, on)} onClose={closePicker} />
      </div>
      {profile ? <ProfileSheet previewFailed={painting.failed} screen={screen} close={() => openProfile(false)} /> : null}
      {entry ? <SessionSheet key={entry.id} screen={screen} entry={entry} close={() => setEntry(null)} /> : null}
    </>
  );
}

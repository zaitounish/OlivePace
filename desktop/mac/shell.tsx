import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import {
  CalendarDays,
  ChartNoAxesColumn,
  CheckCheck,
  Leaf,
  Pause,
  Play,
  Plus,
  Settings,
  Sun,
  Target,
  Timer as TimerIcon,
} from "lucide-react";
import type { SyncInfo, WorkspaceProps } from "./shared/features/sync/account";
import { UpdateNotice } from "@/features/sync/update-ui";
import { useWorkspace } from "./shared/features/workspace/use-workspace";
import { FocusEffects } from "./shared/features/focus/effects";
import { useTimer } from "./shared/features/focus/use-timer";
import { forToday } from "@/features/planning/planning";
import { currentTime } from "@/features/sync/clock-source";
import { localDay, nameOf, pages, type Data, type Page, type Screen, type Task } from "@/features/workspace/model";
import { desktopHost } from "@/lib/desktop";
import { macHost } from "./host";
import { mapShortcut } from "./keys";
import { Focus } from "./pages/focus";
import { Garden } from "./pages/garden";
import { Goals } from "./pages/goals";
import { Habits } from "./pages/habits";
import { Insights } from "./pages/insights";
import { Plan } from "./pages/plan";
import { Settings as SettingsPage } from "./pages/settings";
import { Today } from "./pages/today";
import { usePanelHost } from "./panel-host";
import { Dial } from "./parts/dial";
import { IconButton } from "./parts/icon-button";
import { SyncFoot } from "./parts/sync-foot";
import { Toast } from "./parts/toast";
import { Toolbar } from "./parts/toolbar";
import { markDraft, useSheetOpen, type Shown } from "./sheets/open";
import { ShownSheet } from "./sheets/sheets";
import { useTidyScenes } from "./scenes/use-scene";
import { useSleep } from "./sleep";
import { Adder } from "./smart/adder";
import { cleanLines, mostLines } from "./smart/entry";
import type { Kind } from "./smart/parse";
import type { Draft } from "./smart/use-entry";
import { fullDate } from "./text";
import { canUndo, remember, undo, type Memory } from "./undo";

export type MacScreen = Screen & {
  sync: SyncInfo;
  phone: boolean;
  preview?: boolean;
  add: (kind?: Kind, preset?: Partial<Task>, start?: { text?: string; pasted?: string; idea?: string; date?: string }) => void;
  toast: (text: string, undo?: () => void) => void;
  // Saves a change and offers to take it back.
  commit: (patch: Partial<Data>, message: string) => void;
  open: (sheet: Shown) => void;
};

const icons = {
  today: Sun,
  focus: TimerIcon,
  plan: CalendarDays,
  habits: CheckCheck,
  goals: Target,
  insights: ChartNoAxesColumn,
  garden: Leaf,
};

// New and ⌘N start with what the page is about.
const pageKind: Partial<Record<Page, Kind>> = { habits: "habit", goals: "goal", insights: "session" };

function Rail({ page, screen, titles, inert }: { page: Page; screen: MacScreen; titles: Record<Page, string>; inert: boolean }) {
  const timer = useTimer(screen);
  const task = screen.data.tasks.find((item) => item.id === screen.data.clock?.taskId);
  const hiddenTimer = screen.data.layouts?.[screen.phone ? "phone" : "desktop"]?.some((item) => item.id === "timer" && item.hidden);
  const capsule = !!screen.data.clock && (page !== "today" && page !== "focus" || (page === "today" && hiddenTimer));
  const nav = (key: Page) => {
    const Icon = icons[key as keyof typeof icons];
    return (
      <button key={key} type="button" className="nav" aria-label={titles[key]} title={titles[key]} aria-current={page === key ? "page" : undefined} onClick={() => screen.go(key)}>
        <Icon className="i" />
        {titles[key]}
      </button>
    );
  };
  return (
    <nav className="rail" aria-label={screen.t("Main navigation", "القائمة الرئيسية")} inert={inert} data-tauri-drag-region>
      {!macHost() ? (
        <div className="rail-brand" dir="ltr" lang="en">
          <Image src="/olivepace.svg" width={20} height={20} alt="" unoptimized />
          <span>OlivePace</span>
        </div>
      ) : null}
      {nav("today")}
      {nav("focus")}
      {nav("plan")}
      <h6>{screen.t("Progress", "التقدّم")}</h6>
      {nav("habits")}
      {nav("goals")}
      {nav("insights")}
      {screen.data.rewards !== "off" ? nav("garden") : null}
      <span className="sp" />
      {capsule ? (
        <div className="now">
          <Dial size={30} stroke={3} fraction={timer.fraction} paused={timer.state ? !timer.state.running && !timer.reached : false} />
          <button type="button" className="tx" onClick={() => screen.go("focus")} style={{ textAlign: "start" }}>
            <b className="num">{timer.digits}</b>
            <span className="cap" dir="auto">{task ? nameOf(task, screen.locale) : ""}</span>
          </button>
          {timer.reached ? null : (
            <IconButton label={timer.status} onClick={timer.start}>
              {timer.state?.running ? <Pause className="i" /> : <Play className="i" />}
            </IconButton>
          )}
        </div>
      ) : null}
      {!screen.preview && !macHost() && <UpdateNotice t={screen.t} />}
      <div className="foot cap">
        {screen.preview && screen.sync.status === "offline" ? <span className="state" title={screen.sync.message}>{screen.t("Local preview", "معاينة محلية")}</span>
          : <SyncFoot sync={screen.sync} t={screen.t} tell={screen.toast} />}
        <span className="sp" />
        <IconButton label={titles.settings} current={page === "settings"} onClick={() => screen.go("settings")}>
          <Settings className="i" />
        </IconButton>
      </div>
    </nav>
  );
}

const phoneQuery = typeof window === "undefined" ? null : window.matchMedia("(max-width: 760px)");
function watchWidth(change: () => void) {
  phoneQuery?.addEventListener("change", change);
  return () => phoneQuery?.removeEventListener("change", change);
}

export function MacWorkspace(props: WorkspaceProps) {
  const phone = useSyncExternalStore(watchWidth, () => !!phoneQuery?.matches, () => false);
  const { page: asked, screen, theme, titles, floating } = useWorkspace(props);
  // Without rewards there is no garden to go to.
  const page: Page = asked === "garden" && screen.data.rewards === "off" ? "settings" : asked;
  const timer = useTimer(screen);
  const [toast, setToast] = useState<{ text: string; undo?: () => void; memory?: Memory } | null>(null);
  const [adding, setAdding] = useState<Draft | null>(null);
  const left = useRef<Draft | null>(null);
  const leave = (draft: Draft | null) => {
    left.current = draft;
    markDraft(left, !!(draft?.text || draft?.lines));
  };
  useEffect(() => () => markDraft(left, false), []);
  const [shown, setShown] = useState<{ id: number; sheet: Shown }[]>([]);
  const serial = useRef(0);
  const [finding, setFinding] = useState(false);
  const sheet = useSheetOpen();
  const { data, t } = screen;
  const { status } = props.sync;
  const [synced, setSynced] = useState(() => ({ status, at: currentTime() }));
  if (synced.status !== status) setSynced({ status, at: status === "synced" ? currentTime() : synced.at });
  const mac: MacScreen = {
    ...screen,
    sync: props.sync, phone, preview: props.preview,
    add: (kind = pageKind[page] ?? "task", preset, start) => {
      // On Focus a new task joins what is up next.
      const queued = page === "focus" && !preset && !start ? { queued: true } : undefined;
      const lines = start?.pasted ? cleanLines(start.pasted) : undefined;
      if (preset || start) return setAdding({
        kind, text: start?.text ?? "", overrides: { preset, idea: start?.idea, date: start?.date },
        lines: lines?.slice(0, mostLines).map((text) => ({ text, on: true })), pasted: lines?.length,
      });
      // Text left behind by Esc comes back, with its chips when the kind is the same.
      const kept = left.current;
      const next = !kept ? { kind, text: "" } : kept.kind === kind ? kept : { kind, text: kept.text };
      setAdding({ ...next, overrides: { ...next.overrides, preset: next.overrides?.preset ?? queued } });
      leave(null);
    },
    toast: (text, undo) => setToast({ text, undo }),
    commit: (patch, text) => {
      setToast({ text, memory: remember(data, patch) });
      screen.update(patch);
    },
    open: (sheet) => setShown((before) => [...before, { id: serial.current++, sheet }]),
  };
  usePanelHost(mac);
  useSleep(mac, page);
  useTidyScenes(screen.data);
  const takeBack = toast?.undo ?? (toast?.memory && canUndo(toast.memory, data)
    ? () => screen.update(undo(toast.memory!, data, currentTime())) : undefined);
  const reveal = (task: Task) => {
    const visible = forToday(task, localDay(screen.now)) && !data.layouts?.[phone ? "phone" : "desktop"]?.some((item) => item.id === "tasks" && item.hidden);
    if (!visible) return () => { setAdding(null); mac.open({ kind: "task", item: task }); };
    return () => {
      setAdding(null);
      screen.go("today");
      setTimeout(() => {
        const row = document.querySelector<HTMLElement>(`[data-row="${task.id}"] .ck`);
        row?.scrollIntoView({ block: "center" });
        row?.focus();
      }, 60);
    };
  };
  useEffect(() => {
    if (!macHost() && !desktopHost()) return;
    const block = (event: Event) => event.preventDefault();
    const menu = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest("input,textarea,[contenteditable=true]")) event.preventDefault();
    };
    const zoom = (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault();
    };
    document.addEventListener("contextmenu", menu);
    document.addEventListener("gesturestart", block);
    document.addEventListener("wheel", zoom, { passive: false });
    document.documentElement.style.overscrollBehavior = "none";
    return () => {
      document.removeEventListener("contextmenu", menu);
      document.removeEventListener("gesturestart", block);
      document.removeEventListener("wheel", zoom);
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(id);
  }, [toast]);
  const clock = !screen.data.clock ? "idle" : timer.state?.running ? "running" : timer.reached ? "reached" : "paused";
  useEffect(() => {
    macHost()?.menu({ locale: screen.locale, page, clock, sheet });
  }, [page, screen.locale, clock, sheet]);
  // The native sidebar and window buttons follow the window, not the page.
  useEffect(() => {
    macHost()?.theme(theme);
    const host = desktopHost();
    if (!host || macHost()) return;
    const root = document.documentElement;
    root.dataset.desktopHost = "electron";
    if (host.platform) root.dataset.desktopPlatform = host.platform;
    if (host.backdrop === "mica") root.dataset.backdrop = "mica";
    else delete root.dataset.backdrop;
    const frame = requestAnimationFrame(() => {
      const styles = getComputedStyle(document.body);
      host.theme?.({ theme, surface: styles.backgroundColor, ink: styles.color });
    });
    return () => cancelAnimationFrame(frame);
  }, [theme, screen.palette]);
  const choose = useEffectEvent((id: string) => {
    if (id === "float") return screen.floatTimer();
    if (sheet) return;
    const target = pages.find((key) => key === id);
    if (target) screen.go(target);
    else if (id === "search") { screen.go("plan"); setFinding(true); }
    else if (id === "new") mac.add();
    else if (id === "idea") mac.add("idea");
    else if (id === "toggle") timer.start();
    else if (id === "finish") timer.finish();
  });
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    const id = mapShortcut(event, !!desktopHost(), sheet || !!document.querySelector("dialog[open]"));
    if (!id) return;
    event.preventDefault();
    choose(id);
  });
  useEffect(() => macHost()?.onMenu((id) => choose(id)), []);
  useEffect(() => desktopHost()?.onMenu?.((id) => choose(id)), []);
  useEffect(() => {
    if (macHost()) return;
    const handle = (event: KeyboardEvent) => handleKey(event);
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
  const [scrolled, setScrolled] = useState<Page | null>(null);
  return (
    <div className="win">
      <FocusEffects screen={screen} />
      {floating}
      <Rail page={page} screen={mac} titles={titles} inert={!!adding} />
      <main className="main" data-page={page} inert={!!adding} data-scrolled={scrolled === page || undefined}
        onScrollCapture={(event) => { if (event.target instanceof Element && event.target.matches(".body,.garden,.plan>.todo")) setScrolled(event.target.scrollTop > 0 ? page : null); }}>
        {page === "focus" ? <Focus screen={mac} title={titles.focus} />
          : page === "plan" ? <Plan screen={mac} title={titles.plan} finding={finding} found={() => setFinding(false)} />
          : page === "habits" ? <Habits screen={mac} title={titles.habits} />
          : page === "insights" ? <Insights screen={mac} title={titles.insights} />
          : page === "garden" ? <Garden screen={mac} title={titles.garden} />
          : page === "settings" ? <SettingsPage screen={mac} title={titles.settings} replace={(record) => props.onChange(record, true)} exit={props.exit} canDelete={props.canDelete} email={props.email} syncedAt={synced.at} />
          : page === "goals" ? <Goals screen={mac} title={titles.goals} /> : (
          <Toolbar title={titles[page]} context={page === "today" ? fullDate(localDay(screen.now), screen.locale) : undefined}>
            {page === "today" ? <button type="button" className="btn" onClick={() => mac.add("task")}><Plus className="i" />{t("New task", "مهمة جديدة")}</button> : null}
          </Toolbar>
        )}
        {page === "today" ? <Today screen={mac} /> : null}
      </main>
      {adding ? (
        <Adder screen={mac} draft={adding} reveal={reveal} close={(draft) => {
          leave(draft.text || draft.lines ? draft : null);
          setAdding(null);
        }} details={(sheet, draft) => {
          // Cancelling the sheet leaves the typed line for the next time, saving uses it up.
          leave(draft);
          setAdding(null);
          mac.open(sheet);
        }} />
      ) : null}
      {shown.map(({ id, sheet }) => {
        const close = () => setShown((before) => before.filter((item) => item.id !== id));
        return <ShownSheet key={id} screen={mac} shown={sheet} close={close} saved={() => { leave(null); close(); }} />;
      })}
      {toast ? <Toast text={toast.text} undo={takeBack ? () => { takeBack(); setToast(null); } : undefined} undoLabel={t("Undo", "تراجع")} /> : null}
    </div>
  );
}
